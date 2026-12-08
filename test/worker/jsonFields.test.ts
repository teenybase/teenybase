import {env, SELF} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/drive2/setup'
import {parseJsonFields} from '../../src/worker/$Table'

// Bug log B9: json fields take arrays and objects on write (stored as JSON text); `parseJson` on a field returns it
// parsed, off by default (clients parse the text).

let base: any
beforeAll(async () => { base = await setup() })
const db = () => (env as any).PRIMARY_DB as D1Database
const withParse = () => {
    const s = structuredClone(base)
    for (const f of s.tables.find((t: any) => t.name === 'files').fields) if (f.name === 'config' || f.name === 'meta') f.parseJson = true
    return s
}
const api = (s: any, path: string, init: RequestInit = {}) => SELF.fetch('https://localhost/api/v1/table/' + path, {
    ...init, headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(s), 'Content-Type': 'application/json', ...init.headers},
})
async function user(s: any, name: string) {
    const res = await api(s, 'users/auth/sign-up', {method: 'POST', body: JSON.stringify({username: name, email: `${name}@example.com`, password: 'pass-1234', passwordConfirm: 'pass-1234', name: 'N', meta: '{"base": "/"}'})})
    expect(res.status).toEqual(200)
    return await res.json() as any
}
const insertFile = (s: any, u: any, values: Record<string, any>) => api(s, 'files/insert', {
    method: 'POST', headers: {Authorization: 'Bearer ' + u.token},
    body: JSON.stringify({values: {created_by: u.record.id, path: '/', name: 'f', ...values}, returning: ['id', 'config', 'meta']}),
})

test('arrays and objects are accepted and stored as JSON text; responses keep the text by default', async () => {
    const u = await user(base, 'jsonwriter')
    const res = await insertFile(base, u, {config: ['a', 'b'], meta: {k: 1, nested: {x: true}}})
    expect(res.status).toEqual(200)
    const [row] = await res.json() as any[]
    expect(row).toMatchObject({config: '["a","b"]', meta: '{"k":1,"nested":{"x":true}}'})
    expect(await db().prepare('SELECT config, json_type(config) AS t FROM files WHERE id = ?').bind(row.id).first()).toEqual({config: '["a","b"]', t: 'array'})
    // json_contains (json_each) works on what was written
    expect(await db().prepare("SELECT count(*) AS n FROM files, json_each(files.config) WHERE files.id = ? AND value = 'b'").bind(row.id).first()).toEqual({n: 1})
    const view = await api(base, `files/view/${row.id}?select=config,meta`, {headers: {Authorization: 'Bearer ' + u.token}})
    expect(await view.json()).toMatchObject({config: '["a","b"]', meta: '{"k":1,"nested":{"x":true}}'})
})

test('parseJson returns the fields parsed, from insert returning and from view', async () => {
    const s = withParse()
    const u = await user(s, 'jsonparser')
    const res = await insertFile(s, u, {config: ['a', 'b'], meta: {k: 1}})
    expect(res.status).toEqual(200)
    const [row] = await res.json() as any[]
    expect(row).toMatchObject({config: ['a', 'b'], meta: {k: 1}})
    const view = await api(s, `files/view/${row.id}?select=config,meta`, {headers: {Authorization: 'Bearer ' + u.token}})
    expect(await view.json()).toMatchObject({config: ['a', 'b'], meta: {k: 1}})
})

test('parseJsonFields leaves values that are not plain JSON as text', () => {
    const rows = [{a: '{"x":1}', b: '{x: 1, // jsonc\n}', c: '{"a":1}\n{"a":2}', d: 5}]
    parseJsonFields(rows, ['a', 'b', 'c', 'd'])
    expect(rows).toEqual([{a: {x: 1}, b: '{x: 1, // jsonc\n}', c: '{"a":1}\n{"a":2}', d: 5}])
})

test('parseJson on the auth metadata field: sign-up and login keep working (internal reads see the stored text)', async () => {
    const s = structuredClone(base)
    s.tables.find((t: any) => t.name === 'users').fields.find((f: any) => f.name === 'meta').parseJson = true
    const up = await api(s, 'users/auth/sign-up', {method: 'POST', body: JSON.stringify({username: 'metaparse', email: 'metaparse@example.com', password: 'pass-1234', passwordConfirm: 'pass-1234', name: 'N', meta: '{"base": "/"}'})})
    expect(up.status).toEqual(200)
    const login = await api(s, 'users/auth/login-password', {method: 'POST', body: JSON.stringify({identity: 'metaparse@example.com', password: 'pass-1234'})})
    expect(login.status).toEqual(200)
    const {record, token} = await login.json() as any
    const view = await api(s, `users/view/${record.id}?select=meta`, {headers: {Authorization: 'Bearer ' + token}})
    expect(await view.json()).toEqual({meta: {base: '/'}})
})
