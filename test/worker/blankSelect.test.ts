import {SELF, env} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/test1/setup'

// A select that names no column must behave like no select. It used to build `SELECT table.*`, which also returned
// noSelect columns: password hashes, on an auth table.

let c: any
const users = (conf: any) => conf.tables.find((t: any) => t.name === 'users')
const req = async (path: string, init: any = {}, conf = c) => {
    const res = await SELF.fetch(`https://localhost/api/v1/table/users/${path}`, {
        ...init, headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(conf), 'Content-Type': 'application/json'},
    })
    return {status: res.status, text: await res.text()}
}
const post = (path: string, body: any, conf = c) => req(path, {method: 'POST', body: JSON.stringify(body)}, conf)

beforeAll(async () => {
    c = structuredClone(await setup())
    await env.PRIMARY_DB.prepare('ALTER TABLE users ADD COLUMN secret TEXT').run()
    await env.PRIMARY_DB.prepare(`UPDATE users SET secret = 'TOP-SECRET'`).run()
    const u = users(c)
    u.fields.push({name: 'secret', type: 'text', sqlType: 'text', noSelect: true})
    u.extensions = u.extensions.filter((e: any) => e.name !== 'rules')
    u.extensions.push({name: 'rules', listRule: 'true', viewRule: 'true', createRule: 'true', updateRule: 'true', deleteRule: 'true'})
})

const blanks = ['', ' ', '  ', ',', ', ,', '\t', '\n', ';', '()', '""', "''", '``', '[]', 'null', 'true', '1', '*', '*,', ' * ', '*,*', '* ,id', 'id,', ',id', '.', 'users.*', '[users].*', 'rowid', 'users()', 'users(*)', 'users( )', 'users(,)']

const leaks = (r: {text: string}) => r.text.includes('TOP-SECRET')

// These two send many requests, and this file runs after the others in one worker, where every request is slower than
// the last (teenyapp issue worker-test-harness-slows-per-request): 5 s is too tight there (they took ~7 s each in the full run, 2026-12-15).
test('GET: no blank or odd select returns a hidden column', async () => {
    for (const s of blanks) expect([s, leaks(await req('select?limit=2&select=' + encodeURIComponent(s)))]).toEqual([s, false])
    for (const s of ['%20', ',', '%20&select=%20', ',&select=*']) for (const path of ['select?limit=2', 'list?limit=2', 'view/1?x=1']) {
        expect([path, s, leaks(await req(`${path}&select=${s}`))]).toEqual([path, s, false])
    }
}, 60_000)

test('POST: no blank select or returning returns a hidden column', async () => {
    for (const select of ['', ' ', ',', null, [], [''], [' '], [' ', ','], ['*', ' ']]) {
        for (const path of ['select', 'list']) expect([path, select, leaks(await post(path, {select, limit: 2}))]).toEqual([path, select, false])
        expect([select, leaks(await post('update', {where: 'id == 1', setValues: {name: 'x'}, returning: select}))]).toEqual([select, false])
    }
}, 60_000)

test('a blank select returns what no select returns', async () => {
    const plain = await req('select?limit=2')
    expect(plain.status).toEqual(200)
    for (const s of ['%20', ',']) expect(await req('select?limit=2&select=' + s)).toEqual(plain)
    expect(await post('select', {select: [], limit: 2})).toEqual(plain)
    expect((await req('view/1?select=%20')).text).toEqual((await req('view/1')).text)
})

test('a table with no readable column is refused, not returned whole', async () => {
    const all = structuredClone(c)
    for (const f of users(all).fields) f.noSelect = true
    for (const path of ['select?limit=2', 'list?limit=2', 'select?limit=2&select=%20', 'select?limit=2&select=*']) {
        const r = await req(path, {}, all)
        expect([path, r.status]).toEqual([path, 400])
        expect(r.text).not.toContain('TOP-SECRET')
    }
})

test.each(['', ' ', ',', '*', 'id,'])('expanding a relation with (%j) never returns a hidden column of the other table', async (inner) => {
    const conf = structuredClone(c)
    const files = conf.tables.find((t: any) => t.name === 'files')
    files.extensions = [...files.extensions.filter((e: any) => e.name !== 'rules'), {name: 'rules', listRule: 'true', viewRule: 'true', createRule: 'true', updateRule: 'true', deleteRule: 'true'}]
    const get = async (select: string) => (await SELF.fetch(`https://localhost/api/v1/table/files/select?select=${encodeURIComponent(select)}`, {headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(conf)}})).text()
    expect(JSON.parse(await get('id,user_id(id,name)')).length).toBeGreaterThan(0)
    for (const s of [`user_id(${inner})`, `id,user_id(${inner})`, `id,user_id(${inner}) => u`, `id,users(${inner})`]) expect([s, (await get(s)).includes('TOP-SECRET')]).toEqual([s, false])
    // and from the other side: users with their files, then back to users
    expect((await req('select?select=' + encodeURIComponent(`id,files(id,user_id(${inner}))`), {}, conf)).text).not.toContain('TOP-SECRET')
})
