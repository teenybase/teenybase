import {env, SELF} from "cloudflare:test";
import {beforeAll, expect, test} from "vitest";
import {setup} from '../data/drive2/setup'

// Text that looks like a keyword (true, false, null, 0, 1) is stored and compared as text, and FormData values for
// bool and number fields are converted by field type (bug log B12).

let settings: any
beforeAll(async () => { settings = await setup() })
const db = () => (env as any).PRIMARY_DB as D1Database
const api = (path: string, init: RequestInit = {}) => SELF.fetch('https://localhost/api/v1/table/' + path, {
    ...init, headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify(settings), ...init.headers},
})
const signUp = (username: string, email: string, name: string) => api('users/auth/sign-up', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({username, email, password: 'pass-1234', passwordConfirm: 'pass-1234', name, meta: '{"base": "/"}'}),
})

test('text fields keep "true", "false", "null", "0" and "1" as text', async () => {
    for (const [i, name] of ['true', 'false', 'null', 'NULL', '0', '1'].entries()) {
        const email = `lit${i}@example.com`
        const res = await signUp(`lit${i}user`, email, name)
        expect(res.status).toEqual(200)
        expect(((await res.json()) as any).record).not.toHaveProperty('name', 1)
        const row = await db().prepare('SELECT name, typeof(name) AS t FROM users WHERE email = ?').bind(email).first<any>()
        expect(row).toEqual({name, t: 'text'})
    }
})

test('a quoted keyword in a where matches the text, not the constant', async () => {
    const res = await signUp('wherenull', 'where-null@example.com', 'null')
    const {token} = await res.json() as any
    const select = (where: string) => api(`users/select?where=${encodeURIComponent(where)}&select=name`, {headers: {Authorization: 'Bearer ' + token}})
    expect(await (await select("name == 'null'")).json()).toEqual([{name: 'null'}])
    expect(await (await select('name == null')).json()).toEqual([])
})

test('FormData: bool fields take "true"/"false"/"1"/"0", text fields keep the text', async () => {
    const admin = await (await signUp('admin', 'admin-lit@example.com', 'Admin')).json() as any
    const insert = async (id: string, val: string, protectedValue: string) => {
        const data = new FormData()
        data.append('values.id', id)
        data.append('values.val', val)
        data.append('values.protected', protectedValue)
        const res = await api('drive_config/insert', {method: 'POST', body: data, headers: {Authorization: 'Bearer ' + admin.token}})
        expect(res.status).toEqual(200)
        return db().prepare('SELECT val, typeof(val) AS vt, protected, typeof(protected) AS pt FROM drive_config WHERE id = ?').bind(id).first<any>()
    }
    expect(await insert('k1', 'true', 'true')).toEqual({val: 'true', vt: 'text', protected: 1, pt: 'integer'})
    expect(await insert('k2', 'false', 'false')).toEqual({val: 'false', vt: 'text', protected: 0, pt: 'integer'})
    expect(await insert('k3', '1', '1')).toEqual({val: '1', vt: 'text', protected: 1, pt: 'integer'})
    expect(await insert('k4', 'null', '0')).toEqual({val: 'null', vt: 'text', protected: 0, pt: 'integer'})
})
