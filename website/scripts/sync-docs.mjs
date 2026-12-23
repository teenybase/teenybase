#!/usr/bin/env node
// Copy the teenybase package docs into this VitePress site.
//
//   node scripts/sync-docs.mjs [sourceDocsDir]
//
// sourceDocsDir defaults to ../docs, the package docs at the root of this repo.
// They are the source of truth: `npm run build` / `dev` run this script first, and
// the synced pages are gitignored (website/.gitignore lists them), so never edit
// one (each starts with a "Synced from" comment).
//
// What the script does to each mapped file:
//   1. Rewrites relative markdown links outside code fences:
//      - a link to a mapped doc (`cli.md`, `./cli.md#logs-name`) becomes the
//        site route (`/reference/cli#logs-name`; VitePress adds the /docs/ base),
//        and its anchor (and same-page `#anchor` links) is re-slugified the way
//        VitePress builds heading ids;
//      - any other relative link (`../README.md`, `../SECURITY.md`, a doc that is
//        not mapped) becomes an absolute GitHub URL under GITHUB_BLOB, resolved
//        against the repo's docs/ folder.
//   2. Drops whole-line HTML comments outside code fences (authoring notes).
//   3. Inserts the site's "Using a coding agent?" prompt after the intro
//      paragraph for pages that have one in MAP.
//   4. Wraps prose `{{ ... }}` (and inline code holding one) in a v-pre span so Vue does not
//      treat it as an interpolation.
// It fails (exit 1) if a source file is missing.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DOCS_OUT = path.join(SITE_ROOT, 'docs')
const SRC_DIR = path.resolve(process.argv[2] ?? path.join(SITE_ROOT, '..', 'docs'))
const GITHUB_BLOB = 'https://github.com/teenybase/teenybase/blob/main/'

// source file (in sourceDocsDir) -> site page (in docs/), plus optional agent prompt
const MAP = [
  {
    src: 'getting-started.md', dest: 'getting-started.md',
    agentPrompt: [
      'I want to set up a teenybase backend. Use `npx teenybase <command>` (never `npx teeny`).',
      '- New project: `npx teenybase create my-app -t with-auth -y && cd my-app`',
      '- Existing project: `npm install teenybase hono && npm install -D wrangler @cloudflare/workers-types typescript && npx teenybase init -y`',
      'Then run `npx teenybase deploy --local --yes` to apply migrations and `npx teenybase dev` to start the dev server at http://localhost:8787.',
      'If I describe what I am building, infer the tables, fields, auth setup and access rules, edit teenybase.ts, then re-run `npx teenybase deploy --local --yes`.',
      'Docs: https://teenybase.com/docs/getting-started',
    ],
  },
  { src: 'why-teenybase.md', dest: 'why-teenybase.md' },
  {
    src: 'frontend-guide.md', dest: 'frontend-guide.md',
    agentPrompt: [
      'I am building a frontend that talks to a teenybase API. The local base URL is http://localhost:8787/api/v1.',
      'Set up sign-up (include `passwordConfirm`), login, token refresh and CRUD (list, select, insert, update, edit, delete) with fetch.',
      'Follow the API conventions in https://teenybase.com/docs/frontend-guide',
    ],
  },
  {
    src: 'existing-hono-project.md', dest: 'existing-hono-project.md',
    agentPrompt: [
      'I have an existing Hono + Cloudflare Workers project. Add teenybase to it by following https://teenybase.com/docs/existing-hono-project step by step.',
      'Start with `npx teenybase init -y` to generate only the missing files, then wire `teenyHono()` from `teenybase/worker` into src/index.ts.',
      'Verify with `npx teenybase deploy --local --yes` and `npx teenybase dev`.',
    ],
  },
  { src: 'oauth-guide.md', dest: 'oauth-guide.md' },
  { src: 'config-reference.md', dest: 'reference/config-reference.md' },
  { src: 'api-endpoints.md', dest: 'reference/api-endpoints.md' },
  {
    src: 'cli.md', dest: 'reference/cli.md',
    agentPrompt: [
      'I am using teenybase. Run the CLI as `npx teenybase <command>` (or `teeny <command>` after `npm i -g teenybase`; never `npx teeny`). Key commands:',
      '- `npx teenybase create <name> -t with-auth -y`: scaffold a new project',
      '- `npx teenybase deploy --local --yes`: generate and apply migrations locally',
      '- `npx teenybase dev`: start the local dev server',
      '- `npx teenybase deploy --remote --yes`: deploy to my Cloudflare account (after `npx wrangler login`)',
      '- `npx teenybase exec <route> --local`: run an API route with the admin token',
      '- `npx teenybase logs`: stream logs from the deployed worker',
      'Full reference: https://teenybase.com/docs/reference/cli',
    ],
  },
  { src: 'actions-guide.md', dest: 'reference/actions-guide.md' },
  { src: 'cost-breakdown.md', dest: 'reference/cost-breakdown.md' },
  { src: 'troubleshooting.md', dest: 'reference/troubleshooting.md' },
  { src: 'security.md', dest: 'reference/security.md' },
  {
    src: 'recipes.md', dest: 'guides/recipes.md',
    agentPrompt: [
      'I have a teenybase project and want to add a feature using one of the standard patterns (counter, soft delete, RBAC, blog, file uploads, upsert, full-text search, aggregation, leaderboard, email verification, cascading delete, key-value store, rate limiting, scheduled cleanup).',
      'Use the copy-paste configs in https://teenybase.com/docs/guides/recipes, implement the pattern I describe in teenybase.ts, then run `npx teenybase deploy --local --yes`.',
    ],
  },
  {
    src: 'recipe-full-app.md', dest: 'recipes/full-app.md',
    agentPrompt: [
      'I want to build a full CRUD app with teenybase. Use https://teenybase.com/docs/recipes/full-app as the starting point:',
      'copy its teenybase.ts and src/index.ts into my project, rename the "notes" table to match my domain, update appName, appUrl and the email config,',
      'then run `npx teenybase deploy --local --yes` and `npx teenybase dev` to test it.',
    ],
  },
]

const routeFor = new Map(MAP.map(m => [m.src, '/' + m.dest.replace(/\.md$/, '')]))

const FENCE_RE = /^\s*(```|~~~)/

// Split a markdown document into prose and fenced-code segments so rewrites
// only touch prose.
function segments(md) {
  const out = []
  let buf = []
  let inFence = null
  for (const line of md.split('\n')) {
    const m = line.match(FENCE_RE)
    if (!inFence && m) {
      if (buf.length) out.push({ code: false, lines: buf })
      buf = [line]
      inFence = m[1]
    } else if (inFence && m && m[1] === inFence && line.trim().startsWith(inFence)) {
      buf.push(line)
      out.push({ code: true, lines: buf })
      buf = []
      inFence = null
    } else {
      buf.push(line)
    }
  }
  if (buf.length) out.push({ code: Boolean(inFence), lines: buf })
  return out
}

// The package docs use GitHub heading anchors (`email-oauth--more`,
// `respond_with_errors`, `1-sign-up`); VitePress slugifies headings
// differently (`email-oauth-more`, `respond-with-errors`, `_1-sign-up`).
// Re-slugify the anchor with VitePress's rules (@mdit-vue/shared slugify).
function vitepressSlug(text) {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036F]/g, '')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'\u201c\u201d\u2018\u2019<>,.?/]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^(\d)/, '_$1')
    .toLowerCase()
}

// A GitHub anchor has already lost what VitePress turns into a dash (`db.onSignIn` -> `dbonsignin`, VitePress
// `db-onsignin`), so it is looked up by heading: each heading of the source doc gives its GitHub and its VitePress slug.
const headingSlugs = new Map()
function slugsOf(srcName) {
  if (headingSlugs.has(srcName)) return headingSlugs.get(srcName)
  const map = new Map()
  const file = path.join(SRC_DIR, srcName)
  if (fs.existsSync(file)) {
    let fence = false
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence
      const m = !fence && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
      if (!m) continue
      const text = m[1].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`/g, '').replace(/<[^>]+>/g, '')
      const github = text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
      if (!map.has(github)) map.set(github, vitepressSlug(text))
    }
  }
  headingSlugs.set(srcName, map)
  return map
}

// Re-slugify the anchor of a link into `srcName` (a heading found there, else VitePress's rules on the GitHub slug).
function vitepressAnchor(hash, srcName) {
  if (!hash) return ''
  const github = decodeURIComponent(hash.slice(1))
  return '#' + (slugsOf(srcName).get(github) ?? vitepressSlug(github))
}

function rewriteTarget(target, srcFile, warnings) {
  if (target.startsWith('#')) return vitepressAnchor(target, srcFile) // same-page anchor
  if (/^([a-z][a-z0-9+.-]*:|\/)/i.test(target)) return target // absolute URL, site-absolute
  const hashAt = target.indexOf('#')
  const file = hashAt === -1 ? target : target.slice(0, hashAt)
  const hash = hashAt === -1 ? '' : target.slice(hashAt)
  const normalized = path.posix.normalize(file) // strips ./
  if (routeFor.has(normalized)) return routeFor.get(normalized) + vitepressAnchor(hash, normalized)
  // Anything else: resolve against the repo's docs/ folder and link to GitHub.
  const repoPath = path.posix.normalize(path.posix.join('docs', normalized))
  if (repoPath.startsWith('..')) {
    warnings.push(`${srcFile}: link "${target}" points outside the repo, left unchanged`)
    return target
  }
  if (normalized.endsWith('.md') && !normalized.includes('/')) {
    warnings.push(`${srcFile}: "${target}" is a doc that is not mapped to a site page; linked to GitHub`)
  }
  return GITHUB_BLOB + repoPath + hash
}

// Inline code spans are protected from link/interpolation rewrites. Vue still interpolates `{{ }}` inside them,
// so such a span is wrapped in a v-pre span as a whole.
function mapOutsideInlineCode(line, fn) {
  return line.split(/(`+[^`]*`+)/).map((part, i) => (i % 2 === 1 ? (part.includes('{{') ? `<span v-pre>${part}</span>` : part) : fn(part))).join('')
}

function transformProse(lines, srcFile, warnings) {
  const out = []
  for (const line of lines) {
    if (/^\s*<!--.*-->\s*$/.test(line)) continue
    out.push(mapOutsideInlineCode(line, text => text
      .replace(/\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g, (_, t, title) => `](${rewriteTarget(t, srcFile, warnings)}${title})`)
      .replace(/\{\{[\s\S]*?\}\}/g, m => `<span v-pre>${m}</span>`)))
  }
  return out
}

function escapeAttr(s) {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function insertAgentPrompt(lines, promptLines) {
  const tag = `<AgentPrompt prompt="${promptLines.map(escapeAttr).join('&#10;')}" />`
  // After the H1, skip blank lines, then the first paragraph/blockquote.
  let i = lines.findIndex(l => /^# /.test(l))
  if (i === -1) return [tag, '', ...lines]
  i++
  while (i < lines.length && lines[i].trim() === '') i++
  while (i < lines.length && lines[i].trim() !== '' && !/^(#|---|```)/.test(lines[i])) i++
  return [...lines.slice(0, i), '', tag, ...lines.slice(i)]
}

function syncOne(entry, warnings) {
  const srcPath = path.join(SRC_DIR, entry.src)
  if (!fs.existsSync(srcPath)) throw new Error(`missing source file: ${srcPath}`)
  const md = fs.readFileSync(srcPath, 'utf8').replace(/\r\n/g, '\n')
  let lines = segments(md).flatMap(seg => (seg.code ? seg.lines : transformProse(seg.lines, entry.src, warnings)))
  if (entry.agentPrompt) lines = insertAgentPrompt(lines, entry.agentPrompt)
  const header = `<!-- Synced from teenybase docs/${entry.src} by scripts/sync-docs.mjs. Edit the source; \`npm run build\` and \`npm run dev\` sync it. -->`
  const outPath = path.join(DOCS_OUT, entry.dest)
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  const body = header + '\n\n' + lines.join('\n').replace(/\n*$/, '\n')
  const changed = !fs.existsSync(outPath) || fs.readFileSync(outPath, 'utf8') !== body
  fs.writeFileSync(outPath, body)
  return changed
}

if (!fs.existsSync(SRC_DIR)) {
  console.error(`source docs dir not found: ${SRC_DIR}`)
  process.exit(1)
}
const warnings = []
let changedCount = 0
for (const entry of MAP) {
  const changed = syncOne(entry, warnings)
  if (changed) changedCount++
  console.log(`${changed ? 'updated  ' : 'unchanged'} docs/${entry.dest} <- ${entry.src}`)
}
const unmapped = fs.readdirSync(SRC_DIR).filter(f => f.endsWith('.md') && !routeFor.has(f))
if (unmapped.length) warnings.push(`source docs not mapped to a site page: ${unmapped.join(', ')}`)
for (const w of warnings) console.warn(`warning: ${w}`)
console.log(`${changedCount}/${MAP.length} pages updated from ${SRC_DIR}`)
