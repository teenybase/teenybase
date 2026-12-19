import {env} from "cloudflare:test";
import {describe, expect, test} from "vitest";
import {DatabaseSettings, generateMigrations} from '../../src'
import {splitSqlQuery} from '../../src/worker/wrangler/d1/splitter'

// test/rebuildReferencedTable.test.ts on D1 itself: a migration is applied as one batch (one transaction), where
// `PRAGMA foreign_keys=OFF` does nothing. A table that other rows reference is rebuilt (a column's type changes)
// and the referencing rows must come through unchanged.

const settings = (codeType: 'text' | 'integer') => ({
    appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890',
    tables: [
        {name: 'rb_projects', fields: [
            {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true},
            {name: 'code', type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType},
        ], extensions: [{name: 'rules'}]},
        {name: 'rb_tasks', fields: [
            {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true},
            {name: 'project', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'rb_projects', column: 'id'}},
            {name: 'parent', type: 'relation', sqlType: 'text', foreignKey: {table: 'rb_tasks', column: 'id'}},
        ], extensions: [{name: 'rules'}]},
    ],
} as unknown as DatabaseSettings)
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o))

/** Like MigrationHelper.apply: every statement of the migrations in one D1 batch. */
async function apply(next: DatabaseSettings, last?: DatabaseSettings) {
    const {migrations} = generateMigrations(clone(next), last ? clone(last) : undefined)
    const statements = migrations.flatMap(m => splitSqlQuery(m.sql)).filter(q => q.trim())
    await env.PRIMARY_DB.batch(statements.map(q => env.PRIMARY_DB.prepare(q)))
}
const all = async (sql: string) => (await env.PRIMARY_DB.prepare(sql).all()).results

describe('rebuilding a referenced table on D1', () => {
    test('keeps the rows that reference it, and the references', async () => {
        await apply(settings('text'))
        await env.PRIMARY_DB.batch([
            env.PRIMARY_DB.prepare(`INSERT INTO rb_projects (id, code) VALUES ('p1', '7'), ('p2', '8')`),
            env.PRIMARY_DB.prepare(`INSERT INTO rb_tasks (id, project, parent) VALUES ('t1', 'p1', NULL), ('t2', 'p1', 't1'), ('t3', 'p2', 't2')`),
        ])
        await apply(settings('integer'), settings('text'))
        expect(await all(`SELECT id, code, typeof(code) AS t FROM rb_projects ORDER BY id`)).toEqual([
            {id: 'p1', code: 7, t: 'integer'}, {id: 'p2', code: 8, t: 'integer'},
        ])
        expect(await all(`SELECT id, project, parent FROM rb_tasks ORDER BY id`)).toEqual([
            {id: 't1', project: 'p1', parent: null}, {id: 't2', project: 'p1', parent: 't1'}, {id: 't3', project: 'p2', parent: 't2'},
        ])
        await expect(env.PRIMARY_DB.prepare(`INSERT INTO rb_tasks (id, project) VALUES ('t9', 'nope')`).run()).rejects.toThrow(/FOREIGN KEY/)
        expect(await all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'rb_projects%'`)).toEqual([{name: 'rb_projects'}])
    })
})

describe('a table rebuild on D1', () => {
    const t = (v: any) => ({appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890', tables: [
        {name: 'rb_counter', fields: [{name: 'id', type: 'integer', sqlType: 'integer', primary: true, autoIncrement: true}, v], extensions: [{name: 'rules'}]},
    ]} as unknown as DatabaseSettings)
    const text = {name: 'v', type: 'text', sqlType: 'text'}, int = {name: 'v', type: 'integer', sqlType: 'integer'}
    test('keeps the AUTOINCREMENT counter (sqlite_sequence is writable in a migration)', async () => {
        await apply(t(text))
        await env.PRIMARY_DB.prepare(`INSERT INTO rb_counter (v) VALUES ('1'), ('2'), ('3')`).run()
        await env.PRIMARY_DB.prepare(`DELETE FROM rb_counter WHERE id = 3`).run()
        await apply(t(int), t(text))
        await env.PRIMARY_DB.prepare(`INSERT INTO rb_counter (v) VALUES (9)`).run()
        expect(await all(`SELECT id FROM rb_counter WHERE v = 9`)).toEqual([{id: 4}])
    })
    test('keeps the counter of an empty table (the counter row is inserted back)', async () => {
        await apply(t(text))
        await env.PRIMARY_DB.prepare(`INSERT INTO rb_counter (v) VALUES ('1'), ('2')`).run()
        await env.PRIMARY_DB.prepare(`DELETE FROM rb_counter`).run()
        await apply(t(int), t(text))
        await env.PRIMARY_DB.prepare(`INSERT INTO rb_counter (v) VALUES (9)`).run()
        expect(await all(`SELECT id FROM rb_counter`)).toEqual([{id: 3}])
    })
})

describe('rebuilding a table referenced with ON DELETE actions on D1 (re-keyed before the drop)', () => {
    const id = {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true}
    const cfg = (t: 'text' | 'integer') => ({
        appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890',
        tables: [
            {name: 'rk_parents', fields: [id, {name: 'slug', type: 'text', sqlType: 'text', unique: true}, {name: 'code', type: t === 'text' ? 'text' : 'integer', sqlType: t}],
                fullTextSearch: {fields: ['slug']}, extensions: [{name: 'rules'}]},
            {name: 'rk_kids', fields: [id,
                {name: 'pid', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'rk_parents', column: 'id', onDelete: 'CASCADE', onUpdate: 'CASCADE'}},
            ], triggers: [{name: 'touch', seq: 'AFTER', event: 'UPDATE', body: {q: "INSERT INTO rk_log (id, msg) VALUES (lower(hex(randomblob(8))), 'kid updated')"}}], extensions: [{name: 'rules'}]},
            {name: 'rk_grand', fields: [id, {name: 'kid', type: 'relation', sqlType: 'text', foreignKey: {table: 'rk_kids', column: 'id', onDelete: 'CASCADE'}}], extensions: [{name: 'rules'}]},
            {name: 'rk_byslug', fields: [id, {name: 'pslug', type: 'relation', sqlType: 'text', foreignKey: {table: 'rk_parents', column: 'slug', onDelete: 'SET NULL'}}], extensions: [{name: 'rules'}]},
            {name: 'rk_log', fields: [id, {name: 'msg', type: 'text', sqlType: 'text'}], extensions: [{name: 'rules'}]},
        ],
    } as unknown as DatabaseSettings)
    test('keeps children, grandchildren and SET NULL references, fires no child trigger, and the actions work after', async () => {
        await apply(cfg('text'))
        await env.PRIMARY_DB.batch([
            env.PRIMARY_DB.prepare(`INSERT INTO rk_parents (id, slug, code) VALUES ('p1', 'one', '7'), ('p2', 'two', '8')`),
            env.PRIMARY_DB.prepare(`INSERT INTO rk_kids (id, pid) VALUES ('k1', 'p1'), ('k2', 'p2')`),
            env.PRIMARY_DB.prepare(`INSERT INTO rk_grand (id, kid) VALUES ('g1', 'k2')`),
            env.PRIMARY_DB.prepare(`INSERT INTO rk_byslug (id, pslug) VALUES ('b1', 'two')`),
        ])
        await apply(cfg('integer'), cfg('text'))
        expect(await all(`SELECT id, code FROM rk_parents ORDER BY id`)).toEqual([{id: 'p1', code: 7}, {id: 'p2', code: 8}])
        expect(await all(`SELECT id, pid FROM rk_kids ORDER BY id`)).toEqual([{id: 'k1', pid: 'p1'}, {id: 'k2', pid: 'p2'}])
        expect(await all(`SELECT id, kid FROM rk_grand`)).toEqual([{id: 'g1', kid: 'k2'}])
        expect(await all(`SELECT id, pslug FROM rk_byslug`)).toEqual([{id: 'b1', pslug: 'two'}])
        expect(await all(`SELECT count(*) AS n FROM rk_log`)).toEqual([{n: 0}])
        expect((await all(`SELECT rowid FROM fts5_rk_parents_idx WHERE fts5_rk_parents_idx MATCH 'two'`)).length).toEqual(1)
        await env.PRIMARY_DB.prepare(`DELETE FROM rk_parents WHERE id = 'p2'`).run()
        expect(await all(`SELECT id FROM rk_kids`)).toEqual([{id: 'k1'}])
        expect(await all(`SELECT count(*) AS n FROM rk_grand`)).toEqual([{n: 0}])
        expect(await all(`SELECT pslug FROM rk_byslug`)).toEqual([{pslug: null}])
    })
})

test('a unique index another table references is back before the rows are (no "foreign key mismatch"; from teenybase-pvt #7)', async () => {
    const cfg = (t: 'text' | 'integer') => ({
        appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890',
        tables: [
            {name: 'ui_projects', fields: [
                {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true},
                {name: 'code', type: 'text', sqlType: 'text'},
                {name: 'size', type: t === 'text' ? 'text' : 'integer', sqlType: t},
            ], indexes: [{fields: 'code', unique: true}], extensions: [{name: 'rules'}]},
            {name: 'ui_tasks', fields: [
                {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true},
                {name: 'project_code', type: 'relation', sqlType: 'text', foreignKey: {table: 'ui_projects', column: 'code'}},
            ], extensions: [{name: 'rules'}]},
        ],
    } as unknown as DatabaseSettings)
    await apply(cfg('text'))
    await env.PRIMARY_DB.prepare(`INSERT INTO ui_projects (id, code, size) VALUES ('p1', 'A', '3')`).run()
    await env.PRIMARY_DB.prepare(`INSERT INTO ui_tasks (id, project_code) VALUES ('t1', 'A')`).run()
    await apply(cfg('integer'), cfg('text'))
    expect(await all(`SELECT id, code, size FROM ui_projects`)).toEqual([{id: 'p1', code: 'A', size: 3}])
    expect(await all(`SELECT id, project_code FROM ui_tasks`)).toEqual([{id: 't1', project_code: 'A'}])
})
