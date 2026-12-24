'use strict';
// Measurements: a table of readings, as in a student lab. Each column is a value of a part that can be set, or one it shows, or the time.
// A row is written down by hand; or by itself while it runs, whenever one column has changed enough (auto); or many by a sweep: one value
// goes from here to there, and each time everything begins anew and runs for a while (wait). res: what came of it, in a line. Under it the
// curve, and the straight line that fits it best. It is a part of the scene (settings.table), so it is saved and undone.

/** The time, as if it were a part. */
const CLOCK = { id: '_world', type: '_time', name: '', props: {} }, CLOCK_MEASURE = { key: 't', label: 'Time', unit: 's', get: (el, w) => w.t };
/** Whatever a file says a table is → a valid one, or null. */
function validTable(t) {
  if (!t || typeof t !== 'object' || !Array.isArray(t.cols)) return null;
  const cols = t.cols.filter((c) => c && typeof c.id === 'string' && c.id.length <= 64 && typeof c.k === 'string' && c.k.length <= 12).slice(0, 8).map((c) => ({ id: c.id, k: c.k, ...(c.m ? { m: 1 } : {}) }));
  if (!cols.length) return null;
  const rows = (Array.isArray(t.rows) ? t.rows : []).filter(Array.isArray).slice(0, 2000).map((r) => cols.map((_, i) => (Number.isFinite(r[i]) ? r[i] : null)));
  const w = t.sweep, sweep = w && Number.isInteger(w.i) && [w.a, w.b].every(Number.isFinite) ? { i: clamp(w.i, 0, 7), a: w.a, b: w.b, n: clamp(Math.round(w.n) || 11, 2, 200) } : null;
  const o = t.auto, auto = o && Number.isInteger(o.i) && o.step > 0 ? { i: clamp(o.i, 0, 7), step: +o.step, ...(o.on ? { on: 1 } : {}) } : null;
  return { cols, rows, ...(typeof t.res === 'string' && t.res ? { res: t.res.slice(0, 160) } : {}), ...(auto ? { auto } : {}), ...(t.wait > 0 ? { wait: clamp(+t.wait, 0, 36000) } : {}), ...(t.fit ? { fit: 1 } : {}), ...(sweep ? { sweep } : {}) };
}

class Bench {
  constructor(app) {
    this.app = app; this.busy = 0;
    const $$ = (s) => document.querySelector(s);
    $$('#bn-add').onclick = () => this.write();
    $$('#bn-clear').onclick = () => this.change((t) => { t.rows = []; });
    $$('#bn-go').onclick = () => (this.busy ? (this.busy = 0) : this.sweep());
    $$('#bn-again').onclick = () => { this.change((t) => { t.rows = []; delete t.res; t.auto.on = 1; }); this.last = null; this.app.resetSim(); this.app.setRunning(true); this.app.closeSheet('#bench'); this.app.toast('It writes the rows down as it runs', null, null, 4000); };
    $$('#bn-auto-on').onclick = () => this.change((t) => { if (t.auto?.on) delete t.auto.on; else { t.auto ||= { i: 0, step: 1 }; t.auto.on = 1; this.last = null; } });
    $$('#bn-csv').onclick = () => this.csv();
    $$('#bn-fit').onclick = () => this.change((t) => { if (t.fit) delete t.fit; else t.fit = 1; });
    const cv = $$('#bn-canvas');
    cv.addEventListener('pointermove', (e) => { this.at = e.clientX - cv.getBoundingClientRect().left; this.draw(); });
    cv.addEventListener('pointerleave', () => { this.at = null; this.draw(); });
    new ResizeObserver(() => this.draw()).observe(cv);
  }
  get open() { return document.querySelector('#bench').classList.contains('open'); }
  get table() { return this.app.scene.settings.table || { cols: [], rows: [] }; }
  t(s) { return WB.l10n ? WB.l10n.t(s) : s; }
  change(fn) { const t = structuredClone(this.table); fn(t); this.app.scene.settings.table = validTable(t) || undefined; this.app.commit(); this.render(); }
  part(id) { return id === '_world' ? CLOCK : (this.from || this.app.scene.components).find((c) => c.id === id); }
  /** What a column is about: a measure, a value, or (mix0, mix1…) how much of something is in a vessel. */
  def(col) {
    if (col.id === '_world') return CLOCK_MEASURE; const c = this.part(col.id); if (!c) return null;
    const n = /^mix(\d)$/.exec(col.k); if (n) { const r = c.props.mix?.[+n[1]]; return r ? { key: col.k, label: SHELF[r.s].name, unit: { M: 'mol/L', g: 'g', mL: 'mL', drops: 'drops' }[r.u], min: 0, max: r.u === 'M' ? Chem.mostOf(r.s) : 2000 } : null; }
    return (col.m ? TYPES[c.type].measures : TYPES[c.type].props)?.find((p) => p.key === col.k) || null;
  }
  unit(col) { const d = this.def(col); return d?.unit || ''; }
  name(col) { const c = this.part(col.id), d = this.def(col); return !d ? '?' : c === CLOCK ? this.t('Time') : `${c.name || this.t(TYPES[c.type].name)} · ${this.t(d.label)}`; }
  /** Everything there is to write down: [{ id, k, m }]. */
  all(set) {
    const out = set ? [] : [{ id: '_world', k: 't', m: 1 }];
    for (const c of this.app.scene.components) {
      const d = TYPES[c.type]; if (d.annotation || d.sheet) continue;
      if (!set) for (const m of d.measures || []) out.push({ id: c.id, k: m.key, m: 1 });
      for (const p of d.props) if ((!p.type || p.type === 'int') && !p.hidden && !p.more && !(p.when && !p.when(c.props))) out.push({ id: c.id, k: p.key });
      if (d.vessel) c.props.mix.forEach((_, i) => out.push({ id: c.id, k: 'mix' + i }));
    }
    return out;
  }
  read(col, world) {
    const c = this.part(col.id), d = this.def(col); if (!d) return null;
    const el = world.els.get(col.id), v = col.m ? d.get(el, world) : Bench.set(el.c, col.k);
    return Number.isFinite(v) ? +v.toPrecision(7) : null;
  }
  write() { const w = this.app.world; if (!this.table.cols.length) return; this.change((t) => { delete t.res; t.rows.push(t.cols.map((c) => this.read(c, w))); }); }
  /** A value that can be set, read from a part; put(...) gives a copy of the part with it changed. */
  static set(c, k) { const n = /^mix(\d)$/.exec(k); return n ? c.props.mix[+n[1]]?.a : c.props[k]; }
  static put(c, k, v) { const n = /^mix(\d)$/.exec(k); return { ...c, props: n ? { ...c.props, mix: c.props.mix.map((r, i) => (i === +n[1] ? { ...r, a: v } : r)) } : { ...c.props, [k]: v } }; }
  /** While it runs: a row whenever the chosen column has changed enough. */
  tick(w) {
    const T = this.app.scene.settings.table, a = T?.auto; if (!a?.on || !T.cols[a.i]) return;
    const v = this.read(T.cols[a.i], w); if (v === null || (this.last !== null && this.last !== undefined && Math.abs(v - this.last) < a.step * 0.999)) return;
    this.last = v; delete T.res; T.rows.push(T.cols.map((c) => this.read(c, w))); if (T.rows.length >= 2000) delete a.on;
    clearTimeout(this.saveT); this.saveT = setTimeout(() => { this.app.commit(); this.render(); }, 900); if (this.open && !(T.rows.length % 4)) this.draw();
  }
  reset() { this.last = null; }
  /** One reading after another, as the table's sweep says; each(row, k, of) after every one. false from it: enough. */
  static async run(S, T, limits, read, each) {
    const s = T.sweep, col = s && T.cols[s.i]; if (!col) return; const h = Math.min(0.2, Math.max(0.05, (T.wait || 0) / 400));
    for (let i = 0; i < s.n; i++) {
      const v = clamp(s.a + ((s.b - s.a) * i) / (s.n - 1), limits?.min ?? -1e12, limits?.max ?? 1e12), w = new ChemWorld({ ...S, components: S.components.map((c) => (c.id === col.id ? Bench.put(c, col.k, v) : c)) });
      for (let t = 0, k = 0; t < (T.wait || 0) - 1e-9; t += h, k++) { w.step(h); if (k % 60 === 59) await new Promise((r) => setTimeout(r)); }
      if (each(T.cols.map((c) => read(c, w)), i, s.n) === false) return;
      await new Promise((r) => setTimeout(r));
    }
  }
  async sweep() {
    const T = this.table, run = (this.busy = Date.now()), rows = [], note = document.querySelector('#bn-note');
    this.render();
    await Bench.run(this.app.scene, T, this.def(T.cols[T.sweep?.i] || {}), (c, w) => this.read(c, w), (row, i, n) => {
      if (this.busy !== run) return false;
      rows.push(row); note.textContent = `${i + 1} / ${n}`; this.live = { ...T, rows }; this.draw();
    });
    const done = this.busy === run; this.busy = 0; this.live = null; note.textContent = '';
    if (done && rows.length) this.change((t) => { t.rows = rows; delete t.res; }); else this.render();
  }
  /** The straight line through a column of points: { k, b, r2 }. */
  static fit(P) {
    const n = P.length; if (n < 2) return null;
    let x = 0, y = 0; for (const [a, b] of P) { x += a / n; y += b / n; }
    let xx = 0, xy = 0, yy = 0; for (const [a, b] of P) { xx += (a - x) ** 2; xy += (a - x) * (b - y); yy += (b - y) ** 2; }
    return xx ? { k: xy / xx, b: y - (xy / xx) * x, r2: yy ? (xy * xy) / (xx * yy) : 1 } : null;
  }
  /** The columns that are drawn: all but the first (it goes along the bottom), the swept one, and those that stay the same. */
  shown(T) { return T.cols.map((_, i) => i).filter((i) => { if (!i || (T.sweep?.i === i && !T.cols[i].m)) return false; const v = T.rows.map((r) => r[i]).filter((x) => x !== null && x !== undefined); return v.length < 2 || v.some((x) => Math.abs(x - v[0]) > 1e-9 * Math.max(1, Math.abs(v[0]))); }); }
  render() {
    if (!this.open) return;
    const T = this.table, q = (s) => document.querySelector(s), app = this.app, host = q('#bn-table');
    host.textContent = '';
    const has = (c) => T.cols.some((d) => d.id === c.id && d.k === c.k && !d.m === !c.m), rest = this.all().filter((c) => !has(c));
    const pick = q('#bn-pick'); pick.textContent = '';
    pick.appendChild(app.dropdown([{ value: '', label: this.t('Add a column…') }, ...rest.map((c, i) => ({ value: i, label: this.name(c) }))], '', (i) => { if (i !== '') this.change((t) => { t.cols.push(rest[+i]); t.rows.forEach((r) => r.push(null)); if (!t.sweep && !rest[+i].m) t.sweep = { i: t.cols.length - 1, a: 0, b: 10, n: 11 }; }); }));
    const tb = document.createElement('table'), tr = document.createElement('tr');
    T.cols.forEach((c, i) => {
      const th = document.createElement('th'), b = document.createElement('button'); th.innerHTML = `<span>${escapeHtml(this.name(c))}</span><small>${escapeHtml(this.unit(c))}</small>`;
      b.className = 'ibtn sm'; b.innerHTML = ICONS.close; b.title = 'Take this column away'; b.onclick = () => this.change((t) => { t.cols.splice(i, 1); t.rows.forEach((r) => r.splice(i, 1)); if (t.sweep) { if (t.sweep.i === i) delete t.sweep; else if (t.sweep.i > i) t.sweep.i--; } });
      th.appendChild(b); tr.appendChild(th);
    });
    tb.appendChild(tr);
    T.rows.forEach((r, j) => {
      const row = document.createElement('tr'); row.dataset.l10n = 'off';
      T.cols.forEach((c, i) => { const td = document.createElement('td'); td.textContent = r[i] === null || r[i] === undefined ? '—' : String(+r[i].toPrecision(5)); row.appendChild(td); });
      const x = document.createElement('td'), b = document.createElement('button'); b.className = 'ibtn sm'; b.innerHTML = ICONS.trash; b.title = 'Delete this row'; b.onclick = () => this.change((t) => { t.rows.splice(j, 1); }); x.appendChild(b); row.appendChild(x);
      tb.appendChild(row);
    });
    if (T.cols.length) host.appendChild(tb);
    q('#bn-empty').hidden = !!T.cols.length;
    q('#bn-add').disabled = q('#bn-clear').disabled = !T.cols.length; q('#bn-csv').disabled = !T.rows.length;
    // how it was measured, in words
    const how = q('#bn-how'), steps = [], say = (s, ...a) => a.reduce((t, x, i) => t.replace(`{${i}}`, x), this.t(s)), num = (v) => +v.toPrecision(5), sc = T.sweep && T.cols[T.sweep.i], ac = T.auto && T.cols[T.auto.i], secs = (s) => (s >= 90 ? `${num(s / 60)} min` : `${num(s)} s`);
    how.textContent = '';
    if (T.cols.length > 1 && (sc || ac)) {
      if (sc) {
        steps.push(say('Set {0} to {1}, and at every step a little further, up to {2}: {3} steps.', this.name(sc), `${num(T.sweep.a)} ${this.unit(sc)}`.trim(), `${num(T.sweep.b)} ${this.unit(sc)}`.trim(), T.sweep.n));
        if (T.wait) steps.push(say('Each time, go back to the start, run it, and wait {0}.', secs(T.wait)));
        steps.push(say('Read {0}, and press “Write down now”: that is one row.', T.cols.filter((c) => c !== sc).map((c) => this.name(c)).join(', ')));
      } else {
        steps.push(this.t('Go back to the start, and run it.'));
        steps.push(say('Each time {0} has changed by {1}, read {2} and press “Write down now”: that is one row.', this.name(ac), `${num(T.auto.step)} ${this.unit(ac)}`.trim(), T.cols.filter((c) => c !== ac).map((c) => this.name(c)).join(', ')));
      }
      if (T.fit) steps.push(this.t('The points lie on a line: its slope is what you are after.'));
      steps.push(this.t(sc ? 'Or press “Measure them all”: it does the same by itself.' : 'Or press “Measure again”: it does the same by itself.'));
      const ol = document.createElement('ol'); for (const s of steps) { const li = document.createElement('li'); li.textContent = s; ol.appendChild(li); } how.appendChild(ol);
    }
    q('#bn-how-box').hidden = !steps.length;
    q('#bn-res').textContent = T.res || ''; q('#bn-res-box').hidden = !T.res;
    // by itself, while it runs
    const au = q('#bn-auto'); au.textContent = ''; q('#bn-autos').hidden = !T.cols.length; q('#bn-auto-on').setAttribute('aria-checked', String(!!T.auto?.on)); q('#bn-again').hidden = !T.auto;
    if (T.cols.length) {
      const now = T.auto || { i: 0, step: 1 }, col = T.cols[Math.min(now.i, T.cols.length - 1)];
      app.row(au, 'Whenever', app.dropdown(T.cols.map((c, i) => ({ value: i, label: this.name(c) })), now.i, (i) => this.change((t) => { t.auto = { ...now, i: +i }; })));
      app.row(au, 'has changed by', app.numberInput(now.step, this.unit(col), (v) => this.change((t) => { t.auto = { ...now, step: v }; }), { min: 1e-6 }));
    }
    // the sweep
    const set = T.cols.map((c, i) => [c, i]).filter(([c]) => !c.m && this.def(c)), s = T.sweep, sw = q('#bn-sweep'); sw.textContent = '';
    q('#bn-sweeps').hidden = !set.length;
    if (set.length) {
      const now = s && set.some(([, i]) => i === s.i) ? s : { i: set[0][1], a: 0, b: 10, n: 11 }, col = T.cols[now.i], u = this.unit(col), put = (k, v) => this.change((t) => { t.sweep = { ...now, [k]: v }; });
      if (now !== s) { this.app.scene.settings.table = validTable({ ...T, sweep: now }); }
      app.row(sw, 'Value', app.dropdown(set.map(([c, i]) => ({ value: i, label: this.name(c) })), now.i, (i) => put('i', +i)));
      app.row(sw, 'From', app.numberInput(now.a, u, (v) => put('a', v))); app.row(sw, 'To', app.numberInput(now.b, u, (v) => put('b', v)));
      app.row(sw, 'Steps', app.numberInput(now.n, '', (v) => put('n', v), { min: 2, max: 200, int: true }));
      app.row(sw, 'Wait each time', app.numberInput(T.wait || 0, 's', (v) => this.change((t) => { t.wait = v; }), { min: 0, max: 36000 }));
    }
    q('#bn-go').textContent = this.busy ? 'Stop' : 'Measure them all'; q('#bn-fit').setAttribute('aria-checked', String(!!T.fit));
    // the lines
    const list = q('#bn-fits'); list.textContent = '';
    if (T.fit) for (const i of this.shown(T)) {
      const c = T.cols[i];
      const f = Bench.fit(T.rows.filter((r) => r[0] !== null && r[i] !== null).map((r) => [r[0], r[i]])); if (!f) continue;
      if (Math.abs(f.b) < 1e-9 * Math.max(...T.rows.map((r) => Math.abs(r[i] || 0)))) f.b = 0;
      if (f.r2 < 1e-9) f.k = 0;
      const uy = this.unit(c), ux = this.unit(T.cols[0]), d = document.createElement('div'); d.className = 'ro';
      d.innerHTML = `<span>${escapeHtml(this.name(c))}</span><b data-l10n="off">${escapeHtml(`${+f.k.toPrecision(4)} ${uy || '1'}${ux ? '/' + (ux.includes('/') ? `(${ux})` : ux) : ''} · x ${f.b < 0 ? '−' : '+'} ${+Math.abs(f.b).toPrecision(4)}${uy ? ' ' + uy : ''}   R² = ${f.r2.toFixed(4)}`)}</b>`; list.appendChild(d);
    }
    this.draw();
  }
  /** The chart as a picture for the sheet on the board (and in previews, where the parts are not the open scene's). */
  picture(T, comps, W, H, ink, muted) {
    const key = [W, H, ink, muted, WB.l10n?.lang, JSON.stringify(T), comps.map((c) => c.name).join()].join('|');
    this.pics ||= new Map(); let cv = this.pics.get(key);
    if (cv) return cv;
    cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true }), k = Math.max(1, W / 420); ctx.setTransform(k, 0, 0, k, 0, 0);
    this.from = comps; const at = this.at; this.at = null;
    try { this.paint(ctx, W / k, H / k, T || { cols: [], rows: [] }, muted); } finally { this.from = null; this.at = at; }
    if (this.pics.size > 12) this.pics.delete(this.pics.keys().next().value);
    this.pics.set(key, cv); return cv;
  }
  draw() {
    if (!this.open) return;
    const cv = document.querySelector('#bn-canvas'), ctx = cv.getContext('2d'), dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    this.paint(ctx, W, H, this.live || this.table);
  }
  paint(ctx, W, H, T, soft) {
    const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim(), ink = soft || v('--ink-2'), grid = v('--scope-grid'), font = (s, w = 500) => `${w} ${s}px ${SCOPE_FONT}`;
    ctx.font = font(12); ctx.fillStyle = ink; ctx.textBaseline = 'middle';
    const Y = this.shown(T), pts = Y.map((i) => T.rows.filter((r) => r[0] !== null && r[i] !== null).map((r) => [r[0], r[i]]));
    const flat = pts.flat(); if (!flat.length) { ctx.textAlign = 'center'; ctx.fillText(this.t('Nothing written down yet'), W / 2, H / 2); return; }
    const units = [...new Set(Y.map((i) => this.unit(T.cols[i])))], L = 64, R = units.length > 1 ? 64 : 18, top = 12, bot = 40, pw = W - L - R, ph = H - top - bot;
    const range = (a) => { let lo = Math.min(...a), hi = Math.max(...a); if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; } const s = niceCeil((hi - lo) / 5); return [Math.floor(lo / s + 1e-9) * s, Math.ceil(hi / s - 1e-9) * s, s]; };
    const X = range(flat.map((p) => p[0])), U = units.map((u) => range(pts.flatMap((p, k) => (this.unit(T.cols[Y[k]]) === u ? p.map((q) => q[1]) : [])))), x = (a) => L + ((a - X[0]) / (X[1] - X[0])) * pw, y = (b, k) => top + ph - ((b - U[k][0]) / (U[k][1] - U[k][0])) * ph;
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.font = font(10.5);
    const tick = (q) => String(+q.toPrecision(5));
    for (let a = X[0]; a <= X[1] + X[2] / 2; a += X[2]) { const p = Math.round(x(a)) + 0.5; ctx.beginPath(); ctx.moveTo(p, top); ctx.lineTo(p, top + ph); ctx.stroke(); ctx.textAlign = 'center'; ctx.fillText(tick(Math.abs(a) < X[2] * 1e-6 ? 0 : a), p, top + ph + 12); }
    U.slice(0, 2).forEach((u, k) => { for (let b = u[0]; b <= u[1] + u[2] / 2; b += u[2]) { const p = Math.round(y(b, k)) + 0.5; if (!k) { ctx.beginPath(); ctx.moveTo(L, p); ctx.lineTo(L + pw, p); ctx.stroke(); } ctx.textAlign = k ? 'left' : 'right'; ctx.fillText(`${tick(Math.abs(b) < u[2] * 1e-6 ? 0 : b)}`, k ? L + pw + 6 : L - 6, p); } ctx.textAlign = k ? 'right' : 'left'; ctx.fillText(units[k], k ? L + pw - 4 : L + 4, top + 6); });
    ctx.textAlign = 'center'; ctx.fillStyle = ink; ctx.fillText(`${this.name(T.cols[0])}${this.unit(T.cols[0]) ? ` (${this.unit(T.cols[0])})` : ''}`, L + pw / 2, H - 10);
    pts.forEach((P, k) => {
      const u = Math.min(units.indexOf(this.unit(T.cols[Y[k]])), 9), col = PALETTE[(k + 1) % PALETTE.length]; ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 1.7;
      const f = T.fit && Bench.fit(P);
      ctx.save(); ctx.beginPath(); ctx.rect(L, top, pw, ph); ctx.clip(); ctx.beginPath(); if (f) { ctx.moveTo(x(X[0]), y(f.k * X[0] + f.b, u)); ctx.lineTo(x(X[1]), y(f.k * X[1] + f.b, u)); } else P.forEach(([a, b], i) => (i ? ctx.lineTo(x(a), y(b, u)) : ctx.moveTo(x(a), y(b, u)))); ctx.stroke(); ctx.restore();
      if (P.length <= 60 || f) for (const [a, b] of P) { ctx.beginPath(); ctx.arc(x(a), y(b, u), 3, 0, 7); ctx.fill(); }
      ctx.textAlign = 'right'; ctx.font = font(11, 600); if (pts.length > 1) ctx.fillText(this.name(T.cols[Y[k]]), L + pw - 6, top + 22 + k * 15);
    });
    if (this.at !== null && this.at !== undefined && this.at >= L && this.at <= L + pw) {
      const a = X[0] + ((this.at - L) / pw) * (X[1] - X[0]); let r = null; for (const q of T.rows) if (q[0] !== null && (!r || Math.abs(q[0] - a) < Math.abs(r[0] - a))) r = q;
      if (r) { const S = T.cols.map((c, i) => `${this.name(c)}: ${r[i] === null ? '—' : +r[i].toPrecision(5)} ${this.unit(c)}`); ctx.font = font(11); const w = Math.max(...S.map((s) => ctx.measureText(s).width)) + 16, px = x(r[0]), bx = px + w + 10 > W ? px - w - 8 : px + 8; ctx.strokeStyle = ink; ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, top + ph); ctx.stroke(); ctx.fillStyle = v('--tip'); ctx.beginPath(); ctx.roundRect(bx, top + 4, w, S.length * 16 + 8, 7); ctx.fill(); ctx.fillStyle = v('--tip-ink'); ctx.textAlign = 'left'; S.forEach((s, i) => ctx.fillText(s, bx + 8, top + 16 + i * 16)); }
    }
  }
  async csv() {
    const T = this.table, q = (s) => `"${s.replace(/"/g, '""')}"`, rows = [T.cols.map((c) => q(`${this.name(c)} (${this.unit(c)})`)).join(','), ...T.rows.map((r) => r.map((x) => x ?? '').join(','))];
    if (await this.app.saveBlob(new Blob(['\ufeff' + rows.join('\r\n') + '\r\n'], { type: 'text/csv' }), `${this.app.safeName()}.csv`, 'CSV file', 'csv')) this.app.toast('Exported CSV');
  }
}
