import {describe, expect, it} from 'vitest'
import {quotedKeywordsOnText} from '../src/sql/parse/quotedKeywords'
import {jsonGuardMessages, jsonValidGuard} from '../src/sql/schema/alterTable'
import {createFieldQuery} from '../src/sql/schema/tableQueries'
import {createJsepContext, emptyGlobals} from '../src/sql/parse/jsep'
import {queryToSqlQuery} from '../src/sql/parse/parse'
import {literalToQuery, logSQLQuery} from '../src/sql/build/query'

const settings = (listRule: string) => ({tables: [{
    name: 'posts',
    fields: [{name: 'id', type: 'text', sqlType: 'text'}, {name: 'flag', type: 'bool', sqlType: 'boolean'}, {name: 'state', type: 'text', sqlType: 'text'}, {name: 'data', type: 'json', sqlType: 'json'}],
    extensions: [{name: 'rules', listRule, viewRule: null, createRule: null, updateRule: null, deleteRule: null}],
}]}) as any

const at = (rule: string) => [{at: 'posts.listRule', expression: rule}]
describe('quotedKeywordsOnText', () => {
    it.each(["state != 'true'", "'null' == state", "auth.uid == id & !(posts.state == \"false\")", "new.state != 'null'", "lower(state) == 'x' | state !~ 'true'"])('reports %s', rule =>
        expect(quotedKeywordsOnText(settings(rule))).toEqual(at(rule)))
    it.each(["flag != 'true'", 'state == true', "state == '1'", "state == 'published'", "data ->> '$.hidden' != 'true'", "data ->> 'true' == 'x'", 'true', '', "auth.state == 'true'", '((('])('says nothing about %s', rule =>
        expect(quotedKeywordsOnText(settings(rule))).toEqual([]))
    it('reports the filters of action steps', () => {
        const steps = [{type: 'SELECT', table: 'posts', where: "state != 'true'"}, {type: 'SELECT', table: 'posts', where: "flag != 'true'"}]
        expect(quotedKeywordsOnText({...settings('true'), actions: [{name: 'a', steps}, {name: 'b', sql: 'x'}]} as any)).toEqual([{at: 'action a', expression: "state != 'true'"}])
    })
    it('gets through odd configs', () => {
        expect(quotedKeywordsOnText({tables: [null, {name: 'a'}, {name: 'b', extensions: [null, {name: 'rules', listRule: "x != 'true'"}]}], actions: [null, {name: 'c', steps: [null]}].filter(Boolean)} as any)).toEqual([])
    })
})

it('a quoted constant as the default of a bool, number or date column is the constant; of a text column, the text', () => {
    const sql = (sqlType: string, l: string) => createFieldQuery({name: 'c', type: 'text', sqlType, default: {l}} as any)
    expect(sql('boolean', 'false')).toMatch(/DEFAULT 0/)
    expect(sql('integer', '1')).toMatch(/DEFAULT 1/)
    expect(sql('timestamp', 'null')).toMatch(/DEFAULT NULL/)
    expect(sql('text', 'false')).toMatch(/DEFAULT ["']false["']/)
    expect(createFieldQuery({name: 'c', type: 'text', sqlType: 'text', default: 'NULL'} as any)).toMatch(/DEFAULT NULL/) // raw SQL
})

it('jsonGuardMessages finds the reason in a migration', () => {
    const sql = ['SELECT 1;', jsonValidGuard('[posts]', '[data]')[0], jsonValidGuard('[users]', '[meta]')[0]].join('\n')
    expect(jsonGuardMessages(sql)).toEqual([expect.stringContaining('[posts].[data] has values that are not valid JSON'), expect.stringContaining('[users].[meta]')])
    expect(jsonGuardMessages('CREATE TABLE a (b TEXT);')).toEqual([])
})

describe('a quoted constant next to a column that is not text compiles to the constant', () => {
    const types = ['boolean', 'integer', 'numeric', 'real', 'timestamp', 'date', 'blob']
    const fields = [...types.map(t => ({name: 'c_' + t, type: 'number', sqlType: t})), {name: 'txt', type: 'text', sqlType: 'text'}, {name: 'vc', type: 'text', sqlType: 'varchar(20)'}]
    const context = createJsepContext('posts', [{name: 'posts', fields, extensions: []}] as any, emptyGlobals as any, ['posts'])
    const sql = (q: string) => logSQLQuery(literalToQuery(queryToSqlQuery(q, context)))
    const words = ['true', 'false', 'null', '0', '1'], ops = ['==', '!=', '=', '<', '<=', '>', '>=', '~', '!~']
    it.each(types)('%s', t => {
        for (const w of words) for (const op of ops) {
            if (w === 'null' && op !== '==' && op !== '!=') continue // as up to 0.1.2, only the unquoted null is simplified there
            const plain = sql(`c_${t} ${op} ${w}`)
            expect([sql(`c_${t} ${op} '${w}'`), sql(`posts.c_${t} ${op} "${w}"`)]).toEqual([plain, plain])
            expect(sql(`'${w}' ${op} c_${t}`)).toEqual(sql(`${w} ${op} c_${t}`))
        }
    })
    it.each(['txt', 'vc'])('but stays text next to %s', c => {
        for (const w of words) for (const op of ['==', '!=', '<']) expect(sql(`${c} ${op} '${w}'`)).toContain(`"${w}"`)
    })
})
