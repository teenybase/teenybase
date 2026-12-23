/** The local worker behind `deploy --local` and `exec --local` when no dev server answers: wrangler's, on workerd. */
import path from 'path'
import type {DatabaseSettings} from '../../types/config'
import {LOCAL_WORKER_SNAPSHOT, type CliContext} from '../cli-utils'

export interface LocalWorker {
    /** A request to the worker, by path or URL. */
    fetch(input: string, init?: RequestInit): Promise<Response>
    stop(): Promise<void>
}

export async function startLocalWorker(c: CliContext, config: DatabaseSettings): Promise<LocalWorker | undefined> {
    const built = c.buildLocal(config, undefined, false, false, true)
    if(!built){
        throw new Error('Unable to build and connect to local worker. Run "teeny dev --local" to check the errors.')
    }
    if(!c.options.local) return undefined

    c.logger.info('Setting up local database...')
    const entrypoint = path.resolve(c.root, c.wranglerConfig.config.config.main)
    // Imported here: loading wrangler registers SIGINT/SIGTERM handlers that call process.exit() right away, so a
    // static import made every command (including `teeny dev`, which relays signals to its wrangler child) exit on a
    // signal without stopping its children.
    const {unstable_dev} = await import('wrangler')
    const worker = await unstable_dev(entrypoint, {
        config: c.wranglerConfig.config.path,
        port: c.devServerPort,
        local: true,
        bundle: true,
        persistTo: c.localPersistPath,
        logLevel: c.devServerLogLevel,
        // like `teeny dev`, so another project's CLI run at the same time doesn't use this server
        vars: {TEENY_DEV_PROJECT: c.devProject},
        experimental: {
            disableExperimentalWarning: true,
        },
        // @ts-expect-error types are wrong
        tsconfig: c.createCustomTsconfigForWorker(config, LOCAL_WORKER_SNAPSHOT),
    })
    // undici's fetch types differ from the global ones; the values are compatible
    return worker as unknown as LocalWorker
}
