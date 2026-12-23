#!/usr/bin/env node
// Renders the social preview cards (1200×630 PNG) into public/og/:
//   public/og/home.png             the landing page
//   public/og/docs.png             the fallback for a docs page whose card is missing or stale
//   public/og/docs/<route>.png     one per docs page (title, section, description from docs/.vitepress/pages.mjs)
// and public/og/manifest.json (route -> hash of the card's inputs). The build
// (config.ts) uses a page's own card only while its hash matches; otherwise it
// falls back to og/docs.png and postbuild prints a warning to re-run this.
//
//   npm run og                       render the cards that are missing or stale
//   npm run og -- --all              render every card again
//
// Needs a local Chromium or Chrome (CHROME_PATH, or the usual install paths).
// Nothing is fetched from another origin: the cards use the site's own fonts.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { META, allPages } from '../docs/.vitepress/pages.mjs'
import { HOME_CARD, cardHash, ogFile } from './og-card.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'og')
const ALL = process.argv.includes('--all')

const CHROME = [process.env.CHROME_PATH, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
  .find((p) => p && existsSync(p))
if (!CHROME) { console.error('og-images: no Chromium/Chrome found; set CHROME_PATH'); process.exit(1) }

const font = (f) => pathToFileURL(join(ROOT, 'public', 'fonts', f)).href
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const CSS = `
@font-face{font-family:Inter;src:url(${font('Inter.woff2')}) format("woff2");font-weight:100 900}
@font-face{font-family:Newsreader;src:url(${font('Newsreader-Italic.woff2')}) format("woff2");font-style:italic;font-weight:400 500}
*{box-sizing:border-box;margin:0}
html,body{width:1200px;height:630px;overflow:hidden}
body{background:#fcfcfb;color:#45454a;font-family:Inter,sans-serif;font-feature-settings:"cv11","ss01";-webkit-font-smoothing:antialiased;padding:30px}
.card{position:relative;height:100%;border:1px solid #e7e7e4;border-radius:14px;background:#fff;padding:52px 64px 48px;display:flex;flex-direction:column}
.top{display:flex;justify-content:space-between;align-items:baseline}
.brand{color:#1d1d20;font-weight:650;font-size:30px;letter-spacing:-.015em}
.brand span{color:#8b8b90;font-weight:450;margin-left:8px}
.sec{font:500 16px/1 ui-monospace,"SF Mono",Menlo,"DejaVu Sans Mono",monospace;letter-spacing:.08em;text-transform:uppercase;color:#8b8b90}
.mid{flex:1;display:flex;flex-direction:column;justify-content:center;gap:22px}
h1{color:#1d1d20;font-weight:600;letter-spacing:-.032em;line-height:1.06;text-wrap:balance;max-width:1000px}
h1 em{font-family:Newsreader,Georgia,serif;font-style:italic;font-weight:400;letter-spacing:-.01em;font-size:1.08em}
p{font-size:28px;line-height:1.38;max-width:980px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.bot{display:flex;justify-content:space-between;align-items:center;font:400 20px/1 ui-monospace,"SF Mono",Menlo,"DejaVu Sans Mono",monospace;color:#8b8b90}
.bot b{color:#1d1d20;font-weight:500}
.bot span{white-space:nowrap}
.cmd{border:1px solid #e7e7e4;border-radius:8px;padding:12px 16px;background:#fcfcfb;color:#1d1d20}
.cmd i{font-style:normal;color:#8b8b90}
.bar{position:absolute;left:-1px;top:56px;width:6px;height:64px;border-radius:0 4px 4px 0;background:#3b82f6}
`

function docsCard({ title, description, section, path }) {
  const size = title.length > 34 ? 60 : 72
  return `<!doctype html><meta charset="utf-8"><style>${CSS}</style>
<div class="card"><div class="bar"></div>
  <div class="top"><div class="brand">teenybase<span>docs</span></div><div class="sec">${esc(section)}</div></div>
  <div class="mid"><h1 style="font-size:${size}px">${esc(title)}</h1><p>${esc(description)}</p></div>
  <div class="bot"><span>teenybase.com<b>${esc(path)}</b></span>${path.length > 32 ? '' : '<span>Apache-2.0 · runs on your Cloudflare</span>'}</div>
</div>`
}

function homeCard() {
  return `<!doctype html><meta charset="utf-8"><style>${CSS}</style>
<div class="card"><div class="bar"></div>
  <div class="top"><div class="brand">teenybase<span>· a teeny tiny Supabase for your own Cloudflare account</span></div></div>
  <div class="mid"><h1 style="font-size:76px">${HOME_CARD.headlineHtml}</h1><p>${esc(HOME_CARD.lede)}</p></div>
  <div class="bot"><span class="cmd"><i>$ </i>${esc(HOME_CARD.command)}</span><span>teenybase.com · Apache-2.0</span></div>
</div>`
}

const work = mkdtempSync(join(tmpdir(), 'teeny-og-'))
function render(html, out) {
  const page = join(work, 'card.html')
  writeFileSync(page, html)
  mkdirSync(dirname(out), { recursive: true })
  execFileSync(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--default-background-color=00000000', '--window-size=1200,630', `--screenshot=${out}`, pathToFileURL(page).href], { stdio: 'pipe' })
  const kb = statSync(out).size / 1024
  if (kb > 300) throw new Error(`${out} is ${kb.toFixed(0)} KB (limit 300 KB)`)
  return kb
}

const manifestFile = join(OUT, 'manifest.json')
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {}
const jobs = [
  { key: '/', file: join(OUT, 'home.png'), html: homeCard, hash: cardHash(HOME_CARD) },
  { key: '/docs/*', file: join(OUT, 'docs.png'), hash: cardHash({ fallback: 1 }),
    html: () => docsCard({ title: 'teenybase documentation', description: 'Guides, recipes and reference for teenybase: a backend on Cloudflare Workers and D1 defined in one TypeScript file.', section: 'docs', path: '/docs/' }) },
]
for (const p of allPages()) {
  const m = META[p.link]
  if (!m) throw new Error(`no META entry for ${p.link} in docs/.vitepress/pages.mjs`)
  const inputs = { title: m.title, description: m.description, section: p.link === '/' ? 'Introduction' : p.section, path: '/docs' + (p.link === '/' ? '/' : p.link) }
  jobs.push({ key: inputs.path, file: join(ROOT, 'public', ogFile(p.link)), hash: cardHash(inputs), html: () => docsCard(inputs) })
}

let made = 0
for (const j of jobs) {
  if (!ALL && manifest[j.key] === j.hash && existsSync(j.file)) continue
  const kb = render(j.html(), j.file)
  manifest[j.key] = j.hash
  made++
  console.log(`og: ${j.file.slice(ROOT.length + 1)} (${kb.toFixed(0)} KB)`)
}
for (const k of Object.keys(manifest)) if (!jobs.some((j) => j.key === k)) delete manifest[k]
writeFileSync(manifestFile, JSON.stringify(Object.fromEntries(Object.entries(manifest).sort()), null, 2) + '\n')
console.log(`og: ${made} card(s) rendered, ${jobs.length - made} up to date`)
