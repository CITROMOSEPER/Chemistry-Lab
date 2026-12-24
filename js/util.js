'use strict';
// Namespace shared with the modules ported from Whiteboard (p2p.js, qr.js, pdf.js).
window.WB = window.WB || {};
// Shared helpers: SI formatting/parsing, springs, ids.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

let idCounter = 0;
const uid = () =>
  Date.now().toString(36).slice(-4) + (idCounter++).toString(36) + Math.random().toString(36).slice(2, 6);

const rmQuery = matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = { value: rmQuery.matches };
rmQuery.addEventListener?.('change', (e) => (reducedMotion.value = e.matches));

const PREFIX = [
  [1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''],
  [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f'],
];

/** Format a number with an SI prefix: 4700 -> "4.7 kΩ" */
function fmtSI(v, unit = '', digits = 3, space = true) {
  if (v === undefined || v === null || !Number.isFinite(v)) return '—';
  const sp = space ? ' ' : '';
  const a = Math.abs(v);
  if (a < 1e-15) return `0${sp}${unit}`;
  for (let i = 0; i < PREFIX.length; i++) {
    const [m, p] = PREFIX[i];
    if (a >= m * 0.99995 || i === PREFIX.length - 1) {
      let s = Number((v / m).toPrecision(digits));
      if (Math.abs(s) >= 1000 && i > 0) {
        s = Number((v / PREFIX[i - 1][0]).toPrecision(digits));
        return `${s}${sp}${PREFIX[i - 1][1]}${unit}`;
      }
      return `${s}${sp}${p}${unit}`;
    }
  }
  return String(v);
}

/* Units that read better without a prefix (0.25 m, not 250 mm; 0.5 kg, never 500 mkg). */
const BARE = new Set(['m', 'kg', 'm/s', 'm/s²', 'rad/s', '°', 'rpm', '1/s', 'mm', '×', '%', 'kg·m²', '', 'nm', 'µm', 'mW/cm²', 'mol/L', 'mL', 'mT', 'mrad', '1/mm', 'nm/mm', '°C', 'K', 'MPa', 'rad/(T·m)', 'g', 'kPa', 'mS/cm', 'mL/min', 'cm', 'mg', 'L', 'drops', 'min']);
/** A quantity: 0.25 "m" -> "0.25 m", 1200 "N/m" -> "1.2 kN/m" */
function fmtQ(v, unit = '', digits = 3) {
  if (!Number.isFinite(v)) return '—';
  if (unit === 'mol/L' && Math.abs(v) < 1e-3) return Math.abs(v) < 1e-12 ? '0 mol/L' : fmtSI(v, unit, digits);
  if (unit === 'mW') return Math.abs(v) < 1e-12 ? '0 mW' : fmtSI(v / 1000, 'W', digits);
  if (!BARE.has(unit)) return Math.abs(v) < 1e-9 ? `0 ${unit}` : fmtSI(v, unit, digits);
  const a = Math.abs(v);
  if (a < 5e-7) return `0${unit === '°' || unit === '×' ? '' : ' '}${unit}`.trim();
  const s = a >= 1e6 || a < 1e-4 ? v.toExponential(2).replace('e+', 'e') : String(a >= 1000 ? Math.round(v) : Number(v.toPrecision(digits)));
  return `${s}${unit === '°' || unit === '×' ? '' : ' '}${unit}`.trim();
}
/** A number as it is typed: 0.25, 1500 */
const fmtEdit = (v) => (Math.abs(v) >= 1e7 || (v && Math.abs(v) < 1e-5) ? Number(v.toPrecision(6)).toExponential().replace('e+', 'e') : String(Number((+v).toPrecision(7))));

/* What may follow a number in a field, by the field's unit: "25 cm" and "0.25" are the same length. */
const ALSO = { mm: { nm: 1e-6, 'µm': 1e-3, um: 1e-3, mm: 1, cm: 10, m: 1000 }, 'µm': { nm: 1e-3, 'µm': 1, um: 1, mm: 1000 }, nm: { nm: 1, 'µm': 1000, um: 1000 }, mW: { nW: 1e-6, 'µW': 1e-3, uW: 1e-3, mW: 1, W: 1000 }, V: { mV: 1e-3, V: 1, kV: 1000 }, A: { mA: 1e-3, A: 1 }, mT: { mT: 1, T: 1000 }, 'mol/L': { 'mmol/L': 1e-3, mM: 1e-3, M: 1, 'mol/L': 1 }, m: { mm: 1e-3, cm: 1e-2, dm: 0.1, m: 1, km: 1e3, in: 0.0254, ft: 0.3048 }, kg: { mg: 1e-6, g: 1e-3, dkg: 0.01, kg: 1, t: 1e3 }, s: { ms: 1e-3, 'µs': 1e-6, us: 1e-6, s: 1 } };
function parseQ(s, unit = '') {
  if (typeof s === 'number') return s;
  const m = String(s).trim().replace(',', '.').replace('−', '-').match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*(.*)$/);
  if (!m) return NaN;
  const v = parseFloat(m[1]), t = m[2].trim();
  if (!t || t === unit) return v;
  if (ALSO[unit]?.[t] !== undefined) return v * ALSO[unit][t];
  const p = { k: 1e3, M: 1e6, G: 1e9, m: 1e-3 }[t[0]];
  return p && (t.length === 1 || t.slice(1) === unit) ? v * p : NaN;
}

function fmtTime(t) {
  if (t < 1e-3) return fmtSI(t, 's');
  if (t < 60) return `${t.toFixed(t < 1 ? 3 : 2)} s`;
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
}

/**
 * Spring with Apple-style parameters (damping ratio + response in seconds).
 * Always animates from the current value and keeps velocity on retarget,
 * so it can be interrupted at any moment.
 */
class Spring {
  constructor(value = 0, { response = 0.35, damping = 1 } = {}) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.configure(response, damping);
  }
  configure(response, damping) {
    this.k = (2 * Math.PI / response) ** 2;
    this.c = (4 * Math.PI * damping) / response;
  }
  set(v) { this.value = this.target = v; this.velocity = 0; }
  to(target, velocity) {
    this.target = target;
    if (velocity !== undefined) this.velocity = velocity;
    if (reducedMotion.value) this.set(target);
  }
  get done() {
    return Math.abs(this.value - this.target) < 1e-3 && Math.abs(this.velocity) < 1e-2;
  }
  step(dt) {
    if (this.done) { this.value = this.target; this.velocity = 0; return false; }
    dt = Math.min(dt, 0.05);
    const n = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.value - this.target) - this.c * this.velocity;
      this.velocity += a * h;
      this.value += this.velocity * h;
    }
    return true;
  }
}

/** Apple's momentum projection (decelerationRate per ms). */
const project = (v, d = 0.998) => (v / 1000) * d / (1 - d);

/** Rubber-band resistance past a boundary. */
const rubberband = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
