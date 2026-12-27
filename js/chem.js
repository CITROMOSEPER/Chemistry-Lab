'use strict';
// The chemistry: what is in a vessel, and what becomes of it (the numbers are in js/data.js).
//
// A Mix is some liquid with what is dissolved in it, solids and a temperature. What happens at once and both ways (acids and bases, complexes)
// is solved exactly at every step: all the mass-action laws together, with activities after Davies. What takes time (solids dissolving and coming
// out, gases leaving, metals in acid, oxidants, boiling) goes on step by step. Heat is kept account of as enthalpy: whatever changes, the
// temperature follows from what the substances' heats of formation leave over, so no reaction needs a heat of its own.
//
// Units: mol, liters, °C, seconds, kJ/mol in the data, J in the sums; pressures in atm.

const Chem = (() => {
  const R = 8.314, KELVIN = 273.15, F = 96485;
  const ATOM = { H: 1.008, Li: 6.94, C: 12.011, N: 14.007, O: 15.999, Na: 22.99, Mg: 24.305, Al: 26.982, P: 30.974, S: 32.06, Cl: 35.45, K: 39.098, Ca: 40.078, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38, Br: 79.904, Sr: 87.62, Ag: 107.868, I: 126.904, Ba: 137.327, Pb: 207.2 };
  /** What a formula is made of: "Ca(OH)2" → { Ca: 1, O: 2, H: 2 }. */
  function atoms(f) {
    const out = {}, add = (o, k) => { for (const a in o) out[a] = (out[a] || 0) + o[a] * k; };
    for (const part of f.split('·')) {
      const m = part.match(/^(\d*)(.*)$/), k = +m[1] || 1;
      let i = 0; const s = m[2], go = () => { const o = {}; while (i < s.length && s[i] !== ')') { let q; if (s[i] === '(') { i++; q = go(); i++; } else { const e = s.slice(i).match(/^[A-Z][a-z]?/)[0]; i += e.length; q = { [e]: 1 }; } const d = s.slice(i).match(/^\d*/)[0]; i += d.length; for (const a in q) o[a] = (o[a] || 0) + q[a] * (+d || 1); } return o; };
      add(go(), k);
    }
    return out;
  }
  const massOf = (f) => { const a = atoms(f); let m = 0; for (const k in a) m += a[k] * ATOM[k]; return m; };
  /** "Cu(NH3)4", 2 → "Cu(NH₃)₄²⁺" */
  const SUB = '₀₁₂₃₄₅₆₇₈₉', SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const pretty = (f, z = 0) => f.split('·').map((p, i) => { const m = i ? p.match(/^\d+/) : null, h = m ? m[0] : ''; return h + p.slice(h.length).replace(/\d/g, (d) => SUB[d]); }).join('·') + (z ? (Math.abs(z) > 1 ? SUP[Math.abs(z)] : '') + (z > 0 ? '⁺' : '⁻') : '');

  /** "2 Ag + CrO4 - H" → [[2, 'Ag'], [1, 'CrO4'], [-1, 'H']] */
  const terms = (s) => { const out = []; let sign = 1; for (const w of s.trim().split(/\s+/)) { if (w === '+') sign = 1; else if (w === '-') sign = -1; else if (/^[\d.]+$/.test(w)) sign *= +w; else { out.push([sign, w]); sign = 1; } } return out; };

  /* Everything by its key: { key, f, z, M, name, nu: { component: how many }, dh, lk, bands… } */
  const comps = {}, specs = {}, solids = {}, gases = {}, all = {};
  for (const [key, [f, z, h, o]] of Object.entries(COMP)) all[key] = comps[key] = { key, f, z, h, M: massOf(f), nu: { [key]: 1 }, ...o, comp: true, text: pretty(f, z) };
  for (const [key, [f, z, from, lk, dh, o]] of Object.entries(SPEC)) { const nu = {}; for (const [k, c] of terms(from)) nu[c] = (nu[c] || 0) + k; all[key] = specs[key] = { key, f, z, M: massOf(f), nu, lk, dh, ...o, text: pretty(f, z) }; }
  for (const [key, [f, from, h, o]] of Object.entries(SOLID)) { const nu = {}; if (from) for (const [k, c] of terms(from)) nu[c] = (nu[c] || 0) + k; all[key] = solids[key] = { key, f, z: 0, M: massOf(f), nu: from ? nu : null, h, ...o, solid: true, text: pretty(f), n: from ? Object.entries(nu).filter(([c]) => c !== 'W' && c !== 'H').reduce((a, [, k]) => a + Math.abs(k), 0) || 1 : 1 }; }
  for (const [key, [f, aq, kh, h, dh]] of Object.entries(GAS)) gases[key] = { key, f, z: 0, M: massOf(f), aq, kh, h, dh, gas: true, text: pretty(f) };
  gases.W = { key: 'W', f: 'H2O', M: massOf('H2O'), h: -241.83, gas: true, text: 'H₂O' }; gases.EtOH = { key: 'EtOH', f: 'C2H5OH', M: massOf('C2H5OH'), h: -247.7, gas: true, text: 'C₂H₅OH' };
  for (const [key, [f, h, into]] of Object.entries(FUMES)) gases[key] = { key, f, z: 0, M: massOf(f), h, gas: true, into, text: pretty(f) };
  // (what a complex adds to the heat of its parts: the solids' is taken from their heats of formation)
  for (const s of Object.values(solids)) if (s.nu) { if (s.h === null) { s.h = s.dh; for (const c in s.nu) s.h += s.nu[c] * comps[c].h; } s.dh = s.h; for (const c in s.nu) s.dh -= s.nu[c] * comps[c].h; }
  const compSpecs = {}; for (const s of Object.values(specs)) for (const c in s.nu) if (c !== 'W') (compSpecs[c] ||= []).push(s);

  /* The reactions, read: { left, right: [[n, key, gas?]], d: { component or solid: change }, g: { gas: change } } */
  const side = (s) => terms(s).map(([n, k]) => (k.endsWith('_g') ? [n, k.slice(0, -2), true] : [n, k]));
  const reacts = REACT.map((r, i) => {
    const [L, Q] = r.eq.split(' = ').map(side), d = {}, sd = {}, g = {};
    for (const [list, sign] of [[L, -1], [Q, 1]]) for (const [n, k, gas] of list) {
      if (gas) g[k] = (g[k] || 0) + sign * n; else if (solids[k]) sd[k] = (sd[k] || 0) + sign * n; else for (const c in all[k].nu) d[c] = (d[c] || 0) + sign * n * all[k].nu[c];
    }
    return { ...r, i, L, Q, d, sd, g, text: eqText(L, Q), rev: eqText(Q, L) };
  });
  /* What isn't modeled, read: { kind, need: [[{ k, min, most, all: with its hydroxide }, … or], … and] } */
  const missing = [[UNMODELED, 'none'], [ROUGH, 'rough']].flatMap(([L, kind]) => L.map((s) => ({ kind, need: s.split(' + ').map((p) => p.split('|').map((w) => { const [, k, star, sign, v] = w.match(/^(\w+)(\*?)(?:([<>])(.+))?$/); return { k, all: !!star, min: sign === '>' ? +v : 3e-4, most: sign === '<' ? +v : 0 }; })) })));
  function eqText(L, Q, arrow = '→') {
    // (whole numbers: 2 H₂O₂ → 2 H₂O + O₂)
    let k = 1; for (const q of [1, 2, 3, 6]) if ([...L, ...Q].every(([n]) => Math.abs(n * q - Math.round(n * q)) < 1e-3)) { k = q; break; }
    const one = ([n, s, gas]) => { const m = Math.round(n * k), a = gas ? gases[s] : all[s]; return `${m === 1 ? '' : m + ' '}${a.text}${gas ? '↑' : ''}`; };
    return `${L.map(one).join(' + ')} ${arrow} ${Q.map(one).join(' + ')}`;
  }
  /** A solid's coming out of the solution, in words of what is really there: Cu²⁺ + 2 OH⁻ → Cu(OH)₂ */
  const outText = (s) => {
    const L = [], h = s.nu.H || 0;
    for (const c in s.nu) if (c !== 'W' && c !== 'H') L.push([s.nu[c], c]);
    if (s.key === 'ice') return '';
    if (h < 0) L.push([-h, 'OH']); else if (h > 0) L.push([h, 'H']);
    return eqText(L, [[1, s.key]]) ;
  };

  /* ---------- pure liquids ---------- */
  const psatW = (T) => 10 ** (8.07131 - 1730.63 / (233.426 + clamp(T, -30, 180))) / 760, psatE = (T) => 10 ** (8.20417 - 1642.89 / (230.3 + clamp(T, -30, 160))) / 760;
  /** How much more water and ethanol evaporate from one another than alone (Van Laar). */
  const vanLaar = (x) => { const A = 1.6798, B = 0.9227, y = 1 - x; if (x < 1e-12) return [Math.exp(A), 1]; if (y < 1e-12) return [1, Math.exp(B)]; return [Math.exp(A / (1 + (A * x) / (B * y)) ** 2), Math.exp(B / (1 + (B * y) / (A * x)) ** 2)]; };
  const RHO = [[-20, 0.993], [0, 0.9998], [4, 1], [25, 0.997], [50, 0.988], [75, 0.975], [100, 0.958], [200, 0.865]];
  const table = (L, x) => { if (x <= L[0][0]) return L[0][1]; for (let i = 1; i < L.length; i++) if (x <= L[i][0]) return L[i - 1][1] + ((L[i][1] - L[i - 1][1]) * (x - L[i - 1][0])) / (L[i][0] - L[i - 1][0]); return L[L.length - 1][1]; };
  /** Volume a mole of each thing dissolved takes up, L (roughly: what a solution of it is denser by). */
  const VOL = { NH4: 0.018, Cl: 0.018, Br: 0.025, I: 0.036, NO3: 0.029, SO4: 0.014, CO3: 0, PO4: 0, Ac: 0.04, K: 0.009, Na: -0.001, H: 0, Suc: 0.21, Glu: 0.11, Fru: 0.11, EtOH: 0.0555, EtOAc: 0.091, H2O2: 0.022, SCN: 0.036, S2O3: 0.034, Cit: 0.09, Ox: 0.02, Y: 0.13, St: 0.1 };
  const MW = comps.W.M;

  const ln10 = Math.LN10;
  /** J in a mole of a gas at T, as the heats are counted. */
  const hot = (k, T) => gases[k].h * 1000 + (k === 'W' ? 33.6 : k === 'EtOH' ? 65 : k === 'CO2' ? 37 : 29) * (T - 25);
  /** How far a reaction out of two half reactions (r.volt) is from its balance here: 1 far from it, 0 there or beyond. */
  function drive(m, { A, B, n }) {
    const f = F / (R * (m.T + KELVIN)), act = (k) => { if (solids[k] || k === 'W') return 0; if (k === 'H') return -m.pH * ln10; const c = Math.max(m.c[k] || 0, 1e-9), g = GAS[k]; return Math.log(g ? c / g[2] : c); };
    const E = (q) => { let v = 0; for (const k in q.h) v -= q.h[k] * act(k); return q.E + v / (q.n * f); };
    const x = n * f * (E(A) - E(B)); return x > 0 ? 1 - Math.exp(-x / n) : 0;
  }
  /** What a metal in acid leaves for hydrogen where there is nitrate too: that is what acid attacks it with first. */
  const spare = (m) => 1 / (1 + 40 * (m.c.NO3 || 0) * (m.c.H || 0));
  class Mix {
    constructor(T = 25) { this.n = { W: 0, H: 0 }; this.s = {}; this.T = T; this.c = {}; this.u = {}; this.seen = new Map(); this.ahead = []; this.self = 0; this.fresh = false; }
    /** n mol of a component (or of what it makes in water). */
    add(key, n) { const a = all[key]; for (const c in a.nu) this.n[c] = (this.n[c] || 0) + n * a.nu[c]; this.fresh = false; }
    /** n mol of a solid; spec: its surface, cm² to the gram. */
    solid(key, n, spec = 40, susp = 0) {
      if (!(n > 0)) return; const q = this.s[key] ||= { n: 0, n0: 0, spec, susp: 0 };
      const m = q.n + n; q.spec = (q.spec * q.n + spec * n) / m; q.susp = (q.susp * q.n + susp * n) / m; q.n = m; q.n0 = Math.max(q.n0, m); this.fresh = false;
    }
    clone() { const m = new Mix(this.T); m.n = { ...this.n }; for (const k in this.s) m.s[k] = { ...this.s[k] }; m.u = { ...this.u }; m.wall = this.wall; m.solve(); return m; }
    /** Liters of liquid. */
    get V() { const n = this.n, w = (n.W * MW) / 1000; let v = w > 0 ? w / table(RHO, this.T) : 0; for (const k in n) if (k !== 'W' && n[k] > 0) v += n[k] * (VOL[k] ?? 0.004); return Math.max(0, v); }
    get wet() { return this.V > 2e-5; }
    /** Liters the solids take up at the bottom, with what lies between their grains. */
    get Vs() { let v = 0; for (const k in this.s) if (k !== 'ice') v += (this.s[k].n * solids[k].M) / 1000 / solids[k].rho; return v; }
    /** Grams of everything. */
    get mass() { let m = 0; for (const k in this.n) m += this.n[k] * comps[k].M; for (const k in this.s) m += this.s[k].n * solids[k].M; return m; }
    /** J/°C, its glass (wall) included. */
    get cp() { let c = (this.wall || 0) + this.n.W * 75.3 + (this.n.EtOH || 0) * 112; for (const k in this.n) if (k !== 'W' && k !== 'H' && k !== 'EtOH') c += Math.max(0, this.n[k]) * comps[k].M * 0.6; for (const k in this.s) c += this.s[k].n * solids[k].M * (k === 'ice' ? 2.1 : solids[k].metal ? 0.45 : 0.9); return Math.max(c, 1e-6); }
    /** The heat in what there is, J: only its changes mean something. */
    get heat() { let h = 0; for (const k in this.n) h += this.n[k] * comps[k].h; const V = this.V; for (const k in this.c) { const q = specs[k]; if (q) h += this.c[k] * V * q.dh; } for (const k in this.s) h += this.s[k].n * solids[k].h; return h * 1000; }
    /** Runs fn (which changes what there is) and lets the temperature follow; out: heat (J, as `heat` counts, at this temperature) that left with what left.
        (The heats are for 25 °C: what is warmer holds its heat capacity's worth more.) */
    warm(fn) { const T = this.T, a = this.heat + this.cp * (T - 25), out = fn() || 0; this.solve(); if (this.ok !== false) this.T = clamp(25 + (a - out - this.heat) / this.cp, T - 400, T + 1500); }

    /** ln of the activity coefficient of a charge z here (Davies; no farther than it holds). */
    lg(z) { return -this.A * z * z * ln10; }
    /** Everything that is at once in balance: concentrations of all that is dissolved, mol/L, into this.c. */
    solve() {
      const V = this.V, n = this.n; this.c = {}; this.fresh = true; this.A = 0; this.pH = NaN;
      if (V < 2e-5 || n.W < 1e-4) { this.dryAll?.(); return; }
      const C = ['H'], T = [n.H / V]; for (const k in n) if (k !== 'W' && k !== 'H') { if (n[k] > 1e-13) { C.push(k); T.push(n[k] / V); } else delete n[k]; }
      const at = {}; C.forEach((k, i) => { at[k] = i; });
      const S = [], had = new Set(); for (const k of C) for (const q of compSpecs[k] || []) if (!had.has(q)) { had.add(q); let ok = true; for (const c in q.nu) if (c !== 'W' && at[c] === undefined) ok = false; if (ok) S.push([q, Object.entries(q.nu).filter(([c]) => c !== 'W').map(([c, v]) => [at[c], v])]); }
      const N = C.length, tk = 1 / (this.T + KELVIN) - 1 / 298.15, lk = S.map(([q]) => q.lk * ln10 - ((q.dh * 1000) / R) * tk), z = C.map((k) => comps[k].z);
      const x = new Float64Array(N); C.forEach((k, i) => { x[i] = this.u[k] ?? (k === 'H' ? Math.log(T[0] > 1e-7 ? T[0] : T[0] < -1e-7 ? 1e-14 / -T[0] : 1e-7) : Math.log(T[i])); });
      const c = new Float64Array(N), s = new Float64Array(S.length); let A = this.A0 || 0;
      for (let pass = 0; pass < 6; pass++) {
        const g = (q) => -A * q * q * ln10, lks = S.map(([q, nu], j) => { let v = lk[j] - g(q.z); for (const [i, m] of nu) v += m * g(z[i]); return v; });
        let done = false;
        // A first guess that isn't absurd: no complex may hold much more of a thing than there is.
        for (let k = 0; k < 40; k++) { let any = false; S.forEach(([, nu], j) => { let v = lks[j], w = -1, far = 0; for (const [i, m] of nu) v += m * x[i]; for (const [i, m] of nu) if (m > 0 && T[i] > 0 && (i > 0 || m === 1)) { const o = v - Math.log((2 * T[i]) / m); if (o > far) { far = o; w = i; } } if (w >= 0 && far > 0.7) { const m = nu.find((q) => q[0] === w)[1]; x[w] -= far / m; any = true; } }); if (!any) break; }
        for (let it = 0; it < 160; it++) {
          for (let i = 0; i < N; i++) c[i] = Math.exp(x[i]);
          S.forEach(([, nu], j) => { let v = lks[j]; for (const [i, m] of nu) v += m * x[i]; s[j] = Math.exp(Math.min(v, 60)); });
          const J = [], r = new Float64Array(N), size = new Float64Array(N);
          for (let i = 0; i < N; i++) { J.push(new Float64Array(N)); J[i][i] = c[i]; r[i] = T[i] - c[i]; size[i] = c[i] + Math.abs(T[i]); }
          S.forEach(([, nu], j) => { for (const [i, m] of nu) { r[i] -= m * s[j]; size[i] += Math.abs(m) * s[j]; for (const [k, l] of nu) J[i][k] += m * l * s[j]; } });
          let worst = 0; for (let i = 0; i < N; i++) worst = Math.max(worst, Math.abs(r[i]) / (size[i] + 1e-30));
          if (worst < 1e-10) { done = true; break; }
          const d = lin(J, r); if (!d) break;
          let most = 0; for (let i = 0; i < N; i++) most = Math.max(most, Math.abs(d[i]));
          const k = most > 2.5 ? 2.5 / most : 1; for (let i = 0; i < N; i++) x[i] = clamp(x[i] + k * d[i], -110, 6);
        }
        this.ok = done;
        let I = 0; for (let i = 0; i < N; i++) I += c[i] * z[i] * z[i]; S.forEach(([q], j) => { I += s[j] * q.z * q.z; });
        I = Math.min(I / 2, 0.5); this.I = I; const q = Math.sqrt(I), a = 0.509 * (q / (1 + q) - 0.3 * I);
        if (Math.abs(a - A) < 1e-4) { A = a; break; } A = a;
      }
      this.A = this.A0 = A;
      C.forEach((k, i) => { this.c[k] = c[i]; this.u[k] = x[i]; }); S.forEach(([q], j) => { this.c[q.key] = s[j]; });
      this.pH = -(x[0] / ln10) + A;
    }
    /** ln of how far above (or below 0) its saturation a solid's ions are, for one ion of it. */
    over(q) {
      if (q.ice || !this.wet) return -Infinity;
      let v = 0;
      if (q.sol) {                   // a salt that dissolves well: against its solubility at this temperature, both as amounts in the water
        const m = (table(q.sol, this.T) / q.M) * 10 * (q.nu.W > 0 ? 1 / Math.max(0.2, 1 - (table(q.sol, this.T) / q.M / 100) * q.nu.W * MW) : 1), kg = (this.n.W * MW) / 1000, k = this.V / Math.max(kg, 1e-9);
        if (q.nu.H < 0) { const oh = this.c.OH || 0; let w = Math.log(Math.max(oh * k, 1e-30) / m); for (const c in q.nu) if (c !== 'W' && c !== 'H') w += Math.log(Math.max((this.c[c] || 0) * k, 1e-30) / m); return w / 2; }
        let n = 0; for (const c in q.nu) if (c !== 'W' && c !== 'H') { const have = c === 'SO4' || c === 'CO3' || c === 'Cit' || c === 'Ox' || c === 'Y' || c === 'CrO4' ? this.n[c] / Math.max(kg, 1e-9) : (this.c[c] || 0) * k; v += q.nu[c] * Math.log(Math.max(have, 1e-30) / (q.nu[c] * m)); n += q.nu[c]; }
        if (q.nu.H > 0) { v += 1 * Math.log(Math.max((q.key === 'NaHCO3' ? (this.c.HCO3 || 0) + (this.c.CO2 || 0) : q.key === 'K2Cr2O7' ? 2 * (this.c.Cr2O7 || 0) : this.n.H / Math.max(this.V, 1e-9)) * k, 1e-30) / ((q.key === 'NaHCO3' ? 1 : q.nu.H) * m)); n += 1; }
        return v / n;
      }
      const lk = q.log * ln10 + ((q.dh * 1000) / R) * (1 / (this.T + KELVIN) - 1 / 298.15);
      for (const c in q.nu) if (c !== 'W') { const a = this.c[c]; if (!(a > 0)) return -Infinity; v += q.nu[c] * (Math.log(a) + this.lg(comps[c].z)); }
      return (v - lk) / q.n;
    }
    /** Mol of a solid that would have to come out (or, negative, dissolve) until it is in balance. */
    toEven(q, up) {
      const n = this.n; let most = up ? Infinity : this.s[q.key].n; if (up) for (const c in q.nu) if (c !== 'W' && c !== 'H' && q.nu[c] > 0) most = Math.min(most, (n[c] || 0) / q.nu[c]);
      if (q.nu.W > 0) most = up ? Math.min(most, (0.9 * n.W) / q.nu.W) : most; if (!(most > 1e-14)) return 0;
      const keep = { ...n }, u = { ...this.u }, sign = up ? -1 : 1, to = (x) => { for (const c in q.nu) n[c] = (keep[c] || 0) + sign * x * q.nu[c]; this.solve(); return this.over(q); };
      let a = 0, b = most * (1 - 1e-9), fb = to(b);
      if (up ? fb >= 0 : fb <= 0) a = b; else for (let i = 0; i < (q.sol ? 14 : 22) && b - a > (q.sol ? 2e-3 : 1e-4) * b; i++) { const m = i < 3 ? b * 0.06 + a * 0.94 : (a + b) / 2, f = to(m); if (up ? f > 0 : f < 0) a = m; else b = m; }
      this.n = keep; this.u = u; this.solve();
      return (a + b) / 2;
    }
    take(q, x) { for (const c in q.nu) this.n[c] = (this.n[c] || 0) - x * q.nu[c]; }

    /** cm² of a solid's surface. */
    area(k) { const q = this.s[k]; return q && q.n > 0 ? Math.min(q.n * solids[k].M * q.spec * Math.cbrt(q.n0 / q.n), 5e4) : 0; }
    note(text, sec) { if (text) this.seen.set(text, sec); }

    /**
     * dt seconds go by. env: { stir: 0–1, P: pressure (atm), gas: { gas: mol } over it, head: liters of that, area: cm² of the liquid's surface, t }.
     * What gases come out go into env.out (mol, and bubbles into env.bubbles); what is taken from above is taken from env.gas.
     */
    step(dt, env) {
      if (!this.fresh) this.solve(); this.self *= Math.exp(-dt / 180); const T0 = this.T;
      const stir = 0.35 + 0.65 * (env.stir || 0);
      this.kinetics(dt, env, stir);
      if (this.wet) { this.dissolve(dt, env, stir); this.breathe(dt, env, stir); }
      this.self += Math.max(0, this.T - T0);              // (°C it has warmed itself by lately, for js/danger.js)
      this.phases(dt, env); this.now = env.t; this.brown(dt, env.gas);
      for (const k in this.s) { const q = this.s[k]; if (!(q.n > 1e-10)) delete this.s[k]; else if (q.susp > 0) { const fine = solids[k].fine || q.spec > 3000; q.susp *= Math.exp(-dt / (fine ? 90 : 14) * (env.stir > 0.05 ? 0.02 : 1)); if (!this.wet) q.susp = 0; } if (env.stir > 0.3 && q.spec > 800 && this.wet) q.susp = Math.min(1, q.susp + dt * 0.4); }
      for (const [k, t] of this.seen) if (env.t - t > 3) this.seen.delete(k);
    }
    kinetics(dt, env, stir) {
      const wet = this.wet, list = [];
      for (const r of reacts) {
        if (r.volt || r.dry && r.with === undefined) { let no = false; for (const [, k, g] of r.L) if (!g && solids[k] && !this.s[k]) { no = true; break; } if (no) continue; }
        if (r.dry) { if (!this.s[r.dry] || (r.with && !this.s[r.with]) || (wet && !r.wet) || this.T < r.at - 420 || (r.at > 60 && this.T < 45)) continue; }
        else if (r.burn) { if (!this.s[r.burn] || (wet && !(this.s[r.burn].lit)) || (this.T < r.from && !this.s[r.burn].lit)) continue; }
        else if (!wet) continue;
        else { if ((r.on && !this.s[r.on]) || (r.near && !this.s[r.near])) continue; const all = (Q) => Q.every(([, k]) => solids[k] || k === 'W' || k === 'H' || this.c[k] > 1e-12); if (!all(r.L) && !(r.both && all(r.Q))) continue; }   // (both: it may also begin from its other side)
        list.push(r);
      }
      this.ahead = []; if (!list.length) return;
      const c = (k) => this.c[k] || 0; c.t = (k) => Math.max(0, this.n[k] || 0) / this.V; c.solid = (k) => (this.s[k] ? this.s[k].n : 0);
      let left = dt;
      for (let i = 0; i < 24 && left > 1e-9; i++) {
        const V = this.V; c.w = V > 0 ? this.n.W / V : 0;
        const go = []; let h = left;
        for (const r of list) {
          let v = 0, near = 1; const tk = this.T + KELVIN;
          if (r.dry) v = r.k * Math.exp(-((r.Ea * 1000) / R) * (1 / tk - 1 / (r.at + KELVIN))) * (this.s[r.dry]?.n || 0) / Math.abs(r.sd[r.dry] || 1) * (r.back ? this.takesBack(r, env) : 1);
          else if (r.burn) { const g = r.L.find((q) => q[2]), p = env.gas[g[1]] || 0; v = this.s[r.burn] ? r.k * Math.max(this.s[r.burn].n, 0.02 * this.s[r.burn].n0) * Math.min(1, p / Math.max(env.head / 24.5, 1e-9) / 0.1) : 0; if (v > 0) this.s[r.burn].lit = r.light ? 1 : 0; }
          else { v = r.r(c) * Math.exp(-((r.Ea * 1000) / R) * (1 / tk - 1 / 298.15)); if (r.on) v *= this.area(r.on) * (1 + stir); else if (r.near) v *= this.area(r.near); else v *= V; if (r.volt && v > 0) { near = drive(this, r.volt); v *= near; } else if (r.d.H2 > 0 && r.d.H < 0 && r.on) v *= spare(this); }
          if (!(Math.abs(v) > 1e-13)) continue;
          // how much of it there can be before something runs out
          let most = Infinity; const lim = v > 0 ? 1 : -1;
          for (const k in r.sd) if (r.sd[k] * lim < 0) most = Math.min(most, (this.s[k]?.n || 0) / -(r.sd[k] * lim));
          for (const k in r.d) if (r.d[k] * lim < 0 && k !== 'W' && k !== 'H') most = Math.min(most, Math.max(0, this.n[k] || 0) / -(r.d[k] * lim));
          if (r.d.H * lim < 0 && (lim > 0 ? r.L : r.Q).some((q) => q[1] === 'H')) {   // (only what takes acid itself: lye or water never runs out of H⁺)
            const free = (this.c.H + (this.c.HSO4 || 0) + (this.c.HAc || 0) + (this.c.H2Ox || 0) + (this.c.HOx || 0) + (this.c.H3PO4 || 0) + (this.c.H3Cit || 0) + (this.c.HCrO4 || 0) + 2 * (this.c.Cr2O7 || 0) + (this.c.H2PO4 || 0)) * V; most = Math.min(most, free / -(r.d.H * lim)); }
          for (const k in r.g) if (r.g[k] * lim < 0) most = Math.min(most, (env.gas[k] || 0) / -(r.g[k] * lim));
          if (!(most > 1e-15)) continue; if (i === 0) this.ahead.push([r, v, most]); if (near < 0.6) most *= near;
          go.push([r, v, most]); h = Math.min(h, Math.max((0.12 * most) / Math.abs(v), dt / 24));
        }
        if (!go.length) break;
        this.warm(() => {
          let out = 0;
          for (const [r, v, most] of go) {
            const x = Math.sign(v) * Math.min(Math.abs(v) * h, most * 0.98); if (Math.abs(x) > 1e-12) this.note(x > 0 ? r.text : r.rev, env.t);
            for (const k in r.d) this.n[k] = (this.n[k] || 0) + x * r.d[k];
            for (const k in r.sd) { const y = x * r.sd[k]; if (y > 0) this.solid(k, y, solids[k].fine || k === 'MnO2' ? 9000 : solids[k].metal ? 200 : 300, solids[k].fine || k === 'MnO2' ? 1 : 0); else if (this.s[k]) this.s[k].n = Math.max(0, this.s[k].n + y); }
            for (const k in r.g) { const y = x * r.g[k]; if (y > 0) env.out[k] = (env.out[k] || 0) + y; else env.gas[k] = Math.max(0, (env.gas[k] || 0) + y); out += y * hot(k, this.T); }
            if (r.burn) env.burning = Math.max(env.burning || 0, r.light ? 1 : 0.2);
            if (r.flash) env.fizz = 1;
          }
          return out;
        });
        for (const k in this.s) if (!(this.s[k].n > 1e-11)) delete this.s[k];
        left -= h;
      }
    }
    /** Whether what heat drove apart goes together again: 0–1, from how much of the gas there is and how much the balance has at this temperature
        (its entropy: 160 J/K to the mole of gas). */
    takesBack(r, env) { const g = r.L.find((q) => q[2])[1], p = ((env.gas[g] || 0) / Math.max(env.head, 1e-6)) * 0.082 * (this.T + KELVIN), eq = Math.exp(160 / R - (r.back * 1000) / (R * (this.T + KELVIN))); return p > eq ? 1 - eq / p : 0; }
    /** In the air over it, what comes of nitrogen monoxide: it turns brown. */
    brown(dt, gas) { const n = gas.NO; if (!(n > 1e-9) || !(gas.O2 > 1e-9)) return; const x = Math.min(n, 1.8 * gas.O2) * (1 - Math.exp(-dt * 1.5)); gas.NO -= x; gas.O2 -= x / 2; gas.NO2 = (gas.NO2 || 0) + x; this.note('2 NO + O₂ → 2 NO₂', this.now); }
    /** Solids: dissolving, and coming out. */
    dissolve(dt, env, stir) {
      for (const key in solids) {
        const q = solids[key]; if (!q.nu || q.ice) continue;
        const have = this.s[key]; let can = true; for (const c in q.nu) if (c !== 'W' && c !== 'H' && !(this.n[c] > 1e-12)) { can = false; break; }
        if (!have && !can) continue;
        const o = this.over(q);
        if (o > 1e-4) {
          if (q.made || (q.slow && (!have || this.T < 60))) continue;
          if (!have && o < (q.sol ? 0.12 : 0.03)) continue;                   // (a little above it nothing begins by itself)
          const x = this.toEven(q, true) * (1 - Math.exp(-dt / (q.sol ? 25 / stir : 0.7)));
          if (x > 1e-11) { this.warm(() => { this.take(q, x); this.solid(key, x, q.sol ? 60 : 6000, q.sol ? 0.15 : 1); }); this.note(outText(q), env.t); }
        } else if (have && o < -1e-4) {
          const ac = q.acid ? 1 + q.acid * 100 * (this.c.H || 0) : 1, k = (q.sol ? 1.2e-5 : q.log > 0 ? 3e-7 * Math.min(1e3, 1 + 1e4 * (this.c.H || 0)) : (have.spec > 3000 ? 4 : 1) * (2e-9 * ac + 1e-9)) * stir * 2 * Math.exp(-(30000 / R) * (1 / (this.T + KELVIN) - 1 / 298.15));
          let x = Math.min(k * this.area(key) * (1 - Math.exp(o)) * dt, have.n); if (!(x > 1e-13)) continue;
          if (x > 0.02 * have.n || !q.sol) x = Math.min(x, Math.max(0, this.toEven(q, false)));
          if (x > 1e-13) { const acid = (q.nu.H < 0 || q.acid) && this.c.H > 1e-5; this.warm(() => { this.take(q, -x); have.n -= x; }); if (acid && x / dt > 1e-9) this.note(eqText([[1, key], [q.acid ? 2 : -q.nu.H, 'H']], [...Object.entries(q.nu).filter(([c]) => c !== 'H' && c !== 'W' && c !== 'CO3').map(([c, m]) => [m, c]), ...(q.nu.CO3 ? [[1, 'CO2', true]] : []), [q.acid ? 1 : q.nu.W, 'W']]), env.t); }
        }
      }
    }
    /** Dissolved gases and what is above: each goes to where it is less; more than the pressure holds down comes out in bubbles. */
    breathe(dt, env, stir) {
      const V = this.V, tk = 1 / (this.T + KELVIN) - 1 / 298.15, pw = Math.min(this.steam()[0], 1), all = [];
      let sum = pw;
      const total = Object.values(env.gas).reduce((a, b) => a + b, 0) || 1;
      for (const k in GAS) { const g = gases[k], kh = g.kh * Math.exp(-((g.dh * 1000) / R) * tk), c = this.c[g.aq] || 0, p = c / kh; if (c > 1e-10 || env.gas[k] > 1e-9) { all.push([g, k, kh, c, p]); sum += p; } }
      const over = sum > env.P * 1.03 && sum - pw > 1e-4 && env.P > pw * 1.0001 ? (sum - env.P) / (sum - pw) : 0, moves = [];
      for (const [g, k, kh, c, p] of all) {
        const above = (env.P * (env.gas[k] || 0)) / total, ks = (0.0025 * stir * env.area) / 1000;           // L of water that breathes in a second
        let x = (c - above * kh) * V * (1 - Math.exp((-ks * dt) / V)); if (x < 0) x = Math.max(x, -(env.gas[k] || 0) * 0.5);
        const b = over ? c * over * V * (1 - Math.exp(-dt / 0.5)) : 0; if (b > 0) env.bubbles = (env.bubbles || 0) + b;
        x += b; if (Math.abs(x) > 1e-13) moves.push([g, k, x]);
      }
      if (moves.length) this.warm(() => { let h = 0; for (const [g, k, x] of moves) { this.add(g.aq, -x); if (x > 0) env.out[k] = (env.out[k] || 0) + x; else env.gas[k] += x; h += x * hot(k, this.T); } return h; });
    }
    /** Vapor pressures here, atm: [together, water's, ethanol's]. */
    steam() { const w = Math.max(this.n.W, 0), e = this.n.EtOH || 0; let o = 0; for (const k in this.n) if (k !== 'W' && k !== 'EtOH' && k !== 'H') o += Math.max(0, this.n[k]); const all = w + e + o || 1, [ge, gw] = vanLaar(e / (w + e || 1)), pw = (w / all) * gw * psatW(this.T), pe = e > 0 ? (e / all) * ge * psatE(this.T) : 0; return [pw + pe, pw, pe]; }
    phases(dt, env) {
      const ice = this.s.ice, n = this.n, m = Math.max((n.W * MW) / 1000, 1e-6);
      if (ice || this.T < 0) {
        let o = 0; for (const k in n) if (k !== 'W' && k !== 'H') o += Math.max(0, n[k]); const Tf = Math.max(-40, -1.86 * (o / m));
        if ((ice && Math.abs(this.T - Tf) > 0.01) || (!ice && n.W > 1e-4 && this.T < Tf - 4)) {
          let x = (this.cp * (Tf - this.T)) / 6010; x *= 1 - Math.exp(-dt / (x > 0 ? 5 : 1.5)); x = x > 0 ? Math.min(x, n.W * 0.98) : Math.max(x, -(ice?.n || 0));
          if (Math.abs(x) > 1e-12) this.warm(() => { n.W -= x; if (x > 0) this.solid('ice', x, 5); else ice.n += x; });
        }
      }
      if (n.W < 1e-7 && !(n.EtOH > 1e-7)) return;
      const [p, pw, pe] = this.steam(), total = Object.values(env.gas).reduce((a, b) => a + b, 0) || 1, wet = (0.0009 * env.area * dt) / 1000 / 0.082 / (this.T + KELVIN) * 60;
      // from the surface, into the air above that isn't full of it yet
      let ew = Math.max(0, pw - (env.P * (env.gas.W || 0)) / total) * wet, ee = Math.max(0, pe - (env.P * (env.gas.EtOH || 0)) / total) * wet;
      if (p > env.P) {                       // boiling: whatever heat is above the boiling point goes into steam
        const lat = 1000 * ((pw * 44) + pe * 42) / p, dT = Math.min(8, (this.T + KELVIN) * Math.log(p / env.P) * ((R * (this.T + KELVIN)) / 41000)), N = (this.cp * dT) / lat * (1 - Math.exp(-dt / 0.15));
        ew += (N * pw) / p; ee += (N * pe) / p; env.boil = N / dt;
      }
      ew = Math.min(ew, Math.max(0, n.W) * 0.9); ee = Math.min(ee, (n.EtOH || 0) * 0.9);
      if (ew + ee > 1e-13) this.warm(() => { n.W -= ew; if (ee) n.EtOH -= ee; env.out.W = (env.out.W || 0) + ew; if (ee) env.out.EtOH = (env.out.EtOH || 0) + ee; return ew * hot('W', this.T) + ee * hot('EtOH', this.T); });
      if (n.W < 3e-4 && !(n.EtOH > 1e-4)) this.dryUp();
    }
    /** The last of the water is gone: what was dissolved is left as crystals. */
    dryUp() {
      const n = this.n; let any = false; for (const k in n) if (k !== 'W' && k !== 'H' && n[k] > 1e-7) any = true; if (!any) return;
      this.warm(() => { const order = Object.values(solids).filter((q) => q.nu && !q.ice && !q.metal && !(q.nu.W > 0)).sort((a, b) => (a.log ?? 9) - (b.log ?? 9)); for (const q of order) { let x = Infinity; for (const c in q.nu) if (c !== 'W' && c !== 'H') x = Math.min(x, (n[c] || 0) / q.nu[c]); if (q.nu.H > 0) x = Math.min(x, Math.max(0, n.H) / q.nu.H); if (q.nu.H < 0) x = Math.min(x, Math.max(0, -n.H) / -q.nu.H); if (x > 1e-9 && x < Infinity) { this.take(q, x); this.solid(q.key, x, 120); } } });
      if (n.W < 0) n.W = 0;
    }
    /** Part (0–1) of what is in it, taken out as another Mix: the liquid with what floats in it (and, solids, what lies at the bottom). */
    part(k, lying = 0, liquid = 1) {
      const m = new Mix(this.T); for (const c in this.n) { m.n[c] = this.n[c] * k * liquid; this.n[c] -= m.n[c]; }
      for (const s in this.s) { const q = this.s[s], x = q.n * clamp(s === 'ice' ? lying : k * liquid * q.susp + lying * (1 - q.susp), 0, 1); if (x > 1e-13) { m.solid(s, x, q.spec, lying ? q.susp : 1); q.n -= x; if (q.n < 1e-12) delete this.s[s]; } }
      m.u = { ...this.u }; m.solve(); this.fresh = false; return m;
    }
    /** Another Mix poured into this one. */
    pour(m, t = 0) {
      const before = {}, V1 = this.V, V2 = m.V; if (!this.fresh) this.solve(); if (!m.fresh) m.solve();
      for (const [c, v] of [[this.c, V1], [m.c, V2]]) for (const k in c) before[k] = (before[k] || 0) + c[k] * v;
      const c1 = this.cp, c2 = m.cp, h = this.heat + m.heat + c1 * (this.T - 25) + c2 * (m.T - 25); this.T = (this.T * c1 + m.T * c2) / (c1 + c2);
      for (const c in m.n) this.n[c] = (this.n[c] || 0) + m.n[c]; for (const s in m.s) this.solid(s, m.s[s].n, m.s[s].spec, m.s[s].susp);
      if (!Object.keys(this.u).length) this.u = { ...m.u };
      this.solve(); const mixed = this.T; this.T = clamp(25 + (h - this.heat) / this.cp, this.T - 300, this.T + 600); this.self = Math.max(this.self, m.self * 0.5) + Math.max(0, this.T - mixed);
      // what of it was a reaction: anything there is now more or less of than was poured together
      const V = this.V, d = (k) => (this.c[k] || 0) * V - (before[k] || 0), big = (x, of) => Math.abs(x) > 1e-9 && Math.abs(x) > 0.02 * of;
      if (d('H') < 0 && d('OH') < 0 && big(d('OH'), Math.max(before.OH || 0, 1e-9)) && -d('H') > 1e-9) this.note(eqText([[1, 'H'], [1, 'OH']], [[1, 'W']]), t);
      for (const [a, b] of [['HAc', 'Ac'], ['HCO3', 'CO3'], ['NH4', 'NH3'], ['HSO3', 'SO3'], ['H2PO4', 'HPO4'], ['HPO4', 'PO4'], ['CO2', 'HCO3']]) {
        const x = d(a), y = d(b); if (!(big(x, V * (this.c[a] || 0) + 1e-9) && x * y < 0)) continue;
        const w = a === 'CO2' ? [[1, 'W']] : [];
        if (x < 0) this.note(eqText([[1, a], [1, 'OH']], [[1, b], ...(w.length ? [] : [[1, 'W']])]), t); else this.note(eqText([[1, b], [1, 'H']], [[1, a], ...w]), t);
      }
      for (const k of ['CuA4', 'AgA2', 'ZnA4', 'NiA6', 'FeS', 'CaY', 'MgY', 'ZnY', 'CuY', 'StI', 'AlO4', 'ZnO4', 'AgS2', 'Cr2O7', 'CoCl4', 'I3']) if (this.c[k] && d(k) > 1e-9 && d(k) > 0.02 * this.c[k] * V) this.note(madeText(k), t);
    }
    /** Absorbance to the cm at a wavelength. */
    absorb(lam) { let a = 0; for (const k in this.c) { const b = all[k].bands; if (b && this.c[k] > 1e-10) a += this.c[k] * bandSum(b, lam); } return a; }
    /** What a depth of cm of it looks like in white light: { rgb: [r, g, b] 0–1 (what gets through), cloud: 0–1, dust: its color }. */
    look(cm, back) {
      const t = []; for (let i = 0; i < LAMS.length; i++) { let a = 0; for (const k in this.c) { const e = epsOf(k); if (e && this.c[k] > 1e-10) a += this.c[k] * e[i]; } t.push(10 ** (-a * cm)); }
      let g = 0, w = 0, col = [0, 0, 0]; const V = Math.max(this.V, 1e-6);
      for (const k in this.s) { const q = this.s[k]; if (!(q.susp > 0.001)) continue; const m = (q.n * solids[k].M * q.susp) / V; g += m; const h = hex(solids[k].col); for (let i = 0; i < 3; i++) col[i] += h[i] * m; w += m; }
      return { rgb: toRGB(t), cloud: 1 - Math.exp((-g * cm) / 1.1), dust: w ? col.map((x) => x / w) : [1, 1, 1] };
    }
    /** All that is in it: [{ key, text, c (mol/L), solid, n }], most first. */
    list() {
      const out = []; for (const k in this.c) if (this.c[k] > 1e-9 && k !== 'W') out.push({ key: k, text: label(k), c: this.c[k], n: this.c[k] * this.V });
      out.sort((a, b) => b.c - a.c); return [...Object.keys(this.s).map((k) => ({ key: k, text: label(k), solid: true, n: this.s[k].n, g: this.s[k].n * solids[k].M })), ...out];
    }
    /** What would happen in reality with what is in it, but isn't modeled: [{ kind: 'none', 'rough' or 'heat', text }]. more: solids that stand in it (electrodes). */
    gaps(more = []) {
      const out = [], V = this.V, wet = V > 2e-5, T = this.T;
      if (wet) for (const r of missing) {
        const text = []; let ok = true;
        for (const L of r.need) { const q = L.find((w) => (w.k === 'T' ? T > w.min : solids[w.k] && !w.all ? more.includes(w.k) || this.s[w.k]?.n > 1e-6 : w.most ? (this.c[w.k] || 0) < w.most : this.has(w) > w.min)); if (!q) { ok = false; break; } if (!q.most && q.k !== 'T') text.push(all[q.k].name || all[q.k].text); }
        if (ok) out.push({ kind: r.kind, text: text.join(' + ') });
      } else for (const k in this.s) if (T > UNHEATED[k] && this.s[k].n > 1e-6) out.push({ kind: 'heat', text: label(k) });
      return out;
    }
    /** mol/L of something for `gaps`: metal ions and what water makes free, the rest with all it is bound in. */
    has({ k, all: solidToo }) {
      const c = this.c[k] || 0, q = comps[k]; if (!q || k === 'H' || q.z > 0) { let n = 0; if (solidToo) for (const s in this.s) if (/OH/.test(solids[s].f) && solids[s].nu?.[k] && Object.keys(solids[s].nu).every((x) => x === k || x === 'W' || x === 'H')) n += this.s[s].n * solids[s].nu[k]; return c + n / this.V; }
      return Math.max(0, this.n[k] || 0) / this.V;
    }
    /** S/m, from the ions' own conductivities. */
    get sigma() { let s = 0; for (const k in this.c) { const z = all[k].z; if (z) s += this.c[k] * (LAMBDA[k] ?? 55 * Math.abs(z)); } return (s * 0.1 * Math.exp(-0.6 * Math.sqrt(this.I || 0))) * (1 + 0.02 * (this.T - 25)); }
  }
  const LAMBDA = { H: 349.8, OH: 198, Na: 50.1, K: 73.5, NH4: 73.5, Ag: 61.9, Mg: 106, Ca: 119, Ba: 127.2, Cu: 107.2, Zn: 105.6, Cl: 76.3, Br: 78.1, I: 76.8, NO3: 71.4, SO4: 160, CO3: 138.6, HCO3: 44.5, Ac: 40.9, Li: 38.7, HSO4: 52, MnO4: 61.3 };
  const label = (k) => { const a = all[k]; return a.name && !a.z ? a.name : a.name && a.bands ? a.name : a.text; };
  const madeText = (k) => { const q = specs[k], L = [], Q = [[1, k]]; let h = q.nu.H || 0, w = q.nu.W || 0; const am = q.nu.NH4 || 0; for (const c in q.nu) { if (c === 'H' || c === 'W') continue; if (c === 'NH4') { L.push([am, 'NH3']); h += am; } else L.push([q.nu[c], c]); } if (h > 0) L.push([h, 'H']); else if (h < 0) { L.push([-h, 'OH']); w += h; } if (w < 0) Q.push([-w, 'W']); return eqText(L, Q, '⇌'); };

  /** Solves J d = r (small, dense, with pivots). */
  function lin(J, r) {
    const n = r.length, b = Float64Array.from(r);
    for (let i = 0; i < n; i++) {
      let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(J[k][i]) > Math.abs(J[p][i])) p = k;
      if (!(Math.abs(J[p][i]) > 1e-300)) return null; if (p !== i) { [J[i], J[p]] = [J[p], J[i]]; [b[i], b[p]] = [b[p], b[i]]; }
      for (let k = i + 1; k < n; k++) { const f = J[k][i] / J[i][i]; if (!f) continue; for (let j = i; j < n; j++) J[k][j] -= f * J[i][j]; b[k] -= f * b[i]; }
    }
    for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) b[i] -= J[i][j] * b[j]; b[i] /= J[i][i]; if (!Number.isFinite(b[i])) return null; }
    return b;
  }

  /* ---------- color ---------- */
  const bandAt = ([l0, e, w], lam) => { const s = (1e7 * w) / (l0 * l0), d = 1e7 / lam - 1e7 / l0; return e * Math.exp(-4 * Math.LN2 * (d / s) ** 2); };
  const bandSum = (b, lam) => b.reduce((s, q) => s + bandAt(q, lam), 0);
  const LAMS = Array.from({ length: 21 }, (_, i) => 400 + i * 15), epsTab = {};
  const epsOf = (k) => (epsTab[k] ??= all[k].bands ? LAMS.map((l) => bandSum(all[k].bands, l)) : 0);
  // (the eye's three curves, as sums of Gaussians: Wyman, Sloan and Shirley 2013)
  const G = (x, m, a, b) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
  const EYE = LAMS.map((l) => [0.362 * G(l, 442, 0.0624, 0.0374) + 1.056 * G(l, 599.8, 0.0264, 0.0323) - 0.065 * G(l, 501.1, 0.049, 0.0382), 0.821 * G(l, 568.8, 0.0213, 0.0247) + 0.286 * G(l, 530.9, 0.0613, 0.0322), 1.217 * G(l, 437, 0.0845, 0.0278) + 0.681 * G(l, 459, 0.0385, 0.0725)]);
  const white = [0, 1, 2].map((i) => EYE.reduce((s, e) => s + e[i], 0));
  const lin2s = (v) => { v = clamp(v, 0, 1); return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055; };
  function toRGB(t) {
    const [X, Y, Z] = [0, 1, 2].map((i) => (EYE.reduce((s, e, k) => s + e[i] * t[k], 0) / white[i]) * [0.9505, 1, 1.089][i]);
    const a = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z], lo = Math.min(...a, 0), k = lo < 0 ? Y / (Y - lo) : 1;   // (what a screen can't show is brought in towards grey)
    return a.map((v) => lin2s(Y + (v - Y) * k));
  }
  const hexes = {}, hex = (h) => (hexes[h] ??= [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));

  /** Puts something from the shelf into a Mix. row: { s: what, a: how much, u: its unit }; V: liters of liquid it is asked for in (mol/L). */
  function stock(mix, row, V, fine) {
    const q = SHELF[row.s]; if (!q || !(row.a > 0)) return;
    if (row.u === 'mL') { const g = row.a * q.rho; for (const k in q.put) mix.add(k, (g / q.M) * q.put[k]); return; }
    if (q.as === 'ice') { const c = mix.cp, T = mix.T; mix.solid('ice', row.a / MW, 5); mix.T = (c * T) / mix.cp; return; }          // (it comes at 0 °C)
    if (row.u === 'g') { const s = solids[q.as]; mix.solid(q.as, row.a / s.M, s.metal ? (fine ? 300 : 12) : fine === 0 ? 8 : s.log !== undefined || !s.nu ? 400 : 60); return; }
    const n = row.u === 'drops' ? row.a * q.drop : row.a * V;
    if (q.as) { const nu = solids[q.as].nu; for (const c in nu) if (c !== 'W' || nu.W < 0) mix.n[c] = (mix.n[c] || 0) + n * nu[c]; else mix.n.W += n * nu[c]; } else for (const k in q.put) mix.add(k, n * q.put[k]);
    mix.fresh = false;
  }
  /** The most of it there can be in water at 20 °C, mol/L. */
  const mostOf = (s) => { const q = SHELF[s]; if (q.most) return q.most; const d = solids[q.as]; if (!d?.sol) return 1; const g = table(d.sol, 20); return +((g / d.M) / ((100 + g * 0.55) / 1000)).toPrecision(2); };

  /** The equations whose speed is only an estimate (js/react.js). */
  const guessed = new Set(reacts.filter((r) => r.est).flatMap((r) => [r.text, r.rev]));

  return { Mix, guessed, all, comps, specs, solids, gases, reacts, missing, atoms, massOf, pretty, terms, eqText, label, stock, mostOf, psatW, bandSum, toRGB, LAMS, KELVIN, F, R, table, hex, lin };
})();
