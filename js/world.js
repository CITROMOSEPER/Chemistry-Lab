'use strict';
// What goes on at the bench as time goes by: what stands on or in what, heat, gases in tubes, liquid that runs and drips, currents. What
// happens inside each vessel is js/chem.js; what the parts are is js/parts.js.
//
// The board is seen from the side, a grid step is 1 cm, y points down. A vessel's (x, y) is the middle of its bottom.

const AIR = { N2: 0.785, O2: 0.209, CO2: 4e-4, W: 0.0056 };
const RGAS = 0.082057;                          // L·atm/(mol·K)
const sumOf = (o) => { let s = 0; for (const k in o) s += o[k]; return s; };

class ChemWorld {
  constructor(scene) {
    this.scene = scene; this.t = 0; this.els = new Map(); this.room = scene.settings?.room ?? 25; this.version = 0;
    for (const c of scene.components) { const d = TYPES[c.type]; if (!d) continue; const el = { c, d, world: this, key: stateKey(c) }; if (!d.annotation) this.els.set(c.id, el); if (d.vessel) this.fill(el); if (d.start) d.start(el, this); }
    this.arrange(); for (const el of this.els.values()) if (el.d.type === 'thermo') el.Th = el.in ? el.in.mix.T : this.room;
  }
  /** The parts as they are now set, with what has become of them so far: only what was changed in itself begins anew. */
  copyState(o) {
    this.t = o.t;
    for (const [id, el] of this.els) { const q = o.els.get(id); if (!q || q.key !== el.key) continue; for (const k of ['mix', 'gas', 'given', 'dep', 'fx', 'popped', 'drip', 'hold', 'V0', 'lit', 'soot', 'made', 'Th', 'tilt']) if (q[k] !== undefined) el[k] = q[k]; }
    this.pouring = o.pouring; this.told = o.told; this.accepted = o.accepted; this.risks = o.risks; this.arrange();
  }
  /** A vessel with what its contents say. */
  fill(el) {
    const p = el.c.props, m = el.mix = new Chem.Mix(p.T0 ?? this.room), wall = el.d.heavy ? 12 : el.d.tool ? 0.5 + capacity(el.c) * 0.3 : 8 + capacity(el.c) * 0.08, mL = p.V || 0;
    m.n.W = (mL * Chem.table([[0, 0.9998], [25, 0.997], [50, 0.988], [100, 0.958]], m.T)) / 18.015;
    const liquid = mL + (p.mix || []).reduce((s, r) => s + (r.u === 'mL' ? r.a : 0), 0);
    for (const r of p.mix || []) Chem.stock(m, r, liquid / 1000, p.grain === 'powder' ? 1 : p.grain === 'lumps' ? 0 : undefined);
    // (a solution was made up to its volume: the water is what's left beside what is dissolved)
    if (mL) { m.solve(); const over = m.V * 1000 - liquid; if (over > 0) m.n.W = Math.max(0.1 * m.n.W, m.n.W - (over * 0.997) / 18.015); }
    m.wall = wall; m.solve(); el.V0 = m.V; el.gas = {}; el.fx = {}; el.given = 0; el.dep = {};
    this.air(el);
    // (the air over a liquid is as moist as it gets: otherwise the first of the vapor would push gas out)
    if (m.wet) { const all = sumOf(el.gas), w = Math.min(0.9, m.steam()[1]); for (const k in el.gas) el.gas[k] = k === 'W' ? all * w : (el.gas[k] * (1 - w)) / (1 - AIR.W); }
  }
  /** Liters of gas over what is in a vessel. */
  head(el) { return Math.max(0.004, capacity(el.c) / 1000 - el.mix.V - el.mix.Vs); }
  air(el, P = 1) { const N = (P * this.head(el)) / RGAS / (el.mix.T + Chem.KELVIN), has = sumOf(el.gas); if (has < N) for (const k in AIR) el.gas[k] = (el.gas[k] || 0) + (N - has) * AIR[k]; }

  /* ---------- where things are ---------- */
  vessels() { return [...this.els.values()].filter((e) => e.mix); }
  /** The vessels that stand there: not a pipette, which only goes into them. */
  standing() { return this.vessels().filter((v) => !v.d.tool); }
  /** Who is connected to whom: worked out when something was moved. */
  arrange() {
    const all = [...this.els.values()], V = this.standing();
    for (const v of this.vessels()) { v.under = null; v.bath = null; v.tube = null; v.inTubes = 0; }
    for (const v of V) {
      const { x, y } = v.c;
      v.under = all.find((h) => h.d.surface && h !== v && Math.abs(x - h.c.x) < h.d.surface(h.c)[1] && Math.abs(y - (h.c.y - h.d.surface(h.c)[0])) < 0.35) || null;
      // (one vessel in another's liquid is in a bath)
      v.bath = V.find((b) => b !== v && inside(b.c, x, y - 0.3) && b.d.mouth(b.c)[2] > v.d.mouth(v.c)[2]) || null;
      v.flame = all.find((h) => h.d.type === 'burner' && Math.abs(x - h.c.x) < 2.5 && y <= h.c.y - 9 && y > h.c.y - 24) || null;
    }
    for (const t of all) if (t.d.gasline) {
      const [a, b] = pointsOf(t.c); t.from = V.find((v) => nearMouth(v.c, a)) || null; t.to = V.find((v) => v !== t.from && inside(v.c, ...b)) || all.find((s) => s.d.type === 'syringe' && dist2([s.c.x, s.c.y], b) < 0.9) || V.find((v) => v !== t.from && nearMouth(v.c, b)) || null;
      t.below = t.to ? null : this.under(b[0], b[1]); if (t.from) t.from.tube = t;
    }
    for (const p of all) if (p.d.probe) { const P = pointsOf(p.c), tip = P[P.length - 1]; p.in = this.at(tip[0], tip[1]); p.tip = tip; }
    this.wire();
  }
  /** The vessel a spot is in (the innermost). */
  at(x, y) { let best = null; for (const v of this.standing()) if (inside(v.c, x, y) && (!best || v.d.mouth(v.c)[2] < best.d.mouth(best.c)[2])) best = v; return best; }
  /** The vessel that catches what falls from here. */
  under(x, y, not) { let best = null, d = 60; for (const v of this.standing()) { if (v === not) continue; const [mx, my, r] = v.d.mouth(v.c); if (Math.abs(x - mx) <= r + 0.35 && (my >= y - 1.2 || inside(v.c, x, y)) && my - y < d) { d = my - y; best = v; } } return best; }

  /* ---------- time ---------- */
  step(dt) {
    this.t += dt; this.version++;
    const V = this.vessels();
    for (const v of V) { v.fx.bub = (v.fx.bub || 0) * Math.exp(-dt * 3); v.fx.steam = (v.fx.steam || 0) * Math.exp(-dt * 2); v.fx.fire = (v.fx.fire || 0) * Math.exp(-dt * 4); }
    this.pourTick(dt);
    for (const el of this.els.values()) if (el.d.run) el.d.run(el, this, dt);
    this.current(dt);
    for (const v of V) this.live(v, dt);
    for (const v of V) this.gases(v, dt);
    return true;
  }
  live(v, dt) {
    const m = v.mix, p = v.c.props, prof = profile(v.c), n = m.n.W + Object.keys(m.s).length;
    const lv = level(v.c, (m.V + m.Vs) * 1000), r = radiusAt(prof, lv), area = 2 * Math.PI * Math.max(0.6, prof[prof.length - 1][1]) * Math.max(1, lv) + Math.PI * r * r;       // cm²
    // heat: from what it stands on, from a flame, to or from a bath and the room
    const C = m.cp, T = m.T; let q = 0;
    const K = (h) => h * 1e-4 * area;                                                                             // W/°C
    if (v.bath) q += 0.05 * area * (v.bath.mix.T - T), v.bath.mix.T -= (0.05 * area * (v.bath.mix.T - T) * dt) / v.bath.mix.cp;
    else q += K(16) * (this.room - T);
    if (T > 200) q -= 5.67e-12 * 0.85 * area * 0.5 * ((T + 273) ** 4 - (this.room + 273) ** 4);
    const h = v.under; if (h?.d.heats) { const Th = h.Th ?? this.room, k = 0.035 * Math.PI * prof[0][1] ** 2 + 0.25; q += k * (Th - T); h.took = k * (Th - T); }
    if (v.flame?.c.props.on) { const g = v.flame.c.props.gas; q += (v.d.heavy ? 0.35 : 0.42) * (0.35 + 0.65 * g) * (1450 - T); }
    m.T += clamp((q * dt) / C, -Math.abs(T - this.room) - 60, 80);
    if (!(n > 1e-9)) { v.fx.boil = 0; return; }
    const stir = h?.d.heats && h.c.props.stir ? 1 : 0.15, env = { stir: Math.min(1, stir + Math.min(0.6, (v.fx.bub || 0) * 0.1)), P: v.P || 1, gas: v.gas, head: this.head(v), area: Math.PI * r * r, t: this.t, out: {} };
    m.step(dt, env); v.fx.stir = stir > 0.5;
    for (const k in env.out) v.gas[k] = (v.gas[k] || 0) + env.out[k];
    const out = sumOf(env.out) - (env.out.W || 0) - (env.out.EtOH || 0);
    if (env.bubbles) v.fx.bub = Math.min(12, (v.fx.bub || 0) + (env.bubbles / dt) * 6e3 * dt * 3); v.fx.boil = env.boil ? Math.min(1, env.boil * 300) : 0;
    for (const k in FUMES) if (v.gas[k] > 0 && FUMES[k][2] && m.wet) { m.warm(() => { for (const c in FUMES[k][2]) m.add(c, v.gas[k] * FUMES[k][2][c]); return -v.gas[k] * FUMES[k][1] * 1000; }); v.gas[k] = 0; }
    if (env.boil) v.fx.steam = Math.min(1, (v.fx.steam || 0) + dt * 3); if (env.burning) v.fx.fire = Math.max(v.fx.fire || 0, env.burning); if (env.fizz) v.fx.fire = Math.max(v.fx.fire || 0, 0.4), v.fx.bub = 8;
    v.made ||= {}; for (const k in env.out) v.made[k] = (v.made[k] || 0) + env.out[k]; v.out = out;
  }
  /** Gas over the liquid: out into the air, through a tube, or, corked, pressing. */
  gases(v, dt) {
    const T = v.mix.T + Chem.KELVIN, head = this.head(v), cap = head / RGAS / T, N = sumOf(v.gas), t = v.tube;
    const closed = v.c.props.cork && !v.popped && !t;
    if (closed) { v.P = (N * RGAS * T) / head; if (v.P > 2.2) { v.popped = true; v.fx.pop = this.t; } return; }
    v.P = 1;
    if (N > cap) {
      const k = (N - cap) / N, go = {}; for (const g in v.gas) { go[g] = v.gas[g] * k; v.gas[g] -= go[g]; }
      if (t) this.send(t, go, v.mix.T, dt); else if ((go.W || 0) + (go.EtOH || 0) > 1e-5 * dt) v.fx.steam = Math.min(1, (v.fx.steam || 0) + 0.2);
    } else if (N < cap) {
      if (t?.to?.gas && t.to.d.type === 'syringe' && sumOf(t.to.gas) > 0) { const s = t.to, all = sumOf(s.gas), k = Math.min(1, (cap - N) / all); for (const g in s.gas) { v.gas[g] = (v.gas[g] || 0) + s.gas[g] * k; s.gas[g] *= 1 - k; } }
      this.air(v);
    }
    if (!t) { const mouth = v.d.mouth(v.c)[2], k = 1 - Math.exp((-dt * mouth * mouth * 0.012) / Math.max(0.05, head)); for (const g in v.gas) v.gas[g] += (cap * (AIR[g] || 0) - v.gas[g]) * k * (g === 'CO2' ? 0.25 : 1); for (const g in AIR) v.gas[g] ??= 0; }
  }
  /** Gas (mol) through a tube, from a vessel at T °C. */
  send(t, go, T, dt) {
    const vapor = (go.W || 0) + (go.EtOH || 0), b = t.to;
    t.flow = (t.flow || 0) * 0.8 + (sumOf(go) / dt) * 0.2; t.flowAt = this.t;
    if (vapor > 1e-9 && (t.d.cools || !b?.mix)) {          // it turns into liquid in the cold, and drips out at the end
      const m = new Chem.Mix(t.d.cools ? 28 : 60); m.n.W = go.W || 0; if (go.EtOH) m.n.EtOH = go.EtOH; m.solve(); const to = b?.mix ? b : t.below;
      if (to) to.mix.pour(m, this.t); t.drops = this.t; t.got = (t.got || 0) + m.V * 1000; go.W = go.EtOH = 0;
    }
    if (!b) return;
    if (b.d.type === 'syringe') { for (const g in go) if (g !== 'W' && g !== 'EtOH') b.gas[g] = (b.gas[g] || 0) + go[g]; return; }
    // Into liquid: some of each gas stays in it, as much as fits
    const tip = pointsOf(t.c)[1], m = b.mix, deep = m.wet && tip[1] > b.c.y - level(b.c, (m.V + m.Vs) * 1000);
    if (vapor > 1e-9 && !t.d.cools) { const before = m.heat + m.cp * (m.T - 25); m.n.W += go.W || 0; if (go.EtOH) m.n.EtOH = (m.n.EtOH || 0) + go.EtOH; m.solve(); m.T = Math.min(100, 25 + (before + ((go.W || 0) * -241830 + (go.EtOH || 0) * -234800) + (vapor * 34 * (T - 25)) - m.heat) / m.cp); go.W = go.EtOH = 0; }
    for (const g in go) {
      if (!(go[g] > 0)) continue; let x = 0; const q = Chem.gases[g];
      if (deep && q.kh) { const c = m.c[q.aq] || 0; x = Math.min(go[g] * 0.75, Math.max(0, (q.kh - c) * m.V) * 0.5); if (x > 0) { m.add(q.aq, x); } }
      b.gas[g] = (b.gas[g] || 0) + go[g] - x;
    }
    if (deep) { m.solve(); b.fx.tube = { at: tip, till: this.t + 0.4, rate: clamp((t.flow || 0) * 4e3, 0.3, 8) }; }
  }
  /** What would happen in a vessel in reality, but isn't modeled (Chem's gaps), its electrodes included. */
  gaps(v) { const E = []; for (const e of this.els.values()) if (e.d.type === 'electrode' && e.in === v) E.push(e.c.props.mat); return v.mix.gaps(E); }
  /** What would be dangerous for real (js/danger.js), and hasn't been accepted yet: [{ key, eq, id }], each kind once. */
  dangers() {
    const flames = [...this.els.values()].filter((e) => e.d.type === 'burner' && e.c.props.on), out = new Map();
    for (const v of this.vessels()) for (const d of dangersIn(v, flames)) if (!out.has(d.key) && !this.accepted?.has(d.key)) out.set(d.key, d);
    return [...out.values()];
  }
  /** Something liquid leaves a vessel: into another, or onto the bench (gone). */
  move(from, to, mL, solidsToo = 0) {
    const V = from.mix.V * 1000; let k = V > 1e-6 ? Math.min(1, mL / V) : 0;
    const part = from.mix.part(k, solidsToo); from.given = (from.given || 0) + part.V * 1000;
    if (to?.d.type === 'funnel') to.mix.pour(part, this.t); else if (to) {
      const room = capacity(to.c) * 0.98 - (to.mix.V + to.mix.Vs) * 1000; if (part.V * 1000 > room) part.part(1 - Math.max(0, room) / (part.V * 1000), 1);        // (over the rim: lost)
      to.mix.pour(part, this.t);
    }
    return part;
  }
  /** How far a vessel is tilted to pour: until what is in it stands at the lip (dry solids: until they slide). */
  pourTilt(v, side) { const V = v.mix.V * 1000, Vs = v.mix.Vs * 1000; if (V + Vs < 1e-3) return v.tilt || 0; return side * (V > 1e-3 ? spillTilt(v.c, V + Vs) : Math.min(TILT_MOST, spillTilt(v.c, Vs * 1.7) + 0.4)); }
  /** mL that may still be poured into a vessel: almost to its rim. */
  fits(v) { return capacity(v.c) * 0.96 - (v.mix.V + v.mix.Vs) * 1000; }
  isFull(v) { return this.fits(v) < 0.002 * capacity(v.c); }
  atLip(v, side) { return (v.tilt || 0) * side > this.pourTilt(v, side) * side - 0.012; }
  /** Pouring by hand: this.pouring = { from, to (ids), side, rate 0–1 }. It stops by itself (full) before the other one runs over; into a funnel it waits. */
  pourTick(dt) {
    const p = this.pouring; const fast = dt / Math.max(1, this.rate || 1);
    for (const v of this.vessels()) { const d = (p?.from === v.c.id && p.to && !p.full && !p.pip ? this.pourTilt(v, p.side) : 0) - (v.tilt || 0), most = Math.max(Math.abs(d) * Math.min(1, fast / 0.12), 1.5 * fast); v.tilt = (v.tilt || 0) + clamp(d, -most, most); }
    if (!p?.to || p.full) return; const a = this.els.get(p.from), b = this.els.get(p.to); if (!a?.mix || !b?.mix || (a.c.props.cork && !a.popped)) return;
    if (p.pip) return this.pipetteTick(p, a, b, fast);
    if (this.isFull(b)) { p.runs = false; if (b.d.type !== 'funnel') p.full = true; return; }
    p.runs = this.atLip(a, p.side); if (!p.runs) return;                       // (nothing comes before it stands at the lip)
    if (a.mix.V > 1e-6) this.move(a, b, Math.min(this.fits(b), (Math.min(capacity(a.c), 1.5 * capacity(b.c)) * 0.16 * (0.15 + 0.85 * p.rate) * dt) / Math.max(1, this.rate || 1)), 0.02);
    else if (Object.keys(a.mix.s).length) { const fits = this.fits(b) / Math.max(a.mix.Vs * 1000, 1e-9), all = a.mix.part(Math.min(1, fits, (0.5 * dt) / Math.max(1, this.rate || 1)), Math.min(1, fits, (0.6 * dt) / Math.max(1, this.rate || 1))); let left = 0; for (const k in a.mix.s) left += a.mix.s[k].n * Chem.solids[k].M; if (left < 0.01) all.pour(a.mix.part(1, 1), this.t); b.mix.pour(all, this.t); }
    p.flows = this.t;
  }
  /** A pipette in the hand (p.pip: 'in' or 'out'), as soon as its tip is where it has to be. It is done (p.done) when it holds its amount, or nothing. */
  pipetteTick(p, a, b, fast) {
    const [mx, my, r] = mouthOf(b.c), { x, y } = a.c, vol = a.c.props.vol, has = a.mix.V * 1000, most = (vol / 1.2) * fast, there = Math.abs(x - mx) < Math.max(...profile(b.c).map((q) => q[1])); p.runs = false;
    if (p.pip === 'in') {
      if (has >= vol * 0.9999 || !(b.mix.V > 1e-9)) { p.done = true; return; }
      if (!there || y < this.surface(b) - 0.15) return;
      this.move(b, a, Math.min(vol - has, Math.max(most, has > 0 ? 0 : 0.02 * vol)));                       // (the first drop isn't too small to stay wet)
      if (a.mix.V * 1000 > vol * 0.9999) p.done = true;
    } else {
      const full = this.isFull(b); if (!(has > 0) && !Object.keys(a.mix.s).length) { p.done = true; return; }
      if (full) { if (b.d.type !== 'funnel') p.full = true; return; }
      if (Math.abs(x - mx) > r + 0.3 || y < my - 1.5) return;
      const v = has - most < 0.02 * vol ? has : most, fits = this.fits(b); p.runs = true;
      if (v <= fits && v >= has) { b.mix.pour(a.mix.part(1, 1), this.t); p.done = true; } else this.move(a, b, Math.min(v, fits), v / has);
    }
  }
  /** The y of a vessel's liquid. */
  surface(v) { return v.c.y - level(v.c, (v.mix.V + v.mix.Vs) * 1000); }

  /* ---------- currents ----------
     Nodes are spots where terminals and wires meet; an electrode is a terminal on one side and its solution on the other. */
  wire() {
    const nodes = [], id = (p) => { let i = nodes.findIndex((q) => dist2(q, p) < 0.45); if (i < 0) { nodes.push(p); i = nodes.length - 1; } return i; }, up = [];
    const find = (i) => { while (up[i] !== undefined && up[i] !== i) i = up[i]; return i; };
    const parts = [...this.els.values()].filter((e) => e.d.terminals || e.d.type === 'wire');
    for (const e of parts) e.at = (e.d.type === 'wire' ? pointsOf(e.c) : e.d.terminals(e.c)).map(id);
    nodes.forEach((_, i) => { up[i] = i; }); for (const e of parts) if (e.d.type === 'wire') up[find(e.at[0])] = find(e.at[1]);
    const L = { n: 0, name: new Map(), el: [] }, num = (k) => { if (!L.name.has(k)) L.name.set(k, L.n++); return L.name.get(k); };
    for (const e of parts) { if (e.d.type === 'wire') continue; const N = e.at.map((i) => num('m' + find(i))); if (e.d.type === 'electrode') { const v = this.at(e.c.x, e.c.y - 0.05); e.in = v; if (v) L.el.push({ e, a: N[0], b: num('s' + v.c.id), v }); } else L.el.push({ e, a: N[0], b: N[1] }); }
    for (const e of this.els.values()) if (e.d.type === 'bridge') { const [p, q] = pointsOf(e.c), a = this.at(...p), b = this.at(...q); e.joins = a && b && a !== b; if (e.joins) L.el.push({ e, a: num('s' + a.c.id), b: num('s' + b.c.id) }); }
    this.net = L; L.u = new Float64Array(L.n);
  }
  /** cm² of an electrode under the liquid. */
  wetted(e) { const v = e.in; if (!v?.mix.wet) return 0; const top = v.c.y - level(v.c, (v.mix.V + v.mix.Vs) * 1000); return Math.max(0, Math.min(e.c.y - top, 8)) * 1.2 * 2; }
  /** The half reactions that can go on at an electrode now: { h, Eeq, j0·area, most each way (A) }. */
  halves(e) {
    const A = this.wetted(e), m = e.in.mix, mat = e.c.props.mat, out = [], T = m.T + Chem.KELVIN, f = Chem.F / Chem.R / T; if (!A) return out;
    for (const h of HALF) {
      const metal = h.m, there = metal && (mat === metal || (e.dep[metal] || 0) > 1e-10); if (metal && h.oxOnly && mat !== metal) continue; if (metal && !there && !(m.c[Object.keys(h.ox)[0]] > 1e-7)) continue;
      const act = (k, n) => { if (Chem.solids[k] || k === 'W') return 0; const c = k === 'H' ? 10 ** -m.pH : Math.max(m.c[k] || 0, Chem.gases[k] ? Math.max(1e-6, (e.in.gas[k] || 0) / Math.max(1e-9, sumOf(e.in.gas)) * Chem.gases[k].kh) : 1e-9); return n * Math.log(Chem.gases[k] ? c / Chem.gases[k].kh : c); };
      let ln = 0; for (const k in h.ox) ln += act(k, h.ox[k]); for (const k in h.red) ln -= act(k, h.red[k]);
      const j0 = metal ? 2e-3 : h.j[mat] ?? h.j._ ?? 1e-8, lim = (o) => { let q = Infinity; for (const k in o) { if (Chem.solids[k] || k === 'W') continue; if (k === 'H' && m.pH > 3) { q = Math.min(q, 5 * A); continue; } if (h.gas === k) { q = Math.min(q, (0.006 * (m.c[k] || 0) * h.n * Chem.F * A) / 1000 / o[k]); continue; } q = Math.min(q, (0.006 * Math.max(0, m.c[k] || 0) * h.n * Chem.F * A) / 1000 / o[k]); } return q; };
      out.push({ h, E: h.E + ln / (h.n * f), i0: j0 * A, cat: Math.min(lim(h.ox), 5 * A), an: metal ? (there ? 5 * A : 0) : Math.min(h.gas && h.gas !== 'H2' && !Object.keys(h.red).every((k) => k === 'W') ? lim(h.red) : h.gas === 'H2' ? lim(h.red) : Object.keys(h.red).includes('W') ? 5 * A : lim(h.red), 5 * A), b: (h.gas ? 0.5 : 0.5 * Math.min(h.n, 2)) * f });
    }
    return out;
  }
  /** A of it when the electrode is E volts against its solution: out of the metal into the liquid counts as positive (oxidation). */
  static flows(H, E, each) { let s = 0; for (const q of H) { const x = clamp((E - q.E) * q.b, -60, 60), a = q.i0 * Math.exp(x), c = q.i0 * Math.exp(-x), i = (q.an > 0 ? a / (1 + a / q.an) : 0) - (q.cat > 0 ? c / (1 + c / q.cat) : 0); s += i; each?.(q, i); } return s; }
  current(dt) {
    const L = this.net; if (!L || !L.el.length) return;
    for (const q of L.el) if (q.v) q.H = this.halves(q.e);
    const u = L.u, N = L.n; if (!N) return;
    // A through each: from a to b
    const thru = (q) => { const V = u[q.a] - u[q.b], p = q.e.c.props; switch (q.e.d.type) { case 'electrode': return q.H.length ? ChemWorld.flows(q.H, V) : V * 1e-12; case 'supply': return p.on ? softLimit((V - p.U) / 0.2, p.I) : V * 1e-9; case 'meter': return p.kind === 'A' ? V / 0.05 : V / 1e7; case 'lamp': return V / p.R; case 'bridge': return V / 60; default: return V * 1e-9; } };
    const softLimit = (i, m) => m * Math.tanh(i / m);
    const res = () => { const r = new Float64Array(N); for (const q of L.el) { const i = thru(q); r[q.a] += i; r[q.b] -= i; } for (let k = 0; k < N; k++) r[k] += u[k] * 1e-10; return r; };
    let r = res(), size = (x) => x.reduce((a, b) => a + Math.abs(b), 0);
    for (let it = 0; it < 80 && size(r) > 1e-12; it++) {
      const J = Array.from({ length: N }, () => new Float64Array(N));
      for (const q of L.el) { const d = 1e-5, i0 = thru(q); u[q.a] += d; const g = Math.max((thru(q) - i0) / d, 1e-11); u[q.a] -= d; J[q.a][q.a] += g; J[q.b][q.b] += g; J[q.a][q.b] -= g; J[q.b][q.a] -= g; }
      for (let k = 0; k < N; k++) J[k][k] += 1e-10; const s = Chem.lin(J, r.slice()); if (!s) break;
      let k = Math.min(1, 0.3 / Math.max(1e-9, ...s.map(Math.abs))), old = size(r), keep = Float64Array.from(u), ok = false; for (let j = 0; j < 14; j++) { for (let n = 0; n < N; n++) u[n] = keep[n] - k * s[n]; r = res(); if (size(r) < old) { ok = true; break; } k /= 2; } if (!ok) { for (let n = 0; n < N; n++) u[n] = keep[n] - k * s[n]; r = res(); if (it > 25) break; }
    }
    for (const q of L.el) {
      q.e.I = thru(q); q.e.U = u[q.a] - u[q.b]; if (!q.v || !q.H.length) continue;
      const e = q.e, m = q.v.mix, T0 = m.T; let gas = 0;        // (half a reaction has no heat of its own that could be counted)
      m.warm(() => {
        let top = 0; ChemWorld.flows(q.H, q.e.U, (h, i) => { top = Math.max(top, Math.abs(i)); });
        ChemWorld.flows(q.H, q.e.U, (h, i) => {
          let x = (i * dt) / (h.h.n * Chem.F); if (Math.abs(x) < 1e-15) return;                                         // (mol; positive: red → ox)
          for (const k in h.h.ox) if (x < 0 && k !== 'W' && !(k === 'H' && m.pH > 3)) x = -Math.min(-x, (0.5 * Math.max(0, k === 'H' ? (m.c.H || 0) * m.V : m.n[k] || 0)) / h.h.ox[k]);
          for (const k in h.h.red) if (x > 0 && !Chem.solids[k] && k !== 'W') x = Math.min(x, (0.5 * Math.max(0, m.n[k] || 0)) / h.h.red[k]);
          for (const k in h.h.ox) { m.add(k, x * h.h.ox[k]); if (x > 0 && Chem.gases[k]) gas += x; } for (const k in h.h.red) { if (Chem.solids[k]) e.dep[k] = (e.dep[k] || 0) - x * h.h.red[k]; else { m.add(k, -x * h.h.red[k]); if (x < 0 && Chem.gases[k]) gas -= x; } }
          if (Math.abs(i) > 1e-5 && Math.abs(i) > 0.05 * top) m.note(halfText(h.h, i > 0), this.t);
        });
        return 0;
      });
      m.T = T0;
      e.fizz = (e.fizz || 0) * 0.7 + Math.min(8, (gas / dt) * 4e6) * 0.3;
    }
  }
}
/** A half reaction as an equation: oxidation or reduction. */
function halfText(h, oxi) {
  const one = ([k, n]) => `${n > 1 ? n + ' ' : ''}${Chem.all[k].text}`, e = `${h.n > 1 ? h.n + ' ' : ''}e⁻`, O = Object.entries(h.ox).map(one), Q = Object.entries(h.red).map(one);
  return oxi ? `${Q.join(' + ')} → ${[...O, e].join(' + ')}` : `${[...O, e].join(' + ')} → ${Q.join(' + ')}`;
}
/** What must start anew when it is changed: not where a thing stands, nor its switches. */
function stateKey(c) { const p = c.props, d = TYPES[c.type]; return d.vessel ? JSON.stringify([c.type, p.size, p.V, p.mix, p.T0, p.grain]) : JSON.stringify([c.type, p.mat, p.size]); }
