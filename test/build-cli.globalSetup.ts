import {execFileSync} from 'node:child_process'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

// The CLI tests start bin/teeny.js, which imports dist/node/cli.js. It is built once here, before any test file
// runs: esbuild truncates the file and then writes it, so a rebuild in one test file while another starts the
// CLI could load an empty bundle (the CLI then exits 0 without output).
export default function setup() {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
    execFileSync('npm', ['run', 'js-node'], {cwd: repoRoot, stdio: 'pipe', shell: process.platform === 'win32'})
}
