'use strict';
// The parts: what each is, its values, its shape and its drawing. What goes on in and between them is js/world.js.
//
// The bench is seen from the side; a grid step is 1 cm, y points down.
// A part on the board: { id, type, x, y, q: [[dx, dy], …], rot, props, name }. (x, y) is its first point; q its other points, from the first.
//
// A part's definition:
//   type, name, cat, desc, prefix
//   props     [{ key, label, unit, def, type, min, max, … }]; type 'mix' is a vessel's contents: [{ s: what (SHELF), a: how much, u: unit }]
//   pts       the other points a new one gets; a part with `pts` reaches from point to point
//   vessel    it holds something. mouth (c) => [x, y, r]: its opening
//   surface   (c) => [how high above (x, y), how far to each side]: things can stand there
//   probe     its last point is a tip that is dipped into something (el.in: the vessel)
//   terminals (c) => [[x, y], …]: where wires go. The first is the + one
//   run       (el, world, dt): what it does as time goes by
//   draw      (g, c, P, el): draws it on the board, in grid steps
//   measures  what can be read off it: [{ key, label, unit, get(el, world) }]

const TYPES = {};
const CATEGORIES = ['Glassware', 'Heat and tools', 'Gases', 'Instruments', 'Electricity', 'Surroundings'];
const TINTS = { Blue: '#0a84ff', Green: '#30b553', Orange: '#ff9500', Red: '#ff3b30', Purple: '#af52de', Teal: '#30b0c7', Yellow: '#e6b800', Grey: '#8e8e93' };
const def = (d) => { d.props ||= []; TYPES[d.type] = d; return d; };
const defaultProps = (type) => { const o = {}; for (const p of TYPES[type].props) o[p.key] = p.type === 'mix' ? p.def.map((r) => ({ ...r })) : p.def; return o; };

/** A part's points as built: the first is (x, y). */
const pointsOf = (c) => [[c.x, c.y], ...(c.q || []).map(([a, b]) => [c.x + a, c.y + b])];
const turnBy = (x, y, deg) => { const a = deg * Math.PI / 180, k = Math.cos(a), s = Math.sin(a); return [k * x - s * y, s * x + k * y]; };
const spot = (c, x, y) => { const [a, b] = turnBy(x, y, c.rot || 0); return [c.x + a, c.y + b]; };
const unspot = (c, x, y) => turnBy(x - c.x, y - c.y, -(c.rot || 0));
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const boxAround = (pts, pad = 0) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad]; };
const boxOf = (c, P = pointsOf(c)) => TYPES[c.type].box(c, P);
const worldBox = (c) => boxOf(c);
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1e-12), 0, 1); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const alongPath = (P, x, y, r) => { for (let i = 1; i < P.length; i++) if (segDist([x, y], P[i - 1], P[i]) <= r) return true; return false; };
const inBox = (b, x, y, r = 0) => x >= b[0] - r && x <= b[2] + r && y >= b[1] - r && y <= b[3] + r;
const boxed = (f) => ({ box: (c) => { const [a, b, d, e] = f(c); return [c.x + a, c.y + b, c.x + d, c.y + e]; }, hit: (c, P, x, y, r) => inBox(boxOf(c), x, y, r) });
const tr = (s) => (WB.l10n ? WB.l10n.t(s) : s);

/* ================= vessels ================= */

/* Their inside, from the middle of the bottom up: [height, radius] in cm for one of `of` mL; other sizes are this, larger or smaller. */
const SHAPES = {
  beaker: { of: 250, p: [[0, 3.1], [0.35, 3.45], [9.2, 3.45]] }, flask: { of: 250, p: [[0, 3.7], [0.5, 4.15], [1.2, 4.05], [9.2, 1.6], [10, 1.5], [13, 1.5]] },
  round: { of: 250, p: [[0, 0.6], [0.3, 1.5], [0.9, 2.5], [1.9, 3.4], [3.1, 3.95], [4.2, 4], [5.4, 3.7], [6.6, 2.9], [7.5, 1.75], [8, 1.25], [13, 1.25]] }, tube: { of: 20, p: [[0, 0.2], [0.15, 0.5], [0.5, 0.75], [0.9, 0.82], [14, 0.82]] },
  cylinder: { of: 100, p: [[0, 1.3], [0.2, 1.4], [18.5, 1.4]] }, dish: { of: 80, p: [[0, 1.4], [0.3, 2.3], [1, 3.4], [2, 4.05], [2.8, 4.3]] }, crucible: { of: 30, p: [[0, 1], [0.2, 1.15], [3.4, 1.95]] },
  bottle: { of: 250, p: [[0, 2.9], [0.3, 3.1], [8.2, 3.1], [9.4, 1.9], [9.9, 1.4], [12, 1.4]] }, burette: { of: 50, p: [[0, 0.2], [0.7, 0.76], [28.2, 0.76]] }, funnel: { of: 60, p: [[0, 0.35], [4.6, 3.6]] },
};
const shapes = new Map();
/* A pipette: a straight tube with lines, as long for every size; the smallest one that holds the set amount is taken. */
const PIPETTES = [1, 2, 5, 10, 25, 50], pipetteSize = (c) => PIPETTES.find((s) => s >= c.props.vol - 1e-9) || 50;
const pipetteShape = (mL) => { const r = Math.sqrt(mL / (Math.PI * 20)); return { of: mL, p: [[0, 0.06], [1.8, r], [24, r]] }; };
/** The inside of a vessel, how much is under every height, and what it holds (mL). */
function shapeOf(c) {
  const pip = c.type === 'pipette' && pipetteSize(c), key = c.type + (pip || c.props.size || ''); let s = shapes.get(key);
  if (!s) {
    const { of, p } = pip ? pipetteShape(pip) : SHAPES[c.type], k = pip ? 1 : c.type === 'burette' ? 1 : Math.cbrt((+c.props.size || of) / of), prof = p.map(([h, r]) => [h * k, r * k]), vol = [0];
    for (let i = 1; i < prof.length; i++) { const [a, r] = prof[i - 1], [b, q] = prof[i]; vol.push(vol[i - 1] + (Math.PI / 3) * (b - a) * (r * r + r * q + q * q)); }
    shapes.set(key, s = { prof, vol, k });
  }
  return s;
}
const profile = (c) => shapeOf(c).prof;
const capacity = (c) => { const v = shapeOf(c).vol; return v[v.length - 1]; };
/** How high (cm) so much (mL) stands in it. */
function level(c, mL) {
  const { prof, vol } = shapeOf(c); if (!(mL > 0)) return 0; if (mL >= vol[vol.length - 1]) return prof[prof.length - 1][0];
  let i = 1; while (vol[i] < mL) i++;
  const [a, r] = prof[i - 1], [b, q] = prof[i]; let lo = a, hi = b;
  for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2, x = r + ((q - r) * (m - a)) / (b - a), v = vol[i - 1] + (Math.PI / 3) * (m - a) * (r * r + r * x + x * x); if (v < mL) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const radiusAt = (prof, h) => { for (let i = 1; i < prof.length; i++) if (h <= prof[i][0]) return prof[i - 1][1] + ((prof[i][1] - prof[i - 1][1]) * (h - prof[i - 1][0])) / (prof[i][0] - prof[i - 1][0]); return prof[prof.length - 1][1]; };
/* A tilted vessel (a: radians, its axis from upright). How high a spot in it is: h·cos a − x·sin a, for one x to the pouring side and h along its axis. */
/** mL in it below the height U when it is tilted by a. */
function tiltedVolume(c, a, U) {
  const { prof } = shapeOf(c), H = prof[prof.length - 1][0], N = 80, s = Math.max(Math.sin(a), 1e-6), k = Math.cos(a); let v = 0;
  for (let i = 0; i < N; i++) { const h = ((i + 0.5) * H) / N, r = radiusAt(prof, h), d = clamp((h * k - U) / s, -r, r); v += r * r * Math.acos(d / r) - d * Math.sqrt(Math.max(0, r * r - d * d)); }
  return (v * H) / N;
}
/** How high (as above) so much stands in it when it is tilted by a. Never over the lip. */
function tiltedLevel(c, mL, a) {
  const prof = profile(c), [H, r] = prof[prof.length - 1], R = Math.max(...prof.map((q) => q[1])); if (a < 0.01) return Math.min(level(c, mL), H);
  let lo = Math.min(0, H * Math.cos(a)) - R * Math.sin(a), hi = H * Math.cos(a) - r * Math.sin(a); if (tiltedVolume(c, a, hi) <= mL) return hi;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (tiltedVolume(c, a, m) < mL) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
/** How far it has to be tilted for so much in it to reach the lip (a vessel with shoulders further than lying down). */
const TILT_MOST = 2.3;
function spillTilt(c, mL) {
  const prof = profile(c), [H, r] = prof[prof.length - 1]; let lo = 0, hi = TILT_MOST;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (tiltedVolume(c, m, H * Math.cos(m) - r * Math.sin(m)) > mL) lo = m; else hi = m; }
  return hi;
}
const inside = (c, x, y) => { const p = profile(c), h = c.y - y; return h >= -0.05 && h <= p[p.length - 1][0] && Math.abs(x - c.x) <= radiusAt(p, h); };
const mouthOf = (c) => { const p = profile(c), [h, r] = p[p.length - 1]; return [c.x, c.y - h, r]; };
const nearMouth = (c, [x, y]) => { const [mx, my, r] = mouthOf(c); return Math.abs(x - mx) < r + 0.5 && y > my - 1.6 && y < my + 2.2; };

const rgbText = (c, a = 1) => `rgba(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(',')},${a})`;
/** What a liquid is painted with on this board: { fill, rgb }. */
function liquidPaint(g, look, cm) {
  const dark = hexToRgb(g.bg).reduce((a, b) => a + b, 0) < 380, sat = 1 - Math.min(...look.rgb), water = dark ? [0.55, 0.75, 0.9] : [0.8, 0.91, 0.98], k = clamp(1 - sat * 1.6, 0, 1);
  let rgb = look.rgb.map((v, i) => v * (1 - k) + v * water[i] * k), a = (dark ? 0.3 : 0.42) + 0.42 * clamp(sat * 1.7, 0, 1);
  // (a cyan as pure as copper's is beyond what a screen shows: it is drawn a little bluer, as photographs have it)
  const cy = clamp((Math.min(rgb[1], rgb[2]) - rgb[0]) * 1.4, 0, 1); rgb = [rgb[0], rgb[1] * (1 - 0.24 * cy), rgb[2] * (1 - 0.06 * cy)];
  if (look.cloud > 0.002) { const c = look.cloud, tint = look.dust.map((v, i) => v * (0.35 + 0.65 * look.rgb[i])); rgb = rgb.map((v, i) => (v * a * (1 - c) + tint[i] * c) / (a * (1 - c) + c)); a = a * (1 - c) + 0.97 * c; }
  return { fill: rgbText(rgb, a), rgb };
}
const pathOf = (ctx, prof, to = Infinity) => { const P = []; for (let i = 0; i < prof.length; i++) { const [h, r] = prof[i]; if (h > to) { P.push([to, radiusAt(prof, to)]); break; } P.push([h, r]); } ctx.beginPath(); P.forEach(([h, r], i) => (i ? ctx.lineTo(r, -h) : ctx.moveTo(r, -h))); for (let i = P.length - 1; i >= 0; i--) ctx.lineTo(-P[i][1], -P[i][0]); ctx.closePath(); };
const hashOf = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/** What is in a vessel, drawn in its own frame (the middle of its bottom is 0, 0; it is tilted by `tilt`). */
function drawInside(g, c, el, tilt) {
  const ctx = g.ctx, { prof, k } = shapeOf(c), m = el?.mix, H = prof[prof.length - 1][0], now = el?.world?.still ? 0 : performance.now() / 1000;
  if (!el) {                                  // (an icon: a little of something blue)
    if (!['cylinder', 'beaker', 'flask', 'round', 'tube', 'bottle', 'burette', 'pipette', 'dish'].includes(c.type)) return; ctx.save(); pathOf(ctx, prof, H * 0.42); ctx.fillStyle = g.print ? '#e6e6ea' : 'rgba(10,132,255,0.45)'; ctx.fill(); ctx.restore(); return;
  }
  const V = m.V * 1000, Vs = m.Vs * 1000, wet = V > 0.02, rMid = radiusAt(prof, level(c, V + Vs) * 0.5), fx = el.fx || {};
  let surf = level(c, V + Vs * (wet ? 1 : 1.7)); const lean = Math.abs(tilt), tilted = lean > 0.02, slip = clamp(lean - 0.5, 0, 9), slid = [];       // (solids slide only when it is steeper than their heap)
  ctx.save(); pathOf(ctx, prof); ctx.clip();
  if (wet) {
    if (!el.look || el.lookAt !== m.pH + m.T + V + (el.world?.version || 0)) { el.lookAt = m.pH + m.T + V + (el.world?.version || 0); el.look = m.look(rMid * 1.8); }
    const q = g.print ? { fill: `rgba(120,120,135,${el.look.cloud > 0.3 ? 0.3 : 1 - Math.min(...el.look.rgb) > 0.25 ? 0.42 : 0.14})` } : liquidPaint(g, el.look);
    ctx.save(); if (tilted) { const U = tiltedLevel(c, V + Vs, lean); ctx.translate(-U * Math.sin(tilt), -U * Math.cos(tilt)); } else ctx.translate(0, -surf); ctx.rotate(-tilt); ctx.fillStyle = q.fill; ctx.fillRect(-60, 0, 120, 120); g.line(-60, 0, 60, 0, g.print ? g.muted : rgbText((q.rgb || [0.6, 0.75, 0.9]).map((v) => v * 0.72), 0.9), 0.8); ctx.restore();
    // acid and lye where a current makes them, before they are mixed in
    if (el.world && !g.print) for (const e of el.world.els.values()) if (e.d.type === 'electrode' && e.in === el && Math.abs(e.I || 0) > 2e-3 && e.fizz > 0.05 && ['C', 'Pt'].includes(e.c.props.mat)) {
      if (!e.halo || el.world.t - e.haloAt > 0.25 * Math.max(1, el.world.rate || 1) || el.world.t < e.haloAt) { const s = m.clone(); s.n.H += Math.sign(e.I) * 0.02 * s.V; s.solve(); e.halo = s.look(rMid * 1.4).rgb; e.haloAt = el.world.t; }
      const x = e.c.x - c.x, y = Math.min(-0.4, e.c.y - c.y - 3), r = Math.min(3.4, rMid * 0.95), G = ctx.createRadialGradient(x, y, 0.3, x, y, r); G.addColorStop(0, rgbText(e.halo, 0.85)); G.addColorStop(0.45, rgbText(e.halo, 0.55)); G.addColorStop(1, rgbText(e.halo, 0)); ctx.save(); ctx.beginPath(); ctx.rect(-60, -surf, 120, surf); ctx.clip(); ctx.fillStyle = G; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.restore();
    }
    // a drop's color, before it is mixed in
    if (fx.plume && !g.print) { const age = (el.world.t - fx.plume.t) / Math.max(1, el.world.rate || 1); if (age >= 0 && age < 1.1) { const y = -surf + 0.5 + age * surf * 0.4, r = (0.5 + age * 1.3) * Math.min(1, rMid / 2.4), G = ctx.createRadialGradient(0, y, 0, 0, y, r); G.addColorStop(0, rgbText(fx.plume.rgb, 0.8 * (1 - age / 1.1))); G.addColorStop(1, rgbText(fx.plume.rgb, 0)); ctx.fillStyle = G; ctx.fillRect(-r, y - r, 2 * r, 2 * r); } }
  }
  // what lies at the bottom, one kind on the other
  let h0 = 0, vol = 0, heap = null; const lying = Object.entries(m.s).filter(([s, q]) => s !== 'ice' && q.n * (1 - q.susp) > 1e-9).sort((a, b) => (b[1].spec < 100) - (a[1].spec < 100) || Chem.solids[b[0]].rho - Chem.solids[a[0]].rho);
  // (where a piece that lies at x, so high over the bottom, has slid to: along the wall towards the mouth)
  const slide = (x, up) => {
    if (!slip) return [x, -up]; const side = Math.sign(tilt), P = [[0, 0], ...prof.map(([h, r]) => [r, h])]; let L = 0; for (let i = 1; i < P.length; i++) L += dist2(P[i - 1], P[i]);
    const go = clamp(slip / 1.1, 0, 1), k = go * go * (3 - 2 * go), at = x * side + (L * 0.94 - prof[0][1] - x * side) * k * (0.75 + 0.25 * (x * side + prof[0][1]) / (2 * prof[0][1])); if (at <= 0) return [side * at, -up];
    let d = at; for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], l = dist2(a, b); if (d <= l || i === P.length - 1) { const u = Math.min(1, d / l), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return [side * (a[0] + (b[0] - a[0]) * u - t[1] * up), -(a[1] + (b[1] - a[1]) * u + t[0] * up)]; } d -= l; }
  };
  for (const [s, q] of lying) {
    const d = Chem.solids[s], mL = (q.n * (1 - q.susp) * d.M) / d.rho, big = q.spec < 100; if (d.metal && !big && heap) { const k = clamp(Math.round(q.n * d.M * 160), 6, 160); g.ctx.fillStyle = g.print ? g.muted : d.col; for (let i = 0; i < k; i++) { ctx.beginPath(); ctx.arc(...slide((hashOf(i + 31) * 2 - 1) * heap.R, hashOf(i + 61) * (heap.h + 0.35) + 0.05), 0.05 + 0.1 * hashOf(i + 5), 0, 7); ctx.fill(); } continue; } vol += mL * 1.7; const h1 = Math.max(h0 + (big ? 0 : Math.min(0.12, mL * 4)), level(c, vol)), col = g.print ? '#bdbdc4' : d.col, hot = m.T > 480 && !g.print ? clamp((m.T - 480) / 700, 0, 1) : 0, paint = hot ? mix(col, '#ff7a1a', hot) : col;
    if (big) {                              // pieces, in a heap
      const n = clamp(Math.round(mL * 9 * (d.metal ? 1.4 : 1)), 2, 44), size = clamp(Math.cbrt(mL / n) * 0.95, 0.13, 0.7), R = Math.max(0.3, radiusAt(prof, h0 + size) - size * 0.7), row = Math.max(1, Math.floor((2 * R) / (size * 1.15)));
      for (let i = 0; i < n; i++) { const lay = Math.floor(i / row), x = row > 1 ? -R + ((i % row) + 0.5 * (lay % 2)) * ((2 * R) / row) + size * 0.5 : 0, y = -h0 - size * (0.45 + lay * 0.75), a = hashOf(i) * 3; ctx.save(); ctx.translate(...slide(x, -y)); ctx.rotate(a); ctx.beginPath(); if (d.metal) ctx.roundRect(-size * 0.62, -size * 0.3, size * 1.24, size * 0.6, 0.05); else ctx.roundRect(-size * 0.48, -size * 0.42, size * 0.96, size * 0.84, size * 0.2); ctx.fillStyle = paint; ctx.fill(); ctx.strokeStyle = g.print ? g.muted : mix(paint, '#000000', 0.3); ctx.lineWidth = 0.04; ctx.stroke(); ctx.restore(); }
      h0 = Math.max(h0, level(c, vol)); heap = { R, h: h0 };
    } else if (slip) { slid.push([vol, paint]); h0 = h1; } else {
      ctx.beginPath(); const R = radiusAt(prof, h1) + 0.1; ctx.moveTo(-R - 1, -h0 + 0.02); ctx.lineTo(-R - 1, -h1); const bump = wet ? 0.04 : Math.min(0.5, (h1 - h0) * 0.4); for (let i = 0; i <= 12; i++) { const u = i / 12; ctx.lineTo(-R + 2 * R * u, -h1 - bump * Math.sin(Math.PI * u) - 0.03 * Math.sin(u * 40)); } ctx.lineTo(R + 1, -h0 + 0.02); ctx.closePath(); ctx.fillStyle = paint; ctx.fill(); ctx.strokeStyle = g.print ? g.muted : mix(paint, '#000000', 0.22); ctx.lineWidth = 0.05; ctx.stroke(); h0 = h1;
    }
  }
  for (const [mL, paint] of slid.reverse()) { const U = tiltedLevel(c, mL, slip), a = Math.sign(tilt) * slip; ctx.save(); ctx.translate(-U * Math.sin(a), -U * Math.cos(a)); ctx.rotate(-a); ctx.fillStyle = paint; ctx.fillRect(-60, 0, 120, 120); g.line(-60, 0, 60, 0, g.print ? g.muted : mix(paint, '#000000', 0.22), 1); ctx.restore(); }
  if (tilted && wet) {                      // (what floats and rises does so towards the real surface: its middle, upright)
    const U = tiltedLevel(c, V + Vs, lean), s = Math.sin(tilt), k = Math.cos(tilt); let a = Infinity, b = -Infinity; for (let u = -40; u <= 40; u += 0.25) { const x = u * k - U * s, h = u * s + U * k; if (h >= 0 && h <= H && Math.abs(x) <= radiusAt(prof, h)) { a = Math.min(a, u); b = Math.max(b, u); } }
    const u = a <= b ? (a + b) / 2 : 0; ctx.translate(u * k - U * s, -(u * s + U * k)); ctx.rotate(-tilt); ctx.translate(0, surf);
  }
  if (m.s.ice) {                            // ice floats
    const mL = (m.s.ice.n * 18) / 0.917, n = clamp(Math.round(mL / 6), 1, 12), a = clamp(Math.cbrt(mL / n), 0.3, 2.2), R = radiusAt(prof, surf) - a * 0.5, row = Math.max(1, Math.floor((2 * R + a) / (a * 1.12)));
    for (let i = 0; i < n; i++) { const lay = Math.floor(i / row), x = row > 1 ? (-(Math.min(row, n) - 1) / 2 + (i % row)) * a * 1.12 : 0, y = (wet ? -surf + a * 0.36 : -a / 2) + (wet ? lay * a * 0.95 : -lay * a); ctx.save(); ctx.translate(x, y + (wet ? Math.sin(now * 1.4 + i) * 0.05 : 0)); ctx.rotate((hashOf(i + 3) - 0.5) * 0.5); g.roundRect(-a / 2, -a / 2, a, a, a * 0.16, g.print ? g.muted : 'rgba(120,175,210,0.8)', g.print ? '#fff' : 'rgba(228,245,255,0.75)'); ctx.restore(); }
  }
  if (wet && !g.print) {                      // bubbles
    const b = Math.min(1, (fx.bub || 0) / 6) + (fx.boil || 0), n = Math.round(b * 26 * Math.min(1, rMid / 3 + 0.3)), low = lying.length || !fx.boil ? h0 : 0; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.05;
    for (let i = 0; i < n; i++) { const sp = 0.5 + hashOf(i) * 0.7, u = (now * sp + hashOf(i + 50)) % 1, y = -(low + (surf - low) * u), x = (hashOf(i + 9) * 2 - 1) * radiusAt(prof, -y) * 0.85 + Math.sin(now * 5 + i) * 0.08, r = (0.07 + 0.13 * hashOf(i + 21)) * (0.6 + u) * (fx.boil ? 1.5 : 1); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke(); }
    if (fx.tube && fx.tube.till > el.world.t) { const [x0, y0] = [fx.tube.at[0] - c.x, fx.tube.at[1] - c.y]; for (let i = 0; i < 6 * Math.min(2, fx.tube.rate); i++) { const u = (now * 0.9 + i / 9) % 1, y = y0 + (-surf - y0) * u; ctx.beginPath(); ctx.arc(x0 + Math.sin(i * 7 + u * 5) * 0.35 * u, y, 0.13 + 0.07 * u, 0, 7); ctx.fill(); ctx.stroke(); } }
    if (fx.stir) { ctx.strokeStyle = g.muted; const w = 1.1 * k * Math.cos(now * 14); g.line(-w, -0.25, w, -0.25, '#f5f5f7', 4); g.line(-w, -0.25, w, -0.25, '#8e8e93', 2.4); }
  }
  ctx.restore();
}
/** Steam, flames and what shoots out, over a vessel. */
function drawOver(g, c, el, prof) {
  if (!el?.fx || g.print) return; const ctx = g.ctx, fx = el.fx, now = el.world?.still ? 0 : performance.now() / 1000, H = prof[prof.length - 1][0], r = prof[prof.length - 1][1];
  if (fx.steam > 0.04 && !el.tube) for (let i = 0; i < 7; i++) { const u = (now * 0.35 + i / 7) % 1; ctx.beginPath(); ctx.arc(Math.sin(i * 2.3 + u * 4) * r * 0.6, -H - u * 5, 0.35 + u * 1.1, 0, 7); ctx.fillStyle = `rgba(150,160,175,${0.2 * fx.steam * (1 - u)})`; ctx.fill(); }
  if (fx.fire > 0.05) { const y = -level(c, (el.mix.V + el.mix.Vs) * 1000) - 0.3, big = clamp(fx.fire, 0.2, 1.4), G = ctx.createRadialGradient(0, y, 0.1, 0, y, 5 * big); G.addColorStop(0, `rgba(255,250,235,${0.95 * Math.min(1, fx.fire)})`); G.addColorStop(0.25, `rgba(255,220,140,${0.6 * Math.min(1, fx.fire)})`); G.addColorStop(1, 'rgba(255,170,60,0)'); ctx.fillStyle = G; ctx.beginPath(); ctx.arc(0, y, 5 * big, 0, 7); ctx.fill(); }
  if (fx.pop && el.world.t - fx.pop < 4) { const u = (el.world.t - fx.pop) / Math.max(1, el.world.rate || 1); ctx.save(); ctx.translate(2 * u, -H - 14 * u + 9 * u * u); ctx.rotate(u * 9); g.roundRect(-r, -0.8, 2 * r, 1.6, 0.2, g.fg, '#b98a5a'); ctx.restore(); }
}
const VESSEL_MEASURES = [
  { key: 'T', label: 'Temperature', unit: '°C', get: (el) => el.mix.T }, { key: 'pH', label: 'pH', unit: '', get: (el) => el.mix.pH }, { key: 'V', label: 'Liquid', unit: 'mL', get: (el) => el.mix.V * 1000 },
  { key: 'm', label: 'Mass of the contents', unit: 'g', get: (el) => el.mix.mass }, { key: 'S', label: 'Dissolved in 100 g of water', unit: 'g', get: (el) => { if (!(el.mix.n.W > 0.01)) return NaN; let g = 0; for (const k in el.mix.n) if (k !== 'W' && k !== 'H') g += el.mix.n[k] * Chem.comps[k].M; return (g / (el.mix.n.W * 18.015)) * 100; } }, { key: 'A', label: 'Absorbance at 550 nm, 1 cm', unit: '', get: (el) => el.mix.absorb(550) },
];
const GAS_MADE = { key: 'gas', label: 'Gas given off', unit: 'mL', get: (el) => (sumOf(el.made || {}) - (el.made?.W || 0) - (el.made?.EtOH || 0)) * 24465 };
const PRESSURE = { key: 'P', label: 'Pressure', unit: 'kPa', get: (el) => (el.P || 1) * 101.325 };
const SIZE = (list, d) => ({ key: 'size', label: 'Size', type: 'select', options: list.map(String), names: Object.fromEntries(list.map((v) => [String(v), v >= 1000 ? `${v / 1000} L` : `${v} mL`])), def: String(d) });
const CONTENTS = (V, mix = []) => [
  { key: 'V', label: 'Water', unit: 'mL', def: V, min: 0, max: 5000, tip: 'How much liquid it is made up to. Solutions are given in mol to the liter of it' }, { key: 'mix', label: 'In it', type: 'mix', def: mix },
  { key: 'grain', label: 'Solids', type: 'select', options: ['pieces', 'lumps', 'powder'], names: { pieces: 'As they come', lumps: 'In large pieces', powder: 'As powder' }, def: 'pieces', when: (p) => p.mix.some((r) => r.u === 'g'), tip: 'Fine ones have more surface and react faster' },
  { key: 'T0', label: 'Temperature', unit: '°C', def: 25, min: -20, max: 1200, tip: 'At the start' },
];
const CORK = { key: 'cork', label: 'Stopper', type: 'bool', def: false, tip: 'Nothing gets in or out. A tube through it lets gas pass' };
/** "NaOH 0.1 M", for the label of what is in it (indicators only when there is nothing else). */
const mixLabel = (c, short) => { const all = c.props.mix.filter((r) => SHELF[r.s]), main = all.filter((r) => r.u !== 'drops'), L = (main.length ? main : all).map((r) => { const q = SHELF[r.s]; return q ? `${q.f || (q.as ? (r.u === 'M' ? Chem.solids[q.as].text.split('·')[0] : Chem.solids[q.as].text) : tr(q.name))} ${short || r.u === 'drops' ? '' : r.u === 'M' ? fmtQ(r.a, 'mol/L', 3) : `${r.a} ${r.u}`}`.trim() : ''; }).filter(Boolean); return L.length > (short ? 3 : 2) ? `${L.slice(0, short ? 3 : 2).join(', ')}…` : L.length ? L.join(', ') : c.props.V ? 'H₂O' : ''; };

function vessel(d) {
  def({
    vessel: true, mouth: mouthOf, prefix: 'V', label: (c) => { const L = mixLabel(c), p = profile(c), w = 2 * Math.max(...p.map((q) => q[1])) + 1.6; return textW(L, 0.62) <= Math.max(w, 5) ? L : mixLabel(c, true); }, measures: [...VESSEL_MEASURES, GAS_MADE, ...(d.cork ? [PRESSURE] : [])],
    box: (c) => { const p = profile(c), r = Math.max(...p.map((q) => q[1])) + 0.15, e = d.extra?.(c) || [0, 0, 0, 0]; return [c.x - r - e[0], c.y - p[p.length - 1][0] - 0.2 - e[1], c.x + r + e[2], c.y + 0.2 + e[3]]; },
    hit: (c, P, x, y, r) => { const p = profile(c), h = c.y - y, H = p[p.length - 1][0]; return (h >= -0.2 - r && h <= H + r && Math.abs(x - c.x) <= radiusAt(p, clamp(h, 0, H)) + 0.2 + r) || !!d.also?.(c, x, y, r); },
    draw(g, c, P, el) {
      const ctx = g.ctx, prof = profile(c), H = prof[prof.length - 1][0], tilt = el?.tilt || 0; ctx.save(); ctx.translate(c.x, c.y);
      if (Math.abs(tilt) > 0.002) { ctx.translate(0, -H * 0.7); ctx.rotate(tilt); ctx.translate(0, H * 0.7); }
      d.behind?.(g, c, prof, el);
      if (!d.heavy) { if (!g.print) { pathOf(ctx, prof); ctx.fillStyle = 'rgba(140,150,170,0.07)'; ctx.fill(); } } else { pathOf(ctx, prof); ctx.fillStyle = mix(g.bg, g.fg, 0.07); ctx.fill(); }
      if (el?.gas && !g.print) for (const k in GAS_TINTS) if (el.gas[k] > 1e-7) {      // (a colored gas over it)
        const [r, gr, b, half] = GAS_TINTS[k], n = el.gas[k] / el.world.head(el), lv = level(c, (el.mix.V + el.mix.Vs) * 1000); ctx.save(); pathOf(ctx, prof); ctx.clip(); ctx.fillStyle = `rgba(${r},${gr},${b},${(0.75 * n) / (n + half)})`; ctx.fillRect(-20, -H, 40, H - lv); ctx.restore();
      }
      drawInside(g, c, el, tilt);
      // the glass
      ctx.beginPath(); ctx.moveTo(-prof[prof.length - 1][1] - (d.lip ?? 0.25), -H - 0.05); prof.slice().reverse().forEach(([h, r]) => ctx.lineTo(-r, -h)); prof.forEach(([h, r]) => ctx.lineTo(r, -h)); ctx.lineTo(prof[prof.length - 1][1] + (d.lip ?? 0.25), -H - 0.05); ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw * (d.heavy ? 1.8 : 1.15); ctx.lineJoin = 'round'; ctx.stroke();
      if (!g.print && !d.heavy) { ctx.save(); pathOf(ctx, prof); ctx.clip(); ctx.beginPath(); prof.forEach(([h, r], i) => (i ? ctx.lineTo(-r + 0.45, -h) : ctx.moveTo(-r + 0.45, -h))); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.22; ctx.stroke(); ctx.restore(); }
      d.over?.(g, c, prof, el);
      if (c.props.cork && !el?.popped) { const [, r] = prof[prof.length - 1]; g.poly([[-r + 0.05, -H + 1.1], [r - 0.05, -H + 1.1], [r + 0.25, -H - 0.9], [-r - 0.25, -H - 0.9]], g.fg, true, g.print ? '#ddd' : '#b98a5a'); }
      drawOver(g, c, el, prof); ctx.restore();
    }, ...d,
  });
}
/** Lines at every so many mL. */
const marks = (g, c, prof, step, side = 1, most = 0.85) => { const cap = +c.props.size || SHAPES[c.type].of; for (let v = step; v <= cap * (c.type === 'cylinder' ? 1 : most) + 1e-9; v += step) { const h = level(c, v), r = radiusAt(prof, h), long = Math.round(v / step) % 5 === 0 || cap / step <= 6; g.line(side * r, -h, side * (r - (long ? 0.75 : 0.4) * Math.min(1, r / 1.6)), -h, g.print ? g.fg : g.muted, 0.6); if (long && r > 1.1) g.text(String(v), side * (r - 1.25 * Math.min(1, r / 1.6)), -h, { size: Math.min(0.6, r * 0.32), color: g.print ? g.fg : g.muted }); } };
vessel({ type: 'beaker', name: 'Beaker', cat: 'Glassware', desc: 'Holds a solution: choose what is in it. While it runs, drag it over another vessel to pour', props: [SIZE([50, 100, 250, 400, 600, 1000, 2000], 250), ...CONTENTS(100)], over(g, c, prof) { marks(g, c, prof, +c.props.size / 5); } });
vessel({ type: 'flask', name: 'Conical flask', cat: 'Glassware', cork: true, desc: 'For titrations, and with a stopper for gases', props: [SIZE([50, 100, 250, 500, 1000], 250), ...CONTENTS(50), CORK], over(g, c, prof) { marks(g, c, prof, +c.props.size / 5, 1, 0.7); } });
vessel({ type: 'round', name: 'Round flask', cat: 'Glassware', cork: true, desc: 'For boiling and distilling', props: [SIZE([100, 250, 500, 1000], 250), ...CONTENTS(100), CORK] });
vessel({ type: 'tube', name: 'Test tube', cat: 'Glassware', cork: true, desc: 'For small tries', props: [SIZE([10, 20, 40], 20), ...CONTENTS(8), CORK] });
vessel({ type: 'cylinder', name: 'Measuring cylinder', cat: 'Glassware', desc: 'Shows the volume well', props: [SIZE([25, 50, 100, 250, 500], 100), ...CONTENTS(50)], extra: () => [1.1, 0, 1.1, 0.4], over(g, c, prof) { marks(g, c, prof, +c.props.size / 20); const r = prof[1][1] + 1; g.roundRect(-r, 0.05, 2 * r, 0.42, 0.15, g.fg, mix(g.bg, g.fg, 0.08)); } });
vessel({ type: 'dish', name: 'Evaporating dish', cat: 'Glassware', heavy: true, lip: 0.35, desc: 'Porcelain: for drying solutions out', props: [SIZE([80, 200], 80), ...CONTENTS(20)] });
vessel({ type: 'crucible', name: 'Crucible', cat: 'Glassware', heavy: true, desc: 'Porcelain that can be made red-hot', props: [SIZE([30, 60], 30), ...CONTENTS(0, [{ s: 'caco3', a: 5, u: 'g' }])] });
vessel({
  type: 'bottle', name: 'Reagent bottle', cat: 'Glassware', desc: 'Something from the shelf, to pour from while it runs', props: [SIZE([100, 250, 500, 1000], 250), ...CONTENTS(200, [{ s: 'hcl', a: 1, u: 'M' }])],
  over(g, c, prof) {
    const r = prof[2][1], h = prof[2][0], L = mixLabel(c).split(', ')[0].replace('…', ''), hz = c.props.mix.map((m) => SHELF[m.s]?.hz).find(Boolean); g.roundRect(-r + 0.25, -h * 0.82, 2 * r - 0.5, h * 0.52, 0.2, g.muted, g.print ? '#fff' : '#fbfaf6'); const words = L.split(' '), k = Math.min(1, (2 * r - 0.9) / Math.max(1, textW(L, 0.8)));
    if (k < 0.72 && words.length > 1) { const a = words[0], b = words.slice(1).join(' '), q = (s) => Math.min(0.85, (0.85 * (2 * r - 0.9)) / Math.max(0.1, textW(s, 0.85))); g.text(a, 0, -h * 0.64, { size: q(a), color: '#1d1d1f' }); g.text(b, 0, -h * 0.47, { size: Math.min(0.75, q(b)), color: '#1d1d1f' }); } else g.text(L, 0, -h * 0.56, { size: 0.8 * k, color: '#1d1d1f' });
    if (hz) { const y = -h * 0.12, a = Math.min(0.75, r * 0.26); g.poly([[0, y - a], [a, y], [0, y + a], [-a, y]], g.print ? '#111' : '#d0021b', true, '#fff'); g.text({ c: '!', h: '!', t: '☠', o: 'O', f: 'F', e: 'e' }[hz], 0, y + 0.03, { size: a * 1.05, color: '#111' }); }
  },
});
TYPES.bottle.label = () => '';
const TAP = (c) => [c.x, c.y + 0.9];
vessel({
  type: 'burette', name: 'Burette', cat: 'Glassware', desc: 'Lets a solution drip into what stands below; its tap opens and closes it', lip: 0.1,
  props: [{ key: 'open', label: 'Open', type: 'bool', def: false }, { key: 'rate', label: 'Lets out', unit: 'mL/min', def: 20, min: 0.1, max: 600 }, { key: 'stop', label: 'Closes after', unit: 'mL', def: 0, min: 0, max: 50, tip: '0: only by hand' }, ...CONTENTS(50, [{ s: 'naoh', a: 0.1, u: 'M' }]).map((p) => (p.key === 'V' ? { ...p, max: 50 } : p))],
  extra: () => [0.9, 0, 0.9, 4], tip: (c) => [c.x, c.y + 4], handle: (c, x, y, r) => dist2([x, y], TAP(c)) < 1 + r, also: (c, x, y, r) => Math.abs(x - c.x) < 0.9 + r && y > c.y && y < c.y + 4 + r,
  over(g, c, prof, el) {
    for (let v = 0; v <= 50; v++) { const h = level(c, 50 - v), big = v % 10 === 0; g.line(0.76, -h, 0.76 - (big ? 0.7 : v % 5 ? 0.28 : 0.45), -h, g.print ? g.fg : g.muted, 0.5); if (big) g.text(String(v), 1.5, -h, { size: 0.62, color: g.muted }); }
    const on = c.props.open; g.shape((x) => { x.moveTo(-0.2, 0); x.lineTo(-0.2, 3.2); x.lineTo(-0.08, 4); x.lineTo(0.08, 4); x.lineTo(0.2, 3.2); x.lineTo(0.2, 0); }, g.fg, g.bg); g.circle(0, 0.9, 0.42, g.fg, g.print ? '#fff' : on ? '#30b553' : '#ff9500'); if (on) g.line(0, 0.25, 0, 1.55, g.fg, 2.4); else g.line(-0.75, 0.9, 0.75, 0.9, g.fg, 2.4);
  },
  run(el, w, dt) {
    const p = el.c.props; el.drip = null; if (!p.open || !(el.mix.V > 1e-7) || (p.stop && el.given >= p.stop)) return;
    let v = Math.min((p.rate * dt) / 60, el.mix.V * 1000); if (p.stop) v = Math.min(v, p.stop - el.given); const to = w.under(el.c.x, el.c.y + 4, el), was = to && { m: to.mix.clone(), V: to.mix.V };
    if (to && to.d.type !== 'funnel' && to.mix.wet && w.t - (to.fx.plume?.t ?? -9) > 0.35 * Math.max(1, w.rate || 1)) { const s = was.m.part(0.012); s.pour(el.mix.clone().part(Math.min(1, 5e-5 / Math.max(el.mix.V, 5e-5)))); to.fx.plume = { t: w.t, rgb: s.look(radiusAt(profile(to.c), 1) * 1.6).rgb }; }
    w.move(el, to, v); el.drip = { to, rate: p.rate };
  },
  measures: [{ key: 'out', label: 'Let out', unit: 'mL', get: (el) => el.given || 0 }, { key: 'V', label: 'Liquid', unit: 'mL', get: (el) => el.mix.V * 1000 }],
});
/* A pipette draws up its set amount from a vessel and lets all of it out into another, by hand (the editor's handMove, the world's pipetteTick). */
vessel({
  type: 'pipette', name: 'Pipette', cat: 'Glassware', tool: true, lip: 0.02, desc: 'Measures out a set amount. While it runs, hold its tip in a liquid: it draws it up. Then hold it over another vessel: it lets it out',
  props: [{ key: 'vol', label: 'Draws up', unit: 'mL', def: 10, min: 0.05, max: 50, tip: 'How much liquid it takes in at once' }, ...CONTENTS(0).map((p) => ({ ...p, hidden: true }))],
  extra: () => [0.9, 4, 0.9, 0], also: (c, x, y, r) => Math.abs(x - c.x) < 0.95 + r && y > c.y - 28.2 - r && y < c.y - 23.6, label: () => '',
  // (as it is, it would be a mere line in the dock: there it is short and thick, and held aslant)
  icon: { box: [-4.6, -4.8, 4.6, 4.8], draw(g) {
    const ctx = g.ctx; ctx.save(); ctx.rotate(0.7); const tube = (x) => { x.moveTo(-0.75, -1.6); x.lineTo(-0.75, 3.6); x.lineTo(-0.2, 5.8); x.lineTo(0.2, 5.8); x.lineTo(0.75, 3.6); x.lineTo(0.75, -1.6); x.closePath(); };
    ctx.save(); ctx.beginPath(); tube(ctx); ctx.clip(); ctx.fillStyle = g.print ? '#e6e6ea' : 'rgba(10,132,255,0.45)'; ctx.fillRect(-1, 1, 2, 5); ctx.restore(); g.shape(tube, g.fg, null);
    g.shape((x) => { x.moveTo(-0.95, -1.6); x.bezierCurveTo(-2.3, -3, -1.7, -5.8, 0, -5.8); x.bezierCurveTo(1.7, -5.8, 2.3, -3, 0.95, -1.6); x.closePath(); }, g.fg, g.print ? '#ddd' : '#c8453b'); ctx.restore();
  } },
  over(g, c, prof, el) {
    const size = pipetteSize(c), r = prof[2][1], ink = g.print ? g.fg : g.muted; for (let i = 1; i <= 20; i++) { const h = level(c, (size * i) / 20), big = i % 4 === 0; g.line(r, -h, r - Math.min(r * 1.2, big ? 0.6 : 0.35), -h, ink, 0.5); if (big && el) g.text(String(+((size * i) / 20).toPrecision(3)), r + 0.55, -h, { size: 0.55, color: ink }); }
    if (el) { const h = level(c, c.props.vol); g.line(-r - 0.45, -h, r, -h, g.print ? g.fg : '#ff3b30', 1.3); }                    // (as far as it draws)
    g.shape((x) => { x.moveTo(-r - 0.1, -23.4); x.lineTo(-r - 0.1, -24.3); x.bezierCurveTo(-1.15, -25, -1.15, -28, 0, -28); x.bezierCurveTo(1.15, -28, 1.15, -25, r + 0.1, -24.3); x.lineTo(r + 0.1, -23.4); x.closePath(); }, g.fg, g.print ? '#ddd' : '#c8453b');
    if (el) { const has = el.mix.V > 1e-9; g.text(fmtQ(has ? el.mix.V * 1000 : c.props.vol, 'mL', 3), 0, -28.9, { size: 0.85, color: has || g.print ? g.fg : g.muted }); }                    // (what is in it, or what it will draw up)
  },
});
vessel({
  type: 'funnel', name: 'Filter funnel', cat: 'Glassware', desc: 'Pour into it: the solid stays on the paper, the liquid runs through into what stands below', lip: 0.15, props: [{ key: 'paper', label: 'Filter paper', type: 'bool', def: true }, ...CONTENTS(0).map((p) => ({ ...p, hidden: true }))],
  extra: () => [0, 0, 0, 4], tip: (c) => [c.x, c.y + 4], also: (c, x, y, r) => Math.abs(x - c.x) < 0.5 + r && y > c.y && y < c.y + 4 + r,
  behind(g, c, prof) { g.shape((x) => { x.moveTo(-0.33, 0); x.lineTo(-0.3, 4); x.lineTo(0.3, 3.6); x.lineTo(0.33, 0); }, g.fg, g.bg); if (c.props.paper) g.poly([[-3.3, -4.9], [0, -0.35], [3.3, -4.9]], g.muted, false, g.print ? '#fff' : '#fffef8'); },
  run(el, w, dt) { const m = el.mix, V = m.V * 1000; el.drip = null; if (V < 1e-4) return; const mL = Math.min(V, (V * (el.c.props.paper ? 0.05 : 1) + (el.c.props.paper ? 0.15 : 2)) * dt), to = w.under(el.c.x, el.c.y + 4, el); if (el.c.props.paper) for (const s in m.s) m.s[s].susp = 0; w.move(el, to, mL, el.c.props.paper ? 0 : 1); el.drip = { to, rate: (mL / dt) * 60 }; },
  measures: [{ key: 'left', label: 'Solid on the paper', unit: 'g', get: (el) => { let m = 0; for (const s in el.mix.s) m += el.mix.s[s].n * Chem.solids[s].M; return m; } }, VESSEL_MEASURES[2]],
});
TYPES.funnel.label = () => '';

/* ================= heat and tools ================= */
def({
  type: 'plate', name: 'Hot plate with stirrer', cat: 'Heat and tools', prefix: 'H', desc: 'Stand a vessel on it. It can also stir', props: [{ key: 'on', label: 'Heats', type: 'bool', def: true }, { key: 'heat', label: 'Plate temperature', unit: '°C', def: 200, min: 25, max: 500, when: (p) => p.on }, { key: 'stir', label: 'Stirs', type: 'bool', def: false }],
  heats: true, surface: () => [4.5, 7.5], ...boxed(() => [-8, -4.7, 8, 0]), start(el, w) { el.Th = w.room; },
  run(el, w, dt) { const p = el.c.props, q = p.on ? clamp((p.heat - el.Th) * 40, 0, 700) : 0; el.Th = clamp(el.Th + ((q - (el.took || 0) - 0.9 * (el.Th - w.room)) / 420) * dt, w.room - 5, 600); el.took = 0; },
  draw(g, c, P, el) { const ctx = g.ctx, T = el?.Th ?? 25, hot = clamp((T - 60) / 350, 0, 1); ctx.save(); ctx.translate(c.x, c.y); g.roundRect(-8, -3.6, 16, 3.3, 0.5, g.fg, mix(g.bg, g.fg, 0.08)); g.roundRect(-7.6, -4.5, 15.2, 0.9, 0.25, g.fg, g.print ? '#ddd' : mix(mix(g.bg, g.fg, 0.25), '#ff3b30', hot * 0.8)); g.circle(-5.6, -1.9, 0.85, g.fg, g.bg); g.circle(5.6, -1.9, 0.85, g.fg, g.bg); g.line(-5.6, -1.9, -5.6 + 0.7 * Math.cos(c.props.on ? 0.6 : -2.2), -1.9 - 0.7 * Math.sin(c.props.on ? 0.6 : 2.2), g.fg); g.line(5.6, -1.9, 5.6 + 0.7 * Math.cos(c.props.stir ? 0.6 : -2.2), -1.9 - 0.7 * Math.sin(c.props.stir ? 0.6 : 2.2), g.fg); g.roundRect(-2.6, -2.8, 5.2, 1.8, 0.25, g.muted, g.print ? '#fff' : '#1d2a22'); g.text(`${Math.round(T)} °C`, 0, -1.87, { size: 1.05, color: g.print ? '#111' : '#7ff0a0' }); for (const x of [-6.5, 6.5]) g.line(x, -0.3, x, 0, g.fg, 3); ctx.restore(); },
  measures: [{ key: 'T', label: 'Plate temperature', unit: '°C', get: (el) => el.Th }],
});
def({
  type: 'burner', name: 'Gas burner', cat: 'Heat and tools', prefix: 'F', desc: 'For what needs more heat: put a tripod over it. Its flame shows the colors of metals', props: [{ key: 'on', label: 'Burns', type: 'bool', def: true }, { key: 'gas', label: 'Gas', type: 'range', def: 0.7, min: 0.1, max: 1, step: 0.05 }], ...boxed((c) => [-2.6, c.props.on ? -15 : -9, 2.6, 0]),
  handle: (c, x, y, r) => inBox([c.x - 2.6, c.y - 1.6, c.x + 2.6, c.y], x, y, r),
  draw(g, c, P, el) {
    const ctx = g.ctx, now = el?.world?.still ? 0 : performance.now() / 1000; ctx.save(); ctx.translate(c.x, c.y);
    if (c.props.on) { const h = 3 + 4 * c.props.gas, col = el?.tint, wob = Math.sin(now * 11) * 0.12, fl = (w, k, fill) => { ctx.beginPath(); ctx.moveTo(-w, -9); ctx.bezierCurveTo(-w * 1.5, -9 - h * k * 0.45, -w * 0.4 + wob, -9 - h * k * 0.8, wob, -9 - h * k); ctx.bezierCurveTo(w * 0.4 + wob, -9 - h * k * 0.8, w * 1.5, -9 - h * k * 0.45, w, -9); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }; if (g.print) { fl(0.75, 1, '#e8e8ec'); fl(0.4, 0.45, '#fff'); } else { fl(0.95, 1.05, col ? `${col}aa` : 'rgba(70,130,255,0.4)'); fl(0.8, 0.95, col ? `${col}cc` : 'rgba(90,150,255,0.45)'); fl(0.45, 0.45, 'rgba(190,225,255,0.95)'); } }
    g.roundRect(-0.7, -9, 1.4, 7.8, 0.12, g.fg, mix(g.bg, g.fg, 0.14)); g.circle(0, -2.9, 0.32, g.fg, g.bg); g.poly([[-2.4, 0], [-1.2, -1.3], [1.2, -1.3], [2.4, 0]], g.fg, true, mix(g.bg, g.fg, 0.2)); ctx.restore();
  },
});
def({ type: 'tripod', name: 'Tripod with gauze', cat: 'Heat and tools', desc: 'Stand a vessel on it, over a burner', props: [], surface: () => [15, 6], ...boxed(() => [-6.4, -15.3, 6.4, 0]), hit: (c, P, x, y, r) => inBox([c.x - 6.4, c.y - 15.5, c.x + 6.4, c.y - 14.6], x, y, r) || segDist([x, y], [c.x - 5, c.y - 15], [c.x - 6, c.y]) < 0.3 + r || segDist([x, y], [c.x + 5, c.y - 15], [c.x + 6, c.y]) < 0.3 + r, draw(g, c) { const ctx = g.ctx; ctx.save(); ctx.translate(c.x, c.y); g.line(-5, -14.8, -6, 0, g.fg, 2); g.line(5, -14.8, 6, 0, g.fg, 2); g.line(0.6, -14.8, 1.3, -1.2, g.muted, 1.6); g.roundRect(-6.2, -15, 12.4, 0.35, 0.12, g.fg, mix(g.bg, g.fg, 0.35)); ctx.restore(); } });
def({ type: 'stand', name: 'Stand with a clamp', cat: 'Heat and tools', desc: 'Holds a burette or a flask up: only to look at, everything stays where you put it', props: [{ key: 'h', label: 'Height', unit: 'cm', def: 62, min: 10, max: 120 }, { key: 'a', label: 'Clamp at', unit: 'cm', def: 45, min: 2, max: 118 }, { key: 'arm', label: 'Arm', unit: 'cm', def: 8, min: -30, max: 30 }], ...boxed((c) => [Math.min(-1.5, c.props.arm - 1), -c.props.h, Math.max(9, c.props.arm + 1), 0]), hit: (c, P, x, y, r) => Math.abs(x - c.x) < 0.3 + r && y < c.y && y > c.y - c.props.h || inBox([c.x - 1.5, c.y - 0.8, c.x + 9, c.y], x, y, r), draw(g, c) { const ctx = g.ctx, p = c.props, a = Math.min(p.a, p.h - 1); ctx.save(); ctx.translate(c.x, c.y); g.roundRect(-0.22, -p.h, 0.44, p.h - 0.6, 0.2, g.fg, mix(g.bg, g.fg, 0.25)); g.roundRect(-1.5, -0.8, 10.5, 0.8, 0.25, g.fg, mix(g.bg, g.fg, 0.2)); const s = Math.sign(p.arm) || 1; g.line(0, -a, p.arm - s * 0.7, -a, g.fg, 2.2); g.roundRect(-0.5, -a - 0.5, 1, 1, 0.2, g.fg, g.bg); g.roundRect(p.arm - 0.95, -a - 0.4, 1.9, 0.8, 0.3, g.fg, mix(g.bg, g.fg, 0.3)); ctx.restore(); } });
def({ type: 'bench', name: 'Bench', cat: 'Heat and tools', desc: 'A table top: vessels and tools stand on it', props: [{ key: 'w', label: 'Width', unit: 'cm', def: 60, min: 5, max: 500 }], surface: (c) => [0, c.props.w / 2], ...boxed((c) => [-c.props.w / 2, 0, c.props.w / 2, 1.4]), draw(g, c) { const w = c.props.w; g.roundRect(c.x - w / 2, c.y, w, 1.1, 0.2, g.fg, g.print ? '#eee' : mix(g.bg, '#b08457', 0.45)); } });

/* ================= gases ================= */
const hose = (g, P, col, w = 5) => { const [a, b] = P, ctx = g.ctx, top = Math.min(a[1], b[1]) - 3.2; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(a[0], top + 1); ctx.quadraticCurveTo(a[0], top, a[0] + Math.sign(b[0] - a[0] || 1) * 1, top); ctx.lineTo(b[0] - Math.sign(b[0] - a[0] || 1) * 1, top); ctx.quadraticCurveTo(b[0], top, b[0], top + 1); ctx.lineTo(...b); ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw * w; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = g.lw * (w - 2); ctx.stroke(); };
const hosePath = (P) => { const [a, b] = P, top = Math.min(a[1], b[1]) - 3.2; return [a, [a[0], top], [b[0], top], b]; };
const GOT = { key: 'flow', label: 'Gas through it', unit: 'mL/min', get: (el, w) => (w.t - (el.flowAt ?? -9) < 0.5 ? (el.flow || 0) * 24465 * 60 : 0) };
def({
  type: 'gastube', name: 'Gas tube', cat: 'Gases', desc: 'From the stopper of a flask into another vessel’s liquid, or to a syringe', gasline: true, pts: [[14, 0]], props: [], box: (c, P) => boxAround(hosePath(P), 0.5), hit: (c, P, x, y, r) => alongPath(hosePath(P), x, y, 0.35 + r),
  draw(g, c, P, el) { const a = P[0]; hose(g, [[a[0], a[1] + 1.4], P[1]], mix(g.bg, '#0a84ff', 0.1)); g.poly([[a[0] - 1.25, a[1] - 0.8], [a[0] + 1.25, a[1] - 0.8], [a[0] + 1.05, a[1] + 0.9], [a[0] - 1.05, a[1] + 0.9]], g.fg, true, g.print ? '#ddd' : '#b98a5a'); drop(g, P[1], el); }, measures: [GOT],
});
/** A drop falling from the end of a tube while something condenses. */
const drop = (g, [x, y], el) => { if (!el?.world || g.print || el.drops === undefined || el.world.t - el.drops > 0.6) return; const u = (performance.now() / 700) % 1; g.ctx.beginPath(); g.ctx.arc(x, y + 0.3 + u * u * 4, 0.16, 0, 7); g.ctx.fillStyle = 'rgba(90,150,220,0.85)'; g.ctx.fill(); };
def({
  type: 'condenser', name: 'Condenser', cat: 'Gases', desc: 'Cools vapor with water until it is liquid again and drips out at its end', gasline: true, cools: true, pts: [[24, 9]], props: [], box: (c, P) => boxAround([...P, [P[0][0], P[0][1] - 4.6]], 1.3), hit: (c, P, x, y, r) => segDist([x, y], [P[0][0], P[0][1] - 4], [P[1][0], P[1][1] - 1.5]) < 1.1 + r || segDist([x, y], P[0], [P[0][0], P[0][1] - 4]) < 0.8 + r,
  draw(g, c, P, el) {
    const [a, b] = P, ctx = g.ctx, A = [a[0], a[1] - 4], B = [b[0], b[1] - 1.5], L = dist2(A, B), t = Math.atan2(B[1] - A[1], B[0] - A[0]), wide = (pts, col, w) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); };
    ctx.save(); ctx.lineJoin = 'round'; const way = [[a[0], a[1] + 1], A, B, b]; wide(way, g.fg, 0.95); wide(way, g.bg, 0.72);
    ctx.save(); ctx.translate(...A); ctx.rotate(t); g.roundRect(L * 0.16, -1.05, L * 0.68, 2.1, 0.6, g.fg, g.print ? '#f2f2f5' : mix(g.bg, '#0a84ff', 0.18)); g.roundRect(0, -0.36, L, 0.72, 0.2, g.muted, g.bg); g.line(L * 0.25, 1.05, L * 0.25, 1.9, '#0a84ff', 3.4); g.line(L * 0.75, -1.05, L * 0.75, -1.9, '#0a84ff', 3.4); ctx.restore();
    g.poly([[a[0] - 1.15, a[1] - 0.8], [a[0] + 1.15, a[1] - 0.8], [a[0] + 0.95, a[1] + 0.9], [a[0] - 0.95, a[1] + 0.9]], g.fg, true, g.print ? '#ddd' : '#b98a5a'); ctx.restore(); drop(g, b, el);
  },
  measures: [{ key: 'got', label: 'Distilled', unit: 'mL', get: (el) => el.got || 0 }, GOT],
});
const gasMl = (el) => (sumOf(el.gas || {}) * RGAS * (el.world.room + Chem.KELVIN)) * 1000;
def({
  type: 'syringe', name: 'Gas syringe', cat: 'Gases', prefix: 'G', desc: 'Collects gas and shows its volume: end a gas tube at its tip', props: [{ key: 'size', label: 'Size', type: 'select', options: ['100', '250', '1000'], names: { 100: '100 mL', 250: '250 mL', 1000: '1 L' }, def: '100' }], ...boxed((c) => [0, -1.7, 30, 1.7]), start(el) { el.gas = {}; },
  draw(g, c, P, el) { const ctx = g.ctx, v = el?.gas ? clamp(gasMl(el) / +c.props.size, 0, 1) : 0.4, x = 1.2 + v * 13; ctx.save(); ctx.translate(c.x, c.y); g.line(0, 0, 1.2, 0, g.fg, 4); g.roundRect(1.2, -1.4, 14, 2.8, 0.3, g.fg, mix(g.bg, g.fg, 0.03)); if (v > 0.003 && !g.print) { ctx.fillStyle = 'rgba(10,132,255,0.1)'; ctx.fillRect(1.25, -1.3, x - 1.25, 2.6); } g.roundRect(x, -1.25, 0.7, 2.5, 0.15, g.fg, g.muted); g.line(x + 0.7, 0, x + 13.8, 0, g.fg, 3); g.line(x + 13.8, -1.1, x + 13.8, 1.1, g.fg, 3); for (let i = 0; i <= 10; i++) g.line(1.2 + i * 1.3, -1.4, 1.2 + i * 1.3, i % 5 ? -1 : -0.6, g.muted, 0.7); ctx.restore(); },
  live: (el) => fmtQ(gasMl(el), 'mL', 3), measures: [{ key: 'V', label: 'Gas in it', unit: 'mL', get: gasMl }],
});
/** What there is over the liquid at a tip, or in the vessel it is in: share of each gas. */
const gasAt = (el) => { const v = el.in; if (!v || (v.mix.wet && el.tip[1] > v.c.y - level(v.c, (v.mix.V + v.mix.Vs) * 1000))) return null; const all = sumOf(v.gas) || 1, o = {}; for (const k in v.gas) o[k] = v.gas[k] / all; return o; };
def({
  type: 'splint', name: 'Glowing splint', cat: 'Gases', desc: 'Hold its end over a liquid that gives off gas: oxygen makes it flare up, hydrogen pops, carbon dioxide puts it out', probe: true, pts: [[-5, 5]], props: [], box: (c, P) => boxAround(P, 0.5), hit: (c, P, x, y, r) => segDist([x, y], ...P) < 0.3 + r,
  run(el) { const g = gasAt(el), was = el.soot; el.soot = !g ? (el.in ? 'out' : 'glows') : g.H2 > 0.06 && (g.O2 || 0) > 0.03 ? 'pops' : g.H2 > 0.2 ? 'pops' : g.O2 > 0.3 ? 'flares' : (g.O2 || 0) < 0.15 ? 'out' : 'glows'; if (el.soot === 'pops' && was !== 'pops') el.popAt = performance.now(); },
  draw(g, c, P, el) { const s = el?.soot || 'glows', [x, y] = P[1], ctx = g.ctx; g.line(...P[0], ...P[1], g.print ? g.fg : '#c79a62', 3.6); g.line(P[0][0] + (x - P[0][0]) * 0.86, P[0][1] + (y - P[0][1]) * 0.86, x, y, '#2a2320', 3.8); if (g.print) return; if (s === 'flares' || s === 'pops') { const k = 1 + 0.12 * Math.sin(performance.now() / 60); ctx.beginPath(); ctx.moveTo(x - 0.5, y); ctx.bezierCurveTo(x - 1.1 * k, y - 1.4, x - 0.2, y - 2.2 * k, x, y - 3.2 * k); ctx.bezierCurveTo(x + 0.2, y - 2.2 * k, x + 1.1 * k, y - 1.4, x + 0.5, y); ctx.fillStyle = s === 'pops' ? 'rgba(120,170,255,0.7)' : 'rgba(255,190,60,0.92)'; ctx.fill(); } else if (s === 'glows') { ctx.beginPath(); ctx.arc(x, y, 0.32, 0, 7); ctx.fillStyle = '#ff6a1a'; ctx.fill(); } },
  live: (el) => ({ glows: 'It glows', flares: 'It flares up: oxygen', pops: 'It pops: hydrogen', out: 'It goes out' }[el.soot || 'glows']), liveAt: (c) => [c.x, c.y - 1], words: true,
});

/* ================= electricity ================= */
const METALS = { Zn_s: 'Zinc', Cu_s: 'Copper', Ag_s: 'Silver', Fe_s: 'Iron', Pb_s: 'Lead', Ni_s: 'Nickel', Mg_s: 'Magnesium', Al_s: 'Aluminium', C: 'Carbon', Pt: 'Platinum' };
const matColor = (m) => (m === 'C' ? '#4a4a4f' : m === 'Pt' ? '#d8dade' : Chem.solids[m].col);
const terminal = (g, [x, y], sign) => { g.circle(x, y, 0.36, g.fg, g.print ? '#fff' : sign > 0 ? '#ff3b30' : sign < 0 ? '#3a3a40' : mix(g.bg, g.fg, 0.3)); };
const AMPS = { key: 'I', label: 'Current', unit: 'A', get: (el) => Math.abs(el.I) < 1e-9 ? 0 : el.I };
def({
  type: 'electrode', name: 'Electrode', cat: 'Electricity', prefix: 'E', desc: 'A strip of metal or carbon: dip it into a solution, and join it with a wire', props: [{ key: 'mat', label: 'Made of', type: 'select', options: Object.keys(METALS), names: METALS, def: 'Zn_s' }], ...boxed(() => [-0.8, -11.6, 0.8, 0.1]), terminals: (c) => [[c.x, c.y - 11.2]], start(el) { el.dep = {}; },
  draw(g, c, P, el) { const ctx = g.ctx; ctx.save(); ctx.translate(c.x, c.y); g.roundRect(-0.6, -10.6, 1.2, 10.6, 0.12, g.fg, g.print ? '#eee' : matColor(c.props.mat)); const D = el?.in ? Math.min(8, el.c.y - (el.in.c.y - level(el.in.c, (el.in.mix.V + el.in.mix.Vs) * 1000))) : 0; if (el && D > 0) { for (const k in el.dep || {}) { const m = el.dep[k] * Chem.solids[k].M, w = clamp(m * 1.2, 0, 0.45); if (k !== c.props.mat && m > 2e-4) { ctx.globalAlpha = clamp(m * 200, 0.25, 1); g.roundRect(-0.6 - w, -D, 1.2 + 2 * w, D, 0.15, mix(Chem.solids[k].col, '#000000', 0.2), Chem.solids[k].col); ctx.globalAlpha = 1; } } if (el.fizz > 0.05 && !g.print) { const n = Math.round(clamp(el.fizz * 5, 2, 26)), t = performance.now() / 1000; ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.05; for (let i = 0; i < n; i++) { const u = (t * (0.6 + 0.5 * hashOf(i)) + hashOf(i + 5)) % 1; ctx.beginPath(); ctx.arc((i % 2 ? 1 : -1) * (0.8 + 0.35 * hashOf(i + 2) * u), -D * u, 0.08 + 0.08 * hashOf(i + 7), 0, 7); ctx.fill(); ctx.stroke(); } } } ctx.restore(); terminal(g, [c.x, c.y - 11.2]); },
  label: (c) => METALS[c.props.mat], words: true, measures: [{ key: 'dm', label: 'Its mass has changed by', unit: 'mg', get: (el) => { let m = 0; for (const k in el.dep || {}) m += el.dep[k] * Chem.solids[k].M; return m * 1000; } }, AMPS, { key: 'E', label: 'Against its solution', unit: 'V', get: (el) => el.U || 0 }],
});
def({ type: 'wire', name: 'Wire', cat: 'Electricity', desc: 'Joins two terminals: drag from one to the other', pts: [[8, 0]], props: [{ key: 'color', label: 'Color', type: 'color', def: 'Red' }], box: (c, P) => boxAround([...P, wireMid(P)], 0.3), hit: (c, P, x, y, r) => alongPath(wirePath(P), x, y, 0.25 + r), draw(g, c, P) { const [a, b] = P, m = wireMid(P), ctx = g.ctx; for (const [col, w] of [[g.fg, 3.4], [g.print ? '#fff' : TINTS[c.props.color] || TINTS.Red, 2]]) { ctx.beginPath(); ctx.moveTo(...a); ctx.quadraticCurveTo(2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2, ...b); ctx.strokeStyle = col; ctx.lineWidth = g.lw * w; ctx.stroke(); } } });
const wireMid = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - Math.min(2.5, 0.6 + Math.abs(a[0] - b[0]) * 0.09)];
const wirePath = (P) => { const [a, b] = P, m = wireMid(P), k = [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2]; return Array.from({ length: 13 }, (_, i) => { const t = i / 12, u = 1 - t; return [u * u * a[0] + 2 * u * t * k[0] + t * t * b[0], u * u * a[1] + 2 * u * t * k[1] + t * t * b[1]]; }); };
const TWO = (c) => [[c.x + 2.2, c.y - 2.4], [c.x - 2.2, c.y - 2.4]];
def({ type: 'bridge', name: 'Salt bridge', cat: 'Electricity', desc: 'Joins two solutions so that current passes without their mixing', pts: [[11, 0]], props: [], box: (c, P) => boxAround([...P, [P[0][0], Math.min(P[0][1], P[1][1]) - 8]], 0.7), hit: (c, P, x, y, r) => alongPath(bridgePath(P), x, y, 0.6 + r), draw(g, c, P) { const Q = bridgePath(P), ctx = g.ctx; ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'butt'; for (const [col, w] of [[g.fg, 1.25], [g.print ? '#eee' : mix(g.bg, '#e6b800', 0.3), 1.05]]) { ctx.beginPath(); Q.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); } ctx.restore(); }, measures: [AMPS] });
const bridgePath = ([a, b]) => { const t = Math.min(a[1], b[1]) - 8; return [a, [a[0], t], [b[0], t], b]; };
const gadget = (d) => def({ ...boxed(() => [-3.4, -2.8, 3.4, 2.2]), terminals: TWO, ...d, draw(g, c, P, el) { const ctx = g.ctx; g.roundRect(c.x - 3.4, c.y - 2, 6.8, 4.2, 0.5, g.fg, mix(g.bg, g.fg, 0.07)); d.face(g, c, el); const [a, b] = TWO(c); terminal(g, a, d.signed ? 1 : 0); terminal(g, b, d.signed ? -1 : 0); if (d.signed) { g.text('+', a[0] - 0.8, a[1] + 0.95, { size: 0.9 }); g.text('−', b[0] + 0.8, b[1] + 0.95, { size: 0.9 }); } ctx.globalAlpha = 1; } });
gadget({ type: 'supply', name: 'Power supply', cat: 'Electricity', prefix: 'U', signed: true, desc: 'Drives a current: for electrolysis and plating', props: [{ key: 'on', label: 'On', type: 'bool', def: true }, { key: 'U', label: 'Voltage', unit: 'V', def: 6, min: 0, max: 60 }, { key: 'I', label: 'At most', unit: 'A', def: 2, min: 0.001, max: 20 }], face(g, c, el) { g.roundRect(c.x - 2.7, c.y - 0.75, 5.4, 2.3, 0.25, g.muted, g.print ? '#fff' : '#1d2a22'); g.text(c.props.on ? fmtQ(Math.abs(el?.U ?? c.props.U) < 5e-4 ? 0 : el?.U ?? c.props.U, 'V', 3) : '— V', c.x, c.y - 0.15, { size: 0.95, color: g.print ? '#111' : '#7ff0a0' }); g.text(fmtQ(c.props.on ? Math.abs(el?.I || 0) : 0, 'A', 3), c.x, c.y + 0.9, { size: 0.8, color: g.print ? '#111' : '#7ff0a0' }); }, measures: [{ key: 'I', label: 'Current', unit: 'A', get: (el) => -(el.I || 0) }, { key: 'U', label: 'Voltage', unit: 'V', get: (el) => el.U || 0 }] });
gadget({ type: 'lamp', name: 'Small lamp', cat: 'Electricity', prefix: 'L', desc: 'Lights up when enough current passes', props: [{ key: 'R', label: 'Resistance', unit: 'Ω', def: 50, min: 0.1, max: 1e6 }], face(g, c, el) { const w = el ? (el.U || 0) ** 2 / c.props.R : 0, k = clamp(Math.sqrt(w / 0.03), 0, 1); if (k > 0.02 && !g.print) { const G = g.ctx.createRadialGradient(c.x, c.y + 0.1, 0, c.x, c.y + 0.1, 4.5); G.addColorStop(0, `rgba(255,214,90,${0.75 * k})`); G.addColorStop(1, 'rgba(255,214,90,0)'); g.ctx.fillStyle = G; g.ctx.fillRect(c.x - 5, c.y - 5, 10, 10); } g.circle(c.x, c.y + 0.1, 1.35, g.fg, g.print ? '#fff' : mix(g.bg, '#ffd23c', 0.1 + 0.9 * k)); g.line(c.x - 0.95, c.y - 0.85, c.x + 0.95, c.y + 1.05, g.fg); g.line(c.x + 0.95, c.y - 0.85, c.x - 0.95, c.y + 1.05, g.fg); }, measures: [AMPS, { key: 'U', label: 'Voltage', unit: 'V', get: (el) => el.U || 0 }] });
gadget({ type: 'meter', name: 'Voltmeter and ammeter', cat: 'Electricity', prefix: 'M', signed: true, desc: 'Voltage between two electrodes, or the current through a wire', props: [{ key: 'kind', label: 'Shows', type: 'select', options: ['V', 'A'], names: { V: 'Voltage', A: 'Current' }, def: 'V' }], face(g, c, el) { g.roundRect(c.x - 2.7, c.y - 0.6, 5.4, 2, 0.25, g.muted, g.print ? '#fff' : '#dfe7da'); const v = c.props.kind === 'V' ? el?.U || 0 : el?.I || 0; g.text(el ? fmtQ(Math.abs(v) < 1e-6 ? 0 : v, c.props.kind, 4) : c.props.kind, c.x, c.y + 0.42, { size: 1, color: '#111' }); }, measures: [{ key: 'U', label: 'Voltage', unit: 'V', get: (el) => el.U || 0 }, AMPS] });

/* ================= instruments ================= */
const probe = (d) => def({ probe: true, prefix: 'I', pts: [[-7, 9]], box: (c, P) => boxAround([[P[0][0] - 3.2, P[0][1] - 1.7], [P[0][0] + 3.2, P[0][1] + 1.7], P[1], [P[1][0], P[1][1] - 9]], 0.35), hit: (c, P, x, y, r) => inBox([P[0][0] - 3.2, P[0][1] - 1.7, P[0][0] + 3.2, P[0][1] + 1.7], x, y, r) || segDist([x, y], P[1], [P[1][0], P[1][1] - 9]) < 0.45 + r, draw(g, c, P, el) { const [a, b] = P, ctx = g.ctx, t = [b[0], b[1] - 9]; ctx.beginPath(); ctx.moveTo(a[0] + (b[0] < a[0] ? -3.2 : 3.2), a[1]); ctx.bezierCurveTo(t[0], a[1], t[0], t[1] - 2.4, ...t); ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw * 1.6; ctx.stroke(); g.roundRect(b[0] - 0.36, b[1] - 9, 0.72, 8.6, 0.25, g.fg, g.bg); d.tip(g, b); g.roundRect(a[0] - 3.2, a[1] - 1.7, 6.4, 3.4, 0.5, g.fg, mix(g.bg, g.fg, 0.07)); g.roundRect(a[0] - 2.6, a[1] - 1.1, 5.2, 2.2, 0.25, g.muted, g.print ? '#fff' : '#dfe7da'); g.text(el ? d.read(el) : d.sign, a[0], a[1] + 0.05, { size: 1.1, color: '#111' }); }, ...d });
const mixIn = (el) => (el.in?.mix.wet && el.tip[1] > el.in.c.y - level(el.in.c, (el.in.mix.V + el.in.mix.Vs) * 1000) - 0.05 ? el.in.mix : null);
probe({ type: 'phmeter', name: 'pH meter', cat: 'Instruments', desc: 'Dip its electrode into a solution', props: [], sign: 'pH', tip: (g, [x, y]) => g.circle(x, y - 0.38, 0.38, g.fg, g.print ? '#fff' : '#9fd3f0'), read: (el) => { const m = mixIn(el); return m && Number.isFinite(m.pH) ? `pH ${m.pH.toFixed(2)}` : 'pH —'; }, measures: [{ key: 'pH', label: 'pH', unit: '', get: (el) => mixIn(el)?.pH ?? NaN }] });
probe({ type: 'conduct', name: 'Conductivity meter', cat: 'Instruments', desc: 'How well a solution conducts: how many ions there are, and which', props: [], sign: 'mS', tip: (g, [x, y]) => { g.line(x - 0.18, y - 0.5, x - 0.18, y, g.fg, 1.6); g.line(x + 0.18, y - 0.5, x + 0.18, y, g.fg, 1.6); }, read: (el) => { const m = mixIn(el); return m ? `${+(m.sigma * 10).toPrecision(3)} mS/cm` : '— mS/cm'; }, measures: [{ key: 's', label: 'Conductivity', unit: 'mS/cm', get: (el) => (mixIn(el)?.sigma ?? NaN) * 10 }] });
def({
  type: 'thermo', name: 'Thermometer', cat: 'Instruments', prefix: 'T', desc: 'Dip its bulb into something', probe: true, pts: [[0, 15]], props: [], box: (c, P) => boxAround(P, 0.6), hit: (c, P, x, y, r) => segDist([x, y], ...P) < 0.45 + r, run(el, w, dt) { const T = el.in ? el.in.mix.T : w.room; el.Th = (el.Th ?? w.room) + (T - (el.Th ?? w.room)) * (1 - Math.exp(-dt / 1.5)); }, start(el, w) { el.Th = w.room; },
  draw(g, c, P, el) { const [a, b] = P, ctx = g.ctx, L = dist2(a, b), T = el?.Th ?? 60, u = clamp((T + 10) / 210, 0, 1); ctx.save(); ctx.translate(...b); ctx.rotate(Math.atan2(a[1] - b[1], a[0] - b[0])); g.roundRect(-0.1, -0.4, L + 0.1, 0.8, 0.4, g.fg, g.bg); g.line(0.4, 0, 0.8 + (L - 1.6) * u, 0, g.print ? g.fg : '#ff3b30', 2.2); g.circle(0.25, 0, 0.3, g.print ? g.fg : '#ff3b30', g.print ? g.fg : '#ff3b30'); for (let i = 1; i < 14; i++) { const x = 0.8 + ((L - 1.6) * i) / 14; g.line(x, 0.4, x, 0.18, g.muted, 0.6); } ctx.restore(); },
  live: (el) => `${(el.Th ?? 25).toFixed(1)} °C`, liveAt: (c) => [c.x, c.y - 0.9], measures: [{ key: 'T', label: 'Temperature', unit: '°C', get: (el) => el.Th }],
});
const weighed = (el, w) => { let m = 0; const on = w.vessels().filter((v) => v.under === el); for (const v of w.vessels()) if (v.bath && on.includes(v.bath)) on.push(v); for (const v of on) { m += v.mix.mass + capacity(v.c) * (v.d.heavy ? 0.5 : 0.35); let g = 0; for (const k in v.gas) g += v.gas[k] * Chem.gases[k].M; m += g - w.head(v) * 1.184 + (v.c.props.cork && !v.popped ? 8 : 0); } return m; };
def({
  type: 'balance', name: 'Balance', cat: 'Instruments', prefix: 'B', desc: 'Stand a vessel on it: it weighs the glass and what is in it', props: [{ key: 'tare', label: 'Set to zero at', unit: 'g', def: 0, min: 0, max: 1e5 }], surface: () => [4.6, 6], ...boxed(() => [-7.2, -4.7, 7.2, 0]), actions: [['Set to zero', (el) => ({ tare: el ? +weighed(el, el.world).toFixed(3) : 0 })]],
  draw(g, c, P, el) { const ctx = g.ctx; ctx.save(); ctx.translate(c.x, c.y); g.roundRect(-6, -4.6, 12, 0.5, 0.2, g.fg, mix(g.bg, g.fg, 0.2)); g.line(0, -4.1, 0, -3.4, g.fg, 6); g.poly([[-7, -0.2], [-5.6, -3.4], [5.6, -3.4], [7, -0.2]], g.fg, true, mix(g.bg, g.fg, 0.07)); g.roundRect(-3.6, -2.7, 7.2, 1.9, 0.25, g.muted, g.print ? '#fff' : '#dfe7da'); g.text(el ? `${(weighed(el, el.world) - c.props.tare).toFixed(2)} g` : '0.00 g', 0, -1.72, { size: 1.15, color: '#111' }); for (const x of [-5.8, 5.8]) g.line(x, -0.2, x, 0, g.fg, 3); ctx.restore(); },
  measures: [{ key: 'm', label: 'Mass', unit: 'g', get: (el, w) => weighed(el, w) - el.c.props.tare }],
});
const PH_SCALE = ['#c4122f', '#e23b2a', '#f0642a', '#f7922d', '#fbbf2f', '#f2dd3a', '#b7d13b', '#5cb245', '#2f9e74', '#2584a8', '#2f5fae', '#3d3f98', '#4b2c86', '#4a1f6e', '#3b1356'];
def({
  type: 'paper', name: 'Indicator paper', cat: 'Instruments', desc: 'Dip it in: its color tells how acidic it is', probe: true, props: [{ key: 'kind', label: 'Kind', type: 'select', options: ['uni', 'litmus'], names: { uni: 'Universal', litmus: 'Litmus' }, def: 'uni' }], ...boxed(() => [-0.75, -9, 0.75, 0.1]), run(el) { const m = mixIn(el); if (m && Number.isFinite(m.pH)) el.made = { pH: m.pH }; },
  draw(g, c, P, el) { const pH = el?.made?.pH, col = pH === undefined ? null : c.props.kind === 'litmus' ? mix('#d8434f', '#3d5fc4', clamp((pH - 5) / 3, 0, 1)) : PH_SCALE[clamp(Math.round(pH), 0, 14)]; g.roundRect(c.x - 0.6, c.y - 9, 1.2, 9, 0.08, g.muted, g.print ? '#fff' : c.props.kind === 'litmus' ? '#b9a6cf' : '#f3dc8a'); if (col && !g.print) { g.ctx.fillStyle = col; g.ctx.fillRect(c.x - 0.56, c.y - 3.4, 1.12, 3.36); } },
  live: (el) => (el.made?.pH === undefined ? '' : el.c.props.kind === 'litmus' ? (el.made.pH < 6 ? 'Red: acidic' : el.made.pH > 8 ? 'Blue: basic' : 'Neither') : `pH ≈ ${Math.round(el.made.pH)}`), words: true,
});
def({
  type: 'loop', name: 'Flame test wire', cat: 'Instruments', desc: 'A little salt on a wire: hold its end in a burner’s flame', probe: true, pts: [[-6, 1]], props: [{ key: 'salt', label: 'Salt of', type: 'select', options: ['Li', 'Na', 'K', 'Ca', 'Sr', 'Ba', 'Cu'], names: { Li: 'Lithium', Na: 'Sodium', K: 'Potassium', Ca: 'Calcium', Sr: 'Strontium', Ba: 'Barium', Cu: 'Copper' }, def: 'Li' }], box: (c, P) => boxAround(P, 0.6), hit: (c, P, x, y, r) => segDist([x, y], ...P) < 0.35 + r,
  run(el, w) { for (const b of w.els.values()) if (b.d.type === 'burner') { const on = b.c.props.on && Math.abs(el.tip[0] - b.c.x) < 1.6 && el.tip[1] < b.c.y - 8.6 && el.tip[1] > b.c.y - 18; if (on) { b.tint = FLAMES[el.c.props.salt]; b.tintBy = el; } else if (b.tintBy === el) b.tint = b.tintBy = null; } },
  draw(g, c, P) { const [a, b] = P; g.line(...a, ...b, g.fg, 1.3); g.line(...a, a[0] + (b[0] - a[0]) * 0.3, a[1] + (b[1] - a[1]) * 0.3, g.fg, 4.5); g.circle(b[0], b[1], 0.3, g.fg, g.print ? '#fff' : FLAMES[c.props.salt]); }, label: (c) => TYPES.loop.props[0].names[c.props.salt], words: true,
});
/** A card on the board: a frame, dark or light, for what an instrument shows. */
const cardFrame = (g, x, y, w, h) => { g.roundRect(x, y, w, h, 0.5, g.sel ? g.fg : g.muted, g.print ? '#ffffff' : mix(g.bg, g.fg, 0.035)); };
def({
  type: 'spectro', name: 'Spectrophotometer', cat: 'Instruments', prefix: 'S', desc: 'How much of each color a solution takes away, through 1 cm of it', probe: true, pts: [[-13, 6]], props: [{ key: 'lam', label: 'Reads at', unit: 'nm', def: 550, min: 300, max: 1000 }, { key: 'top', label: 'Scale up to', def: 1.5, min: 0.05, max: 10 }],
  box: (c, P) => boxAround([[c.x - 8, c.y - 5.5], [c.x + 8, c.y + 5.5], P[1]], 0.3), hit: (c, P, x, y, r) => inBox([c.x - 8, c.y - 5.5, c.x + 8, c.y + 5.5], x, y, r) || segDist([x, y], P[1], [P[1][0], P[1][1] - 6]) < 0.4 + r,
  draw(g, c, P, el) {
    const ctx = g.ctx, b = P[1], x0 = c.x - 6.6, y0 = c.y + 3.6, W = 13.8, H = 7.4, m = el && mixIn(el), side = b[0] < c.x ? -8 : 8; ctx.beginPath(); ctx.moveTo(c.x + side, c.y); ctx.bezierCurveTo(b[0], c.y, b[0], b[1] - 9, b[0], b[1] - 6); ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw * 1.4; ctx.stroke(); g.roundRect(b[0] - 0.42, b[1] - 6, 0.84, 6, 0.2, g.fg, g.bg);
    cardFrame(g, c.x - 8, c.y - 5.5, 16, 11); for (let i = 0; i < 40; i++) { const l = 400 + i * 7.5; ctx.fillStyle = g.print ? '#ccc' : lamColor(l); ctx.fillRect(x0 + (W * i) / 40, y0, W / 40 + 0.02, 0.4); } for (const l of [400, 500, 600, 700]) g.text(String(l), x0 + (W * (l - 400)) / 300, y0 + 1, { size: 0.62, color: g.muted }); for (let i = 0; i <= 3; i++) { g.line(x0, y0 - (H * i) / 3, x0 + W, y0 - (H * i) / 3, g.print ? '#ddd' : mix(g.bg, g.fg, 0.16), 0.5); g.text(String(+((c.props.top * i) / 3).toPrecision(2)), x0 - 0.6, y0 - (H * i) / 3, { size: 0.6, color: g.muted }); }
    const at = x0 + (W * (c.props.lam - 400)) / 300; if (at >= x0 && at <= x0 + W) g.line(at, y0, at, y0 - H, g.on, 0.8); const A = (l) => (m ? m.absorb(l) : el ? 0 : Math.exp(-(((l - 560) / 50) ** 2)) * 1.1); ctx.beginPath(); for (let i = 0; i <= 75; i++) { const y = y0 - Math.min(1.02, A(400 + i * 4) / c.props.top) * H; i ? ctx.lineTo(x0 + (W * i) / 75, y) : ctx.moveTo(x0, y); } ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw * 1.5; ctx.stroke(); g.text(`A(${Math.round(c.props.lam)} nm) = ${A(c.props.lam).toFixed(3)}`, c.x, c.y - 4.75, { size: 0.8 });
  },
  measures: [{ key: 'A', label: 'Absorbance', unit: '', get: (el) => mixIn(el)?.absorb(el.c.props.lam) ?? NaN }],
});
const lamColor = (l) => rgbText(Chem.toRGB(Chem.LAMS.map((q) => Math.exp(-(((q - l) / 14) ** 2)) * 9)));
/* The particles in a drop of it, and the equations of what is going on. */
def({
  type: 'closeup', name: 'Close-up', cat: 'Instruments', desc: 'The particles in a solution, as many of each as there are, and the equations of what happens', probe: true, pts: [[-13, 6]], props: [{ key: 'show', label: 'Equations', type: 'bool', def: true }],
  box: (c, P) => boxAround([[c.x - 8, c.y - 6], [c.x + 8, c.y + (c.props.show ? 10 : 6)], P[1]], 0.3), hit: (c, P, x, y, r) => inBox([c.x - 8, c.y - 6, c.x + 8, c.y + (c.props.show ? 10 : 6)], x, y, r) || dist2([x, y], P[1]) < 0.7 + r,
  draw(g, c, P, el) {
    const ctx = g.ctx, b = P[1], m = el && el.in?.mix, a = Math.atan2(b[1] - c.y, b[0] - c.x), n = [Math.sin(a), -Math.cos(a)]; ctx.save(); ctx.globalAlpha = 0.5; g.poly([[c.x + n[0] * 5, c.y + n[1] * 5], b, [c.x - n[0] * 5, c.y - n[1] * 5]], g.muted, false, null); ctx.restore(); g.circle(b[0], b[1], 0.45, g.fg, null);
    ctx.save(); ctx.beginPath(); ctx.arc(c.x, c.y, 5.7, 0, 7); ctx.fillStyle = g.print ? '#fff' : mix(g.bg, '#0a84ff', 0.07); ctx.fill(); ctx.clip(); const L = m ? particles(m) : [['Na⁺', '#a26bd6', 0.75], ['Cl⁻', '#35b36a', 0.95], ['H₂O', '#8fc6ea', 0.55], ['Na⁺', '#a26bd6', 0.75], ['Cl⁻', '#35b36a', 0.95]], t = el && !el.world.still ? performance.now() / 1000 : 0;
    L.forEach(([text, col, r], i) => { const u = hashOf(i + 1) * 6.28, v = Math.sqrt(hashOf(i + 77)) * 4.9, x = c.x + Math.cos(u) * v + Math.sin(t * 0.7 + i * 1.7) * 0.6, y = c.y + Math.sin(u) * v + Math.cos(t * 0.6 + i * 2.3) * 0.6; g.circle(x, y, r, g.print ? '#111' : mix(col, '#000000', 0.25), g.print ? '#fff' : col); if (r > 0.6) g.text(text, x, y, { size: Math.min(0.72, (1.7 * r) / Math.max(1, textW(text, 1))), color: g.print ? '#111' : '#ffffff' }); }); ctx.restore(); g.circle(c.x, c.y, 5.7, g.fg, null);
    if (c.props.show) { const E = m ? [...m.seen.keys()].slice(-3) : [], G = m ? el.world.gaps(el.in) : []; if (G.length) E.splice(0, E.length - 2, tr(G[0].kind === 'rough' ? 'Modeled only roughly:' : 'Not modeled:') + ' ' + G[0].text); cardFrame(g, c.x - 8, c.y + 6.1, 16, 3.7); if (!E.length) g.text(tr(m ? 'Nothing is reacting' : 'Dip its end into something'), c.x, c.y + 7.95, { size: 0.75, color: g.muted }); E.forEach((e, i) => g.text(e, c.x, c.y + 7.95 + (i - (E.length - 1) / 2) * 1.12, { size: Math.min(0.85, 15 / Math.max(1, textW(e, 1))) })); }
  },
});
const ION_COLORS = { H: '#e0412f', OH: '#2f6fe0', Na: '#a26bd6', K: '#8a4fc2', Cl: '#35b36a', Ag: '#8d939b', Cu: '#2f86c9', Fe2: '#7aa06a', Fe3: '#c98a2b', MnO4: '#9b2f8f', I: '#7a5a3a', I2: '#6b3f2a', SO4: '#d8a520', NO3: '#4a78b8', Ca: '#7f8894', CO3: '#5a6470', HCO3: '#6f7a86', NH4: '#3f7fcf', NH3: '#5b95de' };
/** Some of what is in it, about as many of each as its share, some water between: [[text, color, radius]]. */
function particles(m) {
  const key = m.pH + '|' + m.V; if (m.bits && Math.abs(m.bitsAt - performance.now()) < 500) return m.bits;
  const L0 = m.list().filter((q) => !q.solid && q.c > 1e-6), all = L0.reduce((s, q) => s + q.c, 0) || 1, L = L0.filter((q) => q.c > 0.004 * all).slice(0, 9), out = []; L.forEach((q) => { const n = clamp(Math.round((q.c / all) * 26), 1, 20), a = Chem.all[q.key], col = ION_COLORS[q.key] || (a.bands ? rgbText(Chem.toRGB(Chem.LAMS.map((l) => Math.exp(-Chem.bandSum(a.bands, l) / Math.max(...Chem.LAMS.map((x) => Chem.bandSum(a.bands, x)), 1e-9) * 1.4)))) : a.z > 0 ? '#5a8fd0' : a.z < 0 ? '#4aa37a' : '#8a8f98'), hx = col.startsWith('#') ? col : '#' + col.match(/[\d.]+/g).slice(0, 3).map((v) => Math.round(+v).toString(16).padStart(2, '0')).join(''); for (let i = 0; i < n; i++) out.push([a.text.length < 12 ? a.text : a.name || a.text, hx, clamp(0.55 + 0.09 * Math.sqrt(a.M / 4), 0.65, 1.35)]); });
  for (let i = 0; i < Math.max(8, 30 - out.length); i++) out.push(['', '#a9d3ee', 0.34]); out.sort((a, b) => hashOf(a[2] * 91 + a[0].length * 7) - hashOf(b[2] * 91 + b[0].length * 7)); m.bits = out; m.bitsAt = performance.now(); return out;
}
/* The measurements (js/bench.js) as a sheet on the board: the curve, and what comes of it. Its button opens the table. */
const sheetBox = (c) => [c.x - c.props.cs / 2, c.y - c.props.cs * 0.33, c.props.cs, c.props.cs * 0.66];
const SHEET_PILL = (b) => { const k = b[2] / 17; return [b[0] + b[2] - 4.7 * k, b[1] + 0.35 * k, 4.3 * k, 1.1 * k]; };
def({
  type: 'sheet', name: 'Measurement sheet', cat: 'Instruments', desc: 'Your measurements on the board: the curve, and a button for the table', opens: 'openBench', sheet: true, props: [{ key: 'cs', label: 'Its size', type: 'range', def: 26, min: 12, max: 60, step: 1 }], box: (c) => { const [x, y, w, h] = sheetBox(c); return [x, y, x + w, y + h]; }, hit: (c, P, x, y, r) => inBox(boxOf(c), x, y, r), handle: (c, x, y, r) => { const [a, b, w, h] = SHEET_PILL(sheetBox(c)); return inBox([a, b, a + w, b + h], x, y, r); },
  draw(g, c, P, el) {
    const b = sheetBox(c), [x, y, w, h] = b, k = w / 17, S = el?.world?.scene, T = S?.settings?.table, res = T?.res, H = h - (res ? 3.1 : 2.2) * k, ctx = g.ctx; cardFrame(g, x, y, w, h);
    if (!el || !window.app?.bench) { g.poly([[0.1, 0.8], [0.3, 0.55], [0.5, 0.6], [0.7, 0.3], [0.9, 0.2]].map(([u, v]) => [x + u * w, y + v * h]), g.print ? g.fg : '#0a84ff'); g.line(x + w * 0.08, y + h * 0.88, x + w * 0.92, y + h * 0.88, g.fg); return; }
    g.text(tr('Measurements'), x + 0.7 * k, y + 0.95 * k, { size: 0.8 * k, align: 'left' }); const q = SHEET_PILL(b); ctx.beginPath(); ctx.roundRect(...q, q[3] / 2); ctx.fillStyle = g.print ? '#fff' : '#0a84ff'; ctx.fill(); if (g.print) { ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw * 0.7; ctx.stroke(); } g.text(tr('Open'), q[0] + q[2] / 2, q[1] + q[3] / 2 + 0.03, { size: 0.62 * k, color: g.print ? '#111' : '#fff' });
    const px = 34 / k; ctx.drawImage(app.bench.picture(T, S.components, Math.round((w - 0.6) * px), Math.round(H * px), g.fg, g.muted), x + 0.3, y + 1.7 * k, w - 0.6, H); if (res) g.text(res, x + w / 2, y + h - 0.62 * k, { size: Math.min(0.66 * k, (w - 1) / Math.max(1, textW(res, 1))) });
  },
});
const inPoly = (P, x, y) => { let k = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) k = !k; return k; };
/* Text, just as in Circuit Lab: its lines and the box they fill, in its own frame, the anchor (the part's place) at the
   corner or edge its justification names. Turned or mirrored, it always reads the right way up. */
let measureCtx = null;
const textW = (t, size = 1) => { measureCtx ||= document.createElement('canvas').getContext('2d'); measureCtx.font = `500 100px ${FONT}`; return (measureCtx.measureText(String(t)).width / 100) * size; };
function textLayout(c) {
  const size = c.props.size || 1, lines = String(c.props.text ?? '').split('\n'), lh = 1.3 * size;
  const W = Math.max(1, ...lines.map((l) => textW(l || ' ', size))), H = lines.length * lh;
  const h = c.props.halign || 'left', v = c.props.valign || 'top';
  const x0 = h === 'left' ? 0 : h === 'center' ? -W / 2 : -W, y0 = v === 'top' ? -0.65 * size : v === 'middle' ? -H / 2 : -H + 0.65 * size;
  return { lines, size, lh, W, H, x0, y0, h };
}
const textFrame = (c, pad = 0.2) => { const L = textLayout(c), s = c.flip ? -1 : 1; return [[L.x0 - pad, L.y0 - pad], [L.x0 + L.W + pad, L.y0 - pad], [L.x0 + L.W + pad, L.y0 + L.H + pad], [L.x0 - pad, L.y0 + L.H + pad]].map(([x, y]) => spot(c, s * x, y)); };
def({
  type: 'text', name: 'Text', cat: 'Surroundings', desc: 'A note on the board: several lines, justified as you like', annotation: true, turns: true, under: true,
  props: [
    { key: 'text', label: 'Text', type: 'multiline', def: 'Note' },
    { key: 'size', label: 'Size', type: 'range', def: 1, min: 0.5, max: 4, step: 0.1 },
    { key: 'halign', label: 'Justify', type: 'select', options: ['left', 'center', 'right'], names: { left: 'Left', center: 'Center', right: 'Right' }, def: 'left' },
    { key: 'valign', label: 'Vertical', type: 'select', options: ['top', 'middle', 'bottom'], names: { top: 'Top', middle: 'Middle', bottom: 'Bottom' }, def: 'top' },
  ],
  box: (c) => boxAround(textFrame(c)), hit: (c, P, x, y, r) => { const q = textFrame(c, 0.2 + r); return inPoly(q, x, y); },
  draw(g, c) {
    const L = textLayout(c), ctx = g.ctx;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(((c.rot || 0) * Math.PI) / 180); if (c.flip) ctx.scale(-1, 1);
    g.textBlock(L.lines, L.x0 + L.W / 2, L.y0 + L.H / 2, L.W, L.H, L.lh, { size: L.size, align: L.h, color: g.sel ? g.fg : g.muted });
    ctx.restore();
  },
});

/** What a part shows: [name, value] for the hover. */
const readout = (c, el, w) => (TYPES[c.type].measures || []).filter((m) => m.key !== 'A' || TYPES[c.type].probe).map((m) => [m.label, fmtQ(m.get(el, w), m.unit)]).filter((r) => r[1] !== '—');

/* The order the parts are listed in, whatever order they are written in above. */
(function orderTypes() {
  const order = ['beaker', 'flask', 'round', 'tube', 'bottle', 'cylinder', 'burette', 'pipette', 'funnel', 'dish', 'crucible', 'bench', 'stand', 'tripod', 'burner', 'plate', 'gastube', 'condenser', 'syringe', 'splint',
    'thermo', 'balance', 'phmeter', 'conduct', 'spectro', 'paper', 'loop', 'closeup', 'sheet', 'supply', 'electrode', 'bridge', 'wire', 'lamp', 'meter'], all = Object.values(TYPES), at = (d) => (order.indexOf(d.type) + 1 || 999);
  for (const d of all) delete TYPES[d.type]; for (const d of all.sort((a, b) => at(a) - at(b))) TYPES[d.type] = d;
})();
