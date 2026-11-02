import {defineConfig} from 'vitest/config'

// Worker tests have their own config (test/worker/vitest.config.ts).
export default defineConfig({
    test: {
        globalSetup: ['test/build-cli.globalSetup.ts'],
    },
})
