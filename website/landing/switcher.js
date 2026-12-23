// The design switcher: a small panel (bottom right) for trying the page's
// options live. Shown with ?design=1, or always in `npm run dev`. Every choice
// goes into the URL (?hero=b2&accent=blue&layout=toc&h=1&mode=mono) so a
// combination can be shared, and into localStorage. `node landing/build.mjs
// --final --hero=… --accent=…` bakes one combination in and drops this file.

const CFG = window.TEENY_DESIGN
const root = document.documentElement
if (root.dataset.design === "1") {
  const LABELS = {
    accent: { blue: ["Blue", "#3b82f6"], orange: ["Orange", "#f48120"], yellow: ["Yellow", "#f5c84c"] },
    layout: { toc: "Contents", nav: "Top nav", split: "Split", rail: "Side heads", bands: "Bands", cards: "Cards" },
    mode: { mono: "Mono", colour: "Colour" },
    mark: { none: "None", A: "A", B: "B", C: "C", D: "D", E: "E", F: "F", G: "G", H: "H", I: "I", J: "J", K: "K", L: "L", M: "M", N: "N", O: "O" },
    btn: { ink: "Ink", blue: "Blue" },
    cta: { commands: "Commands", prompts: "Prompts" },
    foot: { simple: "Simple", full: "Full" },
  }
  // The page has one h1; the other headlines wait in <template data-hl> (see build.mjs).
  const headlineHtml = (n) => document.querySelector(`template[data-hl="${n}"]`)?.innerHTML ?? ""
  const headlineText = (n) => { const d = document.createElement("div"); d.innerHTML = headlineHtml(n); return d.textContent }
  const state = Object.fromEntries(Object.keys(CFG.choices).map((k) => [k, root.dataset[k]]))

  const css = `
.dz{position:fixed;right:16px;bottom:16px;z-index:1000;width:288px;font:13px/1.4 Inter,ui-sans-serif,system-ui,sans-serif;color:#1d1d20;background:#fff;border-radius:12px;box-shadow:0 0 0 1px #00000017,0 12px 32px -12px #00000040}
.dz[data-closed]{width:auto}
.dz>button.dz-head{all:unset;box-sizing:border-box;display:flex;width:100%;justify-content:space-between;align-items:center;gap:12px;padding:9px 12px;cursor:pointer;font-weight:600}
.dz>button.dz-head span{color:#8b8b90;font-weight:400}
.dz[data-closed] .dz-body{display:none}
.dz-body{padding:2px 12px 12px;display:grid;gap:10px;border-top:1px solid #ececea}
.dz-row{display:grid;gap:5px;padding-top:8px}
.dz-row>b{font-weight:550;font-size:12px;color:#45454a;display:flex;justify-content:space-between}
.dz-row>b i{font-style:normal;font-weight:400;color:#8b8b90}
.dz-seg{display:flex;flex-wrap:wrap;gap:3px;padding:2px;border:1px solid #e7e7e4;border-radius:8px}
.dz-seg button{all:unset;flex:1;text-align:center;padding:4px 6px;border-radius:6px;cursor:pointer;color:#45454a;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:5px}
.dz-seg button:hover{background:#f4f4f2}
.dz-seg button[aria-pressed="true"]{background:#1d1d20;color:#fff}
.dz-seg button:disabled{color:#c4c4c0;cursor:not-allowed;background:none}
.dz-seg button:focus-visible{outline:2px solid #3b82f6;outline-offset:1px}
.dz-dot{width:10px;height:10px;border-radius:50%;box-shadow:inset 0 0 0 1px #0000001f}
.dz-foot{display:flex;gap:6px;padding-top:4px}
.dz-foot button{all:unset;flex:1;text-align:center;padding:5px 8px;border-radius:7px;cursor:pointer;border:1px solid #e0e0dd;font-weight:550}
.dz-foot button:hover{background:#f4f4f2}
.dz-hl{font-size:12px;color:#8b8b90;min-height:2.8em}
@media (max-width:560px){.dz{right:8px;bottom:8px;width:calc(100vw - 16px)}.dz[data-closed]{width:auto}}`
  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`)

  const seg = (key, items) => `<div class="dz-seg" role="group" aria-label="${key}">${items.map(({ v, label, title = "", disabled = false, dot }) =>
    `<button type="button" data-k="${key}" data-v="${v}" title="${title}" aria-pressed="${state[key] === v}"${disabled ? " disabled" : ""}>${dot ? `<span class="dz-dot" style="background:${dot}"></span>` : ""}${label}</button>`).join("")}</div>`
  const panel = document.createElement("aside")
  panel.className = "dz"
  panel.setAttribute("aria-label", "Design switcher")
  panel.innerHTML = `<button type="button" class="dz-head" aria-expanded="true">Design <span>switcher · hide</span></button>
  <div class="dz-body">
    <div class="dz-row"><b>Hero</b>${seg("hero", CFG.heroes.map((h) => ({ v: h.id, label: h.label, title: h.pending ? `${h.title} (not ready yet)` : h.title, disabled: h.pending })))}</div>
    <div class="dz-row"><b>Figure colour <i>B5</i></b>${seg("mode", CFG.choices.mode.values.map((v) => ({ v, label: LABELS.mode[v] })))}</div>
    <div class="dz-row"><b>Accent</b>${seg("accent", CFG.choices.accent.values.map((v) => ({ v, label: LABELS.accent[v][0], dot: LABELS.accent[v][1] })))}</div>
    <div class="dz-row"><b>Layout</b>${seg("layout", CFG.choices.layout.values.map((v) => ({ v, label: LABELS.layout[v] })))}</div>
    <div class="dz-row"><b>Logo</b>${seg("mark", CFG.choices.mark.values.map((v) => ({ v, label: LABELS.mark[v] ?? v })))}</div>
    <div class="dz-row"><b>Buttons</b>${seg("btn", CFG.choices.btn.values.map((v) => ({ v, label: LABELS.btn[v] ?? v })))}</div>
    <div class="dz-row"><b>Hero card <i>Split layout</i></b>${seg("cta", CFG.choices.cta.values.map((v) => ({ v, label: LABELS.cta[v] ?? v })))}</div>
    <div class="dz-row"><b>Footer</b>${seg("foot", CFG.choices.foot.values.map((v) => ({ v, label: LABELS.foot[v] ?? v })))}</div>
    <div class="dz-row"><b>Headline</b>${seg("h", CFG.choices.h.values.map((v) => ({ v, label: v, title: headlineText(v) })))}<div class="dz-hl" data-hl-text></div></div>
    <div class="dz-foot"><button type="button" data-act="copy">Copy link</button><button type="button" data-act="reset">Reset</button></div>
  </div>`
  document.body.append(panel)
  const head = panel.querySelector(".dz-head")
  const hlText = panel.querySelector("[data-hl-text]")

  const save = () => {
    const url = new URL(location.href)
    for (const [k, v] of Object.entries(state)) url.searchParams.set(k, v)
    url.searchParams.set("design", "1")
    history.replaceState(null, "", url)
    try { localStorage.setItem("teeny-design", JSON.stringify({ ...state, design: 1, closed: panel.hasAttribute("data-closed") })) } catch { /* storage off (private mode): the URL still has the choice */ }
  }
  const apply = (key, value) => {
    state[key] = value
    root.dataset[key] = value
    for (const b of panel.querySelectorAll(`[data-k="${key}"]`)) b.setAttribute("aria-pressed", String(b.dataset.v === value))
    if (key === "hero") window.teenyHero?.show(value)
    if (key === "mode") window.teenyHero?.mode(value)
    if (key === "h") { document.querySelector("main h1").innerHTML = headlineHtml(value); hlText.textContent = headlineText(value) }
    save()
  }
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]")
    if (b && !b.disabled) apply(b.dataset.k, b.dataset.v)
    const act = e.target.closest("button[data-act]")?.dataset.act
    if (act === "copy") {
      navigator.clipboard?.writeText(location.href).then(() => { e.target.textContent = "Copied"; setTimeout(() => (e.target.textContent = "Copy link"), 1500) }, () => { e.target.textContent = "Copy the URL" })
    } else if (act === "reset") {
      for (const [k, c] of Object.entries(CFG.choices)) apply(k, c.def)
    }
  })
  const setClosed = (closed) => {
    panel.toggleAttribute("data-closed", closed)
    head.setAttribute("aria-expanded", String(!closed))
    head.querySelector("span").textContent = closed ? "" : "switcher · hide"
  }
  head.addEventListener("click", () => { setClosed(!panel.hasAttribute("data-closed")); save() })
  try { if (JSON.parse(localStorage.getItem("teeny-design") || "{}").closed) setClosed(true) } catch { /* no storage: start open */ }
  hlText.textContent = headlineText(state.h)
  save()
}
