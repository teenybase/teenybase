import {SELF} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/test1/setup'

// /view/:id?where= must only ever narrow the one record named by the id. A table can allow view and deny list
// ("anyone with the link"), so a where that widens the query lets a caller read records without knowing their ids.

let c: any
let ids: string[]
const headers = () => ({'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(c)})
const get = async (path: string) => {
    const res = await SELF.fetch(`https://localhost/api/v1/table/users/${path}`, {headers: headers()})
    const text = await res.text()
    return {status: res.status, json: (() => { try { return JSON.parse(text) } catch { return text } })() as any}
}
const view = (id: string, where?: string) => get(`view/${encodeURIComponent(id)}?select=id${where === undefined ? '' : '&where=' + encodeURIComponent(where)}`)

beforeAll(async () => {
    const base = await setup()
    c = structuredClone(base)
    ids = ((await get('select?select=id')).json as any[]).map(r => r.id)
    expect(ids.length).toBeGreaterThan(3)
    const users = c.tables.find((t: any) => t.name === 'users')
    users.extensions = users.extensions.filter((e: any) => e.name !== 'rules')
    users.extensions.push({name: 'rules', listRule: 'false', viewRule: 'true', createRule: 'false', updateRule: 'true', deleteRule: 'false'})
})

test('the table lists nothing but a record can be viewed by its id', async () => {
    expect((await get('select?select=id')).json).toEqual([])
    expect((await view(ids[1])).json).toEqual({id: ids[1]})
})

test('where narrows the record', async () => {
    expect((await view(ids[1], `id == "${ids[1]}"`)).json).toEqual({id: ids[1]})
    expect((await view(ids[1], `id == "${ids[2]}"`)).status).toEqual(404)
    // an OR inside where stays inside it
    expect((await view(ids[1], `id == "${ids[2]}" | id == "${ids[1]}"`)).json).toEqual({id: ids[1]})
    expect((await view('nope', 'true | true')).status).toEqual(404)
})

test.each([
    'true) | (true',
    'false) | (id != ""',
    '1) | (id ~ "%"',
    'true)) | ((true',
    'true | (true',
    'true) | true | (true',
])('where can not widen the query past the id: %s', async (where) => {
    const r = await view('no-such-id', where)
    expect([r.status, r.json?.id]).toEqual([expect.any(Number), undefined])
    expect(r.status).toBeGreaterThanOrEqual(400)
})

test('a normal edit by id works (so the refused edits below are refused because of the id)', async () => {
    const res = await SELF.fetch(`https://localhost/api/v1/table/users/edit/${ids[2]}`, {
        method: 'POST', headers: {...headers(), 'Content-Type': 'application/json'}, body: JSON.stringify({name: 'renamed'}),
    })
    expect(res.status).toEqual(200)
    expect((await get(`view/${ids[2]}?select=name`)).json).toEqual({name: 'renamed'})
})

const idPayloads = ['x" | true | "', 'x\\" | true | \\"', 'x\\', "x' | true | '", 'x") | (true', '%', 'x" | id != "']
test.each(idPayloads)('the id is only ever a value (view): %s', async (id) => {
    expect((await view(id)).status).toEqual(404)
})

test.each(idPayloads)('the id is only ever a value (edit): %s', async (id) => {
    const before = (await get(`view/${ids[0]}?select=name`)).json
    const res = await SELF.fetch(`https://localhost/api/v1/table/users/edit/${encodeURIComponent(id)}`, {
        method: 'POST', headers: {...headers(), 'Content-Type': 'application/json'}, body: JSON.stringify({name: 'pwned'}),
    })
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect((await get(`view/${ids[0]}?select=name`)).json).toEqual(before)
})
