import {SELF, env} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/test1/setup'

// JSON paths in `select` (written into the SQL as quoted text since 0.1.3, so expression indexes match): a path needs
// an alias, as up to 0.1.2, and a `*` inside the quoted path is part of the path, not a wildcard.

let c: any
beforeAll(async () => {
    c = structuredClone(await setup())
    const files = c.tables.find((t: any) => t.name === 'files')
    files.extensions = [...files.extensions.filter((e: any) => e.name !== 'rules'), {name: 'rules', listRule: 'true', viewRule: 'true', createRule: 'false', updateRule: 'false', deleteRule: 'false'}]
    await env.PRIMARY_DB.prepare(`UPDATE files SET metadata = '{"x": 5, "a*b": 7, "a": {"b": 9}}'`).run()
})
const get = async (select: string) => {
    const r = await SELF.fetch(`https://localhost/api/v1/table/files/select?limit=1&select=${encodeURIComponent(select)}`, {headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(c)}})
    const j: any = await r.json()
    return r.status === 200 ? j[0] : `${r.status} ${j.message}`
}

test('a JSON path with an alias returns the value under the alias', async () => {
    expect(await get("metadata ->> '$.x' => x")).toEqual({x: 5})
    expect(await get("metadata ->> '$.a.b' => ab")).toEqual({ab: 9})
})

test('a JSON path without an alias is refused, as up to 0.1.2', async () => {
    expect(await get("metadata ->> '$.x'")).toMatch(/^400 /)
    expect(await get("id, metadata -> '$.a'")).toMatch(/^400 /)
})

test('a * inside the quoted path is part of the path', async () => {
    expect(await get(`metadata ->> '$."a*b"' => z`)).toEqual({z: 7})
    expect(await get("metadata ->> 'a*b' => z")).toEqual({z: 7})
    expect(await get('*')).toHaveProperty('id')
    expect(await get('id * 2 => n')).toMatch(/^400 /)
})
