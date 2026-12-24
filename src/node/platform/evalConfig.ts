/** Runs a JS/TS config file (teenybase.ts) on Node.js: esbuild bundles it, `import()` loads the result. */
import path from 'path'
import * as fs from 'fs'
import {pathToFileURL} from 'url'
import * as esbuild from 'esbuild'
import type {LogLevel} from '../logger'
import {findNearestNodeModules} from '../utils'

/** The default export of a config file. */
export async function evalConfigFile(fileName: string, logLevel?: LogLevel): Promise<any> {
    return loadConfigFromBundledFile(await bundleCode(fileName, logLevel), fileName)
}

async function bundleCode(fileName: string, logLevel?: LogLevel) {
    const options: esbuild.BuildOptions = {
        entryPoints: [fileName],
        bundle: true,
        write: false,
        // resolveExtensions: ['.ts', '.js', '.json'],
        minify: false,
        logLevel: logLevel === 'warn' ? 'warning' : logLevel,
        platform: 'node',
        allowOverwrite: false,
        sourcemap: false,
        format: 'esm',
        target: 'esnext',
        // format: OutputFormat.ESM,
        // mainFields: ['module', 'main'],
        banner: {
            "js": "import { createRequire } from 'module'; const require = createRequire(import.meta.url);"
        },
    }
    const built = await esbuild.build(options)
    const bundledCode = built.outputFiles?.[0].text
    if(!bundledCode) throw new Error('Failed to load code - ' + fileName)
    return bundledCode;
}

async function loadConfigFromBundledFile(bundle: string, fileName: string){
    // packages/vite/src/node/config.ts:loadConfigFromBundledFile
    const nodeModulesDir = findNearestNodeModules(path.dirname(fileName))
    if (nodeModulesDir) {
        await fs.promises.mkdir(path.resolve(nodeModulesDir, '.teeny-temp/'), {
            recursive: true,
        })
    }
    const hash = `timestamp-${Date.now()}-${Math.random().toString(16).slice(2)}`
    const tempFileName = nodeModulesDir
        ? path.resolve(
            nodeModulesDir,
            `.teeny-temp/${path.basename(fileName)}.${hash}.mjs`,
        )
        : `${fileName}.${hash}.mjs`
    await fs.promises.writeFile(tempFileName, bundle)
    try {
        return (await import(pathToFileURL(tempFileName).href)).default
    } finally {
        fs.unlink(tempFileName, () => {}) // Ignore errors
    }
}
