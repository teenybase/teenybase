// Built by landing/import-heroes.mjs from the B4 variant's page.html. Do not edit by hand.
export function mount(heroRoot) {
// the page's accent as [r, g, b], re-read when the design switcher changes it
let accentCache = null
new MutationObserver(() => { accentCache = null }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-accent"] })
function accentRgb() {
  if (accentCache) return accentCache
  const v = getComputedStyle(heroRoot).getPropertyValue("--accent").trim()
  const m = v.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
  accentCache = m ? m.slice(1).map((h) => parseInt(h, 16)) : [0xf4, 0x81, 0x20]
  return accentCache
}
const B4 = {"proj":{"o":[507.9849,310.0791],"ex":[0.284893,1.038556],"ey":[-1.615706,0.183125],"ez":[0,-1.256796]},"V":[0.754407,0.133022,0.642788],"Lt":[-0.111167,0.630459,0.768221],"sheet":{"L":44,"W":36},"stack":{"x":-14,"y":196,"top":72},"unit":{"x0":-52,"x1":34,"y0":26,"y1":118,"top":70},"slots":{"inY":107,"outY":37},"win":{"z":66.8},"cab":{"front":12,"depth":44},"cells":[{"y":-143,"floor":36.9,"row":2,"col":0},{"y":-189,"floor":36.9,"row":2,"col":1},{"y":-235,"floor":36.9,"row":2,"col":2},{"y":-143,"floor":70.9,"row":1,"col":0},{"y":-189,"floor":70.9,"row":1,"col":1},{"y":-235,"floor":70.9,"row":1,"col":2},{"y":-143,"floor":104.9,"row":0,"col":0},{"y":-189,"floor":104.9,"row":0,"col":1},{"y":-235,"floor":104.9,"row":0,"col":2}],"names":[["notes","shop","crm","blog","forms","wiki"],["acme","zed-corp","kiko","lumen","nordic","orbit"],[]],"time":{"spawn":0.85,"fly1":2.6,"inside":0.8,"fly2":2.8,"settle":1},"tStatic":9.75,"queued0":4812,"built0":1207,"pulses":[[125,400.6,125.6,402.6,126.3,404.7,127.9,406.9,130.4,408.8,133.3,410.4,136.1,411.9,139.1,413.3,142.3,414.1,145.6,414.1,148.8,413.8,152,413.4,155.3,413.1,158.5,412.7,161.7,412.3,165,412,168.2,411.6,171.4,411.2,174.7,410.9,177.9,410.5,181.1,410.1,184.4,409.8,187.6,409.4,190.8,409,194.1,408.7,197.3,408.3,200.6,407.9,203.8,407.6,207,407.2,210.3,406.8,213.5,406.5,216.7,406.1,220,405.7,223.2,405.4,226.4,405,229.7,404.6,232.9,404.3,236.2,403.9,239.4,403.5,242.6,403.1,245.9,402.8,249.1,402.4,252.3,402.1,255.6,401.7,258.8,401.3,262,400.9,265.3,400.6,268.5,400.2,271.8,399.9,275,399.5,278.2,399.1,281.4,398.8,284.7,398.4,287.9,398,291.2,397.6,294.4,397.3,297.6,396.9,300.9,396.6,304.1,396.2,307.3,395.8,310.6,395.4,313.8,395.1,317.1,394.7,320.3,394.4,323.5,394,326.7,393.3,329.6,392.2,332,390.5,333.8,388.5,335.1,386.2,336.2,383.8,337.3,381.4,338.5,379.1,339.6,376.7,340.7,374.3,341.8,371.9,342.5,369.6,342.4,367.4,341.9,365.3,341.4,363.2,340.8,361.1],[463.6,347.2,464.2,349.3,464.8,351.3,465.8,353.4,467.4,355.5,469.4,357.6,471.3,359.6,473.3,361.6,475.3,363.6,477.3,365.7,479.3,367.7,481.3,369.7,483.4,371.6,486.1,373.2,489.1,374.2,492.3,374.6,495.6,374.5,498.8,374.1,502,373.8,505.3,373.4,508.5,373,511.7,372.7,514.9,372.3,518.2,371.9,521.4,371.6,524.6,371.2,527.9,370.8,531.1,370.5,534.3,370.1,537.5,369.7,540.8,369.4,544,369,547.2,368.6,550.4,368.3,553.7,367.9,556.9,367.5,560.1,367.2,563.3,366.8,566.6,366.4,569.8,366.1,573,365.7,576.3,365.3,579.5,365,582.7,364.6,585.9,364.2,589.2,363.9,592.4,363.5,595.6,363.1,598.8,362.8,602.1,362.4,605.3,362.1,608.5,361.7,611.7,361.3,615,360.9,618.2,360.6,621.4,360,624.3,359.1,626.8,357.6,628.7,355.8,629.9,353.6,630.5,351.4,630.9,349.1,631.3,346.8,631.7,344.5,632.1,342.2,632.5,339.9,632.9,337.7,633.3,335.4,633.7,333.1,634.1,330.8,634.5,328.5,634.9,326.2,635.3,323.9,635.7,321.7,636.1,319.4,636.5,317.1,636.9,314.8,637.2,312.6,636.8,310.4,636.2,308.4,635.6,306.3,635,304.2]],"steps":[{"readout":"1 file · 3 tables · auth · rules","crop":[42,136.3,342.9,285.8]},{"readout":"7 routes per table · +13 for auth · local deploy, no account","crop":[186.7,85.5,352.3,293.6]},{"readout":"1 D1 database per backend · 10 GB each","crop":[423,-37.6,526.9,439.1]},{"readout":"500 Workers per account on Workers Paid (100 on Free)","crop":[560.6,0,424.8,354]}],"view":[0,0,1000,470]};
// The flying sheets: one model, used by build.mjs (the static figure) and
// inlined into the page (the live figure). Everything is a pure function of t.
//
// A sheet is a ribbon laid along a 3D flight path: its head sits at arc length
// s(t) and its body trails behind it over the last L units of the same path,
// so it bows over the top of each arc and curls into a slot where the path
// turns down. On top of that it flutters (a travelling wave along its length,
// seeded per sheet) and cups slightly across its width. Path 1 peels the top
// sheet off the stack and arcs it into the reader's intake slot; path 2 brings
// it up out of the exit slot and over in an arc to its pigeonhole, where it
// slides in and settles with a small closed-form spring overshoot.
//
// D (from the build): proj { o, ex, ey, ez }, view V, light Lt, sheet { L, W },
// stack, unit, slots, cabinet cells, timings and names.

function sheetModel(D) {
  const { L, W } = D.sheet
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
  const lerp = (a, b, t) => add(a, mul(sub(b, a), t))
  const clamp = (x) => Math.max(0, Math.min(1, x))
  const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x) }
  const easeIn = (x) => { x = clamp(x); return x * x * (1.6 - 0.6 * x) }
  const P = D.proj
  const at = (p) => [P.o[0] + P.ex[0] * p[0] + P.ey[0] * p[1] + P.ez[0] * p[2], P.o[1] + P.ex[1] * p[0] + P.ey[1] * p[1] + P.ez[1] * p[2]]
  const f2 = (v) => v.toFixed(2)
  const pts = (list) => list.map((p) => { const s = at(p); return `${f2(s[0])},${f2(s[1])}` }).join(" ")
  // seeded per-sheet variation (a small hash, not a per-frame random)
  const rnd = (k, salt) => { let h = (k * 374761393 + salt * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
  const mod = (a, m) => ((a % m) + m) % m

  // ── paths: dense polylines with arc length ──
  const bez = (a, b, c, d, n = 40) => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t
    return add(add(mul(a, u * u * u), mul(b, 3 * u * u * t)), add(mul(c, 3 * u * t * t), mul(d, t * t * t)))
  })
  const line = (a, b, n = 8) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n))
  function pathOf(...parts) {
    const p = []
    for (const part of parts) for (const q of part) if (!p.length || Math.hypot(...sub(q, p[p.length - 1])) > 1e-6) p.push(q)
    const s = [0]
    for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(...sub(p[i], p[i - 1])))
    return { p, s, total: s[s.length - 1] }
  }
  function sample(path, s) {
    const { p, s: S } = path
    if (s <= 0) { const t = norm(sub(p[1], p[0])); return { at: add(p[0], mul(t, s)), t } }
    if (s >= path.total) { const n = p.length; const t = norm(sub(p[n - 1], p[n - 2])); return { at: add(p[n - 1], mul(t, s - path.total)), t } }
    let lo = 0, hi = S.length - 1
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] < s) lo = mid; else hi = mid }
    const f = (s - S[lo]) / (S[hi] - S[lo] || 1)
    return { at: lerp(p[lo], p[hi], f), t: norm(sub(p[hi], p[lo])) }
  }

  const top = D.stack.top + 0.5
  const inY = D.slots.inY, outY = D.slots.outY, lid = D.unit.top, BX = D.stack.x
  const paths = new Map()
  function pathsFor(k) {
    if (paths.has(k)) return paths.get(k)
    const apex = 50 + rnd(k, 1) * 28, sway = (rnd(k, 2) - 0.5) * 26
    const tail0 = [BX, D.stack.y + L / 2, top], head0 = [BX, D.stack.y - L / 2, top]
    const entry = [BX, inY, lid]
    const p1 = pathOf(line(tail0, head0), bez(head0, add(head0, [sway, -34, apex * 0.55]), add(entry, [0, 14, apex + 12]), entry), line(entry, add(entry, [0, 0, -L - 30])))
    const cell = D.cells[cellOf(k)]
    const exit = [BX, outY, lid], deep = [BX, outY, lid - L - 30]
    const A = [D.cab.front + 32, cell.y, cell.floor + 5]
    const B = [D.cab.front + 10, cell.y, cell.floor]
    const end = [D.cab.front + 2 - L, cell.y, cell.floor] // at rest the tail lies just at the lip of the hole
    const rise = 40 + rnd(k, 4) * 24
    const p2 = pathOf(line(deep, exit), bez(exit, add(exit, [14 + sway * 0.5, -30, rise + 34]), add(A, [52, 0, 44 + rise * 0.3]), A), bez(A, lerp(A, B, 0.4), lerp(A, B, 0.8), B, 10), line(B, end, 14))
    // s1Full: the tail is just inside the intake slot; s2Rest: the head lies at the back of the pigeonhole
    const v = { p1, p2, flutter: 2.6 + rnd(k, 5) * 3, phase: rnd(k, 6) * 6.28, s1Full: p1.total - 28, s2Rest: p2.total }
    paths.set(k, v)
    if (paths.size > 40) paths.delete(paths.keys().next().value)
    return v
  }

  // ── timeline ──
  const T = D.time // { spawn, lift1, inside, fly2, settle }
  const LIFE = T.fly1 + T.inside + T.fly2 + T.settle
  const LIN = 0.14, SW = 14, SZ = 0.34, SWD = SW * Math.sqrt(1 - SZ * SZ) // flight-2 linear share; settle spring
  const cellOf = (k) => { const c = mod(k, D.cells.length); return (c % 3) * 3 + Math.floor(c / 3) } // spread arrivals across rows
  function nameOf(k) {
    const cell = D.cells[cellOf(k)]
    const round = Math.floor(k / D.cells.length)
    const list = D.names[cell.row]
    if (cell.row === 2) return `agent-${mod(12 + round * 3 + cell.col, 90) + 10}`
    return list[mod(cell.col + round * 3, list.length)]
  }

  // where sheet k's head is, and which path, at time t (null when not drawn)
  function stateOf(k, t) {
    const age = t - k * T.spawn
    if (age < 0 || age > LIFE) return null
    const v = pathsFor(k)
    if (age < T.fly1) {
      const x = age / T.fly1
      // a slow peel, then it falls into the slot with growing speed
      // a quick peel off the stack (1.9x the mean speed), then a steady arc down into the slot
      const s = L + (v.s1Full - L) * (x + 0.3 * Math.sin(Math.PI * x) * (1 - x))
      return { k, v, path: v.p1, s, stage: 1, fl: Math.sin(Math.PI * clamp(x * 1.1)) }
    }
    if (age < T.fly1 + T.inside) return { k, v, stage: 0, x: (age - T.fly1) / T.inside }
    const a2 = age - T.fly1 - T.inside
    const rest = v.s2Rest
    if (a2 < T.fly2) {
      const x = a2 / T.fly2
      return { k, v, path: v.p2, s: 28 + (rest - 5 - 28) * (LIN * x + (1 - LIN) * smooth(x)), stage: 2, fl: Math.sin(Math.PI * clamp(x * 1.15)) }
    }
    // the settle: a closed-form underdamped spring over the last 7 units
    const y = (a2 - T.fly2)
    // offset(0) = -5 and offset'(0) = the speed it arrives with, so the hand-over is seamless
    const v0 = ((rest - 5 - 28) * LIN) / T.fly2
    const A = -5, B = (v0 + SZ * SW * A) / SWD
    return { k, v, path: v.p2, s: rest + Math.exp(-SZ * SW * y) * (A * Math.cos(SWD * y) + B * Math.sin(SWD * y)), stage: 3, fl: 0 }
  }

  // ── geometry of one sheet at a moment ──
  const N = 12
  function ribbon(st, t) {
    const cs = []
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * L
      const { at: c, t: tan } = sample(st.path, st.s - u)
      // lateral: level and square to the travel (the sheet flies as flat as it can);
      // where the path runs straight up or down it falls back to x, the slots' long side
      const w = norm([-tan[1] + 0.02, tan[0], 0])
      const n = norm(cross(tan, w))
      const flap = st.fl * st.v.flutter * Math.sin(Math.PI * (i / N)) * Math.sin(2 * Math.PI * (i / N) * 0.9 + 5.2 * t + st.v.phase)
      const cup = st.fl * 3.4
      const mid = add(c, mul(n, flap))
      cs.push({ mid, l: add(add(mid, mul(w, -W / 2)), mul(n, cup)), r: add(add(mid, mul(w, W / 2)), mul(n, cup)), n })
    }
    return cs
  }
  // clip a polygon (world points) by a half-space keep(p) >= 0 (linear in p)
  function clipPoly(poly, f) {
    const out = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b)
      if (fa >= 0) out.push(a)
      if ((fa >= 0) !== (fb >= 0)) out.push(lerp(a, b, fa / (fa - fb)))
    }
    return out
  }
  const inUnit = (p) => p[0] > D.unit.x0 - 1 && p[0] < D.unit.x1 + 1 && p[1] > D.unit.y0 - 1 && p[1] < D.unit.y1 + 1
  function toneOf(nrm, acc) {
    const facing = dot(nrm, D.V) >= 0
    const nn = facing ? nrm : mul(nrm, -1)
    const li = clamp(0.5 + 0.5 * dot(nn, D.Lt))
    if (acc) { const p = facing ? 0.265 - 0.135 * li : 0.57 - 0.108 * li; return `rgb(${accentRgb().map((c) => Math.round(255 + (c - 255) * p)).join(",")})` }
    const g = facing ? Math.round(238 + 17 * li) : Math.round(206 + 16 * li)
    return `rgb(${g},${g},${Math.max(0, g - 2)})`
  }
  // the quads of one sheet, split at the lid (hidden inside the reader) and at the wall face (inside the pigeonhole)
  function quadsOf(st, t, acc, out, cellOut, op = 1) {
    const o = op < 1 ? ` opacity="${op.toFixed(2)}"` : ""
    const cs = ribbon(st, t)
    const lidCut = (p) => (inUnit(p) ? p[2] - lid : 1)
    for (let i = 0; i < N; i++) {
      const a = cs[i], b = cs[i + 1]
      for (const [p0, p1, q1, q0] of [[a.l, b.l, b.mid, a.mid], [a.mid, b.mid, b.r, a.r]]) {
        let poly = [p0, p1, q1, q0]
        if (st.stage === 1 || st.stage === 2) {
          if (poly.every((p) => inUnit(p) && p[2] < lid)) continue
          if (poly.some((p) => inUnit(p) && p[2] < lid)) poly = clipPoly(poly, (p) => p[2] - lid)
        }
        if (poly.length < 3) continue
        // facing from the polygon, oriented to the sheet's own up side (its printed side)
        let nrm = norm(cross(sub(poly[1], poly[0]), sub(poly[poly.length - 1], poly[0])))
        if (dot(nrm, add(a.n, b.n)) < 0) nrm = mul(nrm, -1)
        const c = poly.reduce((m, p) => add(m, mul(p, 1 / poly.length)), [0, 0, 0])
        const front = D.cab.front
        if (st.stage >= 2 && poly.some((p) => p[0] < front)) {
          const inside = clipPoly(poly, (p) => front - p[0])
          const outside = clipPoly(poly, (p) => p[0] - front)
          if (inside.length > 2) cellOut.push({ d: dot(c, D.V), svg: `<polygon points="${pts(inside)}" fill="${toneOf(nrm, acc)}"${o}/>` })
          if (outside.length > 2) out.push({ d: dot(c, D.V), svg: `<polygon points="${pts(outside)}" fill="${toneOf(nrm, acc)}"${o}/>` })
        } else out.push({ d: dot(c, D.V), svg: `<polygon points="${pts(poly)}" fill="${toneOf(nrm, acc)}"${o}/>` })
      }
    }
    // outline and printed rules: only the part outside the reader
    const vis = (p) => !(inUnit(p) && p[2] < lid - 0.01)
    const edge = (key) => cs.map((c) => c[key])
    const runs = (list) => {
      const r = []; let cur = []
      for (const p of list) { if (vis(p) && (st.stage < 2 || p[0] >= D.cab.front)) cur.push(p); else if (cur.length) { r.push(cur); cur = [] } }
      if (cur.length) r.push(cur)
      return r
    }
    const lines = []
    for (const run of [...runs(edge("l")), ...runs(edge("r"))]) if (run.length > 1) lines.push(`M${pts(run).replace(/ /g, "L")}`)
    for (const end of [0, N]) if (vis(cs[end].l) && vis(cs[end].r) && (st.stage < 2 || cs[end].l[0] >= D.cab.front)) lines.push(`M${pts([cs[end].l, cs[end].mid, cs[end].r]).replace(/ /g, "L")}`)
    const c = cs[N >> 1].mid
    out.push({ d: dot(c, D.V) + 0.5, svg: `<path class="b4-fly-edge${acc ? " b4-acc-edge" : ""}"${o} d="${lines.join("")}"/>` })
    // printed lines across the sheet, near its head, when the top side is up
    if (dot(cs[3].n, D.V) > 0.15) {
      const rules = []
      for (const [i, w0, w1] of [[2, -0.36, 0.2], [3, -0.36, 0.3], [4, -0.36, 0.1], [5, -0.36, 0.24]]) {
        const p0 = lerp(cs[i].l, cs[i].r, 0.5 + w0), p1 = lerp(cs[i].l, cs[i].r, 0.5 + w1)
        if (vis(p0) && vis(p1) && (st.stage < 2 || (p0[0] >= D.cab.front && p1[0] >= D.cab.front))) rules.push(`M${pts([p0, p1]).replace(" ", "L")}`)
      }
      if (rules.length) out.push({ d: dot(c, D.V) + 0.6, svg: `<path class="b4-fly-rule"${o} d="${rules.join("")}"/>` })
    }
  }

  // ── one frame ──
  function frame(t) {
    const free = [], cells = D.cells.map(() => [])
    let win = ""
    const kMax = Math.floor(t / T.spawn), kMin = Math.ceil((t - LIFE) / T.spawn)
    let readingName = null
    for (let k = kMin; k <= kMax; k++) {
      const st = stateOf(k, t)
      if (!st) continue
      if (st.stage === 0) {
        // inside the reader: seen through the window, in the accent
        const y = D.unit.y1 - 10 - L / 2 - (D.unit.y1 - D.unit.y0 - 20 - L) * smooth(st.x)
        const z = D.win.z
        const q = [[BX - W / 2, y + L / 2, z], [BX + W / 2, y + L / 2, z], [BX + W / 2, y - L / 2, z], [BX - W / 2, y - L / 2, z]]
        win += `<polygon class="b4-win-sheet" points="${pts(q)}"/><path class="b4-fly-rule" d="${[0.2, 0.3, 0.4].map((f) => `M${pts([[BX - W * 0.3, y + L / 2 - L * f, z], [BX + W * 0.15, y + L / 2 - L * f, z]]).replace(" ", "L")}`).join("")}"/>`
        readingName = nameOf(k)
        continue
      }
      const cellOut = []
      // accent while it is going into or coming out of the reader
      const acc = (st.stage === 1 && st.s > st.v.s1Full - L * 2.2) || (st.stage === 2 && st.s < L * 2.4)
      quadsOf(st, t, acc, free, cellOut)
      if (cellOut.length) cells[cellOf(k)].push(...cellOut)
    }
    // the wall: which sheet is filed where, and its name
    const filed = D.cells.map(() => ({ name: "", show: 1 }))
    const landed = Math.floor((t - LIFE) / T.spawn)
    for (let c = 0; c < D.cells.length; c++) {
      // the latest sheet that reached cell c before or now, and the one flying in
      let k = landed - mod(landed - kOfCell(c), D.cells.length)
      filed[c].name = nameOf(k)
      const next = k + D.cells.length
      const age = t - next * T.spawn - (LIFE - T.settle)
      if (age > -0.6) { filed[c].show = clamp(-age / 0.6); if (age > 0) filed[c].name = nameOf(next) }
    }
    for (let c = 0; c < D.cells.length; c++) {
      if (filed[c].show <= 0.01) continue
      const k = landed - mod(landed - kOfCell(c), D.cells.length)
      const v = pathsFor(k)
      const cellOut = []
      quadsOf({ k, v, path: v.p2, s: v.s2Rest, stage: 3, fl: 0 }, t, false, free, cellOut, filed[c].show)
      cells[c].push(...cellOut)
    }
    free.sort((a, b) => a.d - b.d)
    const pings = []
    for (let k = kMin; k <= kMax; k++) { const age = t - k * T.spawn - (LIFE - T.settle); if (age >= 0 && age < 0.7) pings.push(cellOf(k)) }
    return {
      free: free.map((q) => q.svg).join(""),
      cells: cells.map((list) => list.sort((a, b) => a.d - b.d).map((q) => q.svg).join("")),
      win,
      filed,
      pings,
      lifted: Math.floor((t - T.fly1 * 0.3) / T.spawn) + 1,
      built: Math.floor((t - T.fly1 - T.inside - 0.3) / T.spawn) + 1,
      reading: readingName,
    }
  }
  // the k (mod cells) that lands in cell c
  const kOfCell = (c) => { for (let k = 0; k < D.cells.length; k++) if (cellOf(k) === c) return k; return 0 }
  return { frame, LIFE, cellOf, nameOf, stateOf }
}

// Live behaviour for the B4 figure. `B4` (camera, flight model inputs, pulse
// routes, steps) and `sheetModel` (sheets.mjs) are written in front of this
// file by build.mjs; every frame is `seek(t)`, a pure function of the clock,
// plus the guided tour.
//
// A sheet peels off the stack every B4.time.spawn seconds, flies in an arc into
// the reader (the hopper count drops), comes up out of the exit slot (the
// counter ticks) and flies on into its own pigeonhole, where it settles and its
// socket core flashes. Requests run as accent pulses from the terminal into the
// reader and on to the wall. prefers-reduced-motion: the figure holds the
// static moment (sheets mid-flight), no pulses, no auto-advance; the steps
// still work by click and arrow keys.

const STEP_SECONDS = 4
const RESUME_SECONDS = 12
const PULSE_EVERY = 1.5
const PULSE_SPEED = 170 // viewBox px per second
const PULSE_DWELL = 0.35 // seconds inside the reader
const SVG_NS = "http://www.w3.org/2000/svg"

const stage = heroRoot.querySelector("[data-hero]")
const svg = stage.querySelector("svg")
const readout = stage.closest(".iso-plate").querySelector("[data-readout]")
const status = heroRoot.querySelector("[data-status]")
const buttons = [...heroRoot.querySelectorAll(".b4-steps button")]
const bars = buttons.map((b) => b.querySelector(".bar i"))
const still = matchMedia("(prefers-reduced-motion: reduce)")
const narrow = matchMedia("(max-width: 640px)")
let view = B4.view.slice(), viewWant = B4.view.slice()
const $ = (sel) => svg.querySelector(sel)

const filedLabels = [...svg.querySelectorAll("[data-label]")]
const cellLayers = [...svg.querySelectorAll("[data-cellin]")]
const sockets = [...svg.querySelectorAll("[data-sock]")]
const built = $('[data-part="built"]'), queued = $('[data-part="queued"]'), adminName = $('[data-part="admin-name"]')
const pulseLayer = $('[data-part="pulses"]'), sheetLayer = $('[data-part="sheets"]'), winLayer = $('[data-part="win"]')
const stParts = [...svg.querySelectorAll("[data-st]")]
const clamp = (x) => Math.max(0, Math.min(1, x))
const MODEL = sheetModel(B4)

// ── pulses: requests, also a pure function of time ──────────────────
const routes = B4.pulses.map((xy) => {
  const pts = []
  for (let i = 0; i < xy.length; i += 2) pts.push([xy[i], xy[i + 1]])
  const len = [0]
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  return { pts, len, total: len[len.length - 1] }
})
function pointAt(r, s) {
  let lo = 0, hi = r.len.length - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (r.len[mid] < s) lo = mid; else hi = mid }
  const f = (s - r.len[lo]) / (r.len[hi] - r.len[lo] || 1)
  return [r.pts[lo][0] + (r.pts[hi][0] - r.pts[lo][0]) * f, r.pts[lo][1] + (r.pts[hi][1] - r.pts[lo][1]) * f]
}
const T1 = routes[0].total / PULSE_SPEED, T2 = routes[1].total / PULSE_SPEED
const TRIP = T1 + PULSE_DWELL + T2
function pulsesAt(t) {
  const out = []
  let ping = -1
  for (let k = Math.max(0, Math.floor((t - TRIP - 0.6) / PULSE_EVERY)); k <= Math.floor(t / PULSE_EVERY); k++) {
    const a = t - k * PULSE_EVERY
    if (a < 0) continue
    if (a < T1) out.push({ at: pointAt(routes[0], a * PULSE_SPEED), o: clamp(a / 0.15) })
    else if (a < T1 + PULSE_DWELL) continue
    else if (a < TRIP) out.push({ at: pointAt(routes[1], (a - T1 - PULSE_DWELL) * PULSE_SPEED), o: clamp((TRIP - a) / 0.15) })
    else if (a < TRIP + 0.6) ping = (k * 4) % B4.cells.length
  }
  return { out, ping }
}
const pool = []
function drawPulses(list) {
  while (pool.length < list.length) {
    const c = document.createElementNS(SVG_NS, "circle")
    c.setAttribute("r", "2.8"); c.setAttribute("class", "b4-pulse")
    pulseLayer.append(c); pool.push(c)
  }
  pool.forEach((c, i) => {
    const p = list[i]
    if (!p) { c.style.opacity = "0"; return }
    c.setAttribute("cx", p.at[0].toFixed(1)); c.setAttribute("cy", p.at[1].toFixed(1))
    c.style.opacity = p.o.toFixed(2)
  })
}

// ── seek(t): write one moment of the loop into the drawing ───────────
let shown = { built: -1, queued: -1, name: "", labels: [], cells: [], pings: "" }
function seek(t, { pulses = true } = {}) {
  const f = MODEL.frame(t)
  sheetLayer.innerHTML = f.free
  winLayer.innerHTML = f.win
  f.cells.forEach((markup, i) => { if (markup !== shown.cells[i]) { shown.cells[i] = markup; cellLayers[i].innerHTML = markup } })
  f.filed.forEach((c, i) => { if (c.name !== shown.labels[i]) { shown.labels[i] = c.name; filedLabels[i].textContent = c.name } })
  const b = B4.built0 + f.built, q = B4.queued0 - f.lifted
  if (b !== shown.built) { shown.built = b; built.textContent = String(b).padStart(4, "0") }
  if (q !== shown.queued) { shown.queued = q; queued.textContent = q.toLocaleString("en-US") }
  if (f.reading && f.reading !== shown.name) { shown.name = f.reading; adminName.textContent = f.reading }
  const p = pulses ? pulsesAt(t) : { out: [], ping: -1 }
  drawPulses(p.out)
  const pings = new Set(f.pings)
  if (p.ping >= 0) pings.add(p.ping)
  const key = [...pings].sort().join(",")
  if (key !== shown.pings) { shown.pings = key; sockets.forEach((el, i) => el.toggleAttribute("data-ping", pings.has(i))) }
  return f
}

// ── the tour ────────────────────────────────────────────────────────
let step = -1, touring = !still.matches, tourClock = 0, idle = 0
function setStep(i, { announce = false } = {}) {
  i = ((i % buttons.length) + buttons.length) % buttons.length
  if (i === step) return
  step = i
  const key = String(i + 1)
  svg.setAttribute("data-focus", "")
  for (const el of stParts) el.toggleAttribute("data-on", el.dataset.st.split(" ").includes(key))
  buttons.forEach((b, j) => (j === i ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current")))
  readout.textContent = B4.steps[i].readout
  viewWant = narrow.matches ? B4.steps[i].crop : B4.view.slice()
  if (still.matches || !visible) { view = viewWant.slice(); svg.setAttribute("viewBox", view.join(" ")) }
  if (announce && status) status.textContent = `Step ${i + 1} of ${buttons.length}: ${buttons[i].innerText.replace(/\s+/g, " ").trim()}`
}
function hand(i) {
  touring = false; idle = 0
  bars.forEach((b) => (b.style.width = "0"))
  setStep(i, { announce: true })
  run()
}
buttons.forEach((b, i) => b.addEventListener("click", () => hand(i)))
const keys = (e) => {
  if (e.key === "ArrowRight") hand(step + 1)
  else if (e.key === "ArrowLeft") hand(step < 0 ? buttons.length - 1 : step - 1)
  else if (e.key === "Home") hand(0)
  else if (e.key === "End") hand(buttons.length - 1)
  else return
  e.preventDefault()
}
stage.addEventListener("keydown", keys)
buttons.forEach((b) => b.addEventListener("keydown", (e) => { keys(e); if (e.defaultPrevented) buttons[step].focus() }))

// ── loop ────────────────────────────────────────────────────────────
let frame = 0, last = 0, visible = false, clock = B4.tStatic
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60
  last = now
  const calm = still.matches
  if (!calm) clock += dt
  if (touring && !calm) {
    tourClock += dt
    setStep(Math.floor(tourClock / STEP_SECONDS))
    bars.forEach((b, j) => (b.style.width = j === step ? `${(((tourClock % STEP_SECONDS) / STEP_SECONDS) * 100).toFixed(1)}%` : "0"))
  } else if (!calm && (idle += dt) > RESUME_SECONDS) {
    touring = true; tourClock = step * STEP_SECONDS
  }
  seek(clock, { pulses: !calm })
  if (view.some((v, i) => v !== viewWant[i])) {
    view = view.map((v, i) => (calm || Math.abs(viewWant[i] - v) < 0.05 ? viewWant[i] : v + (viewWant[i] - v) * (1 - Math.exp(-dt / 0.35))))
    svg.setAttribute("viewBox", view.map((v) => v.toFixed(2)).join(" "))
  }
  frame = visible && !calm ? requestAnimationFrame(tick) : 0
}
const run = () => { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick) } }
new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; if (visible) run() }, { rootMargin: "120px 0px" }).observe(stage)
still.addEventListener?.("change", () => { touring = !still.matches; run() })
narrow.addEventListener?.("change", () => { viewWant = narrow.matches && step >= 0 ? B4.steps[step].crop : B4.view.slice(); run() })

// first frame: the loop at rest; the tour starts on step 1 unless motion is reduced
seek(B4.tStatic, { pulses: false })
if (!still.matches) setStep(0)

// for checks and captures: hold the figure at one moment of the loop
window.b4 = { seek: (t, step) => { touring = false; idle = -Infinity; clock = t; if (step != null) setStep(step); seek(t) }, steps: buttons.length }

}
