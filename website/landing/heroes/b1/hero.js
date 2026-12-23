// Built by landing/import-heroes.mjs from the B1 variant's page.html. Do not edit by hand.
export function mount(heroRoot) {

const DATA = {"steps":[{"on":["file"],"readout":"teenybase.ts · 1 file · users table · auth + rules","text":"Write one file, teenybase.ts: your tables, auth and rules."},{"on":["api","admin"],"readout":"REST API · 7 routes per table · docs + admin panel","text":"teenybase turns it into a REST API, with docs: 7 routes per table."},{"on":["auth","migrations"],"readout":"users: 7 + 13 auth routes = 20 endpoints · 1 migration","text":"Auth adds sign-up, login and tokens; each table gets a migration."},{"on":["cloud","trunk"],"readout":"npx teenybase deploy --remote --yes · Workers + D1","text":"Deploy to your own Cloudflare account. Nothing to keep running."},{"on":["app","link","rules"],"readout":"app → your Worker → D1 · rules run as SQL","text":"Your app talks to it; rules decide who sees what."}],"rest":"1 file · 7 routes per table · 20 on users · your Cloudflare account","pulses":{"link":{"xy":[372,376.6,375.2,375.6,378.4,374.7,381.5,373.7,384.2,372.4,386.5,371,388.7,369.5,391,368,393.2,366.6,395.5,365.1,397.8,363.6,400.5,362,403.5,360.3,406.7,358.5,409.9,357,412.9,355.6,415.6,354.5,418,353.7,420.2,352.9,422.4,352.1,424.6,351.4,426.8,350.6,429,349.8,431.2,349,433.4,348.3,435.3,347,436.7,344.9,437.2,342.1,437.3,338.9,437.3,335.7,437.3,332.5,437.3,329.3,437.3,326.1,437.3,322.9,437.3,319.7,437.5,316.4,438.9,313.2,441.6,310.8,444.8,309.6,448,308.7,451.1,307.7],"hidden":"00000000000000000000000000000000000000000"},"trunk":{"xy":[654.4,292.3,657.6,291.4,660.7,290.4,663.9,289.5,667,288.6,670.2,287.9,673.3,287.7,676.2,288,678.9,288.7,681.5,289.8,684,291,686.5,292.2,688.9,293.2,691.3,293.8,693.5,294,695.4,293.7,697.1,293,698.5,291.8,699.6,290.3,700.5,288.5,701.4,286.7,702.3,284.9,703.2,283.2,704.1,281.4,705,279.6,705.9,277.8,706.6,276,707,274.2,706.8,272.3,706.1,270.5,705,268.8,703.3,267.1,701.5,265.5,699.6,263.9,697.7,262.4,695.8,260.7,693.9,258.9,692,256.6,690.3,254,688.7,251,687.4,247.6,686.4,244,685.7,240.5,685.4,237.1,685.3,233.8,685.2,230.6,685.2,227.4,685.2,224.2,685.2,221,685.2,217.8,685.2,214.6,685,211.3,684.4,207.8,683.3,204.3,681.8,201.2,679.9,198.9,678.1,197,676.2,195.4,674.3,193.9,672.4,192.3,670.5,190.7],"hidden":"1111111111111111111110000000000011111111111111111100000000000"}},"shift":[-26,-55,-65,-92,-10]};
const stage = heroRoot.querySelector("[data-b1]");
const svg = stage.querySelector("svg");
const plate = stage.closest(".iso-plate");
const readout = plate.querySelector("[data-readout]");
const buttons = [...heroRoot.querySelectorAll("[data-step-btn]")];
const bar = heroRoot.querySelector("[data-progress]");
const status = heroRoot.querySelector("[data-status]");
const pulses = svg.querySelector('[data-part="pulses"]');
const led = svg.querySelector('[data-part="led"]');
const still = matchMedia("(prefers-reduced-motion: reduce)");
const STEP_S = 4.2, N = DATA.steps.length;
let step = -1, touring = !still.matches, clock = 0, idle = 0;

function show(i, user) {
  step = i;
  stage.dataset.step = String(i);
  const on = new Set(DATA.steps[i].on);
  svg.querySelectorAll("[data-g]").forEach((n) => n.toggleAttribute("data-on", on.has(n.dataset.g)));
  buttons.forEach((b, j) => (j === i ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
  readout.textContent = DATA.steps[i].readout;
  svg.style.setProperty("--b1-shift", DATA.shift[i] + "%");
  if (user) status.textContent = "Step " + (i + 1) + " of " + N + ": " + DATA.steps[i].text;
}
function takeOver() { touring = false; idle = 0; bar.style.width = "0"; }
buttons.forEach((b, i) => b.addEventListener("click", () => { takeOver(); show(i, true); run(); }));
const onKey = (e) => {
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    takeOver();
    show((Math.max(step, 0) + (e.key === "ArrowRight" ? 1 : N - 1)) % N, true);
    e.preventDefault(); run();
  }
};
stage.addEventListener("keydown", onKey);
heroRoot.querySelector("[data-tour]").addEventListener("keydown", onKey);

// pulses: out along the app's cable, a beat in the unit, out along the trunk, a beat in the socket, and back
const route = ({ xy, hidden }) => { const p = []; for (let i = 0; i < xy.length; i += 2) p.push([xy[i], xy[i + 1]]); const len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return { p, len, hidden, total: len[len.length - 1] }; };
const LINK = route(DATA.pulses.link), TRUNK = route(DATA.pulses.trunk);
const pointAt = (r, s) => { s = Math.max(0, Math.min(r.total, s)); let lo = 0, hi = r.len.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.len[m] < s) lo = m; else hi = m; } const t = (s - r.len[lo]) / (r.len[hi] - r.len[lo] || 1); return [r.p[lo][0] + (r.p[hi][0] - r.p[lo][0]) * t, r.p[lo][1] + (r.p[hi][1] - r.p[lo][1]) * t, r.hidden[t < 0.5 ? lo : hi] === "1"]; };
const SPEED = 150; // screen units a second
const legs = [[LINK, 1], ["hold", 0.25], [TRUNK, 1], ["hold", 0.3], [TRUNK, -1], ["hold", 0.2], [LINK, -1]];
const dur = legs.map(([r, d]) => (r === "hold" ? d : r.total / SPEED));
const CYCLE = dur.reduce((a, b) => a + b, 0);
const SPACING = 1.5; // seconds between requests
const dots = [];
function pulseAt(age, el) {
  let t = age;
  for (let i = 0; i < legs.length; i++) {
    if (t <= dur[i]) {
      const [r, dir] = legs[i];
      if (r === "hold") { el.style.opacity = "0"; return i === 1 ? "unit" : "socket"; }
      const s = dir > 0 ? t * SPEED : r.total - t * SPEED;
      const [x, y, behind] = pointAt(r, s);
      el.setAttribute("cx", x.toFixed(1)); el.setAttribute("cy", y.toFixed(1));
      const edge = Math.min(s, r.total - s);
      el.style.opacity = behind ? "0" : String(Math.min(1, edge / 6));
      return null;
    }
    t -= dur[i];
  }
  el.style.opacity = "0";
  return null;
}
const LOOP = 12; // the pulse pattern repeats every 12 s (CYCLE must fit inside it)
for (let i = 0; i < LOOP / SPACING; i++) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  el.setAttribute("r", "3.2"); el.setAttribute("class", "b1-pulse"); el.style.opacity = "0";
  pulses.append(el); dots.push(el);
}
let pulseClock = 0;
function drawPulses() {
  let inUnit = false;
  dots.forEach((el, i) => {
    const age = (pulseClock - i * SPACING) % (dots.length * SPACING);
    const where = age >= 0 && age < CYCLE ? pulseAt(age, el) : (el.style.opacity = "0", null);
    if (where === "unit") inUnit = true;
  });
  led.toggleAttribute("data-on", inUnit);
}

let frame = 0, last = 0, visible = false;
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
  last = now;
  if (touring) {
    clock += dt;
    const i = Math.floor(clock / STEP_S) % N;
    if (i !== step) show(i, false);
    bar.style.width = (((clock % STEP_S) / STEP_S) * 100).toFixed(1) + "%";
  } else if (!still.matches && (idle += dt) > 12) { touring = true; clock = step * STEP_S; }
  if (!still.matches) { pulseClock += dt; drawPulses(); }
  frame = visible && !still.matches ? requestAnimationFrame(tick) : 0;
}
const run = () => { if (!frame && visible && !still.matches) { last = 0; frame = requestAnimationFrame(tick); } };
new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" }).observe(stage);
if (still.matches) { touring = false; show(0, false); stage.removeAttribute("data-step"); svg.querySelectorAll("[data-on]").forEach((n) => n.removeAttribute("data-on")); buttons[0].removeAttribute("aria-current"); readout.textContent = DATA.rest; }
// the 12 s seek(t) hook for captures: tour step + pulse positions are pure functions of t
window.b1 = { seek(t) { takeOver(); t = ((t % 12) + 12) % 12; show(Math.floor(t / 2.4) % N, false); pulseClock = t; drawPulses(); }, show: (i) => { takeOver(); show(i, false); }, rest() { takeOver(); step = -1; stage.removeAttribute("data-step"); svg.querySelectorAll("[data-on]").forEach((n) => n.removeAttribute("data-on")); buttons.forEach((b) => b.removeAttribute("aria-current")); readout.textContent = DATA.rest; } };

}
