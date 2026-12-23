// Built by landing/import-heroes.mjs from the B3 variant's page.html. Do not edit by hand.
export function mount(heroRoot) {
const DATA = {"paths":{"sheet":[59.5,110.2,59.5,114.5,59.5,118.7,59.5,122.9,59.5,127.2,59.5,131.4,59.5,135.6,59.5,139.9,59.5,144.1,59.5,148.3,59.5,152.6,59.5,156.8,59.5,161,59.5,165.2,59.5,169.5,59.5,173.7,59.5,177.9,59.5,182.2,59.5,186.4,59.5,190.6,59.5,194.9,59.5,199.1,59.5,203.3,59.5,207.6,59.5,211.8,58.7,213.5,58,215.2,57.2,216.8,61.7,217.1,66.2,217.4,70.7,217.7,75.2,218,79.7,218.3,84.2,218.6,88.7,218.9,93.2,219.2,97.7,219.5,102.2,219.8,106.7,220.1,111.2,220.4,115.7,220.7,120.2,221,124.7,221.3,129.2,221.6,133.7,221.9,138.2,222.2,142.7,222.5,147.2,222.8,151.7,223.1,156.2,223.4,160.7,223.7,165.2,224,169.7,224.3,174.2,224.6,178.7,224.9,183.2,225.2,187.7,225.5,192.2,225.8,196.7,226,201.2,226.3,205.7,226.6,210.2,226.9,214.7,227.2,219.2,227.5,223.7,227.8,228.1,228.1,232.6,228.4,237.1,228.7,241.6,229,246.1,229.3,250.6,229.6,255.1,229.9,259.6,230.2,264.1,230.5,268.6,230.8,273.1,231.1,277.6,231.4,282.1,231.7,286.6,232,291.1,232.3,295.6,232.6,300.1,232.9,304.6,233.2,309.1,233.5,313.6,233.8,318.1,234.1,322.6,234.4,327.1,234.7,331.6,235,336.1,235.3,340.6,235.6,345.1,235.9,349.6,236.2,354.1,236.4,358.6,236.7,363.1,237],"trunk":[780.9,250.6,784.4,250.8,787.9,251,791.5,251.3,794.2,251.6,796.7,252.1,799.1,253,801.3,254.1,803.4,255.5,805.3,257.1,807,259,809.4,262,811.9,265,814.3,268.1,816.8,271.1,819.2,274.1,821.7,277.1,823.5,279.1,825.5,280.8,827.7,282.2,830.1,283.2,832.7,283.9,835.4,284.2,838.3,284.3,842.7,284.1,847.2,283.9,851.6,283.7,856,283.5,860.4,283.4,864.8,283.2,869.3,283,873.7,282.8,878.1,282.6,882.5,282.4,886.9,282.3,891.4,282.1,895.8,281.9,900.2,281.7,904.6,281.5,909,281.3,913.5,281.2,917.9,281,922.3,280.8,925.5,280.7,928.7,280.6,932.9,280.6,937.2,280.6,941.5,280.5,945.8,280.5,950,280.4,954.3,280.4,958.6,280.4,962.8,280.3,967.1,280.3,971.4,280.3,975.7,280.2,979.5,280,982.9,279.4,986,278.4,988.6,277,990.9,275.2,992.8,273.1,994.2,270.5,995.3,267.6,996,264.2,996.3,260.5,996.4,256.8,996.5,253,996.6,249.3,996.7,245.6,996.8,242.6,996.9,239.8,997.1,237.2,997.3,234.8,997.6,232.5,998,230.5,998.4,228.7,998.8,227,999.3,225.6,999.8,224.3,1000.5,222.7,1001.3,221.1,1002,219.5,1002.8,217.9]},"steps":["1 file · tables · auth · rules","users · 7 + 13 = 20 endpoints","Workers + D1 · your account"],"say":["Write one file.","Get a backend: API, auth, rules, migrations, admin.","Deploy to your own Cloudflare account."]};

const fig = heroRoot.querySelector("[data-fig]");
const svg = fig.querySelector("svg");
const plate = fig.closest(".iso-plate");
const readout = plate.querySelector("[data-readout]");
const status = plate.querySelector("[data-status]");
const buttons = [...heroRoot.querySelectorAll("[data-go]")];
const pulsesG = svg.querySelector('[data-part="pulses"]');
const rows = [0, 1, 2].map((i) => svg.querySelector('[data-part="row-' + i + '"]'));
const lamp = svg.querySelector('[data-part="lamp"]');
const still = matchMedia("(prefers-reduced-motion: reduce)");
const NS = "http://www.w3.org/2000/svg";

const route = (flat) => {
  const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, len, total: len[len.length - 1] };
};
const SHEET = route(DATA.paths.sheet), TRUNK = route(DATA.paths.trunk);
const pointAt = (r, f) => {
  const s = Math.max(0, Math.min(1, f)) * r.total;
  let lo = 0, hi = r.len.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.len[m] < s) lo = m; else hi = m; }
  const t = (s - r.len[lo]) / (r.len[hi] - r.len[lo] || 1), a = r.pts[lo], b = r.pts[hi];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ease = (x) => x * x * (3 - 2 * x);

// One request: down the sheet and into the unit (0-1.0 s), inside the unit (1.0-1.6 s, an admin row lights),
// out along the trunk (1.6-2.9 s), into the socket (2.9-3.3 s, the lamp lights). A new one every 1.6 s.
const LIFE = 3.3, EVERY = 1.6, TOUR = 12, STEP_S = 4;
const dots = [0, 1, 2].map(() => { const c = document.createElementNS(NS, "circle"); c.setAttribute("r", "6"); c.setAttribute("class", "b3-pulse"); c.style.opacity = "0"; pulsesG.append(c); return c; });

// seek(t): every visible thing is a pure function of the clock (and the chosen step when the reader took over)
let chosen = 0, touring = true;
function stepAt(t) { return touring ? 1 + Math.floor((((t % TOUR) + TOUR) % TOUR) / STEP_S) : chosen; }
function pulsesAt(t) {
  const out = [], newest = Math.floor(t / EVERY);
  for (let n = newest; n > newest - 3 && n >= 0; n--) out.push({ n, age: t - n * EVERY });
  return out.filter((p) => p.age >= 0 && p.age < LIFE);
}
let shownStep = -1;
function seek(t) {
  const step = stepAt(t);
  if (step !== shownStep) show(step);
  const live = still.matches ? [] : pulsesAt(t);
  const inside = new Set(), lampOn = [0];
  dots.forEach((d, i) => {
    const p = live[i];
    if (!p) { d.style.opacity = "0"; return; }
    let xy = null, o = 1;
    if (p.age < 1.0) { xy = pointAt(SHEET, ease(p.age / 1.0)); o = smooth(0, 0.15, p.age) * (1 - smooth(0.88, 1.0, p.age)); }
    else if (p.age < 1.6) { inside.add(p.n % 3); }
    else if (p.age < 2.9) { const f = (p.age - 1.6) / 1.3; xy = pointAt(TRUNK, ease(f)); o = smooth(1.6, 1.72, p.age) * (1 - smooth(2.8, 2.9, p.age)); }
    else { lampOn[0] = Math.max(lampOn[0], 1 - smooth(2.9, LIFE, p.age) * 0.6); }
    if (xy) { d.setAttribute("cx", xy[0].toFixed(1)); d.setAttribute("cy", xy[1].toFixed(1)); }
    d.style.opacity = xy ? o.toFixed(3) : "0";
  });
  rows.forEach((r, i) => r.toggleAttribute("data-on", inside.has(i)));
  lamp.style.fill = lampOn[0] > 0.01 ? "var(--accent)" : "";
  lamp.style.opacity = lampOn[0] > 0.01 ? String(0.4 + 0.6 * lampOn[0]) : "";
}
function show(step) {
  shownStep = step;
  if (step) fig.dataset.step = String(step); else delete fig.dataset.step;
  buttons.forEach((b, i) => (i + 1 === step ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")));
  readout.textContent = step ? DATA.steps[step - 1] : "3 steps · click one";
}
function choose(step, why) {
  touring = false; idle = 0;
  chosen = ((step - 1 + 3) % 3) + 1;
  seek(clock);
  if (status) status.textContent = "Step " + chosen + " of 3: " + DATA.say[chosen - 1];
  run();
}

// loop: tour + pulses, paused offscreen; reduced motion gets one still frame and no tour
let clock = 0, idle = 0, frame = 0, last = 0, visible = false;
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
  last = now;
  clock += dt;
  if (!touring && (idle += dt) > 14 && !still.matches) { touring = true; clock = (chosen - 1) * STEP_S; }
  seek(clock);
  frame = visible && !still.matches ? requestAnimationFrame(tick) : 0;
}
const run = () => { if (!frame && visible && !still.matches) { last = 0; frame = requestAnimationFrame(tick); } };
new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" }).observe(fig);

buttons.forEach((b) => b.addEventListener("click", () => choose(Number(b.dataset.go))));
svg.querySelectorAll("[data-hit]").forEach((h) => h.addEventListener("click", () => choose(Number(h.dataset.hit))));
const keys = (e) => {
  if (e.key === "ArrowRight") choose((touring ? stepAt(clock) : chosen || 0) + 1);
  else if (e.key === "ArrowLeft") choose((touring ? stepAt(clock) : chosen || 2) - 1);
  else return;
  e.preventDefault();
};
fig.addEventListener("keydown", keys);
heroRoot.querySelector(".b3-steps").addEventListener("keydown", (e) => { keys(e); if (e.defaultPrevented) buttons[chosen - 1].focus(); });
fig.addEventListener("focus", () => { if (status && !status.textContent) status.textContent = shownStep ? "Step " + shownStep + " of 3: " + DATA.say[shownStep - 1] : "Three steps."; });
still.addEventListener?.("change", () => { if (still.matches) { touring = false; seek(clock); } else run(); });

if (still.matches) { touring = false; chosen = 0; }
seek(0);
window.b3 = { seek: (t, step) => { if (step !== undefined) { touring = false; chosen = step; } else touring = true; clock = t; seek(t); }, state: () => ({ step: shownStep, touring }) };

}
