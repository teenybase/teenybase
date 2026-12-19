import {describe, expect, it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {DatabaseSettings, generateMigrations} from '../src'

// Two ways a migration silently lost or reused data (both in 0.1.5 and earlier), run on a real SQLite inside a
// transaction with foreign keys on, as D1 applies it:
// - dropping a table and, in the same deploy, the field that referenced it: the drop ran first, so ON DELETE CASCADE
//   deleted the referencing rows (SET NULL emptied them; with no action the migration failed);
// - a table rebuild restarted the AUTOINCREMENT counter at the largest id left, so a deleted row's id came back.

const S = (tables: any[]) => ({appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890', tables} as unknown as DatabaseSettings)
const id = {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true}
const T = (name: string, fields: any[]) => ({name, fields: [id, ...fields], extensions: [{name: 'rules'}]})
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o))
const apply = (d: DatabaseSync, next: DatabaseSettings, last?: DatabaseSettings) => {
    const {migrations} = generateMigrations(clone(next), last ? clone(last) : undefined)
    d.exec('BEGIN')
    try { for (const m of migrations) d.exec(m.sql); d.exec('COMMIT') } catch (e) { d.exec('ROLLBACK'); throw e }
}
const rows = (d: DatabaseSync, sql: string) => d.prepare(sql).all().map(r => ({...r}))

describe('dropping a table and the field that referenced it in one deploy', () => {
    for (const onDelete of [undefined, 'CASCADE', 'SET NULL']) it(`keeps the referencing rows (${onDelete ?? 'no action'})`, () => {
        const d = new DatabaseSync(':memory:')
        const fk = {name: 'project', type: 'relation', sqlType: 'text', foreignKey: {table: 'projects', column: 'id', ...(onDelete ? {onDelete} : {})}}
        const before = S([T('projects', []), T('tasks', [fk, {name: 'title', type: 'text', sqlType: 'text'}])])
        apply(d, before)
        d.exec(`INSERT INTO projects (id) VALUES ('p1'); INSERT INTO tasks (id, project, title) VALUES ('t1', 'p1', 'keep me')`)
        apply(d, S([T('tasks', [{name: 'title', type: 'text', sqlType: 'text'}])]), before)
        expect(rows(d, `SELECT id, title FROM tasks`)).toEqual([{id: 't1', title: 'keep me'}])
        expect(rows(d, `SELECT name FROM sqlite_master WHERE name = 'projects'`)).toEqual([])
    })
})

it('dropping a table, removing the field to it, and renaming a table the same table references, in one deploy', () => {
    const d = new DatabaseSync(':memory:')
    const P = (name: string, lastName?: string) => ({...T(name, []), ...(lastName ? {lastName, r2Base: lastName} : {})})
    const C = (pTable: string, withD: boolean) => T('c', [
        {name: 'p', type: 'relation', sqlType: 'text', foreignKey: {table: pTable, column: 'id'}},
        ...(withD ? [{name: 'dd', type: 'relation', sqlType: 'text', foreignKey: {table: 'd', column: 'id'}}] : []),
    ])
    const last = S([P('p'), T('d', []), C('p', true)])
    apply(d, last)
    d.exec(`INSERT INTO p (id) VALUES ('p1'); INSERT INTO c (id, p, dd) VALUES ('c1', 'p1', NULL)`)
    apply(d, S([P('p2', 'p'), C('p2', false)]), last)
    expect(rows(d, `SELECT id, p FROM c`)).toEqual([{id: 'c1', p: 'p1'}])
})

describe('a table rebuild', () => {
    const t = (v: any) => S([{name: 'c', fields: [{name: 'id', type: 'integer', sqlType: 'integer', primary: true, autoIncrement: true}, v], extensions: [{name: 'rules'}]}])
    const text = {name: 'v', type: 'text', sqlType: 'text'}, int = {name: 'v', type: 'integer', sqlType: 'integer'}
    it('keeps the AUTOINCREMENT counter, so a deleted id is not handed out again', () => {
        const d = new DatabaseSync(':memory:')
        apply(d, t(text))
        d.exec(`INSERT INTO c (v) VALUES ('1'), ('2'), ('3'); DELETE FROM c WHERE id = 3`)
        apply(d, t(int), t(text))
        d.exec(`INSERT INTO c (v) VALUES (9)`)
        expect(rows(d, `SELECT id FROM c WHERE v = 9`)).toEqual([{id: 4}])
    })
    it('keeps the counter of a table that is empty when rebuilt', () => {
        const d = new DatabaseSync(':memory:')
        apply(d, t(text))
        d.exec(`INSERT INTO c (v) VALUES ('1'), ('2'); DELETE FROM c`)
        apply(d, t(int), t(text))
        d.exec(`INSERT INTO c (v) VALUES (9)`)
        expect(rows(d, `SELECT id FROM c`)).toEqual([{id: 3}])
    })
})

it('renaming a table in a change that also rebuilds it drops the old full-text index', () => {
    const d = new DatabaseSync(':memory:')
    const t = (name: string, codeType: 'text' | 'integer', lastName?: string) => S([{...T(name, [{name: 'title', type: 'text', sqlType: 'text'}, {name: 'code', type: codeType === 'text' ? 'text' : 'integer', sqlType: codeType}]),
        fullTextSearch: {fields: ['title']}, ...(lastName ? {lastName, r2Base: lastName} : {})}])
    apply(d, t('notes', 'text'))
    d.exec(`INSERT INTO notes (id, title, code) VALUES ('n1', 'hello world', '1')`)
    apply(d, t('memos', 'integer', 'notes'), t('notes', 'text'))
    expect(rows(d, `SELECT name FROM sqlite_master WHERE name LIKE 'fts5_notes_idx%'`)).toEqual([])
    expect(rows(d, `SELECT rowid FROM fts5_memos_idx WHERE fts5_memos_idx MATCH 'hello'`).length).toEqual(1)
    // a new table with the old name and full-text search can be created again
    apply(d, S([...(t('memos', 'integer') as any).tables, ...(t('notes', 'text') as any).tables]), t('memos', 'integer'))
})

it('making a column notNull with a default fills the rows where it is NULL with the default', () => {
    const d = new DatabaseSync(':memory:')
    const t = (required: boolean) => S([T('items', [{name: 'status', type: 'text', sqlType: 'text', ...(required ? {notNull: true, default: "'open'"} : {})}, {name: 'n', type: 'text', sqlType: 'text'}])])
    apply(d, t(false))
    d.exec(`INSERT INTO items (id, status, n) VALUES ('i1', NULL, 'a'), ('i2', 'done', 'b')`)
    apply(d, t(true), t(false))
    expect(rows(d, `SELECT id, status FROM items ORDER BY id`)).toEqual([{id: 'i1', status: 'open'}, {id: 'i2', status: 'done'}])
    // a notNull column without a default still fails on such rows, loudly, as before
    const d2 = new DatabaseSync(':memory:')
    const u = (required: boolean) => S([T('items', [{name: 'status', type: 'text', sqlType: 'text', ...(required ? {notNull: true} : {})}])])
    apply(d2, u(false))
    d2.exec(`INSERT INTO items (id, status) VALUES ('i1', NULL)`)
    expect(() => apply(d2, u(true), u(false))).toThrow(/NOT NULL constraint failed/)
})

describe('table changes run in reference order, whatever order the config lists the tables in', () => {
    const txt = (name: string, extra: any = {}) => ({name, type: 'text', sqlType: 'text', ...extra})
    const int = (name: string) => ({name, type: 'integer', sqlType: 'integer'})
    const rel = (name: string, table: string, column = 'id') => ({name, type: 'relation', sqlType: 'text', foreignKey: {table, column}})
    it('a referencing table rebuilt while the table it references is renamed', () => {
        for (const rev of [false, true]) {
            const a = [T('c', [rel('p', 'projects'), txt('n')]), T('projects', [])]
            const b = [T('c', [rel('p', 'projs'), int('n')]), {...T('projs', []), lastName: 'projects', r2Base: 'projects'}]
            const s0 = S(rev ? [...a].reverse() : a), s1 = S(rev ? [...b].reverse() : b)
            const d = new DatabaseSync(':memory:')
            apply(d, s0)
            d.exec(`INSERT INTO projects (id) VALUES ('p1'); INSERT INTO c (id, p, n) VALUES ('c1', 'p1', '3')`)
            apply(d, s1, s0)
            expect(rows(d, `SELECT id, p, n FROM c`)).toEqual([{id: 'c1', p: 'p1', n: 3}])
        }
    })
    it('a referencing table moved to a column renamed in the same deploy', () => {
        const pairs = [[[T('c', [rel('pk', 'p', 'code')]), T('p', [txt('code', {unique: true})])], [T('c', [rel('pk', 'p', 'slug')]), T('p', [txt('slug', {lastName: 'code', unique: true})])]]]
        for (const rev of [false, true]) for (const [a, b] of pairs) {
            const s0 = S(rev ? [...a].reverse() : a), s1 = S(rev ? [...b].reverse() : b)
            const d = new DatabaseSync(':memory:')
            apply(d, s0)
            d.exec(`INSERT INTO p (id, code) VALUES ('p1', 'A'); INSERT INTO c (id, pk) VALUES ('c1', 'A')`)
            apply(d, s1, s0)
            expect(rows(d, `SELECT id, pk FROM c`)).toEqual([{id: 'c1', pk: 'A'}])
        }
    })
    it('a referenced column dropped while the reference to it is removed', () => {
        for (const rev of [false, true]) {
            const a = [T('p', [txt('code', {unique: true}), txt('n')]), T('c', [rel('pk', 'p', 'code')])], b = [T('p', [txt('n')]), T('c', [txt('pk')])]
            const s0 = S(rev ? [...a].reverse() : a), s1 = S(rev ? [...b].reverse() : b)
            const d = new DatabaseSync(':memory:')
            apply(d, s0)
            d.exec(`INSERT INTO p (id, code, n) VALUES ('p1', 'A', 'x'); INSERT INTO c (id, pk) VALUES ('c1', 'A')`)
            apply(d, s1, s0)
            expect(rows(d, `SELECT id, pk FROM c`)).toEqual([{id: 'c1', pk: 'A'}])
        }
    })
    it('dropping a table and the table that references it together', () => {
        for (const rev of [false, true]) {
            const a = [T('p', []), T('c', [rel('pid', 'p')]), T('keep', [])]
            const s0 = S(rev ? [...a].reverse() : a)
            const d = new DatabaseSync(':memory:')
            apply(d, s0)
            d.exec(`INSERT INTO p (id) VALUES ('p1'); INSERT INTO c (id, pid) VALUES ('c1', 'p1')`)
            apply(d, S([T('keep', [])]), s0)
            expect(rows(d, `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('p', 'c')`)).toEqual([])
        }
    })
})
