import {SELF, env} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/test1/setup'

// Text written to a number or yes/no column used to reach the rules as text, so `{"amt": "-5"}` passed `new.amt >= 0`
// (text compares above any number) and SQLite then stored -5. Now text SQLite would store as a number is converted
// before the rules, other text is refused, and expressions are cast with CAST(… AS NUMERIC).

let base: any
beforeAll(async () => {
    base = structuredClone(await setup())
    for (const c of ['n INTEGER', 'amt REAL', 'flag BOOLEAN', 'note TEXT', 'dec NUMERIC', 'score BOOLEAN']) await env.PRIMARY_DB.prepare(`ALTER TABLE users ADD COLUMN ${c}`).run()
    base.tables.find((t: any) => t.name === 'users').fields.push({name: 'n', type: 'integer', sqlType: 'integer'}, {name: 'amt', type: 'number', sqlType: 'real'},
        {name: 'flag', type: 'bool', sqlType: 'boolean'}, {name: 'note', type: 'text', sqlType: 'text'}, {name: 'dec', type: 'number', sqlType: 'numeric'}, {name: 'score', type: 'number', sqlType: 'boolean'})
})
const settings = (rule: string) => {
    const c = structuredClone(base), u = c.tables.find((t: any) => t.name === 'users')
    u.extensions = [...u.extensions.filter((e: any) => e.name !== 'rules'), {name: 'rules', listRule: 'true', viewRule: 'true', createRule: rule, updateRule: rule, deleteRule: 'false'}]
    return JSON.stringify(c)
}
const post = async (rule: string, path: string, body: any) => {
    const r = await SELF.fetch('https://localhost/api/v1/table/users/' + path, {method: 'POST', body: JSON.stringify(body), headers: {'$DB_TEST_DATABASE_SETTINGS': settings(rule), 'Content-Type': 'application/json'}})
    const j: any = await r.json().catch(() => null)
    return r.status !== 200 ? `${r.status} ${j?.message}` : Array.isArray(j) && j.length ? 'allowed' : 'denied'
}
const newUser = () => { const r = Math.random().toString(36).slice(2); return {name: 'a', email: r + '@x.com', uid: r, pass_hash: 'x'} }
const write = async (rule: string, col: string, value: any) => [
    await post(rule, 'insert', {values: {...newUser(), [col]: value}, returning: 'id'}),
    await post(rule, 'update', {where: 'id == 2', setValues: {[col]: value}, returning: 'id'}),
]
const stored = (col: string) => env.PRIMARY_DB.prepare(`SELECT ${col} AS v, typeof(${col}) AS t FROM users WHERE id = 2`).first<any>()

test.each([
    ['new.amt >= 0', 'amt', ['-5', '-5.', '-.5', ' -5 ', '-5e0', '+-5'.slice(1)]],
    ['new.n != 1', 'n', ['1', '01', '1.0', '+1', '1.', ' 1', '1e0']],
    ['new.flag != true', 'flag', ['1', 'true', 'TRUE', ' True ']],
])('%s holds for the value sent as text', async (rule, col, values) => {
    for (const v of values) expect([v, await write(rule, col, v)]).toEqual([v, ['denied', 'denied']])
})

test.each([
    ['amt', '5', 5, 'real'], ['amt', ' 2.5 ', 2.5, 'real'], ['amt', '1e3', 1000, 'real'],
    ['n', '01', 1, 'integer'], ['n', '1.0', 1, 'integer'], ['flag', 'false', 0, 'integer'], ['flag', ' 0 ', 0, 'integer'],
    ['amt', '', null, 'null'], ['flag', '', null, 'null'], ['note', '01', '01', 'text'],
    ['n', 'true', 1, 'integer'], ['n', 'null', null, 'null'], ['flag', 'TRUE', 1, 'integer'],
])('%s %j is stored as %j', async (col, value, v, t) => {
    expect(await write('true', col, value)).toEqual(['allowed', 'allowed'])
    expect(await stored(col)).toEqual({v, t})
})

test.each([
    ['amt', 'abc', 'amt must be a number'], ['amt', '-0x5', 'amt must be a number'], ['n', '1,000', 'n must be a number'],
    ['flag', 'yes', 'flag must be true or false'], ['flag', '2', 'flag must be true or false'],
    ['n', '9007199254740993', 'n is too large to store exactly: send it as a smaller number'],
    ...['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty'].flatMap(w => [['amt', w, 'amt must be a number'], ['flag', w, 'flag must be true or false']]),
])('%s %j is refused', async (col, value, message) => {
    expect(await write('true', col, value)).toEqual([`400 ${message}`, `400 ${message}`])
})

test('a form value goes through the same check', async () => {
    const f = new FormData()
    for (const [k, v] of Object.entries({...newUser(), amt: '-5'})) f.append('values.' + k, v)
    f.append('returning', 'id')
    const r = await SELF.fetch('https://localhost/api/v1/table/users/insert', {method: 'POST', body: f, headers: {'$DB_TEST_DATABASE_SETTINGS': settings('new.amt >= 0')}})
    expect([r.status, await r.json()]).toEqual([200, []])
})

test('expressions are cast to a number: text that is not one becomes its leading number or 0', async () => {
    for (const set of [{amt: "concat('-', '7')"}, {amt: "'-5'"}, {n: "'1'"}, {flag: "'true'"}])
        expect([set, await post('new.amt >= 0 & new.n != 1 & new.flag != true', 'update', {where: 'id == 2', set, returning: 'id'})]).toEqual([set, 'denied'])
    expect(await post('true', 'update', {where: 'id == 2', set: {n: 'n + 1', amt: "'2.5'"}, returning: 'id'})).toEqual('allowed')
    expect(await stored('amt')).toEqual({v: 2.5, t: 'real'})
    const rnd = Math.random().toString(36).slice(2)
    expect(await post('new.amt >= 0', 'insert', {expr: {name: "'a'", email: `'${rnd}@x.com'`, uid: `'${rnd}'`, pass_hash: "'x'", amt: "concat('-','7')"}, returning: 'id'})).toEqual('denied')
})

test('non-numeric expression results are stored as SQLite casts them', async () => {
    expect(await post('true', 'update', {where: 'id == 2', set: {amt: "concat('5','abc')", n: "concat('ab','c')"}, returning: 'id'})).toEqual('allowed')
    expect([await stored('amt'), await stored('n')]).toEqual([{v: 5, t: 'real'}, {v: 0, t: 'integer'}])
})

test('a long value that is not a number is refused quickly', async () => {
    const long = '1'.repeat(200_000) + 'x'
    const t = Date.now()
    expect(await write('false', 'amt', long)).toEqual(['400 amt must be a number', '400 amt must be a number'])
    expect(Date.now() - t).toBeLessThan(1000)
})

test('numbers too large for a JS number are refused, not stored as NULL', async () => {
    for (const v of ['1e400', '-1e400', '9'.repeat(400)])
        expect(await write('true', 'amt', v)).toEqual(['400 amt is too large: send it as a smaller number', '400 amt is too large: send it as a smaller number'])
})

test('large numbers that SQLite stores as decimals anyway are kept, as in 0.1.4', async () => {
    for (const [col, v, expected] of [['dec', '6.02e23', 6.02e23], ['dec', '1e20', 1e20], ['n', '1e20', 1e20], ['n', '99999999999999999999', 1e20], ['amt', '9007199254740993', 9007199254740992]] as const) {
        expect([col, v, await post('true', 'update', {where: 'id == 2', setValues: {[col]: v}, returning: 'id'})]).toEqual([col, v, 'allowed'])
        expect([col, v, (await stored(col)).v]).toEqual([col, v, expected])
    }
    for (const [col, v] of [['dec', '9007199254740993'], ['n', '9223372036854775807'], ['n', '+9223372036854775807'], ['n', '-9223372036854775808'], ['dec', '9223372036854775296']])
        expect([col, v, await write('true', col, v)]).toEqual([col, v, [`400 ${col} is too large to store exactly: send it as a smaller number`, `400 ${col} is too large to store exactly: send it as a smaller number`]])
    expect(await post('true', 'update', {where: 'id == 2', setValues: {n: '9223372036854775808'}, returning: 'id'})).toEqual('allowed')
    expect((await stored('n')).t).toEqual('real')
})

test('text fields store the names of built-in object properties as text', async () => {
    for (const w of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
        expect([w, await post('true', 'update', {where: 'id == 2', setValues: {note: w}, returning: 'id'})]).toEqual([w, 'allowed'])
        expect([w, await stored('note')]).toEqual([w, {v: w, t: 'text'}])
    }
})

test('a number field stored in a BOOLEAN column takes numbers, not yes/no words', async () => {
    expect(await post('true', 'update', {where: 'id == 2', setValues: {score: '5'}, returning: 'id'})).toEqual('allowed')
    expect(await stored('score')).toEqual({v: 5, t: 'integer'})
    expect(await write('new.score >= 0', 'score', '-5')).toEqual(['denied', 'denied'])
    expect(await write('true', 'score', 'abc')).toEqual(['400 score must be a number', '400 score must be a number'])
})

test('a number field in a BOOLEAN column still takes true/false in any case, as in 0.1.5', async () => {
    for (const [v, n] of [['True', 1], [' true ', 1], ['FALSE', 0]] as const) {
        expect([v, await post('true', 'update', {where: 'id == 2', setValues: {score: v}, returning: 'id'})]).toEqual([v, 'allowed'])
        expect([v, await stored('score')]).toEqual([v, {v: n, t: 'integer'}])
    }
})

test('a function named like a built-in object property is an unknown function, not broken SQL', async () => {
    const r = await SELF.fetch('https://localhost/api/v1/table/users/select?select=id&where=' + encodeURIComponent("__proto__(name) == 'x'"), {headers: {'$DB_TEST_DATABASE_SETTINGS': settings('true')}})
    expect(r.status).toEqual(400)
    expect(JSON.stringify(await r.json())).not.toMatch(/object Object/)
})
