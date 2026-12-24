import {SELF, env} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/test1/setup'

// D1 takes at most 100 bound values in a statement. A rule that names one value more often than that still runs.

let c: any, id: any
beforeAll(async () => {
    c = structuredClone(await setup())
    id = (await env.PRIMARY_DB.prepare(`SELECT id FROM files LIMIT 1`).first<any>()).id
})
const grouped = (terms: string[]): string => terms.length === 1 ? terms[0] : `(${grouped(terms.slice(0, terms.length >> 1))}&${grouped(terms.slice(terms.length >> 1))})`
const update = async (rule: string) => {
    const s = structuredClone(c), files = s.tables.find((t: any) => t.name === 'files')
    files.extensions = [...files.extensions.filter((e: any) => e.name !== 'rules'), {name: 'rules', listRule: rule, viewRule: rule, createRule: rule, updateRule: rule, deleteRule: rule}]
    const r = await SELF.fetch('https://localhost/api/v1/table/files/update', {method: 'POST', headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(s), 'content-type': 'application/json'},
        body: JSON.stringify({where: `id == ${JSON.stringify(id)}`, setValues: {metadata: '{"seen":true}'}, returning: 'id'})})
    return [r.status, (await r.json() as any[]).length]
}
const many = grouped(Array.from({length: 110}, () => 'id!=77'))

test('a rule naming one value 110 times runs', async () => {
    expect(await update(many)).toEqual([200, 1])
})
test('and still refuses the row it should', async () => {
    expect(await update(`${many}&id!=${JSON.stringify(id)}`)).toEqual([200, 0])
})
