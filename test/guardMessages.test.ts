import {describe, expect, it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {DatabaseSettings, generateMigrations} from '../src'
import {guardMessages} from '../src/sql/schema/alterTable'

// `deploy --remote` names the safety check that stopped a migration: the worker answers a bare 400, so the CLI reads
// the check messages out of the migration SQL with guardMessages (cli-utils.ts). It must find every guard the
// generator writes, under the exact text SQLite reports when the check fails.

const S = (tables: any[]) => ({appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890', tables} as unknown as DatabaseSettings)
const textId = {name: 'id', type: 'text', sqlType: 'text', primary: true, usage: 'record_uid', notNull: true}
const sql = (next: DatabaseSettings, last?: DatabaseSettings) =>
    generateMigrations(JSON.parse(JSON.stringify(next)), last && JSON.parse(JSON.stringify(last))).migrations.map(m => m.sql).join('\n')

describe('guardMessages', () => {
    const asText = S([{name: 'notes', fields: [textId, {name: 'meta', type: 'text', sqlType: 'text'}], extensions: [{name: 'rules'}]}])
    const asJson = S([{name: 'notes', fields: [textId, {name: 'meta', type: 'json', sqlType: 'json'}], extensions: [{name: 'rules'}]}])

    it('finds the JSON check of a column becoming json, with the text SQLite fails with', () => {
        const migration = sql(asJson, asText)
        const messages = guardMessages(migration)
        expect(messages).toHaveLength(1)
        const d = new DatabaseSync(':memory:')
        d.exec(sql(asText))
        d.exec(`INSERT INTO notes (id, meta) VALUES ('n1', 'not json')`)
        expect(() => d.exec(migration)).toThrow(`CHECK constraint failed: ${messages[0]}`)
    })

    it('finds the re-key check of a rebuilt table that others reference with ON DELETE CASCADE', () => {
        const config = (codeType: 'text' | 'integer') => S([
            {name: 'parents', fields: [textId, {name: 'code', type: codeType, sqlType: codeType}], extensions: [{name: 'rules'}]},
            {name: 'kids', fields: [textId, {name: 'pid', type: 'relation', sqlType: 'text', notNull: true,
                foreignKey: {table: 'parents', column: 'id', onDelete: 'CASCADE'}}], extensions: [{name: 'rules'}]},
        ])
        const messages = guardMessages(sql(config('integer'), config('text')))
        expect(messages.some(m => m.startsWith('re-key: '))).toBe(true)
    })

    it('finds nothing in a migration without guards', () => {
        expect(guardMessages(sql(asText))).toEqual([])
    })
})
