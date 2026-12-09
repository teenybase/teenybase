import {env} from 'cloudflare:test'
import {beforeEach, expect, test} from 'vitest'
import {$DatabaseRawImpl} from '../../src/worker/$DatabaseRawImpl'
import {InternalKV} from '../../src/worker/internalKV'

// The atomic internal-KV primitives behind email-code login (claim, incrementCounter, incrementJsonField,
// removeIfJsonField), tested directly against D1. The concurrency guarantees come from each being a single
// SQL statement; these pin the statement semantics, including expiry handling.

const TABLE = '_kv_primitives_test'
let kv: InternalKV
beforeEach(async () => {
    kv = new InternalKV(new $DatabaseRawImpl(env.PRIMARY_DB), TABLE)
    await kv.setup(0)
})

const expire = (key: string) => env.PRIMARY_DB.prepare(`UPDATE "${TABLE}" SET expiry = unixepoch(CURRENT_TIMESTAMP) - 1 WHERE key = ?`).bind(key).run()
const row = (key: string) => env.PRIMARY_DB.prepare(`SELECT value, expiry FROM "${TABLE}" WHERE key = ?`).bind(key).first<{value: string, expiry: number}>()

test('claim: only the first claim of a live key succeeds; an expired key can be claimed again', async () => {
    expect(await kv.claim('c', 'v1', 60)).toEqual(true)
    expect(await kv.claim('c', 'v2', 60)).toEqual(false)
    expect((await row('c'))!.value).toEqual('v1')
    await expire('c')
    expect(await kv.claim('c', 'v3', 60)).toEqual(true)
    expect((await row('c'))!.value).toEqual('v3')
})

test('claim: concurrent claims of one key, exactly one wins', async () => {
    const results = await Promise.all(Array.from({length: 10}, (_, i) => kv.claim('cc', 'v' + i, 60)))
    expect(results.filter(Boolean).length).toEqual(1)
})

test('claim: a key without expiry is never reclaimed', async () => {
    await kv.set('forever', 'x')
    expect(await kv.claim('forever', 'y', 60)).toEqual(false)
})

test('incrementCounter: counts within the window, restarts after it, keeps the window start', async () => {
    expect(await kv.incrementCounter('n', 60)).toEqual(1)
    // move the window end to 30s from now: later hits must keep it (a sliding window would reset it to now + 60)
    await env.PRIMARY_DB.prepare(`UPDATE "${TABLE}" SET expiry = unixepoch(CURRENT_TIMESTAMP) + 30 WHERE key = 'n'`).run()
    const exp1 = (await row('n'))!.expiry
    expect(await kv.incrementCounter('n', 60)).toEqual(2)
    expect(await kv.incrementCounter('n', 60)).toEqual(3)
    expect((await row('n'))!.expiry).toEqual(exp1) // hits do not extend the window
    await expire('n')
    expect(await kv.incrementCounter('n', 60)).toEqual(1)
})

test('incrementCounter: concurrent hits are all counted', async () => {
    const counts = await Promise.all(Array.from({length: 10}, () => kv.incrementCounter('cn', 60)))
    expect([...counts].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})

test('incrementJsonField: increments up to the limit, then returns null', async () => {
    await kv.set('j', JSON.stringify({a: 0, n: 'x'}), 60)
    expect(JSON.parse((await kv.incrementJsonField('j', '$.a', 3))!)).toEqual({a: 1, n: 'x'})
    expect(JSON.parse((await kv.incrementJsonField('j', '$.a', 3))!).a).toEqual(2)
    expect(JSON.parse((await kv.incrementJsonField('j', '$.a', 3))!).a).toEqual(3)
    expect(await kv.incrementJsonField('j', '$.a', 3)).toBeNull()
    expect(JSON.parse((await row('j'))!.value).a).toEqual(3)
})

test('incrementJsonField: concurrent increments never pass the limit', async () => {
    await kv.set('jc', JSON.stringify({a: 0}), 60)
    const res = await Promise.all(Array.from({length: 10}, () => kv.incrementJsonField('jc', '$.a', 3)))
    expect(res.filter(r => r !== null).map(r => JSON.parse(r!).a).sort()).toEqual([1, 2, 3])
})

test('incrementJsonField: missing, expired and non-JSON values return null; the expiry is untouched', async () => {
    expect(await kv.incrementJsonField('missing', '$.a', 3)).toBeNull()
    await kv.set('e', JSON.stringify({a: 0}), 60)
    const exp = (await row('e'))!.expiry
    await kv.incrementJsonField('e', '$.a', 3)
    expect((await row('e'))!.expiry).toEqual(exp)
    await expire('e')
    expect(await kv.incrementJsonField('e', '$.a', 3)).toBeNull()
    await kv.set('nj', 'not json', 60)
    expect(await kv.incrementJsonField('nj', '$.a', 3)).toBeNull()
})

test('removeIfJsonField: deletes only when the field matches and the value is live', async () => {
    await kv.set('r', JSON.stringify({n: 'one'}), 60)
    expect(await kv.removeIfJsonField('r', '$.n', 'two')).toEqual(false)
    expect(await row('r')).toBeTruthy()
    expect(await kv.removeIfJsonField('r', '$.n', 'one')).toEqual(true)
    expect(await row('r')).toBeNull()
    expect(await kv.removeIfJsonField('r', '$.n', 'one')).toEqual(false)

    await kv.set('r2', JSON.stringify({n: 'one'}), 60)
    await expire('r2')
    expect(await kv.removeIfJsonField('r2', '$.n', 'one')).toEqual(false)
})

test('expiry arguments must be positive integers (they are interpolated into SQL)', async () => {
    for (const bad of [0, -1, 1.5, NaN, '60; DROP TABLE x' as any]) {
        await expect(kv.claim('x', 'v', bad)).rejects.toThrow(/positive integer/)
        await expect(kv.incrementCounter('x', bad)).rejects.toThrow(/positive integer/)
    }
})

test('setup returns both infra entries and creates the partial expiry index', async () => {
    const entries = await kv.setup(0)
    expect(entries.map(e => e.name)).toEqual(['00000_create_internal_kv.sql', '00001_internal_kv_expiry_index.sql'])
    const idx = await env.PRIMARY_DB.prepare(`SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?`).bind(`idx${TABLE}_expiry`).first<{sql: string}>()
    expect(idx?.sql).toMatch(/WHERE expiry IS NOT NULL/)
})

test('deleteExpired removes only expired rows, at most limit per call, and uses the index', async () => {
    await kv.set('keep-forever', 'a')
    await kv.set('keep-live', 'b', 60)
    for (let i = 0; i < 5; i++) { await kv.set('old' + i, 'x', 60); await expire('old' + i) }
    expect(await kv.deleteExpired(3)).toEqual(3)
    expect(await kv.deleteExpired(3)).toEqual(2)
    expect(await kv.deleteExpired(3)).toEqual(0)
    const left = (await env.PRIMARY_DB.prepare(`SELECT key FROM "${TABLE}" ORDER BY key`).all<{key: string}>()).results.map(r => r.key)
    expect(left).toEqual(['keep-forever', 'keep-live'])
    const plan = (await env.PRIMARY_DB.prepare(`EXPLAIN QUERY PLAN SELECT key FROM "${TABLE}" WHERE expiry IS NOT NULL AND expiry <= unixepoch(CURRENT_TIMESTAMP) LIMIT 10`).all<{detail: string}>()).results.map(r => r.detail).join(' | ')
    expect(plan).toMatch(/USING (COVERING )?INDEX idx/)
})

test('deleteExpired creates the expiry index when setup never added it (an upgraded project)', async () => {
    const raw = new InternalKV(new $DatabaseRawImpl(env.PRIMARY_DB), '_kv_no_index_test')
    await env.PRIMARY_DB.prepare('CREATE TABLE IF NOT EXISTS "_kv_no_index_test" (key TEXT PRIMARY KEY, value TEXT NOT NULL, expiry INTEGER NULL)').run()
    await env.PRIMARY_DB.prepare(`INSERT INTO "_kv_no_index_test" (key, value, expiry) VALUES ('gone', 'x', unixepoch(CURRENT_TIMESTAMP) - 5), ('stays', 'y', NULL)`).run()
    expect(await raw.deleteExpired()).toEqual(1)
    const idx = await env.PRIMARY_DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_kv_no_index_test_expiry'`).first()
    expect(idx).toBeTruthy()
})
