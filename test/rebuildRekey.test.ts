import {describe, expect, it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {DatabaseSettings, generateMigrations} from '../src'

// A table that other tables reference with ON DELETE CASCADE / SET NULL / SET DEFAULT is rebuilt in one migration
// (a column's type changes), on a real SQLite inside a transaction with foreign keys on, as D1 applies it. Dropping
// the old table would run those actions, so the referenced columns are re-keyed first (see RekeyPlan). Every
// referencing row must come through unchanged, no referencing table's trigger may fire, and the actions must still
// work afterwards. The matrix is the one from plans/teenybase-rebuild-rekey (blitz-context-private).

const S = (tables: any[]) => ({appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890', tables} as unknown as DatabaseSettings)
const text = (name: string, extra: any = {}) => ({name, type: 'text', sqlType: 'text', ...extra})
const ref = (name: string, table: string, fk: any = {}, extra: any = {}) => ({name, type: 'relation', sqlType: 'text', foreignKey: {table, column: 'id', ...fk}, ...extra})
const textId = {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true}
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o))
const apply = (d: DatabaseSync, next: DatabaseSettings, last?: DatabaseSettings) => {
    const {migrations} = generateMigrations(clone(next), last ? clone(last) : undefined)
    d.exec('BEGIN')
    try { for (const m of migrations) d.exec(m.sql); d.exec('COMMIT') } catch (e) { d.exec('ROLLBACK'); throw e }
    return migrations.map(m => m.sql).join('\n')
}
const rows = (d: DatabaseSync, sql: string) => d.prepare(sql).all().map(r => ({...r}))
const snapshot = (d: DatabaseSync, tables: string[]) => Object.fromEntries(tables.map(t => [t, rows(d, `SELECT * FROM ${t} ORDER BY rowid`)]))

// parents (rebuilt: code text -> integer), kids -> parents.id (the action under test), kids.up -> kids (self, CASCADE),
// grand -> kids (CASCADE), byslug -> parents.slug (SET NULL), log + a trigger on kids that records any UPDATE of it
const config = (codeType: 'text' | 'integer', onDelete: string, onUpdate?: string) => S([
    {name: 'parents', fields: [textId, text('slug', {unique: true}), {...text('code'), type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}], extensions: [{name: 'rules'}]},
    {name: 'kids', fields: [textId,
        ref('pid', 'parents', {onDelete, ...(onUpdate ? {onUpdate} : {})}, onDelete === 'SET DEFAULT' ? {default: "'p1'"} : onDelete === 'CASCADE' ? {notNull: true} : {}),
        ref('up', 'kids', {onDelete: 'CASCADE'}),
    ], triggers: [{name: 'touch', seq: 'AFTER', event: 'UPDATE', body: {q: "INSERT INTO log (id, msg) VALUES (lower(hex(randomblob(8))), 'kids updated')"}}], extensions: [{name: 'rules'}]},
    {name: 'grand', fields: [textId, ref('kid', 'kids', {onDelete: 'CASCADE'})], extensions: [{name: 'rules'}]},
    {name: 'byslug', fields: [textId, {...ref('pslug', 'parents', {onDelete: 'SET NULL'}), foreignKey: {table: 'parents', column: 'slug', onDelete: 'SET NULL'}}], extensions: [{name: 'rules'}]},
    {name: 'log', fields: [textId, text('msg')], extensions: [{name: 'rules'}]},
])
const seed = (d: DatabaseSync) => d.exec(`
    INSERT INTO parents (id, slug, code) VALUES ('p1', 'one', '7'), ('p2', 'two', '8');
    INSERT INTO kids (id, pid, up) VALUES ('k1', 'p1', NULL), ('k2', 'p1', 'k1'), ('k3', 'p2', 'k2');
    INSERT INTO grand (id, kid) VALUES ('g1', 'k3');
    INSERT INTO byslug (id, pslug) VALUES ('b1', 'two');
`)
const tables = ['kids', 'grand', 'byslug', 'log']

describe('rebuilding a table that others reference with ON DELETE actions keeps every row', () => {
    for (const onDelete of ['CASCADE', 'SET NULL', 'SET DEFAULT']) for (const onUpdate of [undefined, 'RESTRICT', 'CASCADE', 'SET NULL']) {
        it(`ON DELETE ${onDelete}${onUpdate ? `, ON UPDATE ${onUpdate}` : ''}`, () => {
            const d = new DatabaseSync(':memory:')
            apply(d, config('text', onDelete, onUpdate))
            seed(d)
            const before = snapshot(d, tables)
            apply(d, config('integer', onDelete, onUpdate), config('text', onDelete, onUpdate))
            expect(snapshot(d, tables)).toEqual(before)
            expect(rows(d, `SELECT id, slug, code, typeof(code) AS t FROM parents ORDER BY id`)).toEqual([
                {id: 'p1', slug: 'one', code: 7, t: 'integer'}, {id: 'p2', slug: 'two', code: 8, t: 'integer'},
            ])
            expect(rows(d, 'PRAGMA foreign_key_check')).toEqual([])
            expect(rows(d, `SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%_rows_%'`)).toEqual([])
            // the triggers and actions work afterwards
            expect(rows(d, `SELECT name FROM sqlite_master WHERE type = 'trigger' AND name = 'tgr_kids_touch'`)).toEqual([{name: 'tgr_kids_touch'}])
            d.exec(`DELETE FROM parents WHERE id = 'p2'`)
            const k3 = rows(d, `SELECT id, pid FROM kids WHERE id = 'k3'`)
            expect(k3).toEqual(onDelete === 'CASCADE' ? [] : [{id: 'k3', pid: onDelete === 'SET NULL' ? null : 'p1'}])
            expect(rows(d, `SELECT pslug FROM byslug`)).toEqual([{pslug: null}])
        })
    }
})

describe('re-key edge cases', () => {
    it('an INTEGER PRIMARY KEY AUTOINCREMENT parent keeps its ids, its counter and its children', () => {
        const intId = {name: 'id', type: 'integer', sqlType: 'integer', primary: true, autoIncrement: true}
        const c = (codeType: 'text' | 'integer') => S([
            {name: 'parents', fields: [intId, {...text('code'), type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}], extensions: [{name: 'rules'}]},
            {name: 'kids', fields: [textId, {name: 'pid', type: 'relation', sqlType: 'integer', foreignKey: {table: 'parents', column: 'id', onDelete: 'CASCADE'}}], extensions: [{name: 'rules'}]},
        ])
        const d = new DatabaseSync(':memory:')
        apply(d, c('text'))
        d.exec(`INSERT INTO parents (code) VALUES ('1'), ('2'), ('3'), ('4'); DELETE FROM parents WHERE id = 4;
                INSERT INTO kids (id, pid) VALUES ('k1', 1), ('k2', 3)`)
        apply(d, c('integer'), c('text'))
        expect(rows(d, `SELECT id, code FROM parents ORDER BY id`)).toEqual([{id: 1, code: 1}, {id: 2, code: 2}, {id: 3, code: 3}])
        expect(rows(d, `SELECT id, pid FROM kids ORDER BY id`)).toEqual([{id: 'k1', pid: 1}, {id: 'k2', pid: 3}])
        d.exec(`INSERT INTO parents (code) VALUES (9)`)
        expect(rows(d, `SELECT id FROM parents WHERE code = 9`)).toEqual([{id: 5}])
    })

    it('a CHECK on the referenced key and a full-text index on the parent', () => {
        const c = (codeType: 'text' | 'integer') => S([
            {name: 'parents', fields: [{...textId, check: 'length(id) = 2'}, text('title'), {...text('code'), type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}],
                fullTextSearch: {fields: ['title']}, extensions: [{name: 'rules'}]},
            {name: 'kids', fields: [textId, ref('pid', 'parents', {onDelete: 'CASCADE'})], extensions: [{name: 'rules'}]},
        ])
        const d = new DatabaseSync(':memory:')
        apply(d, c('text'))
        d.exec(`INSERT INTO parents (id, title, code) VALUES ('p1', 'hello world', '7'); INSERT INTO kids (id, pid) VALUES ('k1', 'p1')`)
        apply(d, c('integer'), c('text'))
        expect(rows(d, `SELECT id, pid FROM kids`)).toEqual([{id: 'k1', pid: 'p1'}])
        expect(rows(d, `SELECT rowid FROM fts5_parents_idx WHERE fts5_parents_idx MATCH 'hello'`).length).toEqual(1)
        expect(() => d.exec(`INSERT INTO parents (id, code) VALUES ('toolong', 1)`)).toThrow(/CHECK/)
    })

    it('a copy that really loses a referenced key still fails at commit (the safety net)', () => {
        const d = new DatabaseSync(':memory:')
        apply(d, config('text', 'CASCADE'))
        seed(d)
        const {migrations} = generateMigrations(clone(config('integer', 'CASCADE')), clone(config('text', 'CASCADE')))
        const sql = migrations.map(m => m.sql).join('\n').replace(/INSERT INTO parents \(([^)]*)\)\s*SELECT ([^;]*) FROM (parents_rows_\w+);/, "INSERT INTO parents ($1) SELECT $2 FROM $3 WHERE id <> 'p2';")
        expect(sql).toMatch(/WHERE id <> 'p2'/)
        d.exec('BEGIN')
        expect(() => { d.exec(sql); d.exec('COMMIT') }).toThrow(/FOREIGN KEY/)
        d.exec('ROLLBACK')
    })

    for (const childFirst of [false, true]) it(`a referencing table renamed in the same deploy keeps its rows (${childFirst ? 'child' : 'parent'} listed first)`, () => {
        for (const onUpdate of [undefined, 'CASCADE']) {
            const last = config('text', 'CASCADE', onUpdate)
            const renamed = config('integer', 'CASCADE', onUpdate) as any
            renamed.tables[1] = {...renamed.tables[1], name: 'children', lastName: 'kids', r2Base: 'kids'}
            renamed.tables[2].fields[1].foreignKey.table = 'children'
            renamed.tables[1].fields[2].foreignKey.table = 'children'
            if (childFirst) renamed.tables = [renamed.tables[1], renamed.tables[0], ...renamed.tables.slice(2)]
            const d = new DatabaseSync(':memory:')
            apply(d, last)
            seed(d)
            apply(d, renamed, last)
            expect(rows(d, `SELECT id, pid, up FROM children ORDER BY id`)).toEqual([{id: 'k1', pid: 'p1', up: null}, {id: 'k2', pid: 'p1', up: 'k1'}, {id: 'k3', pid: 'p2', up: 'k2'}])
            expect(rows(d, `SELECT id, kid FROM grand`)).toEqual([{id: 'g1', kid: 'k3'}])
            expect(rows(d, `SELECT count(*) AS n FROM log`)).toEqual([{n: 0}])
            expect(rows(d, 'PRAGMA foreign_key_check')).toEqual([])
        }
    })

    it('refuses when a column it would set aside is itself referenced by another table', () => {
        // kids.pid with ON UPDATE CASCADE would be detached, but grand references kids.pid
        const g = (codeType: 'text' | 'integer') => S([
            {name: 'parents', fields: [textId, {...text('code'), type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}], extensions: [{name: 'rules'}]},
            {name: 'kids', fields: [textId, ref('pid', 'parents', {onDelete: 'CASCADE', onUpdate: 'CASCADE'}, {unique: true})], extensions: [{name: 'rules'}]},
            {name: 'grand', fields: [textId, {...ref('kpid', 'kids'), foreignKey: {table: 'kids', column: 'pid'}}], extensions: [{name: 'rules'}]},
        ])
        expect(() => generateMigrations(clone(g('integer')), clone(g('text')))).toThrow(/kids\.pid \(ON UPDATE CASCADE\) is itself referenced by grand/)
    })

    it('a rebuild that no ON DELETE action points at is generated exactly as before (no re-key)', () => {
        const plain = (codeType: 'text' | 'integer') => S([
            {name: 'parents', fields: [textId, {...text('code'), type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}], extensions: [{name: 'rules'}]},
            {name: 'kids', fields: [textId, ref('pid', 'parents', {onUpdate: 'CASCADE'})], extensions: [{name: 'rules'}]},
        ])
        const sql = generateMigrations(clone(plain('integer')), clone(plain('text'))).migrations.map(m => m.sql).join('\n')
        expect(sql).not.toMatch(/CAST\(id AS BLOB\)|unhex/)
    })
})

it('a BLOB key referenced with ON DELETE CASCADE keeps its children (a BLOB is re-keyed as TEXT)', () => {
    const c = (codeType: 'text' | 'integer') => S([
        {name: 'files', fields: [{name: 'id', type: 'blob', sqlType: 'blob', primary: true, notNull: true}, {...text('code'), type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}], extensions: [{name: 'rules'}]},
        {name: 'parts', fields: [textId, {name: 'fid', type: 'blob', sqlType: 'blob', foreignKey: {table: 'files', column: 'id', onDelete: 'CASCADE'}}], extensions: [{name: 'rules'}]},
    ])
    const d = new DatabaseSync(':memory:')
    apply(d, c('text'))
    d.exec(`INSERT INTO files (id, code) VALUES (x'0102', '1'), (x'0304', '2'); INSERT INTO parts (id, fid) VALUES ('a', x'0102'), ('b', x'0304')`)
    apply(d, c('integer'), c('text'))
    expect(rows(d, `SELECT id, hex(fid) AS fid FROM parts ORDER BY id`)).toEqual([{id: 'a', fid: '0102'}, {id: 'b', fid: '0304'}])
    expect(rows(d, `SELECT hex(id) AS id, typeof(id) AS t FROM files ORDER BY id`)).toEqual([{id: '0102', t: 'blob'}, {id: '0304', t: 'blob'}])
})

it('a referencing column named like the set-aside copy\'s own columns (r, rid, v0) keeps its values with an integer key', () => {
    const intId = {name: 'id', type: 'integer', sqlType: 'integer', primary: true}
    const c = (codeType: 'text' | 'integer') => S([
        {name: 'parents', fields: [intId, {...text('code'), type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}], extensions: [{name: 'rules'}]},
        {name: 'kids', fields: [textId, ...['r', 'rid', 'v0'].map(n => ({name: n, type: 'relation', sqlType: 'integer', foreignKey: {table: 'parents', column: 'id', onDelete: 'CASCADE', onUpdate: 'CASCADE'}}))], extensions: [{name: 'rules'}]},
    ])
    const d = new DatabaseSync(':memory:')
    apply(d, c('text'))
    d.exec(`INSERT INTO parents (id, code) VALUES (1, '1'), (2, '2'), (3, '3'); INSERT INTO kids (id, r, rid, v0) VALUES ('a', 3, 2, 1), ('b', 3, 3, 3), ('c', 1, 1, 2)`)
    apply(d, c('integer'), c('text'))
    expect(rows(d, `SELECT id, r, rid, v0 FROM kids ORDER BY id`)).toEqual([{id: 'a', r: 3, rid: 2, v0: 1}, {id: 'b', r: 3, rid: 3, v0: 3}, {id: 'c', r: 1, rid: 1, v0: 2}])
})

it('a referencing table with a column named rowid keeps its references (the row id is read under another name)', () => {
    const c = (codeType: 'text' | 'integer') => S([
        {name: 'parents', fields: [textId, {...text('code'), type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}], extensions: [{name: 'rules'}]},
        {name: 'kids', fields: [textId, text('rowid'), ref('pid', 'parents', {onDelete: 'CASCADE', onUpdate: 'CASCADE'})], extensions: [{name: 'rules'}]},
    ])
    const d = new DatabaseSync(':memory:')
    apply(d, c('text'))
    d.exec(`INSERT INTO parents (id, code) VALUES ('p1', '1'), ('p2', '2'), ('p3', '3');
            INSERT INTO kids (id, rowid, pid) VALUES ('a', 'same', 'p1'), ('b', 'same', 'p2'), ('c', NULL, 'p3')`)
    apply(d, c('integer'), c('text'))
    expect(rows(d, `SELECT id, "rowid" AS r, pid FROM kids ORDER BY id`)).toEqual([{id: 'a', r: 'same', pid: 'p1'}, {id: 'b', r: 'same', pid: 'p2'}, {id: 'c', r: null, pid: 'p3'}])
})

describe('the safety net before the drop: a reference that still matches a key stops the migration, nothing is deleted', () => {
    const c = (keyType: string, codeType: 'text' | 'integer') => S([
        {name: 'p', fields: [{name: 'id', type: keyType === 'blob' ? 'blob' : 'text', sqlType: keyType, primary: true, notNull: true}, {...text('code'), type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}], extensions: [{name: 'rules'}]},
        {name: 'kid', fields: [textId, {name: 'pid', type: keyType === 'blob' ? 'blob' : 'relation', sqlType: keyType, foreignKey: {table: 'p', column: 'id', onDelete: 'CASCADE', onUpdate: 'CASCADE'}}], extensions: [{name: 'rules'}]},
    ])
    for (const [label, keyType, parents, kids] of [
        ['BLOB values in a TEXT key', 'text', `(x'01', '1'), (x'FF01', '2')`, `('a', x'01'), ('b', x'FF01')`],
        ['a TEXT key starting with byte 0xFF', 'text', `('A', '1'), (CAST(x'FF41' AS TEXT), '2')`, `('a', 'A'), ('b', CAST(x'FF41' AS TEXT))`],
        ['REAL values in a BLOB key', 'blob', `(x'01', '1'), (-1.5, '2'), (-2.5, '3')`, `('a', x'01'), ('b', -1.5), ('c', -2.5)`],
    ] as const) it(label, () => {
        const d = new DatabaseSync(':memory:')
        apply(d, c(keyType, 'text'))
        d.exec(`INSERT INTO p (id, code) VALUES ${parents}; INSERT INTO kid (id, pid) VALUES ${kids}`)
        const before = rows(d, `SELECT id, typeof(pid) || ':' || hex(pid) AS pid FROM kid ORDER BY id`)
        try { apply(d, c(keyType, 'integer'), c(keyType, 'text')) } catch (e: any) { expect(String(e.message)).toMatch(/re-key: kid\.pid still matches a key of p - the migration stopped before deleting anything/) }
        expect(rows(d, `SELECT id, typeof(pid) || ':' || hex(pid) AS pid FROM kid ORDER BY id`)).toEqual(before)
    })
})
