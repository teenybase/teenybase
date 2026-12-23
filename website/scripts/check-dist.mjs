#!/usr/bin/env node
// Checks the built site in dist/ the way a crawler sees it, and fails (exit 1)
// on any problem. Run by `npm run build` after postbuild.mjs.
//
//   node scripts/check-dist.mjs            check
//   node scripts/check-dist.mjs --table    check and print one row per page
//
// Every indexable HTML page (the landing page and each docs page, not the 404s
// or the hero fragments in assets/) must have: a <title> of at most 60
// characters and a meta description of at most 155, both unique; an absolute
// https://teenybase.com canonical equal to its own URL; og:title, og:description,
// og:url, og:image (+ width, height, alt) and twitter:card; exactly one <h1>;
// a lang attribute. Also checked: every og:image is a 1200×630 PNG under 300 KB
// in dist; every internal link and #anchor in every page resolves; the sitemap
// lists exactly the indexable pages; every page's markdown alternate exists;
// every link in llms.txt resolves.

import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const ORIGIN = 'https://teenybase.com'
const TABLE = process.argv.includes('--table')
const errors = []
// Known problems in synced pages (copies of the product docs, fixed at the source,
// not here): reported as warnings until the next sync fixes them. Remove an entry
// once it is fixed.
// Problems that come from the synced product docs and can only be fixed there: listed here as warnings
// until the product doc is fixed and re-synced (then remove the entry). Empty means none are known.
const KNOWN = {}
const fail = (page, msg) => errors.push(`${page}: ${msg}`)

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
const files = walk(DIST)
const htmlFiles = files.filter((f) => f.endsWith('.html') && !relative(DIST, f).startsWith('assets/'))
const urlOf = (file) => '/' + relative(DIST, file).replace(/\.html$/, '').replace(/(^|\/)index$/, '$1')

// Resolve a site path the way the Workers asset server does: /x, /x.html, /x/index.html.
function resolvePath(path) {
  const p = decodeURIComponent(path)
  for (const c of [p, `${p}.html`, join(p, 'index.html')]) {
    const f = join(DIST, c)
    if (f.startsWith(DIST) && existsSync(f) && statSync(f).isFile()) return f
  }
  return null
}

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(1).find((v) => v !== undefined)
const decode = (s) => s?.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
function metaOf(html, key) {
  for (const m of html.matchAll(/<meta\s[^>]*>/gi)) {
    const t = m[0]
    if (attr(t, 'name') === key || attr(t, 'property') === key) return decode(attr(t, 'content'))
  }
  return undefined
}
const idsCache = new Map()
function idsOf(file) {
  if (!idsCache.has(file)) idsCache.set(file, new Set([...readFileSync(file, 'utf8').matchAll(/\sid=(?:"([^"]+)"|'([^']+)')/g)].map((m) => decode(m[1] ?? m[2]))))
  return idsCache.get(file)
}
function pngSize(file) {
  const b = readFileSync(file)
  return b.toString('ascii', 1, 4) === 'PNG' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20), kb: b.length / 1024 } : null
}

const rows = []
const seen = { title: new Map(), description: new Map() }
for (const file of htmlFiles) {
  const html = readFileSync(file, 'utf8')
  const url = urlOf(file)
  const page = relative(DIST, file)
  const noindex = /<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html)
  const head = html.slice(0, html.indexOf('</head>'))
  const body = html.slice(html.indexOf('</head>'))

  // links and anchors: every page, indexable or not
  for (const m of html.matchAll(/\s(?:href|src|poster)=(?:"([^"]*)"|'([^']*)')/g)) {
    const raw = decode(m[1] ?? m[2])
    if (!raw || /^(https?:|mailto:|tel:|data:|javascript:|\/\/)/i.test(raw)) continue
    if (raw.startsWith('/api/')) continue // proxied to the demo backend by the Worker
    const [pathPart, hash] = raw.split('#')
    let target = file
    if (pathPart) {
      const abs = pathPart.startsWith('/') ? pathPart : new URL(pathPart, `https://x${url.endsWith('/') ? url : url.replace(/[^/]*$/, '')}`).pathname
      target = resolvePath(abs.split('?')[0])
      if (!target) { fail(page, `broken link ${raw}`); continue }
    }
    if (hash && target.endsWith('.html') && !idsOf(target).has(decodeURIComponent(hash))) fail(page, `broken anchor ${raw}`)
  }
  // structured data must at least parse, and carry the fields Google reads
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let ld
    try { ld = JSON.parse(m[1]) } catch (e) { fail(page, `JSON-LD does not parse: ${e.message}`); continue }
    const types = [].concat(ld['@type'])
    if (ld['@context'] !== 'https://schema.org') fail(page, `JSON-LD ${types} has no schema.org @context`)
    if (types.includes('TechArticle') && !(ld.headline && ld.image && ld.dateModified && ld.author)) fail(page, 'TechArticle without headline/image/dateModified/author')
    if (types.includes('BreadcrumbList') && !ld.itemListElement?.every((e, i) => e.position === i + 1 && e.name && e.item)) fail(page, 'BreadcrumbList item without position/name/item')
    if (types.includes('FAQPage') && !ld.mainEntity?.every((q) => q.name && q.acceptedAnswer?.text)) fail(page, 'FAQPage question without an answer')
  }
  if (noindex) continue

  const title = decode(head.match(/<title>([^<]*)<\/title>/)?.[1])
  const description = metaOf(head, 'description')
  const canonical = attr(head.match(/<link\s[^>]*rel="canonical"[^>]*>/)?.[0] ?? '', 'href')
  const ogImage = metaOf(head, 'og:image')
  const md = attr(head.match(/<link\s[^>]*type="text\/markdown"[^>]*>/)?.[0] ?? '', 'href')
  const h1 = (body.match(/<h1[\s>]/g) ?? []).length
  const lang = html.match(/<html[^>]*\slang="([^"]+)"/)?.[1]
  const want = ORIGIN + url
  if (!title) fail(page, 'no <title>'); else if (title.length > 60) fail(page, `title is ${title.length} chars: ${title}`)
  if (!description) fail(page, 'no meta description'); else if (description.length > 155) fail(page, `description is ${description.length} chars`)
  if (canonical !== want) fail(page, `canonical ${canonical} != ${want}`)
  for (const k of ['og:title', 'og:description', 'og:url', 'og:image:width', 'og:image:height', 'og:image:alt', 'twitter:card']) if (!metaOf(head, k)) fail(page, `no ${k}`)
  if (metaOf(head, 'og:url') !== want) fail(page, `og:url ${metaOf(head, 'og:url')} != ${want}`)
  if (h1 !== 1) fail(page, `${h1} <h1> elements`)
  if (!lang) fail(page, 'no lang on <html>')
  let og = null
  if (!ogImage?.startsWith(ORIGIN + '/')) fail(page, `og:image ${ogImage} is not on ${ORIGIN}`)
  else {
    const f = resolvePath(ogImage.slice(ORIGIN.length))
    og = f && pngSize(f)
    if (!og) fail(page, `og:image ${ogImage} is not a PNG in dist`)
    else if (og.w !== 1200 || og.h !== 630 || og.kb > 300) fail(page, `og:image is ${og.w}×${og.h}, ${og.kb.toFixed(0)} KB`)
  }
  if (md && !resolvePath(md)) fail(page, `markdown alternate ${md} missing`)
  if (url.startsWith('/docs') && !md) fail(page, 'no markdown alternate')
  for (const k of ['title', 'description']) {
    const v = k === 'title' ? title : description
    if (v && seen[k].has(v)) fail(page, `${k} duplicates ${seen[k].get(v)}`)
    else if (v) seen[k].set(v, page)
  }
  rows.push({ url, title, description, canonical: canonical === want, og: ogImage?.slice(ORIGIN.length), ogKb: og?.kb, h1, md: !!md })
}

// sitemap = the indexable pages
const sitemap = existsSync(join(DIST, 'sitemap.xml')) ? [...readFileSync(join(DIST, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]) : []
const pageUrls = new Set(rows.map((r) => ORIGIN + r.url))
for (const loc of sitemap) if (!pageUrls.has(loc)) fail('sitemap.xml', `${loc} is not an indexable page`)
for (const u of pageUrls) if (!sitemap.includes(u)) fail('sitemap.xml', `missing ${u}`)

// llms.txt links resolve
for (const f of ['llms.txt', 'llms-full.txt']) if (!existsSync(join(DIST, f))) fail(f, 'missing')
const llms = existsSync(join(DIST, 'llms.txt')) ? readFileSync(join(DIST, 'llms.txt'), 'utf8') : ''
// links in llms.txt and in the markdown copies (llms-full.txt has them all) resolve, anchors too
for (const f of ['llms.txt', 'llms-full.txt']) {
  const text = existsSync(join(DIST, f)) ? readFileSync(join(DIST, f), 'utf8') : ''
  for (const m of text.matchAll(/\]\((https:\/\/teenybase\.com[^)\s]*)\)/g)) {
    const [path, hash] = m[1].slice(ORIGIN.length).split('#')
    const target = resolvePath(path || '/')
    if (!target) fail(f, `broken link ${m[1]}`)
    else if (hash && target.endsWith('.html') && !idsOf(target).has(decodeURIComponent(hash))) fail(f, `broken anchor ${m[1]}`)
  }
}
if (!/^# .+\n\n> .+/.test(llms)) fail('llms.txt', 'does not start with an H1 and a blockquote summary')

if (TABLE) {
  const cut = (s, n) => (s ?? '').length > n ? s.slice(0, n - 1) + '…' : (s ?? '')
  console.log(`${'url'.padEnd(44)} ${'t'.padStart(2)} ${'d'.padStart(3)} can h1 md ${'og:image'.padEnd(38)} title`)
  for (const r of rows) console.log(`${cut(r.url, 44).padEnd(44)} ${String(r.title?.length).padStart(2)} ${String(r.description?.length).padStart(3)} ${r.canonical ? ' ok' : ' NO'} ${String(r.h1).padStart(2)} ${r.md ? 'ok' : '--'} ${cut(`${r.og} ${r.ogKb?.toFixed(0)}KB`, 38).padEnd(38)} ${r.title}`)
}
console.log(`check-dist: ${rows.length} indexable pages, ${htmlFiles.length - rows.length} noindex, sitemap ${sitemap.length} URLs, ${errors.length} problem(s)`)

const known = errors.filter((e) => KNOWN[e])
for (const e of known) console.warn(`  warning (known, fix in the product docs): ${e}: ${KNOWN[e]}`)
const real = errors.filter((e) => !KNOWN[e])
if (real.length) { for (const e of real) console.error('  ' + e); process.exit(1) }
