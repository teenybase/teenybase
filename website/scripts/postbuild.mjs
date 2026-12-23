#!/usr/bin/env node
// Runs after the landing and docs builds (npm run build) and writes the files
// that search engines and agents read, all from the real page list in
// docs/.vitepress/pages.mjs:
//
//   dist/docs/<page>.md     each docs page as clean Markdown (the HTML page's URL + .md;
//                           the docs home is /docs/index.md), linked from the page's
//                           <link rel="alternate" type="text/markdown">
//   dist/llms.txt           the llms.txt index (https://llmstxt.org): scripts/llms-intro.md
//                           plus every docs page, linking to the .md versions
//   dist/llms-full.txt      every docs page in one Markdown file
//   dist/sitemap.xml        the landing page and every docs page, lastmod from git (or mtime)
//
// scripts/check-dist.mjs then checks the result.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { META, ORIGIN, SIDEBAR, MORE, allPages } from '../docs/.vitepress/pages.mjs'
import { pageDates } from './lastmod.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DOCS = join(ROOT, 'docs')
const DIST = join(ROOT, 'dist')
if (!existsSync(join(DIST, 'docs', 'index.html'))) { console.error('postbuild: dist/docs is missing; run the landing and docs builds first'); process.exit(1) }

const fileOf = (route) => (route === '/' ? 'index' : route.slice(1)) + '.md'
const pageUrl = (route) => `${ORIGIN}/docs${route === '/' ? '/' : route}`
const mdUrl = (route) => `${ORIGIN}/docs/${fileOf(route)}`

// ── markdown ─────────────────────────────────────────────────────────
const FENCE = /^\s*(```+|~~~+)/
const decode = (s) => s.replace(/&#10;/g, '\n').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&')

// Resolve VitePress `<!--@include: path-->` lines (outside code fences).
function withIncludes(file) {
  const out = []
  let fence = null
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const f = line.match(FENCE)
    if (f && !fence) fence = f[1]
    else if (f && fence && line.trim().startsWith(fence)) fence = null
    const inc = !fence && line.match(/^\s*<!--@include:\s*(.+?)\s*-->\s*$/)
    out.push(inc ? withIncludes(resolve(dirname(file), inc[1])) : line)
  }
  return out.join('\n')
}

// The page source as plain Markdown: Vue/VitePress syntax resolved or removed,
// site links made absolute. Code fences are left exactly as written.
function toMarkdown(route) {
  const src = withIncludes(join(DOCS, fileOf(route)))
  const segs = []
  let buf = [], fence = null
  for (const line of src.split('\n')) {
    const f = line.match(FENCE)
    if (!fence && f) { segs.push({ code: false, text: buf.join('\n') }); buf = [line]; fence = f[1] }
    else if (fence && f && line.trim().startsWith(fence)) { buf.push(line); segs.push({ code: true, text: buf.join('\n') }); buf = []; fence = null }
    else buf.push(line)
  }
  segs.push({ code: !!fence, text: buf.join('\n') })

  const prose = (t) => t
    .replace(/<script setup>[\s\S]*?<\/script>\n?/g, '')
    .replace(/<!--[\s\S]*?-->\n?/g, '')
    .replace(/<CopyButton[^>]*\/>\n?/g, '')
    .replace(/<AgentPrompt\s+prompt="([^"]*)"\s*\/>/g, (_, p) => `> **Using a coding agent?** Paste this prompt:\n>\n${decode(p).split('\n').map((l) => `> ${l}`).join('\n')}`)
    .replace(/<span v-pre>([\s\S]*?)<\/span>/g, '$1')
    // ::: tip Title … ::: containers become blockquotes
    .replace(/^::: *(tip|info|warning|danger|details|note)\s*(.*)\n([\s\S]*?)\n:::[ \t]*$/gm, (_, kind, title, body) =>
      [`> **${title.trim() || kind[0].toUpperCase() + kind.slice(1)}**`, '>', ...body.split('\n').map((l) => (l ? `> ${l}` : '>'))].join('\n'))
    // site-relative links -> absolute page URLs
    .replace(/\]\((\/(?!\/)[^)\s]*)\)/g, (_, href) => `](${absolute(href)})`)
    .replace(/\n{3,}/g, '\n\n')
  return segs.map((s) => (s.code ? s.text : prose(s.text))).join('\n').trim() + '\n'
}
function absolute(href) {
  if (/^\/(media|fonts|og|llms)/.test(href) || href === '/') return ORIGIN + href
  const [path, hash] = href.split('#')
  const route = path.replace(/\.md$/, '').replace(/\/$/, '') || '/'
  return pageUrl(route) + (hash ? `#${hash}` : '')
}

const pages = allPages()
const dates = new Map(pages.map((p) => [p.link, pageDates(join(DOCS, fileOf(p.link)))]))
const day = (iso) => iso.slice(0, 10)

const INDEX_NOTE = `> Documentation index: ${ORIGIN}/llms.txt lists every teenybase docs page with a link to its Markdown version. All docs in one file: ${ORIGIN}/llms-full.txt`
const bodies = new Map()
for (const p of pages) {
  const m = META[p.link]
  const body = toMarkdown(p.link)
  bodies.set(p.link, body)
  const out = join(DIST, 'docs', fileOf(p.link))
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, `---
title: ${JSON.stringify(m.title)}
description: ${JSON.stringify(m.description)}
url: ${pageUrl(p.link)}
last_updated: ${day(dates.get(p.link).modified)}
---

${INDEX_NOTE}

${body}`)
}

// ── llms.txt ─────────────────────────────────────────────────────────
const sections = []
for (const g of SIDEBAR) {
  const items = [...g.items, ...MORE.filter((m) => m.section === g.text)]
  sections.push(`## ${g.text === 'Core Guides' ? 'Guides' : g.text}\n\n${items.map((i) => `- [${META[i.link].title}](${mdUrl(i.link)}): ${META[i.link].description}`).join('\n')}`)
}
const intro = readFileSync(join(ROOT, 'scripts', 'llms-intro.md'), 'utf8')
if (!intro.includes('<!--DOCS-->')) throw new Error('scripts/llms-intro.md has no <!--DOCS--> marker')
writeFileSync(join(DIST, 'llms.txt'), intro.replace('<!--DOCS-->', sections.join('\n\n')))

// ── llms-full.txt ────────────────────────────────────────────────────
const summary = intro.match(/^> .*$/m)[0]
writeFileSync(join(DIST, 'llms-full.txt'), `# teenybase documentation

${summary}

This file is every page of ${ORIGIN}/docs/ in one Markdown file, in the order of the docs sidebar. Each page starts with its URL. The index is ${ORIGIN}/llms.txt.

${pages.map((p) => `---\n\nSource: ${pageUrl(p.link)}\n\n${bodies.get(p.link)}`).join('\n')}`)

// ── sitemap.xml ──────────────────────────────────────────────────────
const landingDate = ['landing/page.html', 'landing/content.mjs'].map((f) => pageDates(join(ROOT, f)).modified).sort().pop()
const urls = [{ loc: `${ORIGIN}/`, lastmod: landingDate }, ...pages.map((p) => ({ loc: pageUrl(p.link), lastmod: dates.get(p.link).modified }))]
writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${day(u.lastmod)}</lastmod></url>`).join('\n')}
</urlset>
`)

const kb = (f) => `${(readFileSync(join(DIST, f)).length / 1024).toFixed(0)} KB`
console.log(`postbuild: ${pages.length} docs pages as .md, llms.txt (${kb('llms.txt')}), llms-full.txt (${kb('llms-full.txt')}), sitemap.xml (${urls.length} URLs)`)
