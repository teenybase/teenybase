import {SELF} from "cloudflare:test";
import {beforeAll, describe, expect, test} from "vitest";
import {setup} from '../data/drive2/setup'
import {DatabaseSettings, sql, SQLAction} from '../../src'

// A SELECT in an action's `sql` names its table with `table`, as the actions guide and recipes write it (like
// INSERT, UPDATE and DELETE), or with `from`. The action ran both; only `from` type-checked, so the documented form
// didn't compile against DatabaseSettings. The `table` actions below are typed as the config type, so test-check
// covers the type, and the requests cover the runtime.

let base: DatabaseSettings
const ADMIN = 'test_admin_service_token' // ADMIN_SERVICE_TOKEN in vitest.config.ts

const byTable: SQLAction = {
    name: 'config_by_table',
    requireAuth: true,
    sql: {type: 'SELECT', table: 'drive_config', where: sql`id = 'app-name'`, selects: ['id', 'val']},
}
const byFrom: SQLAction = {
    name: 'config_by_from',
    requireAuth: true,
    sql: {type: 'SELECT', from: 'drive_config', where: sql`id = 'app-name'`, selects: ['id', 'val']},
}
const mixed: SQLAction = {
    name: 'config_mixed',
    requireAuth: true,
    sql: [
        {type: 'SELECT', table: 'drive_config', where: sql`id = 'logo'`, selects: ['id']},
        {type: 'UPDATE', table: 'drive_config', set: {val: sql`'Drive 2'`}, where: sql`id = 'app-name'`, returning: ['val']},
    ],
}

const action = (name: string) => SELF.fetch('https://example.com/api/v1/action/' + name, {
    method: 'POST', body: '{}',
    headers: {'$DB_TEST_DATABASE_SETTINGS': JSON.stringify({...base, actions: [byTable, byFrom, mixed]}), 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ADMIN},
})

beforeAll(async () => {
    base = await setup() as unknown as DatabaseSettings
})

describe('SELECT in an action names its table with table or from', () => {
    test('table', async () => {
        const res = await action('config_by_table')
        expect(res.status).toEqual(200)
        expect(await res.json()).toEqual([[{id: 'app-name', val: 'Drive'}]])
    })
    test('from', async () => {
        const res = await action('config_by_from')
        expect(res.status).toEqual(200)
        expect(await res.json()).toEqual([[{id: 'app-name', val: 'Drive'}]])
    })
    test('table, next to other statements', async () => {
        const res = await action('config_mixed')
        expect(res.status).toEqual(200)
        expect(await res.json()).toEqual([[{id: 'logo'}], [{val: 'Drive 2'}]])
    })
})
