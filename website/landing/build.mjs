// Builds the landing page into dist/: index.html, assets/ (the page script, the
// hero figures, the design switcher) and a copy of public/. The docs build
// (vitepress) runs after this and is copied into dist/docs by `npm run build`.
//
//   node landing/build.mjs                 page + design switcher, shown with ?design=1
//   node landing/build.mjs --dev           the switcher always shown (npm run dev)
//   node landing/build.mjs --final --hero=b2 --accent=blue --layout=toc --h=1 [--mode=mono]
//                                          the chosen design only: one hero, no switcher
//
// The hero figures come from landing/heroes/ (written by import-heroes.mjs).
// The page ships static HTML, CSS and small scripts; nothing is fetched from
// another origin.

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync, readdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { MARKS } from "./marks.mjs"
import { HERO_PROMPTS, HEADLINES, DEFAULT_HEADLINE, LEDE_TEXT, SEO, QUICKSTART_ALT, TRY, PROMPTS, RULES, APPS, FAQ, SOFTWARE_LD, WEBSITE_LD, ORG_LD } from "./content.mjs"
import { HOME_CARD, OG_WIDTH, OG_HEIGHT, cardHash } from "../scripts/og-card.mjs"

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, "..")
const DIST = join(ROOT, "dist")
const read = (f) => readFileSync(join(HERE, f), "utf8")
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

// ── options ──────────────────────────────────────────────────────────
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/)
  if (!m) throw new Error(`unknown argument ${a}`)
  return [m[1], m[2] ?? true]
}))
const FINAL = !!args.final, DEV = !!args.dev

// Every design choice, its values and its default. The defaults are also what
// `--final` (npm run build:final, cf-deploy) ships: set them to the chosen design.
// A hero listed in PENDING shows in the switcher but can't be picked (for a
// variant that isn't signed off yet).
const HEROES = [
  { id: "b1", label: "B1", title: "The whole path: app, teenybase, your account" },
  { id: "b2", label: "B2", title: "Inside the unit" },
  { id: "b3", label: "B3", title: "Three steps" },
  { id: "b4", label: "B4", title: "Paper pipeline" },
  { id: "b5", label: "B5", title: "The switchboard" },
]
const PENDING = new Set()
const AVAILABLE = HEROES.filter((h) => !PENDING.has(h.id) && existsSync(join(HERE, "heroes", h.id, "hero.html")))
// picked at random on each load (no ?hero= / ?h= and no saved design choice)
const RANDOM_ON_LOAD = ["hero", "h"]
const CHOICES = {
  hero: { values: AVAILABLE.map((h) => h.id), def: "b1" },
  accent: { values: ["blue", "orange", "yellow"], def: "blue" },
  layout: { values: ["toc", "nav", "split", "rail", "bands", "cards"], def: "toc" },
  h: { values: Object.keys(HEADLINES), def: DEFAULT_HEADLINE },
  mode: { values: ["mono", "colour"], def: "mono" },
  // teenyapp-inspired options: logo mark, button colour, the split layout's hero card, footer
  mark: { values: ["none", ...Object.keys(MARKS)], def: "I" },
  btn: { values: ["ink", "blue"], def: "ink" },
  cta: { values: ["commands", "prompts"], def: "commands" },
  foot: { values: ["simple", "full"], def: "full" },
}
const chosen = {}
for (const [k, c] of Object.entries(CHOICES)) {
  const v = args[k] ?? c.def
  if (!c.values.includes(String(v))) throw new Error(`--${k}=${v}: expected one of ${c.values.join(", ")}`)
  chosen[k] = String(v)
}

// ── pieces ───────────────────────────────────────────────────────────
const heroFile = (id, f) => readFileSync(join(HERE, "heroes", id, f), "utf8")
const kitCss = read("heroes/kit.css")

// One h1. Without --final the other headlines wait in <template>s (inert, not
// indexed as headings): the script after the h1 swaps in the one chosen with
// ?h= (or saved by the switcher) before the page paints.
const headlines = FINAL ? `  <h1>${HEADLINES[chosen.h]}</h1>` : `  <h1>${HEADLINES[CHOICES.h.def]}</h1>
${Object.entries(HEADLINES).map(([n, h]) => `  <template data-hl="${n}">${h}</template>`).join("\n")}
  <script>(()=>{const t=document.querySelector('template[data-hl="'+document.documentElement.dataset.h+'"]');if(t)document.querySelector("main h1").innerHTML=t.innerHTML})()</script>`

// The ways to start: tabs + panels. Quick start always has them; the "split"
// layout also shows them in a card beside the headline. --final ships only the
// copy its layout uses (ids are prefixed so both can be on the page at once).
const tryBlock = (key, pre) => `    <div class="try" data-try="${key}">
      <div class="tabs" role="tablist" aria-label="Ways to start" data-tabs="${key}">
${TRY.map((t, i) => `        <button type="button" role="tab" id="${pre}t-${t.id}" aria-controls="${pre}p-${t.id}" aria-selected="${i === 0}" data-tab="${t.id}"${i ? ' tabindex="-1"' : ""}>${esc(t.label)}${t.isNew ? '<span class="new">new</span>' : ""}</button>`).join("\n")}
      </div>
${TRY.map((t, i) => `      <div role="tabpanel" id="${pre}p-${t.id}" aria-labelledby="${pre}t-${t.id}" data-panel="${t.id}"${i ? " hidden" : ""}>
        <div class="cmd"><pre>${t.shell ? '<span class="p">$ </span>' : ""}${esc(t.cmd)}</pre><button class="copy" type="button" data-copy="${esc(t.cmd)}">Copy</button></div>
        <p class="hint">${t.hint}</p>
      </div>`).join("\n")}
    </div>`
const SPLIT = !FINAL || chosen.layout === "split"
// the split layout's card: the ways to start (cta=commands) or a prompt picker (cta=prompts)
const heroCommands = `    <div class="tryhero" data-cta-v="commands">
      <p class="tryhero-h"><b>Start here</b><span>pick one, copy, paste</span></p>
${tryBlock("try-hero", "h")}
    </div>`
const heroPrompts = `    <div class="tryhero heroprompt" data-cta-v="prompts">
      <div class="picker" role="group" aria-label="Choose a starter prompt" data-picker>
${HERO_PROMPTS.map((p, i) => `        <button type="button" aria-pressed="${i === 0}" data-i="${i}">${esc(p.label)}</button>`).join("\n")}
      </div>
      <p class="picker-text" id="hero-prompt-text">${esc(HERO_PROMPTS[0].text)}</p>
      <script type="application/json" data-picker-texts>${JSON.stringify(HERO_PROMPTS.map((p) => p.text)).replace(/</g, "\\u003c")}</script>
      <button class="copybig" type="button" data-copy-from="hero-prompt-text">Copy prompt for your AI</button>
      <p class="picker-note">Paste it into Claude Code, Codex or Cursor. No account needed to run it locally; step-by-step versions are <a href="#prompt">below</a>.</p>
    </div>`
const tryHero = SPLIT ? (FINAL ? (chosen.cta === "prompts" ? heroPrompts : heroCommands) : heroCommands + "\n" + heroPrompts) : ""
const trySection = FINAL && chosen.layout === "split" ? "" : tryBlock("try", "")

// logo candidates, inline (one per mark; --final keeps the chosen one)
const markIds = FINAL ? (chosen.mark === "none" ? [] : [chosen.mark]) : Object.keys(MARKS)
const marks = markIds.map((k) => `<svg class="mark" data-m="${k}" viewBox="0 0 64 64" fill="none" aria-hidden="true">${MARKS[k].body}</svg>`).join("")
const markCss = Object.keys(MARKS).map((k) => `html[data-mark="${k}"] .mark[data-m="${k}"]{display:inline-block}`).join("")
const footFull = `  <footer class="foot-full">
    <div class="ff-brand"><a class="ff-logo" href="/">${marks}teenybase</a><p>A teeny tiny Supabase for your own Cloudflare account. Open source, Apache-2.0.</p></div>
    <nav aria-label="Footer"><a href="/docs/">Docs</a><a href="https://github.com/teenybase/teenybase">GitHub</a><a href="https://www.npmjs.com/package/teenybase">npm</a><a href="https://x.com/teenybase">X</a><a href="/llms.txt">llms.txt</a><a href="https://demo.teenybase.work/api/v1/pocket/">Live demo</a></nav>
    <p class="ff-credits">Admin panel: a fork of the <a href="https://pocketbase.io">PocketBase</a> admin UI (MIT) · figures drawn with <a href="https://github.com/wheresryan22/anatomy">anatomy</a> (MIT) · Inter and Newsreader (OFL)</p>
  </footer>`

const promptTabs = PROMPTS.map((p, i) => `      <button type="button" role="tab" id="t-${p.id}" aria-controls="p-${p.id}" aria-selected="${i === 0}" data-tab="${p.id}"${i ? ' tabindex="-1"' : ""}>${esc(p.label)}</button>`).join("\n")
const promptPanels = PROMPTS.map((p, i) => `    <div role="tabpanel" id="p-${p.id}" aria-labelledby="t-${p.id}" data-panel="${p.id}"${i ? " hidden" : ""}>
      <div class="cmd prompt"><pre id="prompt-${p.id}">${esc(p.text)}</pre><button class="copy" type="button" data-copy-from="prompt-${p.id}">Copy</button></div>
    </div>`).join("\n")

const fig3 = `    <figure class="wide">
      <div class="plate"><span class="corner l">Fig 3</span><span class="corner r">a rule and the SQL it becomes</span>
${RULES.map((r) => `        <div class="rulesql">
          <div class="side"><p class="lab">${esc(r.where)}</p><pre>${esc(r.rule)}</pre></div>
          <div class="arrow" aria-hidden="true">→</div>
          <div class="side">
            <p class="lab">Signed in as user <code>u_7Hq2xK</code>: the clause, then its bound parameter</p>
            <pre>${esc(r.signedIn.q).replace(/(\{:[a-z0-9]+\})/g, "<mark>$1</mark>")}\n<span style="color:var(--muted)">${esc(r.signedIn.p)}</span></pre>
            <p class="lab">Signed out</p>
            <pre>${esc(r.anonymous)}</pre>
          </div>
        </div>`).join("\n")}
      </div>
      <figcaption><b>Fig 3.</b> ${RULES.map((r) => r.note).join(" ")}</figcaption>
    </figure>`

const gallery = `    <div class="gallery wide">
${APPS.map((a) => `      <a class="app${a.wide ? " wide" : ""}" href="${a.href}" style="--tint:${a.tint}"${a.demo ? " data-demo" : ""}${a.prompt ? ` data-open-prompt="${a.prompt}"` : ""}>
        <div class="pic"><img src="${a.img}" width="${a.w}" height="${a.h}" loading="lazy" alt="${esc(a.alt)}"></div>
        <div class="txt"><b>${esc(a.title)}</b><span>${a.text}</span><small>${esc(a.small)}</small></div>
      </a>`).join("\n")}
    </div>`

const faq = FAQ.map(([q, a]) => `      <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("\n")
const faqLd = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }
const jsonLd = [WEBSITE_LD, SOFTWARE_LD, faqLd, ORG_LD].map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join("\n")

// ── head: what search results and link previews show ──────────────
// The canonical is the bare URL, so the switcher's ?design=1&hero=… variants
// count as this page, not as duplicates.
if (SEO.title.length > 60) throw new Error(`SEO.title is ${SEO.title.length} characters (max 60)`)
if (SEO.description.length > 155) throw new Error(`SEO.description is ${SEO.description.length} characters (max 155)`)
const ogManifest = existsSync(join(ROOT, "public/og/manifest.json")) ? JSON.parse(readFileSync(join(ROOT, "public/og/manifest.json"), "utf8")) : {}
if (ogManifest["/"] !== cardHash(HOME_CARD)) console.warn("landing: public/og/home.png is missing or stale (headline or lede changed): run `npm run og`")
const SITE = "https://teenybase.com/"
const headMeta = `<title>${esc(SEO.title)}</title>
<meta name="description" content="${esc(SEO.description)}">
<link rel="canonical" href="${SITE}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="teenybase">
<meta property="og:locale" content="en_US">
<meta property="og:url" content="${SITE}">
<meta property="og:title" content="${esc(SEO.title)}">
<meta property="og:description" content="${esc(SEO.ogDescription)}">
<meta property="og:image" content="${SITE}og/home.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="${OG_WIDTH}">
<meta property="og:image:height" content="${OG_HEIGHT}">
<meta property="og:image:alt" content="${esc(SEO.ogImageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@teenybase">
<meta name="twitter:title" content="${esc(SEO.title)}">
<meta name="twitter:description" content="${esc(SEO.ogDescription)}">
<meta name="twitter:image" content="${SITE}og/home.png">
<meta name="twitter:image:alt" content="${esc(SEO.ogImageAlt)}">
<meta name="theme-color" content="#fcfcfb">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="text/markdown" href="/llms.txt" title="teenybase overview for agents (llms.txt)">
<link rel="describedby" href="/llms.txt">
<link rel="sitemap" type="application/xml" href="/sitemap.xml">`

// The quick-start recording: an H.264 MP4 (smaller than the GIF it was made
// from), played by site.js only while on screen and never with reduced motion;
// the poster is its last frame.
const quickstartMedia = `      <video class="shot" width="1224" height="754" muted loop playsinline preload="none" poster="/media/quickstart.png" data-autoplay tabindex="0" aria-label="${esc(QUICKSTART_ALT)} (Video, no sound. Click to pause or play.)">
        <source src="/media/quickstart.mp4" type="video/mp4">
        <img src="/media/quickstart.png" width="1224" height="754" alt="${esc(QUICKSTART_ALT)}">
      </video>`

// ── heroes ───────────────────────────────────────────────────────────
// Non-final: the default hero is inline; the others are fetched when chosen.
// Final: the chosen one is inline and the rest are not shipped.
const inlineHero = FINAL ? chosen.hero : CHOICES.hero.def
const heroShow = HEROES.map((h) => `html[data-hero="${h.id}"] .herofig .hv-${h.id}{display:block}html[data-hero="${h.id}"] .herofig:not(:has(.hv-${h.id})) .loading{display:block}`).join("\n")
let heroHtml = heroFile(inlineHero, "hero.html")
if (inlineHero === "b5") heroHtml = heroHtml.replace('data-mode="mono"', `data-mode="${chosen.mode}"`)
const heroCss = `<style>${heroShow}\n${heroFile(inlineHero, "hero.css")}</style>`

// ── the design switcher (not in --final) ─────────────────────────────
const designConfig = {
  dev: DEV,
  choices: Object.fromEntries(Object.entries(CHOICES).map(([k, c]) => [k, { values: c.values, def: c.def }])),
  heroes: HEROES.map((h) => ({ ...h, pending: PENDING.has(h.id) || !AVAILABLE.includes(h) })),
  inline: inlineHero,
}
// Runs before the body paints: applies ?hero=&accent=&layout=&h=&mode= (or the
// last choice saved in localStorage) to <html>, so nothing flashes.
const headScript = `<script>(()=>{const R=${JSON.stringify(RANDOM_ON_LOAD)},C=${JSON.stringify(designConfig.choices)},r=document.documentElement,q=new URLSearchParams(location.search);let s={};try{s=JSON.parse(localStorage.getItem("teeny-design")||"{}")}catch{}for(const k in C){let v=q.get(k)??s[k]??(R.includes(k)?C[k].values[Math.floor(Math.random()*C[k].values.length)]:C[k].def);if(!C[k].values.includes(v))v=C[k].def;r.dataset[k]=v}if(${DEV}||q.get("design")==="1"||s.design)r.dataset.design="1"})()</script>`

// the figure picker under Fig 1: one small button per hero, on every layout
const figPick = `    <div class="wide figpick" role="group" aria-label="Choose a figure" data-figpick>
      <span>Figure</span>
${AVAILABLE.map((h, i) => `      <button type="button" data-hero-id="${h.id}" title="${esc(h.title)}" aria-pressed="false">${i + 1}</button>`).join("\n")}
    </div>`

const htmlAttrs = FINAL ? Object.entries(chosen).map(([k, v]) => ` data-${k}="${v}"`).join("") : ""

// ── assemble ─────────────────────────────────────────────────────────
let html = read("page.html")
const slots = {
  HTML_ATTRS: htmlAttrs,
  HEAD_META: headMeta,
  LEDE: LEDE_TEXT,
  QUICKSTART_MEDIA: quickstartMedia,
  JSON_LD: jsonLd,
  HEAD_SCRIPT: FINAL ? "" : headScript,
  KIT_CSS: `<style>${kitCss}</style>`,
  HERO_CSS: heroCss,
  HEADLINES: headlines,
  MARK: marks,
  FIGPICK: FINAL ? "" : figPick,
  MARK_CSS: `<style>${markCss}</style>`,
  FOOT_FULL: FINAL && chosen.foot !== "full" ? "" : footFull,
  TRY: trySection,
  TRY_HERO: tryHero,
  HERO: heroHtml,
  PROMPT_TABS: promptTabs,
  PROMPT_PANELS: promptPanels,
  FIG3: fig3,
  GALLERY: gallery,
  FAQ: faq,
  SWITCHER: FINAL ? "" : `<script>window.TEENY_DESIGN=${JSON.stringify(designConfig)}</script><script type="module" src="/assets/switcher.js"></script>`,
  SCRIPTS: `<script type="module" src="/assets/site.js"></script>`,
}
for (const [k, v] of Object.entries(slots)) {
  const tag = `<!--${k}-->`
  if (!html.includes(tag)) throw new Error(`page.html has no ${tag}`)
  html = html.split(tag).join(v)
}
const left = html.match(/<!--[A-Z_]+-->/)
if (left) throw new Error(`unfilled slot ${left[0]}`)

// fs.cpSync's native directory copy fails with EACCES on some mounted volumes; copy file by file.
function copyDir(from, to) {
  mkdirSync(to, { recursive: true })
  for (const e of readdirSync(from, { withFileTypes: true })) {
    if (e.isDirectory()) copyDir(join(from, e.name), join(to, e.name))
    else copyFileSync(join(from, e.name), join(to, e.name))
  }
}

// ── write ────────────────────────────────────────────────────────────
// dist/ is a build output (vite emptied it the same way); start clean so no
// stale file from an older build gets deployed.
// (--dev keeps dist/docs, so `npm run dev` can serve docs from an earlier `npm run build`.)
if (DEV && existsSync(DIST)) for (const f of readdirSync(DIST)) { if (f !== "docs") rmSync(join(DIST, f), { recursive: true, force: true }) }
else rmSync(DIST, { recursive: true, force: true })
mkdirSync(join(DIST, "assets"), { recursive: true })
copyDir(join(ROOT, "public"), DIST)
writeFileSync(join(DIST, "index.html"), html)
writeFileSync(join(DIST, "assets", "site.js"), read("site.js"))
const shipped = FINAL ? [chosen.hero] : AVAILABLE.map((h) => h.id)
for (const id of shipped) {
  writeFileSync(join(DIST, "assets", `hero-${id}.js`), heroFile(id, "hero.js"))
  if (id !== inlineHero) writeFileSync(join(DIST, "assets", `hero-${id}.html`), `<style>${heroFile(id, "hero.css")}</style>\n${heroFile(id, "hero.html")}`)
}
if (!FINAL) writeFileSync(join(DIST, "assets", "switcher.js"), read("switcher.js"))
// The 404 page for everything outside /docs/ (the docs have their own; the
// Worker's assets config serves the nearest 404.html with a 404 status).
writeFileSync(join(DIST, "404.html"), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found | teenybase</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
@font-face{font-family:Inter;src:url(/fonts/Inter.woff2) format("woff2");font-weight:100 900;font-display:swap}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fcfcfb;color:#45454a;font:15.5px/1.6 Inter,ui-sans-serif,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:520px;padding:40px 24px}
h1{margin:0 0 8px;color:#1d1d20;font-size:32px;font-weight:600;letter-spacing:-.02em}
a{color:#1d1d20;text-underline-offset:3px}
code{font:13px ui-monospace,Menlo,monospace;color:#1d1d20}
</style>
</head>
<body>
<main>
  <h1>Page not found</h1>
  <p>There is no page at this address. Try the <a href="/">teenybase home page</a> or the <a href="/docs/">documentation</a>.</p>
  <p>For agents: <a href="/llms.txt"><code>/llms.txt</code></a> lists every docs page.</p>
</main>
</body>
</html>
`)

const kb = (n) => `${(n / 1024).toFixed(0)} KB`
console.log(`landing: dist/index.html ${kb(html.length)} (${FINAL ? `final: ${Object.entries(chosen).map(([k, v]) => `${k}=${v}`).join(" ")}` : `design switcher${DEV ? ", always shown" : " on ?design=1"}; inline hero ${inlineHero}; heroes ${shipped.join(" ")}`})`)
