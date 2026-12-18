import {SELF, env} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/test1/setup'
import {applyMigrations} from '../data/apply-migrations'
import {generateMigrations} from '../../src'

// `teeny deploy` refuses a hidden field in fullTextSearch.fields (0.1.5), but a worker deployed another way, or not
// redeployed, still had such an index: a search over the whole table matched inside the hidden field, so its value
// could be guessed prefix by prefix. The worker now refuses that search for anyone who can't read the field.

let c: any
beforeAll(async () => {
    c = structuredClone(await setup())
    const rules = {name: 'rules', listRule: 'true', viewRule: 'true', createRule: 'false', updateRule: 'false', deleteRule: 'false'}
    const field = (name: string, extra = {}) => ({name, type: 'text', sqlType: 'text', ...extra})
    const id = {name: 'id', type: 'integer', sqlType: 'integer', primary: true, autoIncrement: true}
    const tables = [
        {name: 'notes', fields: [id, field('title'), field('secret', {noSelect: true})], fullTextSearch: {fields: ['title', 'secret']}, extensions: [rules]},
        {name: 'posts', fields: [id, field('title'), field('body')], fullTextSearch: {fields: ['title', 'body']}, extensions: [rules]},
    ]
    const before = structuredClone(c)
    c.tables.push(...tables)
    const {migrations} = generateMigrations(structuredClone(c), before)
    await applyMigrations(migrations.map((m: any, i: number) => ({name: `30000_search_${i}.sql`, sql: m.sql})))
    await env.PRIMARY_DB.prepare(`INSERT INTO notes (title, secret) VALUES ('hello', 'topsecret')`).run()
    await env.PRIMARY_DB.prepare(`INSERT INTO posts (title, body) VALUES ('hello', 'world')`).run()
})
const search = async (table: string, where: string) => {
    const r = await SELF.fetch(`https://localhost/api/v1/table/${table}/select?select=id&where=${encodeURIComponent(where)}`, {headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(c)}})
    const j: any = await r.json()
    return r.status === 200 ? j.length : `${r.status}`
}

test('a search over the whole table is refused when its index includes a hidden field', async () => {
    expect(await search('notes', "notes @@ 'top*'")).toEqual('400')
    expect(await search('notes', "notes @@ 'secret:top*'")).toEqual('400')
})

test('a search of a readable column still works there, and cannot reach the hidden one', async () => {
    expect(await search('notes', "title @@ 'hello'")).toEqual(1)
    expect(await search('notes', "notes.title @@ 'secret:top*'")).toEqual(0)
    expect(await search('notes', "secret @@ 'top*'")).toEqual('400')
})

test('a table whose index has only readable fields is searched whole as before', async () => {
    expect(await search('posts', "posts @@ 'world'")).toEqual(1)
})
