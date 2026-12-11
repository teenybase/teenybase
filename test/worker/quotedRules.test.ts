import {SELF, env} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/test1/setup'

// A quoted 'true', 'false', 'null', '0' or '1' in a rule means the constant next to a bool, number or relation column,
// exactly like the unquoted one (as up to 0.1.2). As text, `flag != 'true'` would match every row. Next to a text
// column it is the text.

let base: any
const table = () => base.tables.find((t: any) => t.name === 'users')
const run = async (rule: string, path: string, body?: any) => {
    const c = structuredClone(base), u = c.tables.find((t: any) => t.name === 'users')
    u.extensions = [...u.extensions.filter((e: any) => e.name !== 'rules'), {name: 'rules', listRule: rule, viewRule: 'true', createRule: rule, updateRule: rule, deleteRule: 'false'}]
    const res = await SELF.fetch('https://localhost/api/v1/table/users/' + path, {
        headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(c), 'Content-Type': 'application/json'}, ...(body ? {method: 'POST', body: JSON.stringify(body)} : {}),
    })
    return {status: res.status, json: await res.json() as any}
}
const listed = async (rule: string) => (await run(rule, 'select?select=id&order=id')).json.map((r: any) => r.id)

beforeAll(async () => {
    base = structuredClone(await setup())
    for (const col of ['flag BOOLEAN', 'n INTEGER', 'amount NUMERIC', 'seen TIMESTAMP', 'note TEXT', 'data JSON']) await env.PRIMARY_DB.prepare(`ALTER TABLE users ADD COLUMN ${col}`).run()
    await env.PRIMARY_DB.prepare(`UPDATE users SET flag = CASE id % 3 WHEN 0 THEN 1 WHEN 1 THEN 0 END, n = CASE id % 3 WHEN 0 THEN 1 WHEN 1 THEN 0 END, amount = CASE id % 3 WHEN 0 THEN 1 WHEN 1 THEN 0 END, seen = CASE id % 2 WHEN 0 THEN '2026-01-01' END, note = CASE id % 4 WHEN 0 THEN 'true' WHEN 1 THEN 'null' WHEN 2 THEN 'x' END`).run()
    table().fields.push({name: 'flag', type: 'bool', sqlType: 'boolean'}, {name: 'n', type: 'integer', sqlType: 'integer'}, {name: 'amount', type: 'number', sqlType: 'numeric'},
        {name: 'seen', type: 'date', sqlType: 'timestamp'}, {name: 'note', type: 'text', sqlType: 'text'}, {name: 'data', type: 'json', sqlType: 'json'})
})

// every column type, operator and word is covered on the compiled SQL in test/quotedKeywords.test.ts
test.each([['flag', 'true'], ['n', '1'], ['amount', '0'], ['seen', 'null']])('listRule on %s: quoted %s lists the same rows as unquoted', async (col, word) => {
    for (const op of ['==', '!=']) expect([op, await listed(`${col} ${op} '${word}'`)]).toEqual([op, await listed(`${col} ${op} ${word}`)])
    expect(await listed(`!(users.${col} == "${word}")`)).toEqual(await listed(`!(${col} == ${word})`))
})

test('the guards from the review stay closed', async () => {
    expect((await listed("flag != 'true'")).length).toBeLessThan((await listed('true')).length)
    expect((await listed("seen != 'null'")).length).toBeLessThan((await listed('true')).length)
    expect(await listed("length(note) != '1'")).toEqual(await listed('length(note) != 1')) // a function's result too
})

test.each([
    ["new.n != '1'", {n: 1}, false], ["new.n != '1'", {n: 2}, true], ["new.n == '1'", {n: 1}, true], ["new.n == '1'", {n: 2}, false],
    ["new.flag != 'true'", {flag: true}, false], ["new.flag != 'true'", {flag: false}, true], ["new.flag != '1'", {flag: true}, false], ["new.flag != 'true'", {flag: 'true'}, false],
    ["new.flag == 'false'", {flag: false}, true], ["new.seen != 'null'", {seen: null}, false],
    ["new.note != 'true'", {note: 'true'}, false], ["new.note == 'true'", {note: 'true'}, true],
])('createRule and updateRule %s, writing %j: allowed %s', async (rule, values, allowed) => {
    const rnd = Math.random().toString(36).slice(2)
    const insert = await run(rule, 'insert', {values: {name: 'a', email: rnd + '@example.com', uid: rnd, pass_hash: 'x', ...values}, returning: 'id'})
    expect([insert.status === 200 && insert.json.length === 1]).toEqual([allowed])
    const update = await run(rule, 'update', {where: 'id == 2', setValues: values, returning: 'id'})
    expect([update.status === 200 && update.json.length === 1]).toEqual([allowed])
})

test('next to a text column the quoted word is text; next to a JSON value it is the constant', async () => {
    const all = await listed('true')
    expect(await listed("note == 'true'")).toEqual(all.filter((id: number) => id % 4 === 0))
    expect(await listed("note == 'null'")).toEqual(all.filter((id: number) => id % 4 === 1))
    await env.PRIMARY_DB.prepare(`UPDATE users SET data = CASE id WHEN 2 THEN '{"v":true}' WHEN 3 THEN '{"v":false}' END`).run()
    expect(await listed("data ->> '$.v' == 'true'")).toEqual([2])
    expect(await listed("data ->> '$.v' != 'true'")).not.toContain(2)
})

// a request can send an expression instead of a value; 0.1.3 drafts bound the quoted word as text, past these rules
test.each([
    ['new.flag != true', 'flag', "'1'"], ['new.flag != true', 'flag', "'true'"], ['new.flag != true', 'flag', 'true'],
    ['new.n != 1', 'n', "'1'"], ['new.n != 1', 'n', "'true'"], ['new.seen != null', 'seen', "'null'"],
])('rule %s holds for {%s: %s} sent as an expression', async (rule, col, value) => {
    expect((await run(rule, 'update', {where: 'id == 2', set: {[col]: value}, returning: 'id'})).json).toEqual([])
    const rnd = Math.random().toString(36).slice(2)
    const res = await run(rule, 'insert', {expr: {name: "'a'", email: `'${rnd}@example.com'`, uid: `'${rnd}'`, pass_hash: "'x'", [col]: value}, returning: 'id'})
    expect(Array.isArray(res.json) ? res.json : []).toEqual([])
})

test('an expression stores the constant in a bool or number column and the text in a text column', async () => {
    const set = async (values: any) => { await run('true', 'update', {where: 'id == 2', set: values}); return env.PRIMARY_DB.prepare('SELECT flag, n, note, typeof(note) AS t FROM users WHERE id = 2').first() }
    expect(await set({flag: "'false'", n: "'null'", note: "'true'"})).toEqual({flag: 0, n: null, note: 'true', t: 'text'})
    expect(await set({flag: "'true'", n: "'1'", note: "'null'"})).toEqual({flag: 1, n: 1, note: 'null', t: 'text'})
})

test('a form that clears a relation or a select with "null" stores NULL', async () => {
    const c = structuredClone(base); const files = c.tables.find((t: any) => t.name === 'files')
    files.extensions = [...files.extensions.filter((e: any) => e.name !== 'rules'), {name: 'rules', listRule: 'true', viewRule: 'true', createRule: 'true', updateRule: 'true', deleteRule: 'true'}]
    const data = new FormData(); data.append('values.name', 'null'); data.append('values.url', 'https://example.com/a'); data.append('values.user_id', 'null'); data.append('returning', 'name,user_id')
    const res = await SELF.fetch('https://localhost/api/v1/table/files/insert', {method: 'POST', body: data, headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(c)}})
    expect([res.status, await res.json()]).toEqual([200, [{name: 'null', user_id: null}]])
})
