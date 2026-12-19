import {describe, expect, it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {DatabaseSettings, generateMigrations} from '../src'

// Full-text search and dropped columns in a change that rebuilds the table (found by the 2026-12-18 migration bug hunt,
// all in 0.1.6 and earlier). Runs the generated SQL on a real SQLite inside a transaction, as D1 applies it.

const S = (tables: any[]) => ({appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890', tables} as unknown as DatabaseSettings)
const T = (name: string, fields: any[], extra: any = {}) => ({name, fields: [{name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true}, ...fields], extensions: [{name: 'rules'}], ...extra})
const txt = (name: string, extra: any = {}) => ({name, type: 'text', sqlType: 'text', ...extra})
const int = (name: string, extra: any = {}) => ({name, type: 'integer', sqlType: 'integer', ...extra})
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o))
const apply = (d: DatabaseSync, next: DatabaseSettings, last?: DatabaseSettings) => {
    const {migrations} = generateMigrations(clone(next), last ? clone(last) : undefined)
    d.exec('BEGIN')
    try { for (const m of migrations) d.exec(m.sql); d.exec('COMMIT') } catch (e) { d.exec('ROLLBACK'); throw e }
}
const rows = (d: DatabaseSync, sql: string) => d.prepare(sql).all().map(r => ({...r}))
const names = (d: DatabaseSync) => rows(d, `SELECT name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'`).map(r => r.name)
const search = (d: DatabaseSync, fts: string, q: string) => rows(d, `SELECT rowid FROM ${fts} WHERE ${fts} MATCH '${q}'`).length

describe('full-text search in a change that rebuilds the table', () => {
    it('drops a column that was in the index', () => {
        const d = new DatabaseSync(':memory:')
        const s0 = S([T('n', [txt('body'), txt('tag'), txt('k')], {fullTextSearch: {fields: ['body', 'tag']}})]); apply(d, s0)
        d.exec(`INSERT INTO n (id, body, tag, k) VALUES ('a', 'hello', 'x', '1')`)
        apply(d, S([T('n', [txt('body'), int('k')], {fullTextSearch: {fields: ['body']}})]), s0)
        expect(rows(d, `SELECT id, body, k FROM n`)).toEqual([{id: 'a', body: 'hello', k: 1}])
        expect(search(d, 'fts5_n_idx', 'hello')).toEqual(1)
    })
    it('removing full-text search drops its index, so it can be added back later', () => {
        const d = new DatabaseSync(':memory:')
        const fts = {fullTextSearch: {fields: ['body']}}
        const s0 = S([T('n', [txt('body'), txt('k')], fts)]); apply(d, s0)
        const s1 = S([T('n', [txt('body'), int('k')])]); apply(d, s1, s0)
        expect(names(d)).not.toContain('fts5_n_idx')
        apply(d, S([T('n', [txt('body'), int('k')], fts)]), s1)
        expect(names(d)).toContain('fts5_n_idx')
    })
    it('renaming an indexed column (also with an added column whose CHECK names it)', () => {
        const d = new DatabaseSync(':memory:')
        const s0 = S([T('n', [txt('body'), txt('k')], {fullTextSearch: {fields: ['body']}})]); apply(d, s0)
        d.exec(`INSERT INTO n (id, body, k) VALUES ('a', 'hello', '1')`)
        const s1 = S([T('n', [txt('text', {lastName: 'body'}), int('k'), txt('extra', {check: {q: 'extra IS NULL OR text IS NOT NULL'}})], {fullTextSearch: {fields: ['text']}})])
        apply(d, s1, s0)
        expect(rows(d, `SELECT id, text, k, extra FROM n`)).toEqual([{id: 'a', text: 'hello', k: 1, extra: null}])
        expect(search(d, 'fts5_n_idx', 'hello')).toEqual(1)
    })
})

it('renaming a table and dropping a unique column in one change keeps the rename', () => {
    const d = new DatabaseSync(':memory:')
    const s0 = S([T('a', [txt('u', {unique: true}), txt('v')])]); apply(d, s0)
    d.exec(`INSERT INTO a (id, u, v) VALUES ('x', 'u1', 'kept')`)
    apply(d, S([T('b', [txt('v')], {lastName: 'a', r2Base: 'a'})]), s0)
    expect(rows(d, `SELECT id, v FROM b`)).toEqual([{id: 'x', v: 'kept'}])
    expect(names(d)).not.toContain('a')
})

it('dropping column b and renaming a to b in one change', () => {
    const d = new DatabaseSync(':memory:')
    const s0 = S([T('t', [txt('a'), txt('b')])]); apply(d, s0)
    d.exec(`INSERT INTO t (id, a, b) VALUES ('x', 'from a', 'old b')`)
    apply(d, S([T('t', [txt('b', {lastName: 'a'})])]), s0)
    expect(rows(d, `SELECT id, b FROM t`)).toEqual([{id: 'x', b: 'from a'}])
})

it('swapping two column names keeps both values', () => {
    const d = new DatabaseSync(':memory:')
    const s0 = S([T('t', [txt('a'), txt('b')])]); apply(d, s0)
    d.exec(`INSERT INTO t (id, a, b) VALUES ('x', 'A', 'B')`)
    apply(d, S([T('t', [txt('b', {lastName: 'a'}), txt('a', {lastName: 'b'})])]), s0)
    expect(rows(d, `SELECT id, a, b FROM t`)).toEqual([{id: 'x', a: 'B', b: 'A'}])
})

describe('a likely rename without lastName is pointed out', () => {
    const logs = (next: DatabaseSettings, last: DatabaseSettings) => {
        const r = generateMigrations(clone(next), clone(last)) as any
        return [...r.migrations.flatMap((m: any) => m.logs ?? []), ...(r.extraLogs ?? [])].join('\n')
    }
    it('a column dropped while one of the same type is added', () => {
        expect(logs(S([T('items', [txt('name')])]), S([T('items', [txt('title')])]))).toMatch(/items\.title is dropped with its data, and items\.name is added with the same type\. If name is title renamed, set lastName: 'title' on it/)
        // a real rename gives no such hint
        expect(logs(S([T('items', [txt('name', {lastName: 'title'})])]), S([T('items', [txt('title')])]))).not.toMatch(/dropped with its data/)
    })
    it('a table dropped while one with the same fields is created', () => {
        expect(logs(S([T('posts', [txt('title')])]), S([T('notes', [txt('title')])]))).toMatch(/Table notes is dropped with its rows, and posts is created with the same fields/)
    })
})

it('a dropped column that a trigger still uses is refused (a rebuild would leave a trigger that breaks every update)', () => {
    const trig = {name: 'touch', event: 'UPDATE', seq: 'AFTER', body: {q: 'UPDATE items SET note = new.code WHERE id = new.id AND note IS NULL'}}
    const a = S([T('items', [txt('code', {unique: true}), txt('note')], {triggers: [trig]})])
    const b = S([T('items', [txt('note')], {triggers: [trig]})])
    expect(() => generateMigrations(clone(b), clone(a))).toThrow(/Field items:code - Field cannot be dropped - trigger touch still uses it/)
    // removing the trigger in the same change works
    const d = new DatabaseSync(':memory:')
    apply(d, a)
    d.exec(`INSERT INTO items (id, code, note) VALUES ('i1', 'c', NULL)`)
    apply(d, S([T('items', [txt('note')])]), a)
    d.exec(`UPDATE items SET note = 'x' WHERE id = 'i1'`)
    expect(rows(d, `SELECT id, note FROM items`)).toEqual([{id: 'i1', note: 'x'}])
})
