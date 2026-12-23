// Built by landing/import-heroes.mjs from the B2 variant's page.html. Do not edit by hand.
export function mount(heroRoot) {
const HERO = {"pts":[117.4,520.2,122.6,518.7,127.8,517.2,133.1,515.6,138.3,514.1,143.5,512.6,148.8,511.1,154,509.6,159.3,508.1,164.5,506.6,169.7,505.1,175,503.5,180.2,502,185.4,500.5,190.7,499,195.9,497.5,201.1,496,206.4,494.5,211.6,493,216.9,491.5,222.1,489.9,227.3,488.4,232.6,486.9,237.8,485.4,243,483.9,248.3,482.4,253.5,480.9,258.2,481,262.9,481.1,268.2,479.6,273.5,478,278.9,476.5,284.2,474.9,289.6,473.4,294.9,471.9,300.2,470.3,305.6,468.8,310.9,467.2,316.3,465.7,321.6,464.2,326.9,462.6,332.3,461.1,337.6,459.5,343,458,348.3,456.4,353.6,454.9,359,453.4,364.3,451.8,369.7,450.3,375,448.7,380.3,447.2,385.7,445.7,391,444.1,396.4,442.6,401.7,441,407,439.5,412.4,437.9,417.7,436.4,423.1,434.9,428.4,433.3,433.7,431.8,439.1,430.2,444.4,428.7,449.8,427.2,455.1,425.6,460.4,424.1,465.8,422.5,471.1,421,476.5,419.5,481.8,417.9,487.1,416.4,492.5,414.8,497.8,413.3,503.2,411.7,508.5,410.2,513.8,408.7,519.2,407.1,524.5,405.6,529.9,404,535.2,402.5,540.5,401,545.9,399.4,551.2,397.9,556.6,396.3,561.9,394.8,567.2,393.2,572.6,391.7,577.9,390.2,583.2,388.6,588.6,387.1,593.9,385.5,599.3,384,604.6,382.5,609.9,380.9,615.3,379.4,620.6,377.8,626,376.3,631.3,374.7,636.6,373.2,642,371.7,647.3,370.1,652.7,368.6,658,367,663.3,365.5,668.7,364,674,362.4,679.4,360.9,684.7,359.3,690,357.8,695.4,356.3,700.7,354.7,706.1,353.2,708.7,349.7,711.4,346.3,714.1,342.8,719,341.4,724,340,728.9,338.6,733.9,337.1,738.8,335.7,741.2,335.2,743.4,335,745.4,335.3,747.3,335.9,749,336.8,750.5,338.2,753.3,341,756.1,343.9,758.9,346.8,761.7,349.7,764.5,352.6,767.3,355.5,770.1,358.4,771.7,359.8,773.3,360.8,775,361.4,776.8,361.7,778.6,361.6,780.5,361,782.4,360.1,786.3,358,790.1,355.9,794,353.7,797.8,351.6,801.7,349.5,805.5,347.4,809.3,345.2,813.2,343.1,817,341,820.9,338.9,824.7,336.7,828.6,334.6,832.2,332.3,835,329.9,837,327.4,838.1,324.9,838.3,322.2,837.7,319.5,836.2,316.6,834.7,314.3,833.2,311.9,831.5,309.1,829.9,306,828.6,302.7,827.4,299.2,826.5,295.5,825.7,291.5,825,287.3,824.6,282.9,824.3,278.3,824.2,273.4,824.2,268.5,824.2,263.6,824.2,258.7,824.2,253.8,824.2,248.9,824.2,244,824.1,241.3,823.9,238.7,823.5,236.3,822.9,234,822.2,231.8,821.3,229.8,820.3,227.9,819.1,226.1,817.7,224.5,816.2,223.1,813.2,220.6,810.3,218,807.4,215.5,804.9,214.5,802.4,213.4,799.9,212.4,797.4,211.4],"hidden":"00000000000000000000000000010000000000000000000000000000000000000000000000000000000000000000000000000000000000001110000000000000000000000000000000000000000000000000000000000000000000000000000000","marks":{"slot":146.4,"dial":223.3,"drawer":378.9,"out":612.4,"end":901.5},"lift":8,"socket":[799.7,213.4],"steps":[{"parts":["file"],"readout":"teenybase.ts · users table · auth · listRule","crop":[-9.4,342.4,380,285]},{"parts":["rest","auth","migr","docs","admin"],"readout":"users → 20 endpoints (7 + 13 auth) · 1 migration","crop":[237.6,164.3,494.5,370.9]},{"parts":["dial","bus"],"readout":"listRule 'auth.uid == id' → a SQL WHERE clause","crop":[210.2,292.9,380,285]},{"parts":["cf"],"readout":"wrangler login · npx teenybase deploy --remote --yes","crop":[600.7,89,380.7,285.5]}]};
// Live behaviour for the B2 figure. `HERO` (pulse route, marks, steps, phone
// crops) is written in front of this file by build.mjs.
//
// The tour: four numbered steps under the figure. The current step's parts take
// the accent and everything else steps down a tone. It advances every 4 s on
// load; a click on a step, or the arrow keys on the figure, take over, and the
// tour resumes after 12 s with no input. Requests run as accent pulses from the
// sheet, along the bus past the rules dial (its needle swings to allow) to the
// card drawer (the front card lifts), and out the trunk to the socket.
// prefers-reduced-motion: no auto-advance, no pulses; steps still work.

const STEP_SECONDS = 4
const RESUME_SECONDS = 12
const SPEED = 230            // pulse speed, viewBox px per second
const EVERY = 1.7            // seconds between pulses
const SVG_NS = "http://www.w3.org/2000/svg"

const stage = heroRoot.querySelector("[data-hero]")
const svg = stage.querySelector("svg")
const readout = stage.closest(".iso-plate").querySelector("[data-readout]")
const status = heroRoot.querySelector("[data-status]")
const buttons = [...heroRoot.querySelectorAll(".steps button")]
const bars = buttons.map((b) => b.querySelector(".bar i"))
const pulses = svg.querySelector("[data-pulses]")
const needle = svg.querySelector("[data-needle]")
const card = svg.querySelector("[data-card]")
const flash = svg.querySelector("[data-flash]")
const parts = [...svg.querySelectorAll("[data-p]")]
const still = matchMedia("(prefers-reduced-motion: reduce)")
const narrow = matchMedia("(max-width: 640px)")

// ── the route ───────────────────────────────────────────────────────
const pts = []
for (let i = 0; i < HERO.pts.length; i += 2) pts.push([HERO.pts[i], HERO.pts[i + 1]])
const len = [0]
for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
const total = len[len.length - 1]
function pointAt(s) {
  s = Math.max(0, Math.min(total, s))
  let lo = 0, hi = len.length - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (len[mid] < s) lo = mid; else hi = mid }
  const t = (s - len[lo]) / (len[hi] - len[lo] || 1)
  return { x: pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, y: pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t, hidden: HERO.hidden[t < 0.5 ? lo : hi] === "1" }
}

// ── envelopes ───────────────────────────────────────────────────────
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const burst = (age, rise, fall) => (age < 0 ? 0 : smooth(0, rise, age) * (age > rise ? Math.exp(-(age - rise) / fall) : 1))

// ── the tour ────────────────────────────────────────────────────────
let step = -1, touring = !still.matches, clock = 0, idle = 0
const VB = svg.getAttribute("viewBox").split(" ").map(Number)
let view = VB.slice(), viewWant = VB.slice()
function setStep(i, { announce = false } = {}) {
  i = (i + HERO.steps.length) % HERO.steps.length
  if (i === step) return
  step = i
  const want = new Set(HERO.steps[i].parts)
  svg.setAttribute("data-focus", "")
  for (const el of parts) el.toggleAttribute("data-on", want.has(el.dataset.p))
  buttons.forEach((b, j) => (j === i ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")))
  readout.innerHTML = HERO.steps[i].readout.split(" · ").map((x) => `<span style="white-space:nowrap">${x}</span>`).join(" · ")
  if (announce && status) status.textContent = `Step ${i + 1} of ${HERO.steps.length}: ${buttons[i].textContent.trim()}`
  viewWant = narrow.matches ? HERO.steps[i].crop : VB.slice()
  run()
}
function hand(i) {
  touring = false; idle = 0; clock = 0
  bars.forEach((b) => (b.style.width = "0"))
  setStep(i, { announce: true })
}
buttons.forEach((b, i) => b.addEventListener("click", () => hand(i)))
const keys = (e) => {
  if (e.key === "ArrowRight") hand(step + 1)
  else if (e.key === "ArrowLeft") hand(step - 1)
  else if (e.key === "Home") hand(0)
  else if (e.key === "End") hand(HERO.steps.length - 1)
  else return
  e.preventDefault()
}
stage.addEventListener("keydown", keys)
buttons.forEach((b) => b.addEventListener("keydown", (e) => { keys(e); if (e.defaultPrevented) buttons[step].focus() }))
narrow.addEventListener?.("change", () => { viewWant = narrow.matches ? HERO.steps[Math.max(0, step)].crop : VB.slice(); run() })

// ── pulses ──────────────────────────────────────────────────────────
const live = []
let nextPulse = 0.4, t = 0
let dialAt = -9, cardAt = -9, flashAt = -9
function spawn() {
  const el = document.createElementNS(SVG_NS, "circle")
  el.setAttribute("r", "3.4")
  el.setAttribute("class", "b2-pulse")
  el.style.opacity = "0"
  pulses.append(el)
  live.push({ el, s: 0 })
}
function stepPulses(dt) {
  if ((nextPulse -= dt) <= 0) { spawn(); nextPulse = EVERY }
  for (const p of live) {
    const s0 = p.s
    p.s += SPEED * dt
    const m = HERO.marks
    if (s0 < m.dial && p.s >= m.dial) dialAt = t
    if (s0 < m.drawer && p.s >= m.drawer) cardAt = t
    if (p.s >= total) { flashAt = t; p.done = true }
    const at = pointAt(p.s)
    p.el.setAttribute("cx", at.x.toFixed(1)); p.el.setAttribute("cy", at.y.toFixed(1))
    const fadeIn = smooth(0, 14, p.s), fadeOut = 1 - smooth(total - 10, total, p.s)
    p.el.style.opacity = at.hidden ? "0" : String(Math.min(fadeIn, fadeOut))
  }
  for (let i = live.length - 1; i >= 0; i--) if (live[i].done) { live[i].el.remove(); live.splice(i, 1) }
}
function drawParts() {
  const calm = still.matches
  const swing = calm ? 0 : burst(t - dialAt, 0.14, 0.55)
  needle.setAttribute("transform", needle.getAttribute("transform").replace(/rotate\([^)]*\)/, `rotate(${(-60 + 120 * swing).toFixed(1)})`))
  const lift = calm ? 0 : burst(t - cardAt, 0.12, 0.35)
  if (lift > 0.002) card.setAttribute("transform", `translate(0 ${(-HERO.lift * lift).toFixed(2)})`)
  else card.removeAttribute("transform")
  flash.style.opacity = calm ? "0" : String((0.55 * burst(t - flashAt, 0.08, 0.3)).toFixed(3))
}

// ── loop ────────────────────────────────────────────────────────────
let frame = 0, last = 0, visible = false
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60
  last = now
  t += dt
  const calm = still.matches
  if (touring && !calm) {
    clock += dt
    if (clock >= STEP_SECONDS) { clock = 0; setStep(step + 1) }
    bars.forEach((b, j) => (b.style.width = j === step ? `${Math.min(100, (clock / STEP_SECONDS) * 100).toFixed(1)}%` : "0"))
  } else if (!touring && !calm && (idle += dt) > RESUME_SECONDS) { touring = true; clock = 0 }
  if (!calm) stepPulses(dt)
  drawParts()
  // phone: ease the viewBox toward the step's crop
  let moving = false
  for (let i = 0; i < 4; i++) {
    const next = calm ? viewWant[i] : view[i] + (viewWant[i] - view[i]) * (1 - Math.exp(-dt / 0.35))
    if (Math.abs(next - viewWant[i]) > 0.05) moving = true
    view[i] = Math.abs(next - viewWant[i]) > 0.05 ? next : viewWant[i]
  }
  svg.setAttribute("viewBox", view.map((v) => v.toFixed(1)).join(" "))
  const busy = !calm || moving
  frame = visible && busy ? requestAnimationFrame(tick) : 0
}
function run() { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick) } }
new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; if (visible) run() }, { rootMargin: "120px 0px" }).observe(stage)
still.addEventListener?.("change", () => { touring = !still.matches; run() })

setStep(0)
drawParts()

}
