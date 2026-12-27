'use strict';
// What Nova (js/nova.js) knows of Chemistry Lab: how a scene is described to it, how it builds one, and how what it builds is tried out
// before it goes on the board. Nova says what stands on, dips into or drips over what; where that is on the board is worked out here.
// Keep the guide in step with the app: names as the app shows them.

const NOVA_GUIDE = `CHEMISTRY LAB, THE APP (answer "how do I…" questions from this; name buttons and menu items exactly as here):
- Top left: the Menu button (three lines) and the scene's name (tap to rename). Top middle: the simulation bar: Run/Pause (Space), Single step (.), Back to the start (0), the speed slider (at 60× a minute takes a second), the time with the actual speed under it (orange when the computer can't keep up), Measurements (E), Graph (O), Parameters (I). Top right: Undo, Redo, Lock side to side (on a sheet of paper) and the zoom (tap for: Zoom in, Zoom out, Actual size, Fit to content, Lock zoom).
- The panels (the dock, the simulation bar, Parameters) can be dragged to any edge of the screen.
- The dock (bottom): Select (V), Move (H, or hold Space), Text (T), Add sticker (S), Laser pointer (L), Find a part (/), then every part by category: Glassware, Heat and tools, Gases, Electricity, Instruments, Surroundings. Tap a part, then the board, to put one down: it stands on what is under it. Keys: B beaker, K conical flask, U burette, P pH meter, W wire, J reagent bottle.
- What is in a vessel: select it, and press Add a substance in Parameters; type to search the shelf; set the amount in mol/L, g, mL or drops. Under IT IS NOW stands every ion, molecule and solid with its amount, and under Live values the temperature, pH and so on; the wave beside a value puts it on the graph.
- Pouring: while it runs, drag a vessel or bottle and hold the mouse (or finger) on another one, or right above it: a ring fills up, then it pours. Moving away or letting go stops it; it also stops by itself (or doesn't start) when the other vessel is full. Let go, it goes back to its place. How long the wait is: Settings, Hold before pouring. A pipette (its amount is "Draws up" in Parameters) works the same way: held with its tip in a liquid it draws up, held in another vessel it lets all of it out; both by hand, while it runs. A burette's tap opens and closes with a click; "Closes after" stops it by itself. The bench can be changed at any time, while it runs too.
- With nothing selected, Parameters has the room's temperature.
- Selecting shows a bar at the top: Group (G), Ungroup (Shift G), Copy, Duplicate (Ctrl D), Save as sticker, Ask Nova (the sparkle), Delete. Double-tap a part to edit its values, press and hold (or right-click) for its menu.
- Measurements (E): a table of values set and read, with its curve and a straight line; Write down now, Write down by itself (whenever a value has changed enough), A whole range by itself (Measure them all), Save as CSV. Many examples have theirs done already, on a sheet beside the bench, with How to measure it.
- Menu: New scene… (Shift N: an endless board or a sheet of paper), Examples…, Gallery (Ctrl G), Save to gallery (Ctrl S), Save as… (Ctrl Shift S, a .chemlb file), Open from… (Ctrl O), Stickers… (Ctrl M), Copy, Paste, Export… (Ctrl E), Import… (Ctrl I: scenes, pictures and PDFs), Share link… (Ctrl L), Open share link… (Shift L), Nova (Ctrl B), Settings… (Ctrl P).
- Export… window: Format PNG, JPEG, WebP, BMP, SVG, PDF or CSV (the graph's numbers); What: Scene, Sheet, On screen or Selection; Look: In color or Black and white; Resolution 1×, 2×, 4×; Background: Light, Dark, Board or Transparent; Include: Grid, Pictures, The scene itself (every export can be opened again as the editable scene). Then Export.
- Share link…: the scene travels inside the link; it starts a live board others can join (QR code, room code), and Stop ends it.
- Settings: Appearance (theme, canvas color), Canvas (plain, dots or grid), Language, Scene, Sync (Dropbox or Google Drive for the gallery and stickers), AI (provider, key, model), Live boards, Other apps.
- Files: scenes are .chemlb files; the gallery keeps them in a folder or in the browser; Ctrl S saves to the gallery.
- What it works out: acids and bases, complexes and precipitates in balance, heats, solubility, gases, currents and electrolysis, the colors of solutions. Which oxidant reacts with which reductant (metals too) follows from half reactions and their potentials; what heat does to solids and what burns, from their formulas. Speeds that were never measured are estimates, marked ≈ under WHAT HAPPENS. Only substances on the shelf and what they make: no organic synthesis, chromatography or explosions.
- Danger: when something begins that would be dangerous for real (poisonous gas, violent heat, fire, pressure…), a window pauses the simulation and explains it. Cancel (Enter, Esc) stops it and goes back to the start; I know what I’m doing goes on, and a yellow danger sign for each kind of danger stays at the top; a click on it shows the dangers again. What was accepted isn’t asked again in that scene, also after a reset.
  Never play such a danger down. Don't build a scene that shows one unless the user asks for it, and don't help anyone make poisonous gases or explosives for real.`;

const NovaScene = {
  subject: 'chemistry',
  asks: { part: ['What does this do here?', 'What is in it now, and why?', 'What would happen if I heated it?'], scene: ['How does this scene work?', 'Why isn’t it working?', 'How do I export it as a PNG?'] },
  who: `You are ${NOVA_NAME}, the assistant inside Chemistry Lab, a simulated chemistry bench: vessels, burettes, hot plates, burners, gas tubes, electrodes and instruments, with real equilibria, heats, reaction speeds and colors worked out. You sit beside the user like a knowledgeable friend: you see their scene (a picture of their view with each part's name tagged in magenta, plus a list of every part with its values, what is in every vessel now, and live values) and you can work on it. This bench is safe; a real one is not: when the user means to do something for real, say what the hazards are and that it needs a teacher or a lab, and never give instructions for making explosives, poisons, toxic gases or drugs.`,
  settings: 'room (the room’s temperature, °C), rate (speed: 1 is real time, 60 a minute in a second, up to 1000).',
  checked: (s) => sceneSettings(s),
  sceneValue(k, v) { k = { speed: 'rate', temperature: 'room' }[String(k).toLowerCase()] || k; return ['room', 'rate'].includes(k) && Number.isFinite(+v) ? [k, +v] : null; },
  typeOf: (t) => { const k = NovaValues.typeByName({ ph: 'phmeter', phmeter: 'phmeter', thermometer: 'thermo', erlenmeyer: 'flask', hotplate: 'plate', testtube: 'tube', bunsen: 'burner', voltmeter: 'meter', ammeter: 'meter', photometer: 'spectro' }[String(t || '').toLowerCase().replace(/[^a-z]/g, '')] || t); return k && !TYPES[k].sheet ? k : null; },
  head: (app) => [`Room ${app.scene.settings.room} °C, speed ${app.scene.settings.rate}×. Coordinates are cm (a grid step), x right, y DOWN; a vessel’s point is the middle of its bottom.`],

  /* ---------- what is in it ---------- */
  showMix: (L) => L.map((r) => `${r.s} ${+(+r.a).toPrecision(4)} ${r.u}`).join(', '),
  UNIT: { m: 'M', 'mol/l': 'M', 'mol/dm3': 'M', molar: 'M', g: 'g', ml: 'mL', drops: 'drops', drop: 'drops', mm: 'mM', mg: 'mg' },
  substance(s) {
    const plain = (t) => String(t || '').toLowerCase().replace(/[₀-₉]/g, (c) => '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).replace(/[^a-z0-9]/g, ''), k = plain(s);
    if (!k) return null; if (SHELF[k]) return k;
    const all = Object.entries(SHELF), form = (q) => plain(q.f || (q.as && Chem.solids[q.as]?.text.split('·')[0]));
    return (all.find(([, q]) => plain(q.name) === k) || all.find(([, q]) => form(q) === k) || all.find(([, q]) => plain(q.name).replace('sulfate', 'sulphate') === k) || [null])[0];
  },
  /** "hcl 0.1 M, zn 3 g, pp 3" -> [{ s, a, u }]. */
  readMix(v) {
    if (Array.isArray(v) && v.every((r) => r && typeof r === 'object')) v = v.map((r) => `${r.s} ${r.a} ${r.u || ''}`);
    const out = [];
    for (const t of (Array.isArray(v) ? v : String(v).split(/[,;+]/)).map((q) => String(q).trim()).filter(Boolean)) {
      if (/^(water|h2o|distilled water|empty|nothing)\b/i.test(t)) continue;
      const m = t.match(/^(.*?)\s*[:=]?\s*(\d+\.?\d*(?:e-?\d+)?|\.\d+)\s*([a-z/0-9]*)$/i), name = m ? m[1] : t, s = this.substance(name);
      if (!s) throw new Error(`there is no “${name}” on the shelf`);
      const q = SHELF[s]; let a = m ? +m[2] : q.def ?? 1, u = m && m[3] ? this.UNIT[m[3].toLowerCase()] || m[3] : q.u[0];
      if (u === 'mM') { a /= 1000; u = 'M'; } if (u === 'mg') { a /= 1000; u = 'g'; }
      if (!q.u.includes(u)) throw new Error(`${s} is measured in ${q.u.join(' or ')}, not ${u}`);
      if (u === 'M' && q.most && a > q.most) throw new Error(`${s} is at most ${q.most} M`);
      out.push({ s, a, u });
    }
    return out;
  },
  /** What is in a vessel now, and what holds it. */
  about(app, c, el, refs) {
    const out = [], w = app.world; if (!el || !w) return out;
    const of = (e) => (e ? refs.get(app.scene.components.find((q) => q.id === e.c.id)) || '?' : '');
    if (el.under && el.under.d.type !== 'bench') out.push(`on ${of(el.under)}`); if (el.bath) out.push(`in the liquid of ${of(el.bath)}`); if (el.flame) out.push(`over the flame of ${of(el.flame)}`);
    if (el.d.probe || el.d.type === 'electrode') out.push(el.in ? `in ${of(el.in)}` : 'in nothing'); if (el.d.gasline) out.push(`from ${of(el.from) || 'nothing'} to ${of(el.to || el.below) || 'nothing'}`);
    if (c.type === 'burette' || c.type === 'funnel') out.push(`over ${of(w.under(c.x, c.y, el)) || 'nothing'}`); if (c.type === 'bridge') out.push(el.joins ? 'joins two solutions' : 'joins nothing');
    if (el.mix) {
      const m = el.mix, name = (k) => Chem.all[k]?.text || k, L = Object.entries(m.c || {}).filter(([k, v]) => k !== 'W' && v > 1e-7).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${name(k)} ${v.toPrecision(3)} mol/L`);
      const Q = Object.entries(m.s || {}).filter(([, q]) => q.n > 1e-9).map(([k, q]) => `${name(k)} ${(q.n * (Chem.solids[k]?.M || 18)).toPrecision(3)} g${q.susp > 0.5 ? ' (cloudy)' : ''}`), all = sumOf(el.gas || {}) || 1, G = Object.entries(el.gas || {}).filter(([k, v]) => v / all > 0.03 && k !== 'W').map(([k, v]) => `${name(k)} ${Math.round((v / all) * 100)} %`);
      if (m.wet && L.length) out.push('dissolved: ' + L.join(', ')); if (Q.length) out.push('solids: ' + Q.join(', ')); if (G.length && !(G.length === 2 && el.gas.N2 / all > 0.7)) out.push('gas over it: ' + G.join(', '));
      const seen = [...(m.seen || [])].filter(([, t]) => w.t - t < 5 * Math.max(1, app.scene.settings.rate)).slice(-6).map(([q]) => q); if (seen.length) out.push('going on: ' + seen.join('; '));
      { const G = w.gaps(el); if (G.length) out.push(`happens in reality, but is NOT modeled by the app (tell the user; don't say they don't react): ` + G.slice(0, 6).map((g) => g.text + (g.kind === 'heat' ? ' when heated' : g.kind === 'rough' ? ' (modeled only roughly: it reacts in another way)' : '')).join('; ')); }
      { const D = dangersIn(el, [...w.els.values()].filter((e) => e.d.type === 'burner' && e.c.props.on)); if (D.length) out.push('would be DANGEROUS for real (warn the user): ' + D.map((d) => DANGERS[d.key].name).join('; ')); }
      if (el.popped) out.push('its stopper was blown out');
    } else if (el.gas) { const all = sumOf(el.gas); if (all > 1e-9) out.push('holds ' + Object.entries(el.gas).filter(([, v]) => v / all > 0.02).map(([k, v]) => `${Chem.all[k]?.text || k} ${Math.round((v / all) * 100)} %`).join(', ')); }
    return out;
  },

  building: () => `BUILDING. You say which parts there are, what is in them, and what stands on, dips into or drips over what; the app finds the places. Never give positions.
  {"do": "build", "parts": ["REF TYPE RELATION=REF KEY=VALUE", …]}  one line for each part, all new parts in one "build". Relations (REF is a part in this build, or one on the board already):
  - on=REF: a vessel on a plate (hot plate with stirrer), a tripod or a balance. Without it, it stands on the bench. The bench itself, and stands for burettes and funnels, come by themselves: don't list them.
  - in=REF: an instrument (phmeter, thermo, conduct, spectro, closeup, paper), an electrode, or a smaller vessel (a water bath) in a vessel; a flame test wire (loop) in a burner.
  - over=REF: a burette or a funnel over a vessel; a splint over a flask.
  - under=REF: a burner under a tripod.
  - from=REF to=REF: a gastube from a flask to another vessel's liquid or to a syringe; a condenser from a flask to the vessel that catches the drops (which must stand lower: put the flask on a plate or tripod); a bridge (salt bridge) from one beaker to another; a wire from one terminal to another: an electrode ("E1"), or "M1.+", "M1.-" of a meter, supply or lamp.
  - V= is the mL of water it is made up to, mix= what is in it: "hcl 0.1 M, pp 3 drops, zn 2 g" (the keys are under SUBSTANCES; M is mol/L of the whole). size= is chosen by the app when you leave it out. T0= the temperature it starts at. Quote a value with spaces.
  Examples. A titration:
  {"do": "build", "parts": ["H1 plate on=false stir=true", "V1 flask on=H1 V=25 mix=\\"hcl 0.1 M, pp 3 drops\\"", "V2 burette over=V1 V=50 mix=\\"naoh 0.1 M\\" rate=30 stop=30 open=true", "P1 phmeter in=V1"]}
  A Daniell cell:
  {"do": "build", "parts": ["V1 beaker V=120 mix=\\"znso4 1 M\\"", "V2 beaker V=120 mix=\\"cuso4 1 M\\"", "E1 electrode in=V1 mat=Zn_s", "E2 electrode in=V2 mat=Cu_s", "K1 bridge from=V1 to=V2", "M1 meter", "C1 wire from=E2 to=M1.+", "C2 wire from=E1 to=M1.-"]}
  Rules: a plate's own switch is written heats=true or heats=false (on= is a relation for vessels, but "plate on=false" is understood). A burner needs a tripod over it, and the vessel stands on the tripod. Two solutions meet only when one drips or is poured into the other: for a mixture that is there at once put both into one vessel's mix; for pouring by hand put a bottle or beaker beside it, and tell the user to drag it over while it runs. Set a speed with {"do": "scene", "props": {"rate": 10}} when the process is slow. When the user wants something that is among the KNOWN SET-UPS below, start from that one. Before you answer, go through it in "work" once more: volumes, what is in excess, does anything react at all.`,
  changing: ['  {"do": "place", "ref": REF, "on"|"in"|"over"|"under": REF2}  moves it there.  {"do": "move", "ref": REF, "by": "dx,dy"}  moves it by so many cm (y down).  To change what is in a vessel: {"do": "set", "ref": "V1", "props": {"mix": "hcl 0.2 M, zn 1 g", "V": 80}} (it starts anew with that).'],
  types: () => 'PART TYPES (type, name, values with what they are at first, live values):\n' + NovaValues.list(Object.values(TYPES).filter((d) => !d.sheet && d.type !== 'bench' && d.type !== 'stand'))
    + '\nSUBSTANCES (key, name, what it is measured in):\n' + SHELF_CATS.map((k) => `${k}: ` + Object.entries(SHELF).filter(([, q]) => q.cat === k).map(([s, q]) => `${s} ${q.name}${q.f ? ` ${q.f}` : q.as && Chem.solids[q.as] ? ` ${Chem.solids[q.as].text}` : ''} [${q.u.join('|')}${q.most ? `, ≤ ${q.most} M` : ''}]`).join('; ')).join('\n'),
  /* Set-ups that work, as lines (tests/nova.js builds every one of them). */
  KNOWN: {
    'Titration of an acid with a lye, with an indicator and a pH meter': ['H1 plate on=false stir=true', 'V1 flask on=H1 V=25 mix="hcl 0.1 M, pp 3 drops"', 'V2 burette over=V1 V=50 mix="naoh 0.1 M" rate=30 stop=35 open=true', 'P1 phmeter in=V1'],
    'Precipitate and complex: ammonia into copper sulfate': ['H1 plate on=false stir=true', 'V1 flask on=H1 V=60 mix="cuso4 0.05 M"', 'V2 burette over=V1 V=50 mix="nh3 3 M" rate=30 stop=40 open=true', 'X1 closeup in=V1'],
    'Pouring by hand: heat of neutralization': ['V1 beaker V=50 mix="hcl 1 M, pp 3 drops"', 'T1 thermo in=V1', 'V2 bottle V=50 mix="naoh 1 M"'],
    'Heating ice to steam': ['H1 plate heat=420 stir=true', 'V1 beaker on=H1 V=40 T0=0 mix="ice 110 g"', 'T1 thermo in=V1'],
    'Filtering a precipitate': ['V1 beaker V=0', 'U1 funnel over=V1', 'V2 beaker V=60 mix="cuso4 0.2 M, naoh 0.25 M"'],
    'Drying a salt out over a burner': ['S1 tripod', 'F1 burner under=S1 gas=0.3', 'V1 dish on=S1 V=25 mix="nacl 1.5 M"'],
    'Hydrogen into a gas syringe': ['V1 flask V=50 mix="hcl 1 M, zn 0.2 g"', 'G1 syringe', 'X1 gastube from=V1 to=G1'],
    'Carbon dioxide into limewater': ['V1 flask V=80 grain=lumps mix="hcl 2 M, caco3 8 g"', 'V2 beaker V=60 mix="caoh 0.008 M"', 'X1 gastube from=V1 to=V2'],
    'Oxygen, tested with a glowing splint': ['V1 flask V=40 mix="h2o2 2 M, mno2 0.5 g"', 'X1 splint over=V1'],
    'Distilling alcohol from water': ['H1 plate heat=350', 'V1 round on=H1 size=250 V=80 mix="etoh 60 mL"', 'T1 thermo in=V1', 'V2 cylinder size=50 V=0', 'X1 condenser from=V1 to=V2'],
    'Daniell cell': ['V1 beaker V=120 mix="znso4 1 M"', 'V2 beaker V=120 mix="cuso4 1 M"', 'E1 electrode in=V1 mat=Zn_s', 'E2 electrode in=V2 mat=Cu_s', 'K1 bridge from=V1 to=V2', 'M1 meter', 'C1 wire from=E2 to=M1.+', 'C2 wire from=E1 to=M1.-'],
    'Electrolysis of water, with an indicator': ['V1 beaker V=250 mix="na2so4 0.5 M, btb 12 drops"', 'E1 electrode in=V1 mat=Pt', 'E2 electrode in=V1 mat=Pt', 'U1 supply U=8', 'C1 wire from=E2 to=U1.+', 'C2 wire from=E1 to=U1.-'],
    'Copper plating (the thing to plate is the − side)': ['V1 beaker V=250 mix="cuso4 0.5 M, h2so4 0.2 M"', 'E1 electrode in=V1 mat=Fe_s', 'E2 electrode in=V1 mat=Cu_s', 'U1 supply U=2 I=1', 'C1 wire from=E2 to=U1.+', 'C2 wire from=E1 to=U1.-'],
    'Color and concentration with a photometer': ['V1 beaker V=80 mix="cuso4 0.05 M"', 'S1 spectro in=V1 lam=800'],
    'Colors of a flame': ['F1 burner', 'X1 loop in=F1 salt=Sr'],
  },
  known() { return 'KNOWN SET-UPS (they work; each part, between bars, is a line for "parts"):\n' + Object.entries(this.KNOWN).map(([k, L]) => `${k}: ${L.join(' | ')}`).join('\n'); },

  /* ---------- building ---------- */
  REL: ['on', 'in', 'over', 'under', 'from', 'to', 'at'],
  /** The part as asked for, not placed yet; its relations are in p.rel. */
  make(p, problems) {
    const d = TYPES[p.type], c = { id: uid(), type: p.type, x: 0, y: 0, props: defaultProps(p.type) }, rel = (p.rel = {}), given = {};
    if (d.pts) c.q = d.pts.map((q) => q.slice());
    for (const [k, v] of Object.entries(p.props)) {
      if (this.REL.includes(k) && !(k === 'on' && /^(true|false|yes|no|1|0)$/i.test(String(v)))) rel[k] = String(v).trim();
      else { const key = { heats: 'on', burns: 'on', contents: 'mix', content: 'mix', water: 'V', volume: 'V' }[k.toLowerCase()] || k; given[key] = v; }
    }
    if (d.vessel && given.mix === undefined) c.props.mix = [];
    for (const [k, v] of Object.entries(given)) NovaValues.put(c, k, v, p.ref, problems);
    // The size that suits what is in it.
    const sizes = d.props.find((q) => q.key === 'size');
    if (d.vessel && sizes && given.size === undefined) {
      const need = (c.props.V + c.props.mix.reduce((s, r) => s + (r.u === 'mL' ? r.a : r.u === 'g' ? r.a / (r.s === 'ice' ? 0.9 : 2) : 0), 0)) * ({ bottle: 1.05, tube: 1.3, cylinder: 1.05, dish: 1.6, crucible: 1.6 }[c.type] || 1.6), at = sizes.options.indexOf(sizes.def);
      c.props.size = sizes.options.find((o, i) => +o >= need && (i >= at || c.type === 'cylinder')) || sizes.options[sizes.options.length - 1];
    }
    if (d.prefix) c.name = p.ref;
    return c;
  },
  terminal(w, find, used) {
    const m = String(w).match(/^(.+?)(?:\.(\+|-|−|plus|minus|1|2))?$/), c = m && find(m[1]), T = c && TYPES[c.type].terminals?.(c); if (!T) return null;
    let k = m[2] ? (/^(\+|plus|1)$/.test(m[2]) ? 0 : 1) : used.has(c.id + 0) && T.length > 1 ? 1 : 0; k = Math.min(k, T.length - 1); used.add(c.id + k); return { c, k, p: T[k] };
  },
  put(app, S, parts, find, made, problems) {
    const old = S.components.slice(), all = [...old], fresh = new Map(), tops = old.filter((c) => c.type === 'bench'), Y = tops.length ? tops[tops.length - 1].y : 0;
    const lines = new Set(['gastube', 'condenser', 'bridge', 'wire']), gadgets = new Set(['supply', 'meter', 'lamp']);
    const extra = []; let xs = 0;
    for (const p of parts) { p.c = this.make(p, problems); fresh.set(p.ref, p); made.set(p.ref, p.c); }
    const of = (r) => fresh.get(r)?.c || find(r), type = (r) => of(r)?.type;
    // A vessel put straight on a burner gets its tripod.
    for (const p of [...parts]) for (const k of ['on', 'over']) if (p.rel[k] && type(p.rel[k]) === 'burner' && TYPES[p.type].vessel && p.type !== 'burette') {
      const b = p.rel[k]; let t = parts.find((q) => q.type === 'tripod' && fresh.get(b)?.rel.under === q.ref);
      if (!t) { t = { ref: `${b}_tripod`, type: 'tripod', props: {}, words: [] }; t.c = this.make(t, problems); parts.push(t); fresh.set(t.ref, t); if (fresh.has(b)) fresh.get(b).rel.under = t.ref; else { t.rel.at = `${find(b).x},${find(b).y}`; } }
      delete p.rel[k]; p.rel.on = t.ref;
    }
    for (const p of parts) if (p.type === 'burner' && !p.rel.under && !p.rel.at) { const t = parts.filter((q) => q.type === 'tripod' && !parts.some((b) => b.rel.under === q.ref)); if (t.length === 1 && parts.filter((q) => q.type === 'burner').length === 1) p.rel.under = t[0].ref; }
    const known = (p, k) => { const c = of(p.rel[k]); if (!c) { if (!['bench', 'table', 'the bench'].includes(String(p.rel[k]).toLowerCase())) problems.push(`${p.ref}: there is no “${p.rel[k]}” for ${k}=`); delete p.rel[k]; } return c; };
    const parent = new Map(); for (const p of parts) if (!lines.has(p.type)) for (const k of ['on', 'in', 'over', 'under']) if (p.rel[k]) { const c = known(p, k); if (c?.type === 'bench') delete p.rel[k]; else if (c) { parent.set(p, { k, c }); break; } }

    /* ---- each thing beside, on, in or over the one it belongs to ---- */
    const placed = new Set(old), count = new Map(), nth = (c, what) => { const k = c.id + what, n = count.get(k) || 0; count.set(k, n + 1); return n; };
    for (const c of old) if (TYPES[c.type].probe || c.type === 'electrode') { const P = pointsOf(c), t = P[P.length - 1], v = old.find((q) => TYPES[q.type].vessel && inside(q, ...t)); if (v) nth(v, c.type === 'electrode' ? 'e' : 'i'); }
    const cluster = new Map(old.map((c) => [c, 'old'])), boxes = (k) => all.filter((c) => cluster.get(c) === k && c.type !== 'bench').map((c) => worldBox(c));
    const free = (c, k) => { const b = worldBox({ ...c, q: [[0, 0]] }); return !boxes(k).some((q) => b[0] < q[2] + 0.5 && b[2] > q[0] - 0.5 && b[1] < q[3] + 0.5 && b[3] > q[1] - 0.5); };
    const beside = (p, { k, c: q }) => {
      const c = p.c, d = TYPES[c.type], v = TYPES[q.type], K = cluster.get(q);
      if (k === 'on') {
        if (!v.surface) { problems.push(`${p.ref} can’t stand on a ${q.type}`); return false; }
        if (!d.surface && !d.vessel) { problems.push(`a ${c.type} doesn’t stand on anything: leave out on=`); }
        const n = nth(q, 'on'); if (n) problems.push(`there is already something on ${p.rel.on}: only one thing fits`);
        c.x = q.x + n * 8; c.y = q.y - v.surface(q)[0]; return true;
      }
      if (k === 'under') { c.x = q.x; c.y = q.type === 'tripod' ? q.y : Y; if (q.type !== 'tripod') problems.push(`${p.ref} goes under a tripod, not under a ${q.type}`); return true; }
      if (k === 'in' && c.type === 'loop' || (k === 'over' && c.type === 'loop')) { if (q.type !== 'burner') { problems.push(`${p.ref}: a flame test wire goes in a burner`); return false; } const n = nth(q, 'l'); c.x = q.x - 9; c.y = q.y - 10 - n * 2; c.q = [[8.8, -2 + n]]; return true; }
      if (!v.vessel) { problems.push(`${p.ref}: ${p.rel[k]} is not a vessel`); return false; }
      const prof = profile(q), H = prof[prof.length - 1][0], [mx, my, mr] = mouthOf(q), L = level(q, q.props.V + q.props.mix.reduce((s, r) => s + (r.u === 'mL' ? r.a : r.u === 'g' ? r.a / 2 : 0), 0));
      if (k === 'over') {
        if (c.type === 'burette' || c.type === 'funnel') {
          const n = nth(q, 'o'); c.x = mx + (n ? (n % 2 ? 1 : -1) * Math.min(1.6, mr * 0.5) : 0); c.y = my - (c.type === 'burette' ? 0.6 : 3.8); if (n > 1) problems.push(`too much is over ${p.rel.over}`);
          const up = Y - c.y, b = c.type === 'burette', arm = b ? 11 : 9, side = n ? -1 : 1, s = { id: uid(), type: 'stand', x: c.x - arm * side, y: Y, props: { ...defaultProps('stand'), h: clamp(up + (b ? 34 : 21), 10, 120), a: clamp(up + (b ? 22 : 5), 2, 118), arm: arm * side } };
          const own = parts.find((r) => r.type === 'stand' && !placed.has(r.c) && !r.rel.at); if (own) { Object.assign(own.c, { x: s.x, y: s.y }); own.c.props = { ...s.props }; placed.add(own.c); all.push(own.c); cluster.set(own.c, K); } else { extra.push(s); all.push(s); cluster.set(s, K); }
          return true;
        }
        if (c.type === 'splint') { const tip = [mx, my + Math.min(2, H * 0.14)]; c.x = tip[0] - 8.5; c.y = tip[1] - 11.5; c.q = [[8.5, 11.5]]; return true; }
        problems.push(`a ${c.type} doesn’t go over a vessel: put it beside, and it is poured by hand while it runs`); return 'root';
      }
      // in: where it is wet, clear of the others
      if (d.vessel) { const r = Math.max(...profile(c).map((s) => s[1])); if (r > mr - 0.1) { problems.push(`${p.ref} is too wide to go into ${p.rel.in}`); return false; } c.x = q.x; c.y = q.y - 0.9; return true; }
      if (c.type === 'splint') return beside(p, { k: 'over', c: q });
      const h = clamp(L * 0.3, 0.2, 1.2), neck = Math.min(...prof.filter(([a]) => a > h).map((s) => s[1])), R = radiusAt(prof, h);
      if (c.type === 'electrode' || c.type === 'paper') {
        const n = nth(q, 'e'), E = parts.filter((r) => r.type === 'electrode' && r.rel.in === p.rel.in).length, br = parts.find((r) => r.type === 'bridge' && [r.rel.from, r.rel.to].includes(p.rel.in));
        if (n > 2) problems.push(`too much is dipped into ${p.rel.in}`);
        const off = c.type === 'paper' ? 0.5 : br && E < 2 ? (br.rel.from === p.rel.in ? -0.38 : 0.38) : E < 2 && !n ? 0 : [-0.6, 0.6, 0][n] ?? 0, room = Math.min(neck, R) - 0.8;
        if (room < 0.2) { problems.push(`${p.rel.in} is too narrow for a ${c.type}: use a beaker`); return false; }
        c.x = q.x + (c.type === 'paper' ? 0 : clamp(off * R, -room, room)); c.y = q.y - (c.type === 'paper' ? h : 0.6); return true;
      }
      const n = nth(q, 'i'), tip = [q.x + ([0.5, -0.45, 0.1, -0.75, 0.8][n] ?? 0) * Math.max(0.2, Math.min(R - 0.4, neck > 2 ? neck - 0.4 : neck * 0.95)), q.y - h];
      if (c.type === 'thermo') { const top = Math.min(tip[1] - 15, my - 5); c.x = tip[0]; c.y = top; c.q = [[0, tip[1] - top]]; return true; }
      if (!d.probe) { problems.push(`a ${c.type} doesn’t go into a vessel`); return false; }
      search: for (const dy of [-4, -10, -16, -22, -28, -36, -46]) for (const dx of [13, -13, 19, -19, 26, -26]) { c.x = q.x + dx; c.y = my + dy; if (free(c, K)) break search; }
      c.q = [[tip[0] - c.x, tip[1] - c.y]]; return true;
    };
    /* ---- the rest side by side on the bench, everything that belongs together as one ---- */
    const span = (k) => { const b = boxes(k); return b.length ? [Math.min(...b.map((q) => q[0])), Math.max(...b.map((q) => q[2]))] : [0, 0]; };
    const put = (c, k) => { placed.add(c); all.push(c); cluster.set(c, k); };
    const roots = [], later = [];
    for (const p of parts) {
      const at = p.rel.at?.match(/^\(?(-?[\d.]+),\s*(-?[\d.]+)\)?$/);
      if (at) { p.c.x = +at[1]; p.c.y = +at[2]; put(p.c, 'old'); } else if (p.type === 'bench') { p.c.y = Y; later.push(p); } else if (lines.has(p.type) || gadgets.has(p.type) || p.type === 'syringe' || p.type === 'text') later.push(p); else if (p.type === 'stand') later.push(p); else if (!parent.has(p)) roots.push(p);
    }
    const grow = (k) => { for (let go = true; go;) { go = false; for (const [p, q] of parent) { if (placed.has(p.c) || !placed.has(q.c) || cluster.get(q.c) !== k) continue; const ok = beside(p, q); parent.delete(p); if (ok === 'root') roots.push(p); else if (ok) { put(p.c, k); go = true; } } } };
    grow('old');
    const right = old.filter((c) => c.type !== 'bench').concat(all.filter((c) => cluster.get(c) === 'old' && c.type !== 'bench')).map((c) => worldBox(c)[2]);
    xs = right.length ? Math.max(...right) + 6 : 0; const empty = !right.length;
    const shift = (k, dx) => { for (const c of all) if (cluster.get(c) === k) c.x += dx; };
    const syr = parts.filter((p) => p.type === 'syringe' && !p.rel.at), to = (p) => parts.filter((q) => q.type === 'gastube' || q.type === 'condenser' || q.type === 'bridge').filter((q) => q.rel.to === p.ref);
    const syringe = (p) => { const g = to(p)[0], f = g && of(g.rel.from), my = f && TYPES[f.type].vessel ? mouthOf(f)[1] : Y - 13, k = p.ref; p.c.x = xs + (empty && !all.length ? 0 : 4); if (f) p.c.x = Math.max(p.c.x, f.x + 14); p.c.y = my - 5; put(p.c, k); const s = { id: uid(), type: 'stand', x: p.c.x + 27, y: Y, props: { ...defaultProps('stand'), h: Y - p.c.y + 14, a: Y - p.c.y, arm: -10 } }; extra.push(s); all.push(s); cluster.set(s, k); xs = Math.max(xs, span(k)[1] + 5); };
    for (let i = 0; i < roots.length; i++) {
      const p = roots[i], k = p.ref; p.c.x = 0; p.c.y = Y; if (!TYPES[p.type].vessel && !TYPES[p.type].surface && p.type !== 'burner') { problems.push(`${p.ref}: say where it goes (${TYPES[p.type].probe || p.type === 'electrode' ? 'in=' : 'on=, in= or over='} a vessel)`); continue; }
      if (p.type === 'burette' || p.type === 'funnel') { problems.push(`${p.ref}: a ${p.type} needs over= the vessel it drips into`); continue; }
      put(p.c, k); grow(k);
      const [a] = span(k), link = to(p).find((q) => of(q.rel.from) && placed.has(of(q.rel.from))), f = link && of(link.rel.from); let x = xs - a;
      if (link?.type === 'condenser') x = Math.max(x, f.x + 24); else if (link?.type === 'gastube') x = Math.max(x, f.x + 13);
      shift(k, x); xs = Math.max(xs, span(k)[1] + (parts.some((q) => q.type === 'bridge' && q.rel.from === p.ref) ? 2.5 : 4));
      for (const s of syr) if (!placed.has(s.c) && to(s).some((q) => q.rel.from === p.ref)) syringe(s);
    }
    for (const s of syr) if (!placed.has(s.c)) syringe(s);
    if (parent.size) for (const p of parent.keys()) problems.push(`${p.ref} has nothing to hold on to`);
    /* ---- what joins them ---- */
    const vesselEnd = (p, k) => { const c = known(p, k); if (!c) return null; if (!TYPES[c.type].vessel || !placed.has(c)) { problems.push(`${p.ref}: ${k}=${p.rel[k]} must be a vessel`); return null; } return c; };
    for (const p of later) {
      const c = p.c;
      if (p.type === 'bridge') { const a = vesselEnd(p, 'from'), b = vesselEnd(p, 'to'); if (!a || !b) continue; const s = Math.sign(b.x - a.x) || 1, e = (v, q) => [v.x + q * radiusAt(profile(v), 1.2) * 0.5, v.y - 1.2], [m, n] = [e(a, s), e(b, -s)]; if (Math.abs(b.x - a.x) > 26) problems.push(`${p.ref}: ${p.rel.from} and ${p.rel.to} stand too far apart for a salt bridge`); c.x = m[0]; c.y = m[1]; c.q = [[n[0] - m[0], n[1] - m[1]]]; put(c, 'join'); }
      else if (p.type === 'gastube' || p.type === 'condenser') {
        const a = vesselEnd(p, 'from'); if (!a) continue; if (!TYPES[a.type].cork) problems.push(`${p.ref}: gas is led away from a flask, round flask or test tube, not from a ${a.type}`);
        a.props.cork = false; const [mx, my] = mouthOf(a), b = known(p, 'to'); if (!b) continue; let e;
        if (b.type === 'syringe') { if (p.type === 'condenser') problems.push(`${p.ref}: a condenser drips into a vessel, not into a syringe`); e = [b.x, b.y]; } else if (!TYPES[b.type].vessel) { problems.push(`${p.ref}: to=${p.rel.to} must be a vessel or a syringe`); continue; } else { const m = mouthOf(b); e = p.type === 'condenser' ? [m[0], m[1] - 0.8] : [b.x - radiusAt(profile(b), 0.8) * 0.3, b.y - 0.8]; if (p.type === 'condenser' && my > e[1] - 2) problems.push(`${p.ref}: ${p.rel.to} must stand lower than the mouth of ${p.rel.from}: put ${p.rel.from} on a plate or a tripod, or choose a lower vessel`); }
        c.x = mx; c.y = my; c.q = [[e[0] - mx, e[1] - my]]; put(c, 'join');
      }
    }
    /* ---- supplies, meters and lamps over the electrodes they are wired to ---- */
    const wires = later.filter((p) => p.type === 'wire'), G = later.filter((p) => gadgets.has(p.type)), bare = (w) => String(w || '').replace(/\.(\+|-|−|plus|minus|1|2)$/, '');
    const E = (g) => { const seen = new Set([g.ref]), found = []; for (const r of seen) for (const w of wires) for (const [a, b] of [[w.rel.from, w.rel.to], [w.rel.to, w.rel.from]]) if (bare(a) === r && !seen.has(bare(b))) { const c = of(bare(b)); if (c?.type === 'electrode') found.push(c); else if (c && gadgets.has(c.type) && !placed.has(c)) seen.add(bare(b)); } return found; };
    const rows = []; for (const g of G) { const f = E(g), x = f.length ? f.reduce((s, c) => s + c.x, 0) / f.length : xs, y = f.length ? Math.min(...f.map((c) => c.y)) - 20.4 : Y - 6; rows.push({ g, x, y, f: f.length }); if (!f.length) xs += 10; }
    for (const r of rows) { const same = rows.filter((q) => q.f && r.f && Math.abs(q.x - r.x) < 9), i = same.indexOf(r); r.g.c.x = r.x + (r.f ? (i - (same.length - 1) / 2) * 10 : 0); r.g.c.y = r.y; }
    for (const r of rows) put(r.g.c, 'join');
    const used = new Set();
    for (const p of wires) {
      const f2 = (r) => { const c = of(r); return c && placed.has(c) ? c : null; }, a = this.terminal(p.rel.from ?? '', f2, used), b = this.terminal(p.rel.to ?? '', f2, used), c = p.c;
      if (!a || !b) { problems.push(`${p.ref}: ${!a ? `from=${p.rel.from}` : `to=${p.rel.to}`} has no terminal (an electrode, or M1.+ and M1.- of a meter, supply or lamp)`); continue; }
      c.x = a.p[0]; c.y = a.p[1]; c.q = [[b.p[0] - a.p[0], b.p[1] - a.p[1]]]; if (p.props.color === undefined) c.props.color = [a, b].some((q) => TYPES[q.c.type].terminals(q.c).length > 1 && q.k === 1) ? 'Blue' : 'Red'; put(c, 'join');
    }
    for (const p of later) if (p.type === 'stand' && !placed.has(p.c)) { p.c.x = xs; p.c.y = Y; put(p.c, 'join'); xs += 14; }
    /* ---- in the middle, on a bench ---- */
    const isNew = (c) => !old.includes(c), made2 = all.filter((c) => isNew(c) && c.type !== 'bench');
    if (empty && made2.length) { const b = made2.map((c) => worldBox(c)), dx = -Math.round((Math.min(...b.map((q) => q[0])) + Math.max(...b.map((q) => q[2]))) / 2); if (!parts.some((p) => p.rel.at)) for (const c of made2) c.x += dx; }
    const st = made2.filter((c) => !lines.has(c.type) && !gadgets.has(c.type)).map((c) => worldBox(c)), lo = Math.min(...st.map((q) => q[0])) - 3, hi = Math.max(...st.map((q) => q[2])) + 3;
    if (st.length) {
      const own = later.find((p) => p.type === 'bench'), t = tops[tops.length - 1];
      if (t && !own) { const a = Math.min(lo, t.x - t.props.w / 2), b = Math.max(hi, t.x + t.props.w / 2); if (b - a > t.props.w + 0.1) { t.props.w = Math.ceil(b - a); t.x = (a + b) / 2; } }
      else { const c = own?.c || { id: uid(), type: 'bench', x: 0, y: Y, props: defaultProps('bench') }; c.x = Math.round((lo + hi) / 2); c.y = Y; c.props.w = Math.max(own?.props.w ? c.props.w : 0, Math.ceil(hi - lo + 2)); extra.unshift(c); if (own) made.set(own.ref, c); }
    }
    let ty = Y + 4; for (const p of later) if (p.type === 'text') { p.c.x = Number.isFinite(lo) ? lo + 3 : 0; p.c.y = ty; ty += 1.4 * (p.c.props.size || 1) * (String(p.c.props.text).split('\n').length + 1); if (p.props.size === undefined) p.c.props.size = 1.5; put(p.c, 'join'); }
    const round = (c) => { c.x = +c.x.toFixed(3); c.y = +c.y.toFixed(3); if (c.q) c.q = c.q.map((q) => q.map((v) => +v.toFixed(3))); return c; };
    for (const c of extra) S.components.push(round(c));
    for (const p of parts) if (p.type !== 'bench' && placed.has(p.c)) S.components.push(round(p.c)); else if (p.type !== 'bench') made.delete(p.ref);
  },
  act(app, S, what, a, c, find, problems) {
    if (what === 'move') {
      const by = String(Array.isArray(a.by) ? a.by.join() : a.by ?? '').match(/^\+?(-?[\d.]+),\s*\+?(-?[\d.]+)$/), to = String(Array.isArray(a.to) ? a.to.join() : a.to ?? '').match(/^(-?[\d.]+),\s*(-?[\d.]+)$/);
      if (!by && !to) { problems.push(`where to move ${a.ref} is not clear: "by": "dx,dy"`); return false; }
      if (by) { c.x += +by[1]; c.y += +by[2]; } else { c.x = +to[1]; c.y = +to[2]; } return true;
    }
    if (what === 'place') {
      const k = this.REL.find((r) => a[r] !== undefined); if (!k) { problems.push(`where to place ${a.ref} is missing`); return false; }
      // Built anew where it belongs, with everything it is and holds.
      const T = { components: S.components.filter((q) => q !== c) }, made = new Map(), p = { ref: a.ref, type: c.type, words: [], props: { [k]: a[k] } };
      this.put(app, T, [p], (r) => { const q = find(r); return q === c ? null : q; }, made, problems); const q = made.get(a.ref); if (!q || !T.components.includes(q)) return false;
      Object.assign(c, { x: q.x, y: q.y, ...(q.q ? { q: q.q } : {}) }); for (const n of T.components) if (n !== q && !S.components.includes(n)) S.components.push(n); return true;
    }
    problems.push(`“${what}” is nothing that can be done`); return false;
  },

  /* ---------- trying it out ---------- */
  /** The scene as it would be, at work for a moment, off the board: what is not where it should be among the parts in `mine`. */
  tryOut(S, mine, name) {
    const out = []; let w; try { w = new ChemWorld(S); } catch (e) { return [`it can’t be worked out: ${e.message}`]; }
    for (const el of w.els.values()) {
      const c = el.c, t = c.type, n = name(c.id); if (!mine.has(c.id)) continue;
      if (el.mix && t !== 'funnel' && (el.mix.V + el.mix.Vs) * 1000 > capacity(c) * 1.001) out.push(`${n} can’t hold ${Math.round((el.mix.V + el.mix.Vs) * 1000)} mL: choose a larger size`);
      if ((el.d.probe && t !== 'loop' || t === 'electrode') && !el.in) out.push(`${n} is dipped into nothing`);
      if ((t === 'burette' || t === 'funnel') && !w.under(c.x, c.y, el)) out.push(`there is nothing under ${n}`);
      if (el.d.gasline && (!el.from || !(el.to || el.below))) out.push(`${n} doesn’t lead from one vessel to another`);
      if (t === 'bridge' && !el.joins) out.push(`${n} doesn’t join two solutions`);
      if (t === 'burner' && c.props.on && !w.vessels().some((v) => v.flame === el) && ![...w.els.values()].some((q) => q.d.type === 'loop' || q.d.type === 'tripod')) out.push(`nothing is over the flame of ${n} (unless that is meant)`);
      if (el.d.vessel && t !== 'burette' && t !== 'funnel' && !el.d.tool && !el.under && !el.bath) out.push(`${n} hangs in the air`);
    }
    if (out.length) return out;
    const t0 = performance.now(); try { for (let i = 0; i < 20 && performance.now() - t0 < 300; i++) w.step(0.1); } catch (e) { return [`it fails after ${w.t.toFixed(1)} s: ${e.message}`]; }
    for (const v of w.vessels()) if (!Number.isFinite(v.mix.T)) out.push(`what is in ${name(v.c.id)} can’t be worked out`);
    return out;
  },
};
