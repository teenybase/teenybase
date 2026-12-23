// When a source file last changed: its last git commit, or (uncommitted, or no
// git) the file's mtime. Used for the sitemap's <lastmod> and the docs pages'
// dateModified, so both say when the page content really changed.

import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// the repo's docs/, where synced pages come from
const DOCS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs')

const cache = new Map()
function git(file, args) {
  try {
    return execFileSync('git', ['log', ...args, '--format=%cI', '--', file], { cwd: dirname(file), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch { return '' }
}

/** @returns {{ modified: string, published: string | null }} ISO dates */
export function fileDates(file) {
  if (cache.has(file)) return cache.get(file)
  let modified = git(file, ['-1'])
  // a file with uncommitted changes changed after its last commit
  try {
    const dirty = execFileSync('git', ['status', '--porcelain', '--', file], { cwd: dirname(file), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    if (dirty) modified = ''
  } catch { /* not a git checkout */ }
  if (!modified) modified = statSync(file).mtime.toISOString()
  const published = git(file, ['--diff-filter=A', '--follow']).split('\n').filter(Boolean).pop() ?? null
  // normalised to UTC so dates from git (with offsets) and mtimes sort together
  const utc = (d) => (d ? new Date(d).toISOString() : null)
  const out = { modified: utc(modified), published: utc(published) }
  cache.set(file, out)
  return out
}

// A page's dates, counting the files it pulls in (VitePress `<!--@include: f-->`,
// Vite `import x from 'f?raw'`): it changed when any of them changed.
export function pageDates(file) {
  const src = readFileSync(file, 'utf8')
  // a synced page (gitignored, written at build) changed when its source did
  const synced = /^<!-- Synced from teenybase docs\/(\S+) /.exec(src)
  if (synced) return pageDates(resolve(DOCS, synced[1]))
  const own = fileDates(file)
  const deps = [...src.matchAll(/<!--@include:\s*(\S+?)\s*-->|from\s+['"]([^'"]+)\?raw['"]/g)].map((m) => resolve(dirname(file), m[1] ?? m[2]))
  const modified = [own.modified, ...deps.map((d) => pageDates(d).modified)].sort().pop()
  return { modified, published: own.published }
}
