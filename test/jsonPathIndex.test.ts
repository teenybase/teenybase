import {describe, expect, it} from 'vitest'
import {DatabaseSync} from 'node:sqlite'
import {DatabaseSettings, generateMigrations, literalToQuery} from '../src'
import {queryToSqlQuery} from '../src/sql/parse/parse'
import {createJsepContext, emptyGlobals} from '../src/sql/parse/jsep'
import {sqlQueryToD1Query} from '../src/sql/build/d1'

// Bug log B11: a where on `col ->> '$.path'` can use an index on the same expression. The path is written into the SQL
// as a literal; a bound parameter would never match the index. Checked with SQLite's own query planner.

const config = {
    appUrl: 'https://localhost', jwtSecret: 'test-secret-1234567890',
    tables: [{
        name: 'items',
        fields: [
            {name: 'id', sqlType: 'integer', type: 'integer', primary: true, autoIncrement: true},
            {name: 'metadata', sqlType: 'json', type: 'json'},
        ],
        indexes: [{fields: ["metadata ->> '$.recipe.generator'"]}],
        extensions: [],
    }],
} as DatabaseSettings

function whereSql(where: string) {
    const jc = createJsepContext('items', config.tables as any, {request: {...emptyGlobals.request, method: 'GET', url: {...emptyGlobals.request.url, pathname: '/x'}}, auth: {...emptyGlobals.auth, role: 'user', sid: 'test'}}, ['items'], undefined, true, true)
    return sqlQueryToD1Query(literalToQuery(queryToSqlQuery(where, jc)))
}

describe('JSON path expression indexes', () => {
    it('the index from indexes.fields is created, and a where on the same path uses it', () => {
        const db = new DatabaseSync(':memory:')
        for (const m of generateMigrations(JSON.parse(JSON.stringify(config)), undefined).migrations) db.exec(m.sql)
        const ins = db.prepare('INSERT INTO items (metadata) VALUES (?)')
        for (let i = 0; i < 300; i++) ins.run(JSON.stringify({recipe: {generator: 'g' + i}}))
        db.exec('ANALYZE')

        const {q, v} = whereSql("metadata ->> '$.recipe.generator' == 'g7'")
        const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT id FROM items WHERE ${q}`).all(...v as any[]).map((r: any) => r.detail).join(' | ')
        expect(plan).toMatch(/USING (COVERING )?INDEX idx_items_/)
        expect(db.prepare(`SELECT id FROM items WHERE ${q}`).all(...v as any[])).toEqual([{id: 8}])
    })
})
