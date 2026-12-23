import {SELF} from "cloudflare:test";
import {beforeAll, describe, expect, test} from "vitest";
import {setup} from '../data/drive2/setup'
import {DatabaseSettings} from '../../src'

// A table may carry several `rules` extensions (docs/config-reference.md "Several rules extensions"). Each one's
// rule is compiled on its own and the results are AND-ed, so a second entry can only narrow access: a row must
// pass every entry, a missing rule (null) in any entry denies, and admins skip all of them. The order of the
// entries doesn't change the result.
// Here: entry 1 = the owner rule; entry 2 = keyed on files.notes ('hidden' rows can't be read, 'bad' can't be
// created, 'locked' rows can't be changed or deleted).

let base: DatabaseSettings
const ADMIN = 'test_admin_service_token' // ADMIN_SERVICE_TOKEN in vitest.config.ts
const users: {id: string, token: string}[] = []

const call = (path: string, init: RequestInit, token: string | undefined, settings: DatabaseSettings) => {
    const headers: Record<string, string> = {
        '$DB_TEST_DATABASE_SETTINGS': JSON.stringify(settings),
        'Content-Type': init.method === 'POST' ? 'application/json' : 'text/plain',
    }
    if (token) headers['Authorization'] = 'Bearer ' + token
    return SELF.fetch('https://example.com/api/v1/' + path, {...init, headers})
}
const post = (body: any): RequestInit => ({method: 'POST', body: JSON.stringify(body)})

const owner = {listRule: 'created_by == auth.uid', viewRule: 'created_by == auth.uid', createRule: 'created_by == auth.uid',
    updateRule: 'created_by == auth.uid', deleteRule: 'created_by == auth.uid'}
const byNotes = {listRule: "notes != 'hidden'", viewRule: "notes != 'hidden'", createRule: "new.notes != 'bad'",
    updateRule: "notes != 'locked'", deleteRule: "notes != 'locked'"}
const withRules = (...entries: Record<string, string | null>[]) => {
    const s = structuredClone(base)
    const files = s.tables.find(t => t.name === 'files')!
    files.extensions = [...files.extensions.filter(e => e.name !== 'rules'), ...entries.map(r => ({name: 'rules', ...r}))] as any
    return s
}
const both = () => withRules(owner, byNotes)

let k = 0
const insert = (s: DatabaseSettings, notes: string, token = users[0].token) =>
    call('table/files/insert', post({values: {path: '/', name: 'm' + (++k), created_by: users[0].id, notes}, returning: ['id', 'notes']}), token, s)
const ids: Record<string, string> = {}
const names = (rows: any[]) => rows.map(r => r.notes).sort()

beforeAll(async () => {
    base = await setup() as unknown as DatabaseSettings
    const open = structuredClone(base)
    ;(open.tables.find(t => t.name === 'users')!.extensions.find(e => e.name === 'rules') as any).createRule = 'true'
    for (const name of ['alice', 'bob']) {
        const res = await call('table/users/auth/sign-up', post({
            username: name, email: `${name}@example.com`, password: '12345678', passwordConfirm: '12345678',
            name, meta: '{"base": "/"}',
        }), undefined, open)
        expect(res.status).toEqual(200)
        const json = await res.json() as any
        users.push({id: json.record.id, token: json.token})
    }
    for (const notes of ['plain', 'hidden', 'locked']) {
        const res = await insert(withRules(owner), notes)
        expect(res.status).toEqual(200)
        ids[notes] = ((await res.json()) as any[])[0].id
    }
})

describe('several rules extensions on one table are AND-ed', () => {
    test('list: a row must pass both entries (owner, and not hidden); another user sees none', async () => {
        const mine = await call('table/files/list', post({where: `name ~ 'm%'`, select: ['notes']}), users[0].token, both())
        expect(mine.status).toEqual(200)
        expect(names(((await mine.json()) as any).items)).toEqual(['locked', 'plain'])
        const bobs = await call('table/files/list', post({where: `name ~ 'm%'`, select: ['notes']}), users[1].token, both())
        expect(((await bobs.json()) as any).items).toEqual([])
    })

    test('view: a hidden row is not found for its owner', async () => {
        expect((await call(`table/files/view/${ids.plain}`, {}, users[0].token, both())).status).toEqual(200)
        expect((await call(`table/files/view/${ids.hidden}`, {}, users[0].token, both())).status).toEqual(404)
    })

    test('create: both createRules apply (the second refuses notes = bad)', async () => {
        const bad = await insert(both(), 'bad')
        expect(bad.status).toEqual(200)
        expect(await bad.json()).toEqual([])
        const ok = await insert(both(), 'fine')
        expect(await ok.json()).toMatchObject([{notes: 'fine'}])
        // the first entry still applies: bob can't create a row owned by alice
        const asBob = await insert(both(), 'fine', users[1].token)
        expect(await asBob.json()).toEqual([])
    })

    test('update and delete: a locked row is left alone, an unlocked one changes', async () => {
        const upd = await call('table/files/update', post({where: `id = '${ids.locked}' | id = '${ids.plain}'`, setValues: {name: 'renamed'}, returning: ['notes']}), users[0].token, both())
        expect(upd.status).toEqual(200)
        expect(names(await upd.json() as any[])).toEqual(['plain'])
        const del = await call('table/files/delete', post({where: `id = '${ids.locked}'`, returning: ['id']}), users[0].token, both())
        expect(await del.json()).toEqual([])
    })

    test('a missing rule in either entry denies, even when the other allows', async () => {
        const res = await call('table/files/delete', post({where: `id = '${ids.plain}'`, returning: ['id']}), users[0].token,
            withRules(owner, {...byNotes, deleteRule: null}))
        expect(res.status).toEqual(403)
    })

    test('the order of the entries does not change the result', async () => {
        const res = await call('table/files/list', post({where: `name ~ 'm%'`, select: ['notes']}), users[0].token, withRules(byNotes, owner))
        expect(names(((await res.json()) as any).items)).toEqual(['locked', 'plain'])
    })

    test('admins skip every entry', async () => {
        const res = await call('table/files/list', post({where: `name ~ 'm%'`, select: ['notes']}), ADMIN, both())
        expect(names(((await res.json()) as any).items)).toEqual(['hidden', 'locked', 'plain'])
    })
})
