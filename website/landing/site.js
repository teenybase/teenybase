// The landing page's behaviour: tabs, copy buttons, the contents column, the
// admin demo link and the hero figure (mounting it, and loading another
// variant when the design switcher asks for one).

const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]

// ── tabs ─────────────────────────────────────────────────────────────
function selectTab(list, id, focus = false) {
  const scope = list.parentElement
  for (const b of $$('[role="tab"]', list)) {
    const on = b.dataset.tab === id
    b.setAttribute("aria-selected", String(on))
    b.tabIndex = on ? 0 : -1
    if (on && focus) b.focus()
  }
  for (const p of $$("[data-panel]", scope)) p.hidden = p.dataset.panel !== id
}
for (const list of $$("[data-tabs]")) {
  const tabs = $$('[role="tab"]', list)
  list.addEventListener("click", (e) => { const b = e.target.closest('[role="tab"]'); if (b) selectTab(list, b.dataset.tab) })
  list.addEventListener("keydown", (e) => {
    const i = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true")
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    selectTab(list, tabs[(next + tabs.length) % tabs.length].dataset.tab, true)
  })
}
// the path cards open their tab in Quick start; the app cards their prompt
// (a --final "split" build has the ways to start only in the card beside the headline)
const tryTabs = document.querySelector('[data-tabs="try"]') ?? document.querySelector('[data-tabs="try-hero"]')
for (const a of $$("[data-open-tab]")) a.addEventListener("click", () => selectTab(tryTabs, a.dataset.openTab))
for (const a of $$("[data-open-prompt]")) a.addEventListener("click", () => selectTab(document.querySelector('[data-tabs="prompts"]'), a.dataset.openPrompt))

// ── copy ─────────────────────────────────────────────────────────────
for (const b of $$(".copy, .copybig")) {
  const label = b.textContent
  b.setAttribute("aria-live", "polite") // screen readers hear "Copied"
  b.addEventListener("click", async () => {
    const source = document.getElementById(b.dataset.copyFrom)
    const text = b.dataset.copy ?? source?.textContent ?? ""
    try {
      await navigator.clipboard.writeText(text)
      b.textContent = "Copied"
    } catch {
      // no clipboard (insecure origin, denied): select the text so the reader can copy it
      const target = source ?? b.parentElement.querySelector("pre")
      if (target) getSelection().selectAllChildren(target)
      b.textContent = "Select + copy"
    }
    b.toggleAttribute("data-done", true)
    setTimeout(() => { b.textContent = label; b.removeAttribute("data-done") }, 1800)
  })
}

// ── the hero prompt picker (design option cta=prompts): choose a starter, copy it ──
for (const picker of $$("[data-picker]")) {
  const card = picker.parentElement
  const texts = JSON.parse(card.querySelector("[data-picker-texts]")?.textContent ?? "[]")
  const out = card.querySelector(".picker-text")
  picker.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]")
    if (!b || !out) return
    for (const o of $$("button[data-i]", picker)) o.setAttribute("aria-pressed", String(o === b))
    out.textContent = texts[Number(b.dataset.i)] ?? ""
  })
}

// ── the quick-start recording: plays only while on screen, never with reduced motion; click to pause ──
const still = matchMedia("(prefers-reduced-motion: reduce)")
for (const v of $$("video[data-autoplay]")) {
  let paused = still.matches, visible = false
  const sync = () => { if (visible && !paused) v.play().catch(() => {}); else v.pause() }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync() }, { threshold: 0.25 }).observe(v)
  const toggle = () => { paused = !paused; sync() }
  v.addEventListener("click", toggle)
  v.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle() } })
}

// ── the admin demo: a read-only viewer login, then the panel ─────────
for (const a of $$("[data-demo]")) {
  a.addEventListener("click", (e) => {
    e.preventDefault()
    const go = () => { location.href = a.getAttribute("href") }
    fetch("/api/v1/pocket/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ username: "viewer", password: "123456" }),
    }).then(go, go)
  })
}

// ── contents column: mark the section being read ─────────────────────
const links = new Map($$('.toc a[href^="#"]:not(.brand)').map((a) => [a.getAttribute("href").slice(1), a]))
const seen = new Map()
const mark = () => {
  const ids = [...links.keys()]
  const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2
  const current = atEnd ? ids.at(-1) : ids.find((id) => seen.get(id))
  links.forEach((a, id) => a.setAttribute("aria-current", String(id === current)))
}
const io = new IntersectionObserver((entries) => {
  for (const e of entries) seen.set(e.target.id, e.isIntersecting)
  mark()
}, { rootMargin: "-15% 0px -70% 0px" })
for (const id of links.keys()) { const el = document.getElementById(id); if (el) io.observe(el) }
addEventListener("scroll", mark, { passive: true })

// ── the hero figure ──────────────────────────────────────────────────
const fig = document.querySelector("[data-herofig]")
const mounted = new Set()
const loading = new Map()
function applyMode(el) {
  const b5 = el.querySelector(".b5")
  if (b5 && document.documentElement.dataset.mode) b5.dataset.mode = document.documentElement.dataset.mode
}
async function mountHero(el) {
  const id = el.dataset.hv
  if (mounted.has(id)) return
  mounted.add(id)
  applyMode(el)
  const { mount } = await import(`/assets/hero-${id}.js`)
  mount(el)
}
// Show a variant: mount it if it's on the page, else fetch it first.
async function showHero(id) {
  let el = fig.querySelector(`[data-hv="${id}"]`)
  if (!el) {
    if (!loading.has(id)) {
      loading.set(id, fetch(`/assets/hero-${id}.html`).then((r) => {
        if (!r.ok) throw new Error(`hero ${id}: ${r.status}`)
        return r.text()
      }).then((text) => {
        const t = document.createElement("template")
        t.innerHTML = text
        fig.insertBefore(t.content, fig.querySelector(".loading"))
        return fig.querySelector(`[data-hv="${id}"]`)
      }))
    }
    el = await loading.get(id)
  }
  await mountHero(el)
}
window.teenyHero = {
  show: showHero,
  mode(mode) { for (const el of $$(".hv", fig)) { const b5 = el.querySelector(".b5"); if (b5) b5.dataset.mode = mode } },
}
for (const el of $$(".hv", fig)) mountHero(el)
const want = document.documentElement.dataset.hero
if (want && !fig.querySelector(`[data-hv="${want}"]`)) showHero(want)

// ── the figure picker under Fig 1 (also follows the design switcher) ──
const pick = document.querySelector("[data-figpick]")
if (pick) {
  const root = document.documentElement
  const sync = () => { for (const b of $$("button[data-hero-id]", pick)) b.setAttribute("aria-pressed", String(b.dataset.heroId === root.dataset.hero)) }
  pick.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-hero-id]")
    if (!b) return
    root.dataset.hero = b.dataset.heroId
    window.teenyHero.show(b.dataset.heroId)
  })
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["data-hero"] })
  sync()
}
