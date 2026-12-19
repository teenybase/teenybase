import {describe, expect, it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {DatabaseSettings, generateMigrations} from '../src'

// B16: a generated migration added columns before renaming others, so an added column whose CHECK names a column
// renamed in the same change failed with "no such column" (found renaming threepipe_assets.set_name to source and
// adding key with a CHECK on source). Such a column now goes through the table rebuild, which runs after the renames.
// Runs the generated SQL against a real SQLite inside a transaction, as D1 applies it.

const settings = (next: boolean) => ({
    appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890',
    tables: [{name: 'assets', fields: [
        {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true},
        next ? {name: 'source', lastName: 'set_name', type: 'text', sqlType: 'text'} : {name: 'set_name', type: 'text', sqlType: 'text'},
        ...(next ? [{name: 'key', type: 'text', sqlType: 'text', check: "key IS NULL OR source IS NOT NULL"}] : []),
        {name: 'title', type: 'text', sqlType: 'text'},
    ], extensions: [{name: 'rules'}]}],
} as unknown as DatabaseSettings)
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o))
const apply = (d: DatabaseSync, next: DatabaseSettings, last?: DatabaseSettings) => {
    const {migrations} = generateMigrations(clone(next), last ? clone(last) : undefined)
    d.exec('BEGIN')
    try { for (const m of migrations) d.exec(m.sql); d.exec('COMMIT') } catch (e) { d.exec('ROLLBACK'); throw e }
    return migrations.map(m => m.sql).join('\n')
}
const rows = (d: DatabaseSync, sql: string) => d.prepare(sql).all().map(r => ({...r}))

describe('renaming a column and adding one whose CHECK names it', () => {
    it('applies, keeps the rows, and the check holds', () => {
        const d = new DatabaseSync(':memory:')
        apply(d, settings(false))
        d.exec(`INSERT INTO assets (id, set_name, title) VALUES ('a1', 'kit', 'one'), ('a2', NULL, 'two')`)
        apply(d, settings(true), settings(false))
        expect(rows(d, `SELECT id, source, key, title FROM assets ORDER BY id`)).toEqual([
            {id: 'a1', source: 'kit', key: null, title: 'one'}, {id: 'a2', source: null, key: null, title: 'two'},
        ])
        expect(() => d.exec(`UPDATE assets SET key = 'k' WHERE id = 'a2'`)).toThrow(/CHECK constraint failed/)
        d.exec(`UPDATE assets SET key = 'k' WHERE id = 'a1'`)
    })

    it('a renamed name inside a quoted string in the CHECK is a value, so the column is still added in place', () => {
        const d = new DatabaseSync(':memory:')
        apply(d, settings(false))
        const next = settings(true) as any
        next.tables[0].fields[2].check = "key IS NULL OR key <> 'source'"
        const sql = apply(d, next, settings(false))
        expect(sql).toMatch(/ADD COLUMN key/)
        expect(sql).not.toMatch(/CREATE TABLE assets_rows_/)
    })

    it('still adds a column in place when its CHECK names no renamed column', () => {
        const d = new DatabaseSync(':memory:')
        apply(d, settings(false))
        const next = settings(true) as any
        next.tables[0].fields[2].check = "key IS NULL OR length(key) > 0"
        const sql = apply(d, next, settings(false))
        expect(sql).toMatch(/ADD COLUMN key/)
        expect(sql).not.toMatch(/CREATE TABLE assets_rows_/)
    })
})

describe('an added column whose CHECK names a column that does not exist yet', () => {
    const base = S1([{name: 'title', type: 'text', sqlType: 'text'}])
    function S1(fields: any[]) {
        return {appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890', tables: [{name: 'assets', fields: [
            {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true}, ...fields], extensions: [{name: 'rules'}]}]} as unknown as DatabaseSettings
    }
    it('another column added in the same change', () => {
        const d = new DatabaseSync(':memory:')
        apply(d, base)
        d.exec(`INSERT INTO assets (id, title) VALUES ('a1', 't')`)
        apply(d, S1([{name: 'title', type: 'text', sqlType: 'text'}, {name: 'kind', type: 'text', sqlType: 'text', check: 'kind IS NULL OR size IS NOT NULL'}, {name: 'size', type: 'integer', sqlType: 'integer'}]), base)
        expect(rows(d, `SELECT id, title, kind, size FROM assets`)).toEqual([{id: 'a1', title: 't', kind: null, size: null}])
    })
    it('a renamed column written in other capitals', () => {
        const d = new DatabaseSync(':memory:')
        apply(d, S1([{name: 'set_name', type: 'text', sqlType: 'text'}]))
        apply(d, S1([{name: 'source', lastName: 'set_name', type: 'text', sqlType: 'text'}, {name: 'key', type: 'text', sqlType: 'text', check: 'key IS NULL OR Source IS NOT NULL'}]), S1([{name: 'set_name', type: 'text', sqlType: 'text'}]))
        expect(rows(d, `SELECT name FROM pragma_table_info('assets') ORDER BY cid`).map(r => r.name)).toEqual(['id', 'source', 'key'])
    })
    it('a function with the name of a renamed column is not a column: the column is still added in place', () => {
        const d = new DatabaseSync(':memory:')
        const last = S1([{name: 'size', type: 'text', sqlType: 'text'}])
        apply(d, last)
        const {migrations} = generateMigrations(clone(S1([{name: 'length', lastName: 'size', type: 'text', sqlType: 'text'}, {name: 'code', type: 'text', sqlType: 'text', check: 'code IS NULL OR length(code) < 9'}])), clone(last))
        const sql = migrations.map(m => m.sql).join('\n')
        expect(sql).toMatch(/ADD COLUMN code/)
        expect(sql).not.toMatch(/_rows_/)
    })
})
