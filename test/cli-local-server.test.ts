/** `deploy --local` and `exec --local` use a running dev server only if it isn't another project's (bug log B25). */
import {afterEach, expect, it, vi} from 'vitest'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type {AddressInfo} from 'node:net'
import {CliContext, fetchWorker, GlobalCLIOptions, parseWrangler} from '../src/node/cli-utils'

const servers: http.Server[] = []
afterEach(() => { for (const s of servers.splice(0)) s.close() })

/** A project whose port has a server answering /health with `health`; `own` is what its own database would answer. */
async function project(health: (c: CliContext) => object) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'teeny-local-server-'))
    fs.writeFileSync(path.join(root, 'wrangler.jsonc'), JSON.stringify({name: 'a', main: 'src/index.ts', compatibility_date: '2026-01-01', d1_databases: [{binding: 'PRIMARY_DB', database_name: 'a', database_id: 'a', migrations_dir: 'migrations'}]}))
    fs.writeFileSync(path.join(root, '.dev.vars'), 'ADMIN_SERVICE_TOKEN=token\n')
    const asked: string[] = [], log: string[] = []
    let c: CliContext
    const server = http.createServer((req, res) => {
        asked.push(req.method + ' ' + req.url)
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(req.url === '/api/v1/health' ? {status: 'ok', ...health(c)} : {from: 'server'}))
    })
    servers.push(server)
    await new Promise<void>(r => server.listen(0, r))
    const say = (m: string) => { log.push(m) }
    const logger = {info: say, warn: say, error: say, debug: () => {}} as any
    const opts = {root, local: true} as GlobalCLIOptions
    c = new CliContext(root, opts, await parseWrangler(root, opts, logger), logger)
    c.devServerPort = (server.address() as AddressInfo).port
    c.localFetch = vi.fn(async () => new Response(JSON.stringify({from: 'own'}))) as any
    return {c, asked, log}
}
const send = (c: CliContext) => fetchWorker(c, '/api/v1/migrations', {method: 'POST', body: '{}'})

it('sends nothing to the dev server of another project', async () => {
    const {c, asked, log} = await project(() => ({devProject: '0123456789abcdef', appName: 'Other app'}))
    expect(await send(c)).toEqual({from: 'own'})
    expect(asked).toEqual(['GET /api/v1/health'])
    expect(log.join('\n')).toMatch(/in use by the dev server of another project \(Other app\), so it is not used/)
})

it('uses this project\'s own dev server, without a warning', async () => {
    const {c, asked, log} = await project(c => ({devProject: c.devProject}))
    expect(await send(c)).toEqual({from: 'server'})
    expect(asked).toEqual(['GET /api/v1/health', 'POST /api/v1/migrations'])
    expect(log).toEqual([])
})

it('warns once when the server does not say whose it is', async () => {
    const {c, log} = await project(() => ({}))
    expect(await send(c)).toEqual({from: 'server'})
    await send(c)
    expect(log).toHaveLength(1)
    expect(log[0]).toMatch(/doesn't say which project it belongs to/)
})
