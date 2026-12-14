import {SELF} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/test1/setup'

// Bug log B13 / B14: defaultLimit / maxLimit (global and per table) and list skipTotal; omitByDefault fields and
// selectAll: false tables. All off unless configured.

let base: any
beforeAll(async () => { base = await setup() })
const cfg = (mod: (c: any, users: any) => void) => { const c = structuredClone(base); mod(c, c.tables.find((t: any) => t.name === 'users')); return c }
const get = async (c: any, path: string) => {
    const res = await SELF.fetch(`https://localhost/api/v1/table/users/${path}`, {headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(c)}})
    return {status: res.status, json: await res.json() as any}
}

test('no settings: every matching row, as before', async () => {
    const {json} = await get(base, 'list?select=id')
    expect(json.items.length).toBeGreaterThan(3)
    expect(json.total).toEqual(json.items.length)
})

test('defaultLimit applies when no limit is sent; a sent limit wins', async () => {
    const c = cfg((_c, u) => { u.defaultLimit = 2 })
    expect((await get(c, 'select?select=id')).json).toHaveLength(2)
    expect((await get(c, 'select?select=id&limit=3')).json).toHaveLength(3)
})

test('maxLimit caps a sent limit and bounds a request with none; the table value overrides the global one', async () => {
    const g = cfg((c) => { c.maxLimit = 3 })
    expect((await get(g, 'select?select=id&limit=100')).json).toHaveLength(3)
    expect((await get(g, 'select?select=id')).json).toHaveLength(3)
    const t = cfg((c, u) => { c.maxLimit = 3; u.maxLimit = 2 })
    expect((await get(t, 'select?select=id&limit=100')).json).toHaveLength(2)
    // the count still covers every row
    const {json} = await get(g, 'list?select=id&limit=100')
    expect(json.items).toHaveLength(3)
    expect(json.total).toBeGreaterThan(3)
})

test('list skipTotal: no count query, total -1', async () => {
    const {json} = await get(base, 'list?select=id&limit=2&skipTotal=true')
    expect(json.items).toHaveLength(2)
    expect(json.total).toEqual(-1)
})

test('omitByDefault: left out without select, returned when select names it or is *', async () => {
    const c = cfg((_c, u) => { u.fields.find((f: any) => f.name === 'email').omitByDefault = true })
    const plain = (await get(c, 'select?limit=1')).json[0]
    expect(plain).toHaveProperty('name')
    expect(plain).not.toHaveProperty('email')
    expect((await get(c, 'select?limit=1&select=email')).json[0]).toHaveProperty('email')
    expect((await get(c, 'select?limit=1&select=*')).json[0]).toHaveProperty('email')
})

test('selectAll: false: no select returns only the primary key, select=* is a 400, named columns work', async () => {
    const c = cfg((_c, u) => { u.selectAll = false })
    const plain = await get(c, 'select?limit=1')
    expect(plain.status).toEqual(200)
    expect(Object.keys(plain.json[0])).toEqual(['id'])
    expect((await get(c, 'select?limit=1&select=*')).status).toEqual(400)
    expect(Object.keys((await get(c, 'select?limit=1&select=name,email')).json[0])).toEqual(['name', 'email'])
})

const filesGet = async (c: any, path: string) => {
    const res = await SELF.fetch(`https://localhost/api/v1/table/files/${path}`, {headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(c)}})
    return {status: res.status, json: await res.json() as any}
}
const asObject = (v: any) => typeof v === 'string' ? JSON.parse(v) : v

test('a negative limit does not get past maxLimit', async () => {
    const c = cfg((c) => { c.maxLimit = 3 })
    expect((await get(c, 'select?select=id&limit=-1')).json).toHaveLength(3)
    expect((await get(c, 'select?select=id&limit=-1&offset=1')).json).toHaveLength(3)
})

test('expanding a relation without columns honours omitByDefault and selectAll: false on the related table', async () => {
    const omit = cfg((_c, u) => { u.fields.find((f: any) => f.name === 'email').omitByDefault = true })
    const a = await filesGet(omit, 'select?limit=1&select=id,users()')
    expect(a.status).toEqual(200)
    const userA = asObject(a.json[0].users)
    expect(userA).toHaveProperty('name')
    expect(userA).not.toHaveProperty('email')
    const strict = cfg((_c, u) => { u.selectAll = false })
    // one column left: an expansion with a single column returns the bare value, as users(id) does
    const rawB = await filesGet(strict, 'select?limit=1&select=id,user_id,users()')
    expect(rawB.json[0].users).toEqual(rawB.json[0].user_id)
})

test('FormData: an integer relation value "1" is stored and compared as a number (rules on new.*)', async () => {
    const c = cfg((c) => { c.tables.find((t: any) => t.name === 'files').extensions.find((e: any) => e.name === 'rules').createRule = 'user_id == 1' })
    const data = new FormData()
    data.append('values.name', 'formdata-file')
    data.append('values.url', 'https://example.com/f')
    data.append('values.user_id', '1')
    data.append('returning', 'id,user_id')
    const res = await SELF.fetch('https://localhost/api/v1/table/files/insert', {method: 'POST', body: data, headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(c)}})
    expect(res.status).toEqual(200)
    expect(await res.json()).toEqual([{id: expect.any(Number), user_id: 1}])
})

test('a fractional limit or offset is a clear 400', async () => {
    for (const q of ['limit=1.5', 'offset=1.5']) {
        const r = await get(base, 'select?select=id&' + q)
        expect([q, r.status, (r.json as any)?.message]).toEqual([q, 400, q.split('=')[0] + ' must be a whole number'])
    }
})

test('a saved action with a fractional limit does not break other requests', async () => {
    const c = cfg(c => { c.actions = [...(c.actions ?? []), {name: 'odd_limit', steps: {type: 'SELECT', table: 'users', selects: ['id'], limit: 1.5}}] })
    expect((await get(c, 'select?select=id&limit=1')).status).toEqual(200)
})
