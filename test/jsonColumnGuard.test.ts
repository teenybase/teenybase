import {describe, expect, it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {DatabaseSettings, generateMigrations} from '../src'

// Bug log B10: changing a column to `type: 'json'` copied invalid JSON into it, after which every json_contains on the
// column failed. The migration now checks first and stops, naming the column. Runs the generated SQL against a real
// SQLite, inside a transaction as D1 applies a migration.

const notes = (dataField: Record<string, any>) => ({
    appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890',
    tables: [{name: 'notes', fields: [
        {name: 'id', sqlType: 'integer', type: 'integer', primary: true, autoIncrement: true},
        {name: 'data', ...dataField},
    ], extensions: []}],
} as DatabaseSettings)
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o))
const asText = notes({type: 'text', sqlType: 'text'})
const asJson = notes({type: 'json', sqlType: 'json'})

function db(rows: (string | null)[]) {
    const d = new DatabaseSync(':memory:')
    for (const m of generateMigrations(clone(asText), undefined).migrations) d.exec(m.sql)
    const ins = d.prepare('INSERT INTO notes (data) VALUES (?)')
    for (const r of rows) ins.run(r)
    return d
}
function migrate(d: DatabaseSync, next: DatabaseSettings, last: DatabaseSettings) {
    const {migrations} = generateMigrations(clone(next), clone(last))
    d.exec('BEGIN')
    try {
        for (const m of migrations) d.exec(m.sql)
        d.exec('COMMIT')
    } catch (e) {
        d.exec('ROLLBACK')
        throw e
    }
    return migrations
}
const tables = (d: DatabaseSync) => d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r: any) => r.name)

describe('changing a column to json', () => {
    it('stops on invalid JSON (empty strings too), names the column, and changes nothing', () => {
        for (const bad of ['not json', '']) {
            const d = db(['{"a": 1}', bad, null])
            expect(() => migrate(d, asJson, asText)).toThrow(/CHECK constraint failed: notes\.data has values that are not valid JSON/)
            expect(tables(d)).toEqual(['notes'])
            expect(d.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get('notes')).toMatchObject({sql: expect.stringContaining('data TEXT')})
            expect(d.prepare('SELECT count(*) AS n FROM notes').get()).toEqual({n: 3})
        }
    })

    it('goes through when every value is JSON or NULL, and leaves no check table behind', () => {
        const d = db(['{"a": 1}', '[1, 2]', '"s"', null])
        migrate(d, asJson, asText)
        expect(tables(d)).toEqual(['notes'])
        expect(d.prepare("SELECT count(*) AS n FROM notes, json_each(notes.data) WHERE notes.data IS NOT NULL").get()).toEqual({n: 4})
    })

    it('also checks when only `type` changes and the SQL type stays text', () => {
        const d = db(['oops'])
        expect(() => migrate(d, notes({type: 'json', sqlType: 'text'}), asText)).toThrow(/notes\.data has values that are not valid JSON/)
    })

    it('no check when the column was already json', () => {
        const migrations = generateMigrations(clone(notes({type: 'json', sqlType: 'json', notNull: true})), clone(asJson)).migrations
        expect(migrations.map(m => m.sql).join('\n')).not.toContain('_teeny_json_check')
    })
})
