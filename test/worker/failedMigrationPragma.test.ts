import {env} from 'cloudflare:test'
import {expect, test} from 'vitest'
import {$DatabaseRawImpl, D1Adapter, InternalKV, MigrationHelperRaw} from '../../src/worker'

// D1 rolls a failed migration back, but not its pragmas.
// A hand-written migration may switch the pragma on in any spelling SQLite takes.
for (const on of ['=ON', '=1', '=true', '=yes', '(1)', '=10', "='on'"]) test(`a migration that fails with CHECK constraints switched off (${on}) leaves them on`, async () => {
    const raw = new $DatabaseRawImpl(new D1Adapter(env.PRIMARY_DB))
    raw.auth.superadmin = true
    const kv = new InternalKV(raw), helper = new MigrationHelperRaw(raw, kv)
    await kv.setup(0)
    await helper.setup(0)
    await env.PRIMARY_DB.prepare('CREATE TABLE fp_items (n INTEGER CHECK (n > 0))').run()
    const insert = () => env.PRIMARY_DB.prepare('INSERT INTO fp_items VALUES (-1)').run()
    await expect(insert()).rejects.toThrow(/CHECK constraint failed/)

    const sql = `PRAGMA ignore_check_constraints${on};\nCREATE TABLE fp_new (a);\nSELECT json('bad');\nPRAGMA ignore_check_constraints=OFF;`
    await expect(helper.apply([{name: '10000_fails.sql', sql}])).rejects.toThrow()

    await expect(insert()).rejects.toThrow(/CHECK constraint failed/)
    expect((await env.PRIMARY_DB.prepare(`SELECT name FROM sqlite_master WHERE name = 'fp_new'`).all()).results).toEqual([])
})
