// Imports the hero figure variants into landing/heroes/.
//
// Each variant is drawn by its own build (an anatomy-kit build.mjs under
// the anatomy-kit site sketches, <variant>/) into a self-contained
// page.html. This script takes that built page apart:
//
//   heroes/kit.css          the anatomy kit's CSS, shared by every variant
//   heroes/<id>/hero.html   the figure, its tour steps and live region
//   heroes/<id>/hero.css    the variant's CSS, scoped under .hv-<id>
//   heroes/<id>/hero.js     the variant's script, as `export function mount(root)`
//
// It also turns the variant's accent (Cloudflare orange, #f48120, and the tints
// and shades derived from it) into var(--accent) and color-mix() of it, so the
// page's accent switch recolours the figure. Variants already drawn in
// var(--accent) (B5) are left as they are.
//
//   node landing/import-heroes.mjs [path/to/site-sketches]
//
// Re-run it after rebuilding a variant; commit the files it writes.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))
const SKETCHES = resolve(process.argv[2] ?? join(HERE, "../../teenybase/tmp/site-sketches"))
const OUT = join(HERE, "heroes")

// What to keep from each variant's page: the figure and its tour, not the
// variant's own headline, lede or fact line (the landing page has its own).
const VARIANTS = {
  b1: { dir: "b1-path", accentize: true, keep: [['<figure class="iso-figure">', "</figure>"]], styles: [1] },
  b2: { dir: "b2-inside", accentize: true, keep: [['<div class="b2">', '</p></div><p class="facts">', -"<p class=\"facts\">".length]], styles: [1] },
  b3: { dir: "b3-simple", accentize: true, keep: [['<figure class="iso-figure">', "</ol>"]], styles: [1, 3] },
  b4: {
    dir: "b4-sheets", accentize: true, keep: [['<figure class="iso-figure">', "</ol>"], ['<p class="sr"', "</p>"]], styles: [1, 2],
    // The flying sheets are shaded per frame in script, with the orange tint as
    // rgb() numbers. Shade them from the page's --accent instead: the same
    // tint amounts (fraction of the accent over white), read from the live value.
    patch: [[
      "if (acc) return facing ? `rgb(253,${Math.round(222 + 20 * li)},${Math.round(196 + 30 * li)})` : `rgb(246,${Math.round(178 + 20 * li)},${Math.round(128 + 24 * li)})`",
      "if (acc) { const p = facing ? 0.265 - 0.135 * li : 0.57 - 0.108 * li; return `rgb(${accentRgb().map((c) => Math.round(255 + (c - 255) * p)).join(\",\")})` }",
    ]],
    prelude: `// the page's accent as [r, g, b], re-read when the design switcher changes it
let accentCache = null
new MutationObserver(() => { accentCache = null }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-accent"] })
function accentRgb() {
  if (accentCache) return accentCache
  const v = getComputedStyle(heroRoot).getPropertyValue("--accent").trim()
  const m = v.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
  accentCache = m ? m.slice(1).map((h) => parseInt(h, 16)) : [0xf4, 0x81, 0x20]
  return accentCache
}
`,
  },
  b5: { dir: "b5-switchboard", accentize: false, wrap: ['<div class="b5" data-mode="mono">', "</div>"], keep: [['<figure class="iso-figure">', "</ol>"], ['<p class="sr"', "</p>"]], styles: [1] },
}

// ── colour: the accent and its tints ──────────────────────────────────
const ACCENT = [0xf4, 0x81, 0x20]
const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [(h * 60 + 360) % 360, s, l]
}
// The accent's family: saturated oranges. Kit reds (#e5484d, #ff6b6b) sit near 0° and stay.
const isAccentFamily = (h) => { const [hue, s] = hsl(rgb(h)); return s > 0.35 && hue >= 15 && hue <= 45 }
// Express a colour as the accent mixed with white (a tint) or black (a shade), whichever fits.
function mixOf(hex) {
  const c = rgb(hex)
  const fit = (base) => {
    let num = 0, den = 0
    for (let i = 0; i < 3; i++) { num += (c[i] - base[i]) * (ACCENT[i] - base[i]); den += (ACCENT[i] - base[i]) ** 2 }
    const p = Math.max(0, Math.min(1, num / den))
    const err = c.reduce((e, v, i) => e + (v - (base[i] + (ACCENT[i] - base[i]) * p)) ** 2, 0)
    return { p, err }
  }
  const w = fit([255, 255, 255]), k = fit([0, 0, 0])
  const best = w.err <= k.err ? { ...w, to: "white" } : { ...k, to: "black" }
  const pct = Math.round(best.p * 100)
  return pct >= 99 ? "var(--accent)" : `color-mix(in srgb,var(--accent) ${pct}%,${best.to})`
}
const accentize = (text) => text.replace(/#([0-9a-fA-F]{6})\b/g, (m, h) => (isAccentFamily(h) ? mixOf(h) : m))

// ── CSS scoping ───────────────────────────────────────────────────────
// Prefix every selector with the variant's root, so five variants can share
// one page. Page-level rules (the variant's body, page width, headline) go.
function scopeSelector(sel, root) {
  const s = sel.trim()
  if (!s) return null
  if (/^(html|body|\*)(\b|$)/.test(s) && !/^body\.iso/.test(s)) return null
  if (/^\.iso-page\b|^\.b3-main\b|^\.b3-page\b|^\.b3-hero\b/.test(s)) return null
  if (s === ":root" || /^(body)?\.iso(\[data-theme="light"\])?$/.test(s)) return root
  return `${root} ${s}`
}
function scopeCss(css, root) {
  let out = "", i = 0
  while (i < css.length) {
    const open = css.indexOf("{", i)
    if (open < 0) break
    const head = css.slice(i, open).trim()
    // find the matching close brace
    let depth = 1, j = open + 1
    while (j < css.length && depth) { if (css[j] === "{") depth++; else if (css[j] === "}") depth--; j++ }
    const body = css.slice(open + 1, j - 1)
    i = j
    const cleanHead = head.replace(/\/\*[\s\S]*?\*\//g, "").trim()
    if (cleanHead.startsWith("@media") || cleanHead.startsWith("@supports")) {
      const inner = scopeCss(body, root)
      if (inner.trim()) out += `${cleanHead}{${inner}}\n`
    } else if (cleanHead.startsWith("@")) {
      out += `${cleanHead}{${body}}\n` // @property, @keyframes: global by nature
    } else {
      const sels = cleanHead.split(",").map((s) => scopeSelector(s, root)).filter(Boolean)
      // the page owns --accent: never let a variant set it (that would also be a cycle once accentized)
      const decls = body.replace(/(^|;)\s*--accent\s*:[^;]*/g, "$1").replace(/^;+/, "")
      if (sels.length && decls.trim()) out += `${sels.join(",")}{${decls}}\n`
    }
  }
  return out
}

// ── script: a mount(root) function ────────────────────────────────────
function moduleOf(js, id) {
  const body = js
    .replace(/\bdocument\.querySelectorAll\(/g, "heroRoot.querySelectorAll(")
    .replace(/\bdocument\.querySelector\(/g, "heroRoot.querySelector(")
  if (/\bdocument\.(getElementById|body|getElementsBy)/.test(body)) throw new Error(`${id}: script reaches outside its root`)
  if (/\bheroRoot\b/.test(js)) throw new Error(`${id}: the script already uses the name heroRoot`)
  return `// Built by landing/import-heroes.mjs from the ${id.toUpperCase()} variant's page.html. Do not edit by hand.\nexport function mount(heroRoot) {\n${body}\n}\n`
}

// ── go ────────────────────────────────────────────────────────────────
const slice = (s, [from, to, back = 0]) => {
  const a = s.indexOf(from)
  if (a < 0) throw new Error(`missing ${from}`)
  const b = s.indexOf(to, a)
  if (b < 0) throw new Error(`missing ${to}`)
  return s.slice(a, b + to.length + back)
}
mkdirSync(OUT, { recursive: true })
let kit = null
const done = []
for (const [id, v] of Object.entries(VARIANTS)) {
  const file = join(SKETCHES, v.dir, "page.html")
  if (!existsSync(file)) { console.log(`${id}: no ${file}, skipped`); continue }
  const page = readFileSync(file, "utf8")
  const main = page.slice(page.indexOf("<main"))
  const styles = [...page.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1])
  const scripts = [...main.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1])
  if (!kit) kit = styles[0]
  const root = `.hv-${id}`
  let html = v.keep.map((k) => slice(main, k)).join("")
  if (v.wrap) html = v.wrap[0] + html + v.wrap[1]
  html = `<div class="hv hv-${id}" data-hv="${id}">${html}</div>`
  let css = scopeCss(v.styles.map((n) => styles[n] ?? "").join("\n"), root)
  let src = scripts.join("\n")
  for (const [from, to] of v.patch ?? []) {
    if (!src.includes(from)) throw new Error(`${id}: patch target not found (the variant changed): ${from.slice(0, 60)}…`)
    src = src.replace(from, () => to)
  }
  let js = moduleOf(src, id)
  if (v.prelude) js = js.replace("export function mount(heroRoot) {\n", () => `export function mount(heroRoot) {\n${v.prelude}`)
  if (v.accentize) { html = accentize(html); css = accentize(css); js = accentize(js) }
  mkdirSync(join(OUT, id), { recursive: true })
  writeFileSync(join(OUT, id, "hero.html"), html)
  writeFileSync(join(OUT, id, "hero.css"), css)
  writeFileSync(join(OUT, id, "hero.js"), js)
  done.push(`${id} ${(html.length / 1024).toFixed(0)} KB`)
}
// The kit's own page rules (body, html, .iso-page) belong to the sketch pages, not ours.
if (!kit) throw new Error(`no variants found under ${SKETCHES}`)
kit = kit.replace(/^\*\{box-sizing:border-box\}\n|^html\{[^}]*\}\n|^body\[data-theme="light"\]\{[^}]*\}\n|^body\{[^}]*\}\n|^\.iso-page\{[^}]*\}\n/gm, "")
writeFileSync(join(OUT, "kit.css"), kit)
console.log("wrote landing/heroes:", done.join(", "))
