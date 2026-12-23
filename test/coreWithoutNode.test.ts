/**
 * What the CLI does with a schema (check it, diff it into migrations, apply them) and the worker itself need no Node.js:
 * they bundle for a browser. What only Node can do is in src/node/platform.
 */
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {expect, it} from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundle = (contents: string) => build({
    stdin: {contents, resolveDir: root, loader: 'ts'},
    // a browser build fails on an import of a Node module
    bundle: true, write: false, format: 'esm', platform: 'browser', external: ['cloudflare:*'], logLevel: 'silent',
})

it('the core bundles without Node.js', async () => {
    const {errors, outputFiles} = await bundle(`
        export {$DatabaseNode} from './src/node/$DatabaseNode'
        export {generateMigrations} from './src/sql/schema/generateMigrations'
        export {databaseSettingsSchema} from './src/types/zod/databaseSettingsSchema'
        export * from './src/scaffolds/fields'
        export * from './src/worker'
    `)
    expect(errors).toEqual([])
    expect(outputFiles[0].text).toContain('generateMigrations')
})

it('and the check sees a Node module', async () => {
    await expect(bundle(`export * from './src/node/config'`)).rejects.toThrow(/Could not resolve "(node:)?fs"/)
})
