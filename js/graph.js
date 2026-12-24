'use strict';
// The graph: anything a part can tell (js/parts.js, measures) against time, as many traces as you like. Traces of
// one unit share an axis: the first unit's is at the left, the second's at the right, more have none of their own
// (or, side by side, each trace has a band to itself). Grown from Circuit Lab's oscilloscope.

const PALETTE = ['#ff9f0a', '#0a84ff', '#30d158', '#ff375f', '#bf5af2', '#64d2ff', '#ffd60a', '#ac8e68'];
const SCOPE_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';

class Scope {
  constructor(canvas, app) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.app = app;
    this.traces = [];
    this.timeDiv = 10;                 // seconds per division
    this.frozen = false;
    this.cap = 6000;
    this.t = new Float64Array(this.cap);
    this.n = 0; this.head = 0;
    this.lastT = -Infinity;
    this.cursor = null;
    new ResizeObserver(() => { this.dirty = true; }).observe(canvas);
    canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); this.cursor = e.clientX - r.left; this.dirty = true; });
    canvas.addEventListener('pointerleave', () => { this.cursor = null; this.dirty = true; });
  }

  has(id, kind) { return this.traces.some((t) => t.id === id && t.kind === kind); }
  add(id, kind) {
    if (this.has(id, kind)) return false;
    const used = new Set(this.traces.map((t) => t.color));
    const color = PALETTE.find((c) => !used.has(c)) || PALETTE[this.traces.length % PALETTE.length];
    // (what the others have drawn stays; the new one starts now)
    this.traces.push({ id, kind, color, data: new Float64Array(this.cap).fill(NaN) });
    this.dirty = true;
    return true;
  }
  remove(i) { this.traces.splice(i, 1); this.dirty = true; }
  clear() { this.n = 0; this.head = 0; this.lastT = -Infinity; for (const t of this.traces) t.data.fill(NaN); this.dirty = true; }

  serialize() { return { timeDiv: this.timeDiv, ...(this.split ? { split: true } : {}), traces: this.traces.map((t) => ({ id: t.id, kind: t.kind })) }; }
  load(s) {
    this.traces = [];
    if (!s || typeof s !== 'object') return;
    if (Number.isFinite(s.timeDiv) && s.timeDiv > 0) this.timeDiv = clamp(s.timeDiv, 0.1, 600);
    this.split = !!s.split;
    this.app.showScopeSplit?.();
    const dd = document.getElementById('scope-tdiv');
    if (dd && dd.setValue) dd.setValue(this.timeDiv);
    for (const t of (Array.isArray(s.traces) ? s.traces : []).slice(0, 24)) if (t && this.measureOf(t)) this.add(t.id, t.kind);
  }
  /** What a trace shows: its definition (js/parts.js, measures), or null when there is no such thing. */
  measureOf(t) {
    if (t.id === '_world') return null;
    const c = this.app.net?.els.get(t.id)?.c;
    return (c && TYPES[c.type].measures?.find((m) => m.key === t.kind)) || null;
  }
  unitOf(t) { return this.measureOf(t)?.unit || ''; }
  value(t) {
    const m = this.measureOf(t);
    if (!m) return NaN;
    return m.get(this.app.net.els.get(t.id), this.app.world);
  }
  /** Takes away the traces of parts that are gone. */
  sync() {
    const before = this.traces.length;
    this.traces = this.traces.filter((t) => this.measureOf(t));
    if (this.traces.length !== before) { this.dirty = true; return true; }
    return false;
  }

  /** A moment of the motion: kept when it is far enough from the last to show. */
  sample(time) {
    if (this.frozen || !this.traces.length) return;
    if (time < this.lastT) this.lastT = -Infinity;
    if (time - this.lastT < (this.timeDiv * 10) / (this.cap * 0.45) - 1e-12) return;
    this.lastT = time;
    const i = this.head;
    this.t[i] = time;
    for (const tr of this.traces) tr.data[i] = this.value(tr);
    this.head = (i + 1) % this.cap;
    if (this.n < this.cap) this.n++;
    this.dirty = true;
  }
  order() { return Array.from({ length: this.n }, (_, k) => (this.head - this.n + k + this.cap) % this.cap); }

  labelOf(tr) {
    const m = this.measureOf(tr), t = (s) => (WB.l10n ? WB.l10n.t(s) : s);
    if (!m) return '?';
    const c = this.app.net.els.get(tr.id).c;
    return `${c.name || t(TYPES[c.type].name)} ${t(m.label)}`;
  }
  /** The traces as a table, for a spreadsheet. */
  csv() {
    const q = (s) => `"${s.replace(/"/g, '""')}"`, rows = [[q('t (s)'), ...this.traces.map((t) => q(`${this.labelOf(t)} (${this.unitOf(t)})`))].join(',')];
    for (const i of this.order()) rows.push([+this.t[i].toFixed(9), ...this.traces.map((t) => (Number.isFinite(t.data[i]) ? +t.data[i].toPrecision(9) : ''))].join(','));
    return rows.join('\r\n') + '\r\n';
  }

  render() {
    const cv = this.cv, ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim();
    const grid = v('--scope-grid'), ink = v('--ink-2'), ink1 = v('--ink');
    const split = this.split && this.traces.length > 1;
    const L = 64, R = split ? 150 : 64, T = 8, B = 20, pw = W - L - R, ph = H - T - B;
    if (pw < 40 || ph < 20) return;

    const span = this.timeDiv * 10, now = this.n ? this.t[(this.head - 1 + this.cap) % this.cap] : 0, t0 = Math.max(0, now - span);
    ctx.strokeStyle = grid; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) { const x = Math.round(L + (pw * i) / 10) + 0.5; ctx.moveTo(x, T); ctx.lineTo(x, T + ph); }
    if (!split) for (let i = 0; i <= 8; i++) { const y = Math.round(T + (ph * i) / 8) + 0.5; ctx.moveTo(L, y); ctx.lineTo(L + pw, y); }
    ctx.stroke();
    ctx.font = `500 10.5px ${SCOPE_FONT}`; ctx.fillStyle = ink; ctx.textBaseline = 'top';
    ctx.textAlign = 'left'; ctx.fillText(fmtTime(t0), L, T + ph + 5);
    ctx.textAlign = 'right'; ctx.fillText(`${fmtSI(this.timeDiv, 's')}/div`, L + pw, T + ph + 5);
    if (!this.traces.length) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `500 13px ${SCOPE_FONT}`;
      ctx.fillText('Select a part and press the wave beside one of its live values', L + pw / 2, T + ph / 2);
      return;
    }

    const idx = this.order().filter((i) => this.t[i] >= t0 - 1e-12);
    const rangeOf = (list) => {
      let lo = Infinity, hi = -Infinity;
      for (const tr of list) for (const i of idx) { const q = tr.data[i]; if (q < lo) lo = q; if (q > hi) hi = q; }
      return Number.isFinite(lo) ? [lo, hi] : null;
    };
    const line = (tr, y0, h, lo, hi) => {
      ctx.save(); ctx.beginPath(); ctx.rect(L, y0, pw, h); ctx.clip();
      ctx.strokeStyle = tr.color; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.beginPath();
      let on = false;
      for (const i of idx) { const q = tr.data[i]; if (!Number.isFinite(q)) { on = false; continue; } const x = L + ((this.t[i] - t0) / span) * pw, y = y0 + h - ((q - lo) / (hi - lo)) * h; if (on) ctx.lineTo(x, y); else ctx.moveTo(x, y); on = true; }
      ctx.stroke(); ctx.restore();
    };
    if (split) {
      const n = this.traces.length, bh = ph / n;
      this.traces.forEach((tr, k) => {
        const y0 = T + k * bh, unit = this.unitOf(tr);
        let [lo, hi] = rangeOf([tr]) || [0, 1];
        if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) { const m = Math.abs(hi) || 1; lo -= m * 0.5; hi += m * 0.5; }
        const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
        ctx.strokeStyle = grid; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(L, Math.round(y0 + bh) + 0.5); ctx.lineTo(L + pw, Math.round(y0 + bh) + 0.5); ctx.stroke();
        ctx.fillStyle = ink; ctx.font = `500 10px ${SCOPE_FONT}`; ctx.textAlign = 'right';
        ctx.textBaseline = 'top'; ctx.fillText(fmtQ(hi, unit), L - 6, y0 + 2);
        ctx.textBaseline = 'bottom'; ctx.fillText(fmtQ(lo, unit), L - 6, y0 + bh - 2);
        ctx.fillStyle = tr.color; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = `600 10.5px ${SCOPE_FONT}`;
        ctx.fillText(this.labelOf(tr), L + pw + 6, y0 + 3, R - 10);
        line(tr, y0, bh, lo, hi);
      });
    } else {
      const units = [...new Set(this.traces.map((t) => this.unitOf(t)))];
      units.forEach((unit, k) => {
        const list = this.traces.filter((t) => this.unitOf(t) === unit), r = rangeOf(list) || [0, 1];
        const [lo, hi] = niceRange(r[0], r[1]);
        if (k < 2) {
          ctx.textAlign = k ? 'left' : 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = units.length > 1 && list.length === 1 ? list[0].color : ink; ctx.font = `500 10.5px ${SCOPE_FONT}`;
          for (let i = 0; i <= 4; i++) ctx.fillText(fmtQ(hi - ((hi - lo) * i) / 4, unit), k ? L + pw + 6 : L - 6, T + (ph * i) / 4);
        }
        for (const tr of list) line(tr, T, ph, lo, hi);
      });
    }

    // the values under the pointer
    if (this.cursor !== null && this.cursor >= L && this.cursor <= L + pw && idx.length) {
      const tc = t0 + ((this.cursor - L) / pw) * span;
      let best = idx[0], bd = Infinity;
      for (const i of idx) { const d = Math.abs(this.t[i] - tc); if (d < bd) { bd = d; best = i; } }
      const x = L + ((this.t[best] - t0) / span) * pw;
      ctx.strokeStyle = ink; ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.moveTo(x + 0.5, T); ctx.lineTo(x + 0.5, T + ph); ctx.stroke();
      ctx.globalAlpha = 1;
      const lines = [[fmtTime(this.t[best]), ink1], ...this.traces.map((tr) => [`${this.labelOf(tr)}: ${fmtQ(tr.data[best], this.unitOf(tr))}`, tr.color])];
      ctx.font = `500 11px ${SCOPE_FONT}`;
      const w = Math.max(...lines.map((l) => ctx.measureText(l[0]).width)) + 14, bx = x + w + 12 > L + pw ? x - w - 8 : x + 8;
      ctx.fillStyle = v('--tip');
      ctx.beginPath(); ctx.roundRect(bx, T + 4, w, lines.length * 15 + 8, 7); ctx.fill();
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      lines.forEach(([s, c], i) => { ctx.fillStyle = c; ctx.fillText(s, bx + 7, T + 9 + i * 15); });
    }
  }
}

function niceCeil(v) {
  const e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e;
}
/** Round limits for an axis: with zero in it, unless what is shown lies far from it. */
function niceRange(lo, hi) {
  if (Math.max(Math.abs(lo), Math.abs(hi)) < 1e-6) return [0, 1];
  const most = Math.max(Math.abs(lo), Math.abs(hi)) || 1;
  if (hi - lo > most * 0.25 || hi - lo < 1e-9 * most) { if (lo > 0) lo = 0; if (hi < 0) hi = 0; const n = niceCeil(Math.max(Math.abs(lo), Math.abs(hi)) || 1); return lo < -1e-3 * n ? [-n, hi > 1e-3 * n ? n : 0] : [0, n]; }
  const s = niceCeil((hi - lo) / 4), a = Math.floor(lo / s) * s;
  return [a, a + s * Math.max(4, Math.ceil((hi - a) / s))];
}
