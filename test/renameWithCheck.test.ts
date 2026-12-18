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
