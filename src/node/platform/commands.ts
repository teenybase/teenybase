/** The other programs the CLI runs to the end and waits for. Wrangler's own commands go through utils/wrangler-run.ts. */
import {execFileSync, execSync} from 'node:child_process'

/** Run a program; throws with its `status`, `stdout` and `stderr` when it fails. */
export function runSync(cmd: string, argv: string[], cwd: string): void {
    execFileSync(cmd, argv, {cwd, stdio: ['inherit', 'pipe', 'pipe']})
}

/** `git ls-files` of a folder: the paths from `root`, each ended by a NUL. Throws when git can't answer. */
export function gitListFiles(root: string, folder: string): string {
    return execFileSync('git', ['ls-files', '-z', '--', folder], {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']})
}

/** `npm install` (or pnpm, yarn, bun), with its output shown. */
export function installDependencies(packageManager: string, root: string): void {
    execSync(`${packageManager} install`, {cwd: root, stdio: 'inherit'})
}
