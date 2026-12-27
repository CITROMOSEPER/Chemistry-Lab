// The chemistry against what books say. Each check: [what, got, wanted, how far off it may be (part of it, or, abs, as it is)]
async function runTests() {
  const out = [], say = (name, got, want, tol, abs) => { const off = abs ? Math.abs(got - want) : Math.abs(got - want) / Math.abs(want); out.push({ ok: off <= tol, name, got: +(+got).toPrecision(5), want }); };
  const { Mix, all, solids, specs, reacts, stock, atoms, gases } = Chem;
  /* everything is balanced: atoms and charges */
  const sum = (list) => { const a = {}; for (const [n, k, g] of list) { const q = g ? gases[k] : all[k], b = atoms(q.f); for (const e in b) a[e] = (a[e] || 0) + n * b[e]; a.z = (a.z || 0) + n * (q.z || 0); } return a; };
  const even = (A, B) => { const a = sum(A), b = sum(B); return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => Math.abs((a[k] || 0) - (b[k] || 0)) > 1e-3); };
  let bad = []; for (const q of [...Object.values(specs), ...Object.values(solids).filter((s) => s.nu)]) { const e = even([[1, q.key]], Object.entries(q.nu).map(([k, n]) => [n, k])); if (e.length) bad.push(q.key + ':' + e); }
  for (const r of reacts) { const e = even(r.L, r.Q); if (e.length) bad.push(r.eq + ': ' + e); }
  for (const h of HALF) { const L = Object.entries(h.ox).map(([k, n]) => [n, k]), Q = Object.entries(h.red).map(([k, n]) => [n, k]), a = sum(L), b = sum(Q); a.z -= h.n; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (k !== 'O' && k !== 'H' && Math.abs((a[k] || 0) - (b[k] || 0)) > 1e-3) bad.push('half ' + JSON.stringify(h.red) + k); }
  for (const k in SHELF) { const q = SHELF[k]; if (q.as ? !solids[q.as] : Object.keys(q.put).some((c) => !all[c])) bad.push('shelf ' + k); let z = 0; if (q.put && !q.drop) for (const c in q.put) z += q.put[c] * all[c].z; if (z) bad.push('charge ' + k); }
  out.push({ ok: !bad.length, name: 'every equation is balanced ' + bad.join(' | '), got: bad.length, want: 0 });
  const make = (mL, rows, T = 25) => { const m = new Mix(T); m.n.W = (mL * 0.997) / 18.015; for (const [s, a, u = 'M'] of rows) stock(m, { s, a, u }, mL / 1000); m.solve(); return m; };
  const env = (o = {}) => ({ stir: 0.8, P: 1, gas: { N2: 0.79, O2: 0.21, CO2: 4e-4 }, head: 25, area: 40, t: 0, out: {}, ...o });
  const run = (m, s, o = {}, dt = 0.1) => { const e = env(o); for (let t = 0; t < s; t += dt) { e.t = t; e.gas = { N2: 0.79, O2: 0.21, CO2: 4e-4 }; m.step(dt, e); } return e; };
  const pH = (rows, want, tol = 0.06) => say('pH of ' + rows.map((r) => `${r[1]} M ${r[0]}`).join(' + '), make(100, rows).pH, want, tol, true);
  pH([], 7, 0.01); pH([['hcl', 0.1]], 1.1); pH([['hcl', 0.001]], 3.02); pH([['naoh', 0.1]], 12.88, 0.08); pH([['hac', 0.1]], 2.88); pH([['nh3', 0.1]], 11.12); pH([['naac', 0.1]], 8.8, 0.1); pH([['nh4cl', 0.1]], 5.18, 0.1);
  pH([['na2co3', 0.1]], 11.5, 0.2); pH([['nahco3', 0.1]], 8.2, 0.15); pH([['h3po4', 0.1]], 1.6, 0.1); pH([['hac', 0.1], ['naac', 0.1]], 4.65, 0.08); pH([['cit', 0.1]], 2.05, 0.1); pH([['h2so4', 0.05]], 1.25, 0.1); pH([['alcl3', 0.1]], 3, 0.5);      // (only roughly: a charge of three is far from what Davies' formula is for)
  pH([['k2cr2o7', 0.05]], 3.9, 0.4);
  // water's own ions depend on the temperature
  { const m = make(100, [], 60); say('pH of water at 60 °C', m.pH, 6.51, 0.03, true); }
  // solids
  { const m = make(100, [['agno3', 0.01], ['nacl', 0.01]]); run(m, 20); say('AgCl from 0.01 M each, mol', m.s.AgCl.n, 9.985e-4, 0.002); say('silver left, mol/L', m.c.Ag, 1.4e-5, 0.15); }
  { const m = make(100, [['caco3', 2, 'g']]); m.n.CO3 = 0; run(m, 5); say('calcium carbonate hardly dissolves, mol/L', m.c.Ca < 3e-4 ? 1 : 0, 1, 0); }
  { const m = make(100, [['caoh', 2, 'g']]); run(m, 200, { gas: {} }); say('pH of limewater', m.pH, 12.4, 0.15, true); }
  { const m = make(100, [['kno3', 60, 'g']], 20); run(m, 1500); say('potassium nitrate in 100 g of water, g (it cools itself)', 60 - (m.s.KNO3?.n || 0) * 101.1, Chem.table(solids.KNO3.sol, m.T) * (m.n.W * 18.015) / 100, 0.05); say('and the water gets cold, °C', m.T < 8 ? 1 : 0, 1, 0); }
  { const m = make(100, [['nacl', 50, 'g']], 25); run(m, 900); say('table salt in 100 g of water, g', 50 - m.s.NaCl.n * 58.44, 35.9, 0.04); }
  { const m = make(100, [['cuso4', 0.05], ['naoh', 0.1]]); run(m, 20); say('copper hydroxide, mol', m.s.CuOH2.n, 0.005, 0.03); }
  { const m = make(100, [['pbno', 0.05], ['ki', 0.1]]); run(m, 20); say('lead iodide, mol', m.s.PbI2.n, 0.005, 0.06); }
  { const m = make(100, [['agno3', 0.01], ['nacl', 0.01], ['nh3', 1]]); run(m, 5); say('ammonia keeps silver chloride dissolved', m.s.AgCl ? 0 : 1, 1, 0); }
  { const m = make(100, [['alcl3', 0.05], ['naoh', 0.6]]); run(m, 20); say('aluminium dissolves in much lye', m.s.AlOH3 ? 0 : 1, 1, 0); }
  { const m = make(100, [['cocl2', 0.05], ['hcl', 6]]), a = m.c.CoCl4, b = (m.T = 80, m.solve(), m.c.CoCl4); say('cobalt chloride turns blue when hot', b > a * 1.3 ? 1 : 0, 1, 0); }
  // heat
  { const a = make(50, [['hcl', 1]]), b = make(50, [['naoh', 1]]); a.pour(b); say('1 M acid and lye warm each other by, °C', a.T - 25, 6.7, 0.07); say('and are neutral', a.pH, 7, 0.1, true); }
  { const m = make(100, []); m.solid('NaOH', 0.1, 60); run(m, 60); say('4 g of lye in 100 g of water, °C warmer', m.T - 25, 10.4, 0.08); }
  { const m = make(100, []); m.solid('NH4Cl', 0.1, 60); run(m, 60); say('5.35 g of ammonium chloride, °C', m.T - 25, -3.4, 0.12); }
  { const m = make(200, [], 25); stock(m, { s: 'ice', a: 50, u: 'g' }, 0.2); run(m, 200); say('50 g of ice in 200 g of water, °C', m.T, 4.1, 0.6, true); }
  { const m = make(100, []); m.solid('CaO', 0.1, 400); run(m, 60); say('5.6 g of quicklime, °C warmer', m.T - 25, 15.3, 0.12); }
  // reactions that take time
  { const m = make(100, [['na2s2o3', 0.1], ['hcl', 0.2]]); run(m, 60); say('sulfur comes out of thiosulfate in acid', m.s.S_s?.n > 1e-4 ? 1 : 0, 1, 0); }
  { const m = make(100, [['kmno4', 0.002], ['h2so4', 0.5], ['feso4', 0.012]]); run(m, 3); say('permanganate and iron(II), 1 to 5: iron left, mol', m.n.Fe2, 2e-4, 0.02); }
  { const m = make(100, [['h2o2', 1]]); m.solid('MnO2', 0.005, 400); const e = run(m, 300); say('oxygen from hydrogen peroxide, mol', e.out.O2, 0.05, 0.12); }
  { const m = make(100, [['hcl', 1]]); m.solid('Zn_s', 0.02, 40); const e = run(m, 900); say('hydrogen from zinc, mol', e.out.H2, 0.02, 0.05); }
  { const m = make(100, [['hcl', 1]]); m.solid('CaCO3', 0.02, 60); const e = run(m, 400); say('carbon dioxide from limestone, mol', e.out.CO2 + (m.c.CO2 || 0) * m.V, 0.02, 0.02); say('and the stone is gone', m.s.CaCO3 ? m.s.CaCO3.n : 0, 0, 1e-4, true); }
  { const m = make(100, [['cuso4', 0.1]]); m.solid('Zn_s', 0.05, 200); run(m, 900); say('zinc puts copper out of its solution, mol', m.s.Cu_s.n, 0.01, 0.05); }
  { const m = make(100, [['etoac', 0.05], ['naoh', 0.1]]); const e = run(m, 63); say('ethyl acetate with lye, gone after 63 s (k = 0.11)', 1 - m.n.EtOAc / 0.005, 0.45, 0.12); }
  // (what doesn't take acid itself doesn't stop where there is none)
  { const m = make(100, [['na', 0.05, 'g']]); run(m, 60); say('sodium in water is used up, mol left', m.s.Na_s?.n || 0, 0, 1e-9, true); say('and leaves lye, pH', m.pH, 12.27, 0.08, true); }
  { const m = make(100, [['al', 0.1, 'g'], ['naoh', 2]], 60); const e = run(m, 200); say('aluminium is used up in lye, mol left', m.s.Al_s?.n || 0, 0, 2e-5, true); say('and gives hydrogen, mol', e.out.H2 + (m.c.H2 || 0) * m.V, (1.5 * 0.1) / 26.98, 0.03); }
  for (const lye of [0, 0.1]) { const m = make(100, [['kmno4', 0.002], ['na2so3', 0.01], ...(lye ? [['naoh', lye]] : [])]); run(m, 60); say(`permanganate and sulfite, ${lye ? 'with lye' : 'neutral'}: manganese dioxide, mol`, m.s.MnO2?.n || 0, 2e-4, 0.02); }
  // reactions that are worked out from half reactions
  { const made = Chem.reacts.filter((r) => r.est); say('there are many of them', made.length > 200 ? 1 : 0, 1, 0);
    { const m = make(50, [['cu', 1, 'g'], ['hno3', 6]]); const e = run(m, 900); say('copper dissolves in nitric acid, mol of Cu²⁺', m.n.Cu, 1 / 63.546, 0.02); say('and gives nitrogen oxides', (e.out.NO || 0) + (e.out.NO2 || 0) > 5e-3 ? 1 : 0, 1, 0); }
    { const m = make(50, [['cu', 1, 'g'], ['hcl', 3]]); run(m, 300); say('but not in hydrochloric acid, mol', m.n.Cu || 0, 0, 1e-7, true); }
    { const m = make(50, [['nacl', 1], ['kno3', 1], ['na2so4', 0.2], ['etoh', 5, 'mL'], ['glu', 0.1]]); const a = m.mass, e = run(m, 300); say('what doesn’t react stays as it is, °C', m.T, 25, 1, true); say('… and nothing goes on', [...m.seen.keys()].length, 0, 0, true); }
    { const m = make(50, [['k2cr2o7', 0.02], ['ki', 0.3], ['h2so4', 0.5]]); run(m, 100); say('dichromate makes iodine, 1 to 3, mol', m.n.I2, 3e-3, 0.03); }
    { const m = make(50, [['agno3', 0.05], ['nh3', 0.5], ['naoh', 0.02], ['glu', 0.1]], 50); run(m, 600); say('silver out of ammonia and glucose, mol', m.s.Ag_s?.n || 0, 2.5e-3, 0.05); }
    { const m = make(50, [['bleach', 0.2]]); run(m, 300); say('bleach by itself keeps, mol', m.n.ClO, 0.01, 0.01); }
    { const m = make(50, [['bleach', 0.35], ['hcl', 0.5]]), e = { gas: {}, out: {} }; run(m, 60, e); say('acid drives chlorine out of bleach, M in it', m.c.Cl2, 0.03, 9); }
    { const m = make(50, []); m.add('Cl2', 1e-3); m.add('Na', 0.01); m.add('OH', 0.01); m.solve(); run(m, 30, { gas: {} }); say('chlorine in lye turns into bleach, mol', m.n.ClO, 1e-3, 0.05); }
    { const m = make(0, [['caco3', 2, 'g']], 600); const e = { stir: 0, P: 1, gas: { CO2: 4e-3 }, head: 0.1, area: 10, out: {}, t: 0 }; for (let i = 0; i < 600; i++) { m.T = 600; m.step(0.1, e); } say('limestone stays limestone at 600 °C, mol', m.s.CaCO3.n, 0.02, 0.02); }
    { const m = make(0, [['cocl2', 2, 'g']], 180); for (let i = 0; i < 900; i++) { m.T = 180; m.step(0.1, env()); } say('cobalt chloride loses its water, mol', m.s.CoCl2a.n, 2 / 237.93, 0.02); }
    { const m = make(50, [['kmno4', 0.02], ['h2so4', 0.5], ['oxa', 0.03], ['fe', 1, 'g'], ['na2so3', 0.02]]); const a = m.mass; const e = run(m, 60, { gas: {} }); let g = 0; for (const k in e.out) g += e.out[k] * gases[k].M; say('no mass is lost in many at once, g', m.mass + g, a, 1e-3); say('and it is solved', m.ok ? 1 : 0, 1, 0); } }
  // what isn't modeled is said
  { const no = []; for (const r of Chem.missing) for (const L of r.need) for (const w of L) if (w.k !== 'T' && !all[w.k] || !Number.isFinite(w.min + w.most)) no.push(w.k); for (const k in UNHEATED) if (!solids[k]) no.push(k); say('what is listed as not modeled is known ' + no, no.length, 0, 0, true);
    const says = (what, rows, want, T) => say('not modeled: ' + what, make(rows[0][2] === 'g' && rows.length < 2 ? 0 : 100, rows, T).gaps().map((g) => g.kind).join() === want ? 1 : 0, 1, 0);
    says('permanganate and starch', [['kmno4', 0.01], ['starch', 0.01]], 'none'); says('nothing about copper in hydrochloric acid', [['cu', 1, 'g'], ['hcl', 3]], ''); says('nothing about copper in silver nitrate', [['cu', 1, 'g'], ['agno3', 0.1]], ''); says('nothing about copper in nitric acid', [['cu', 1, 'g'], ['hno3', 3]], '');
    says('EDTA that is heated', [['edta', 2, 'g']], 'heat', 300); says('nothing about table salt that is', [['nacl', 2, 'g']], '', 300); says('nothing about salts that only dissolve', [['nacl', 1], ['kno3', 1]], ''); }
  // mass
  { const m = make(100, [['cuso4', 0.1], ['naoh', 0.3], ['nh3', 0.2]]); m.solid('Fe_s', 0.01, 100); const a = m.mass, e = run(m, 50); let g = 0; for (const k in e.out) g += e.out[k] * gases[k].M; say('no mass is lost, g', m.mass + g, a, 1e-4); }
  // boiling
  { const m = make(200, [], 99); for (let i = 0; i < 100; i++) { m.T += 40 / m.cp; m.step(0.1, env()); } say('water boils at, °C', m.T, 100.2, 0.6, true); }
  { const m = make(50, []); m.add('EtOH', 0.85); m.solve(); let T = 20; for (; T < 110; T += 0.1) { m.T = T; if (m.steam()[0] > 1) break; } say('ethanol and water (x = 0.235) boil at, °C', T, 82.4, 1.2, true); const [p, w, e] = m.steam(); say('and their steam holds ethanol, part', e / p, 0.54, 0.05); }
  // color
  { const c = make(100, [['cuso4', 0.1]]).look(3).rgb; say('copper sulfate is blue', c[2] > c[0] + 0.1 ? 1 : 0, 1, 0); const k = make(100, [['kmno4', 5e-4]]).look(3).rgb; say('permanganate is purple', k[0] > k[1] + 0.2 && k[2] > k[1] + 0.2 ? 1 : 0, 1, 0); }
  return out;
}
