// Every example: it is put together right, runs for a while, and nothing in it goes wild.
async function runTests() {
  const out = [];
  for (const [n, ex] of EXAMPLES.entries()) {
    if (n % OF !== WHICH) continue;
    const bad = []; let d; try { d = ex.build(); } catch (e) { out.push({ ok: false, name: ex.name, got: e.message, want: 'built' }); continue; }
    const ids = d.components.map((c) => c.id); if (new Set(ids).size !== ids.length) bad.push('two parts of one id');
    for (const c of d.components) { const T = TYPES[c.type]; if (!T) { bad.push('no part ' + c.type); continue; } for (const k in c.props) if (!T.props.some((p) => p.key === k)) bad.push(`${c.type} has no ${k}`); for (const p of T.props) { const v = c.props[p.key]; if (v !== undefined && ((p.min !== undefined && v < p.min) || (p.max !== undefined && v > p.max) || (p.type === 'select' && !p.options.includes(v)))) bad.push(`${c.type}: ${p.key} can't be ${v}`); } for (const r of c.props.mix || []) if (!SHELF[r.s] || !SHELF[r.s].u.includes(r.u) || (r.u === 'M' && r.a > Chem.mostOf(r.s) + 1e-9)) bad.push(`${r.s} ${r.a} ${r.u}`); }
    const w = new ChemWorld({ components: d.components.map((c) => ({ ...c, props: { ...defaultProps(c.type), ...c.props } })), settings: d.settings }), h = Math.min(0.5, Math.max(0.025, (d.settings.rate || 1) / 60)); w.rate = d.settings.rate;
    try { for (let i = 0; i < 400; i++) w.step(h); } catch (e) { bad.push('stops: ' + e.message); }
    for (const v of w.vessels()) { const m = v.mix; if (!Number.isFinite(m.T) || m.T < -45 || m.T > 2200) bad.push(`${v.c.type} is at ${m.T} °C`); if (m.ok === false) bad.push(`${v.c.type} isn't solved`); if (m.wet && !Number.isFinite(m.pH)) bad.push('no pH'); for (const k in m.n) if (k !== 'H' && m.n[k] < -1e-7) bad.push(`${k} ${m.n[k]}`); }
    if (ex.table && !(ROWS[ex.name]?.rows.length > 3)) bad.push('its measurements are not done');
    if (ex.table) for (const c of ex.table.cols) if (c.id !== '_world' && !ids.includes(c.id)) bad.push('a column without its part: ' + c.id);
    out.push({ ok: !bad.length, name: ex.name, got: bad.join('; ') || Math.round(w.t) + ' s', want: 'nothing wrong' });
  }
  return out;
}
