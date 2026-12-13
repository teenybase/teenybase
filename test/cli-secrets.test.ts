import {beforeEach, describe, expect, it} from 'vitest'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import dotenv from 'dotenv'
import {fileURLToPath} from 'node:url'

// `teeny secrets --upload --only` and `--set`, run through the CLI against a stand-in wrangler that records each
// call and the secrets file `secret bulk` was given.

const teenyBin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'teeny.js')
const FAKE_WRANGLER = `
const fs = require('node:fs')
const args = process.argv.slice(2)
if (args[0] === 'secret' && args[1] === 'bulk') {
    const file = args.find(a => a.endsWith('.json'))
    fs.appendFileSync(process.env.FAKE_WRANGLER_LOG, fs.readFileSync(file, 'utf8').replace(/\\s+/g, '') + '\\n')
}
`

let root: string
let log: string
beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'teeny-secrets-test-'))
    log = path.join(root, 'bulk.log')
    fs.mkdirSync(path.join(root, 'node_modules', 'wrangler'), {recursive: true})
    fs.writeFileSync(path.join(root, 'node_modules', 'wrangler', 'package.json'), JSON.stringify({name: 'wrangler', version: '4.150.0', bin: {wrangler: 'bin.cjs'}}))
    fs.writeFileSync(path.join(root, 'node_modules', 'wrangler', 'bin.cjs'), FAKE_WRANGLER)
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({name: 'proj', private: true}))
    fs.writeFileSync(path.join(root, 'wrangler.jsonc'), JSON.stringify({name: 'my-app', main: 'src/index.ts', compatibility_date: '2026-10-01',
        d1_databases: [{binding: 'PRIMARY_DB', database_name: 'd', database_id: 'x', migrations_dir: 'migrations'}]}))
    fs.writeFileSync(path.join(root, '.prod.vars'), 'ADMIN_SERVICE_TOKEN=t\nA=1\nB=2\n')
})

const teeny = (args: string[], input?: string) => {
    const r = spawnSync('node', [teenyBin, 'secrets', '--remote', '--root', root, ...args], {
        input, encoding: 'utf8',
        env: {...process.env, FORCE_COLOR: '0', FAKE_WRANGLER_LOG: log, CLOUDFLARE_ACCOUNT_ID: '54a8b3f340ea84bd4ae038cda74c82fb'},
    })
    return {status: r.status, out: r.stdout + r.stderr}
}
const uploads = () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : []
const prodVars = () => fs.readFileSync(path.join(root, '.prod.vars'), 'utf8')

describe('teeny secrets', () => {
    it('--upload --only uploads just the named entries of .prod.vars', () => {
        expect(teeny(['--upload', '--only', 'A,B', '--yes']).status).toBe(0)
        expect(uploads()).toEqual([{A: '1', B: '2'}])
    })

    it('--set uploads the value from stdin and saves it in .prod.vars', () => {
        const r = teeny(['--set', 'B', '--yes'], 'new-b\n')
        expect(r.status).toBe(0)
        expect(uploads()).toEqual([{B: 'new-b'}])
        expect(prodVars()).toBe('ADMIN_SERVICE_TOKEN=t\nA=1\nB=new-b\n')
    })

    it('--set updates the declaration dotenv reads when a name appears twice', () => {
        fs.writeFileSync(path.join(root, '.prod.vars'), 'ADMIN_SERVICE_TOKEN=t\nB=first\nB=current\n')
        expect(teeny(['--set', 'B', '--yes'], 'new').status).toBe(0)
        expect(dotenv.parse(prodVars()).B).toBe('new')
        expect(teeny(['--upload', '--only', 'B', '--yes']).status).toBe(0)
        expect(uploads()).toEqual([{B: 'new'}, {B: 'new'}])
    })

    it('--set replaces a multi-line value whole, keeping the other entries', () => {
        fs.writeFileSync(path.join(root, '.prod.vars'), 'ADMIN_SERVICE_TOKEN=t\nOTHER=correct\nB="old\nOTHER=embedded\n"\nC=3\n')
        expect(teeny(['--set', 'B', '--yes'], 'new').status).toBe(0)
        expect(dotenv.parse(prodVars())).toEqual({ADMIN_SERVICE_TOKEN: 't', OTHER: 'correct', B: 'new', C: '3'})
    })

    it('--set adds a new name to .prod.vars', () => {
        expect(teeny(['--set', 'NEW_KEY', '--yes'], 'v').status).toBe(0)
        expect(uploads()).toEqual([{NEW_KEY: 'v'}])
        expect(prodVars()).toContain('NEW_KEY=v')
    })

    it.each(['p@ss w0rd#1', 'abc #def', ' padded ', '"quoted"', "it's #1", `a'b"c#d`, 'back\\nslash#', 'x=y', '$HOME#1'])('--set saves %j so a later --upload sends the same value', (value) => {
        expect(teeny(['--set', 'B', '--yes'], value).status).toBe(0)
        expect(teeny(['--upload', '--only', 'B', '--yes']).status).toBe(0)
        // the stand-in wrangler drops spaces from the file it records, so compare without them
        const sent = uploads().map(u => u.B)
        expect(sent).toEqual([value.replace(/\s+/g, ''), value.replace(/\s+/g, '')])
        expect(dotenv.parse(prodVars()).B).toBe(value)
        expect(dotenv.parse(prodVars())).toMatchObject({ADMIN_SERVICE_TOKEN: 't', A: '1'})
    })

    it('--set refuses a value .prod.vars cannot hold, before uploading it', () => {
        const r = teeny(['--set', 'B', '--yes'], `'a"b\`c#d`)
        expect(r.status).not.toBe(0)
        expect(r.out).toMatch(/can't be saved in a dotenv file/)
        expect(uploads()).toEqual([])
        expect(prodVars()).toContain('B=2\n')
    })

    it('refuses unknown names, a multi-line value, and mixed or misplaced options, uploading nothing', () => {
        expect(teeny(['--upload', '--only', 'Z', '--yes']).out).toMatch(/Not in \.prod\.vars: Z/)
        expect(teeny(['--set', 'C', '--yes'], 'a\nb\n').out).toMatch(/has a line break/)
        expect(teeny(['--set', 'C', '--yes'], '').out).toMatch(/No value for C/)
        expect(teeny(['--only', 'A']).out).toMatch(/--only goes with --upload/)
        expect(teeny(['--set', 'A', '--upload', '--yes'], 'x').out).toMatch(/either --set NAME or --upload/)
        expect(teeny(['--set', 'not-a-name', '--yes'], 'x').out).toMatch(/needs a secret name/)
        expect(uploads()).toEqual([])
        expect(prodVars()).toBe('ADMIN_SERVICE_TOKEN=t\nA=1\nB=2\n')
    })
})
