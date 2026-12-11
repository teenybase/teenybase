import {SELF, env} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/test1/setup'

// A quoted 'true', 'false', 'null', '0' or '1' is the constant, in rules, filters and written values. Rules rely on it:
// read as text, `flag != 'true'` matches every row, and {set: {flag: "'1'"}} gets past `new.flag != true`.

let base: any
const run = async (rule: string, path: string, body?: any) => {
    const c = structuredClone(base), u = c.tables.find((t: any) => t.name === 'users')
    u.extensions = [...u.extensions.filter((e: any) => e.name !== 'rules'), {name: 'rules', listRule: rule, viewRule: 'true', createRule: rule, updateRule: rule, deleteRule: 'false'}]
    const res = await SELF.fetch('https://localhost/api/v1/table/users/' + path, {
        headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(c), 'Content-Type': 'application/json'}, ...(body ? {method: 'POST', body: JSON.stringify(body)} : {}),
    })
    const json = await res.json() as any
    return Array.isArray(json) ? json.map(r => r.id) : []
}
const listed = (rule: string) => run(rule, 'select?select=id&order=id')

beforeAll(async () => {
    base = structuredClone(await setup())
    for (const col of ['flag BOOLEAN', 'n INTEGER', 'seen TIMESTAMP', 'data JSON']) await env.PRIMARY_DB.prepare(`ALTER TABLE users ADD COLUMN ${col}`).run()
    await env.PRIMARY_DB.prepare(`UPDATE users SET flag = id % 2, n = id % 2, seen = CASE id % 2 WHEN 0 THEN '2026-01-01' END, data = CASE id % 2 WHEN 0 THEN '{"v":false}' ELSE '{"v":true}' END`).run()
    base.tables.find((t: any) => t.name === 'users').fields.push({name: 'flag', type: 'bool', sqlType: 'boolean'}, {name: 'n', type: 'integer', sqlType: 'integer'},
        {name: 'seen', type: 'date', sqlType: 'timestamp'}, {name: 'data', type: 'json', sqlType: 'json'})
})

test.each([['flag', 'true'], ['n', '1'], ['seen', 'null'], ["data ->> '$.v'", 'true']])('listRule %s != quoted %s hides what the unquoted one hides', async (left, word) => {
    const all = await listed('true'), hidden = await listed(`${left} != ${word}`)
    expect(hidden.length).toBeGreaterThan(0)
    expect(hidden.length).toBeLessThan(all.length)
    expect(await listed(`${left} != '${word}'`)).toEqual(hidden)
    expect(await listed(`!(${left} == '${word}')`)).toEqual(hidden)
})

test.each([
    ['new.flag != true', 'flag', "'1'"], ['new.flag != true', 'flag', "'true'"], ['new.n != 1', 'n', "'1'"], ["new.n != '1'", 'n', '1'], ['new.seen != null', 'seen', "'null'"],
])('rule %s holds when {%s: %s} is sent as an expression', async (rule, col, value) => {
    const insert = (r: string) => { const rnd = Math.random().toString(36).slice(2); return run(r, 'insert', {expr: {name: "'a'", email: `'${rnd}@example.com'`, uid: `'${rnd}'`, pass_hash: "'x'", [col]: value}, returning: 'id'}) }
    const update = (r: string) => run(r, 'update', {where: 'id == 2', set: {[col]: value}, returning: 'id'})
    expect([await insert(rule), await update(rule)]).toEqual([[], []])
    expect([(await insert('true')).length, (await update('true')).length]).toEqual([1, 1])
})
