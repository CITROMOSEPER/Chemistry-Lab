'use strict';
// Application shell, laid out and behaving like Whiteboard and Circuit Lab: the menu and the scene's name top
// left, undo / redo / scale top right, the parameters on the left, the tools and parts in the dock.
// Also: per-object undo, persistence, the gallery and stickers (js/gallery.js, from Whiteboard),
// cloud sync (js/sync.js), import / export, share links and live boards.

const $ = (s) => document.querySelector(s);
const LS_SETTINGS = 'chemistrylab.settings';
const NARROW = () => innerWidth < 900;
const APP_URL = 'https://citromoseper.github.io/Chemistry-Lab/';   // (where GitHub Pages will publish the app: Invite others)
const UPRIGHT = (edge) => edge === 'left' || edge === 'right';
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const DEFAULT_SETTINGS = {
  showValues: true, showNames: false, gridStyle: 'dots', tooltips: true, pourHold: 0.6,
  theme: 'system', canvas: 'theme', canvasCustom: '#f4f1e8',
  inspector: true, scope: false, scopeH: 230,
  lang: '',                             // the interface's language ('' : as the device prefers; js/lang.js)
  orient: 'landscape', offPage: false, zoomLock: false, hLock: false,
  dockEdge: 'bottom', simEdge: 'top', inspEdge: 'left',      // where the dock, the simulation bar and the parameters are docked
  nick: '', turnUrl: '', turnUser: '', turnPass: '',
  export: { format: 'png', area: 'scene', style: 'live', scale: '2', bg: 'board', grid: false, pictures: true, embed: true },
};
/* What a file box asks for. On a computer only the plain extensions: a kind (image/*, text/plain) is
   spelled out by the browser as every extension the system knows for it, and Windows' file window can hang on
   a list that long when its file types are opened. Phones need the kinds, to offer photos. */
const acceptFor = (list) => (IOS || /Android/.test(navigator.userAgent) ? list : list.split(',').filter((t) => !t.includes('/')).join(','));
const SCENE_TYPES = [{ description: 'Chemistry Lab scene', accept: { 'application/json': ['.chemlb'] } }];
const OPEN_TYPES = [{ description: 'Chemistry Lab', accept: { 'application/json': ['.chemlb', '.json'], 'image/png': ['.png'], 'image/svg+xml': ['.svg'], 'application/pdf': ['.pdf'] } }];

/* What a scene sets for itself: the speed (bench time per second of real time), how warm the room is, and its measurements. */
const SCENE_SETTINGS = { rate: 1, room: 25 };
const RATE_MIN = 0.1, RATE_MAX = 200, STEP = 0.05;
const simRate = (s) => s.rate;
const sceneSettings = (s) => {
  s = s && typeof s === 'object' ? s : {};
  const num = (k, lo, hi) => (Number.isFinite(s[k]) ? clamp(s[k], lo, hi) : SCENE_SETTINGS[k]), table = validTable(s.table);
  return { rate: num('rate', RATE_MIN, RATE_MAX), room: num('room', -30, 60), ...(table ? { table } : {}) };
};
/** What a vessel holds, from a file: only what is on the shelf, in amounts there can be. */
const validMix = (v) => (Array.isArray(v) ? v : []).filter((r) => r && typeof r === 'object' && Object.hasOwn(SHELF, r.s) && Number.isFinite(+r.a)).slice(0, 10).map((r) => { const q = SHELF[r.s], u = q.u.includes(r.u) ? r.u : q.u[0]; return { s: r.s, a: clamp(+r.a, 0, u === 'M' ? Chem.mostOf(r.s) : u === 'drops' ? 500 : 2000), u }; });
/** A value from a file: of the right kind and within its limits, or the default. */
function validProp(p, v) {
  if (p.type === 'bool') return !!v;
  if (p.type === 'mix') return validMix(v);
  if (p.type === 'select') return p.options.includes(typeof p.def === 'string' ? String(v) : v) ? (typeof p.def === 'string' ? String(v) : v) : p.def;
  if (p.type === 'color') return Object.hasOwn(TINTS, v) ? v : p.def;
  if (p.type === 'multiline') return String(v ?? '').slice(0, 20000);
  const n = +v;
  return Number.isFinite(n) ? clamp(p.type === 'int' ? Math.round(n) : n, p.min ?? -1e12, p.max ?? 1e12) : p.def;
}
/** How far one turn of a single part goes: a text (as in Circuit Lab) and a support, a quarter; else 15°. */
const turnOf = (c) => (TYPES[c.type].annotation ? 90 : 15);
/** a speed rounded to 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6 or 8 times a power of ten */
function roundRate(r) {
  const e = Math.floor(Math.log10(r)), m = r / 10 ** e;
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const best = steps.reduce((a, b) => (Math.abs(Math.log(b / m)) < Math.abs(Math.log(a / m)) ? b : a));
  return +(best * 10 ** e).toPrecision(3);
}

/** What is said of what isn't modeled (Chem's gaps): over the list, and in passing. */
const GAP_WORDS = {
  none: ['These react in reality, but not in this app:', (t) => `Not modeled: ${t} react in reality, but not in this app`],
  rough: ['These react in another way in reality:', (t) => `Modeled only roughly: ${t} react in another way in reality`],
  heat: ['Heat changes these in reality, but not in this app:', (t) => `Not modeled: heat changes ${t} in reality, but not in this app`],
};

class App {
  constructor() {
    const saved = safeJSON(localStorage.getItem(LS_SETTINGS)) || {};
    this.settings = { ...DEFAULT_SETTINGS, ...saved };
    this.settings.export = { ...DEFAULT_SETTINGS.export, ...(saved.export || {}) };
    WB.l10n?.set(this.settings.lang || WB.systemLang());
    if (NARROW()) this.settings.inspector = false;
    this.scene = { components: [], pictures: [], settings: { ...SCENE_SETTINGS }, board: { kind: 'infinite' } };
    this.title = '';
    this.fileHandle = null;             // the device file this scene was opened from or saved to
    this.saveTarget = 'gallery';        // where Ctrl S saves: 'file' or 'gallery' (whichever was used last)
    this.unsaved = false;
    this.images = new Map();            // key -> { src, img }
    this.net = null;                    // the scene at work (js/world.js): { world, els, errors }
    this.forgetDangers();
    this.running = false;
    this.history = []; this.hIndex = -1; this.snap = new Map();
    this.clipboard = null;
    this.applyTheme();
    this.editor = new Editor($('#canvas'), this);
    this.scope = new Scope($('#scope-canvas'), this);
    $('#scope-canvas').__l10n = true;                       // (its texts are the app's: translated, js/lang.js)
    this.buildBars();
    this.buildMenus();
    this.buildDock();
    this.buildScope();
    this.buildSelBar();
    this.buildSheets();
    this.buildNova();
    this.initAi();
    this.bindKeys();
    this.bindDrop();
    this.applyPanels();
    this.initPanels();
    this.initTips();
    this.initModules();
    this.load()
      .catch((e) => { window.__loadError = e; console.error('restoring the scene', e); })
      .then(() => requestAnimationFrame((t) => { this.last = t; this.loop(t); requestAnimationFrame(() => document.body.classList.add('ready')); }));
  }

  /* ================= the scene ================= */

  get world() { return this.net?.world || null; }
  /** (A bench can be changed at any time.) */
  get atStart() { return true; }
  elOf(c) { return this.net?.els.get(c.id) || null; }

  /** The canonical, plain form of one object ('c' part, 'p' picture). */
  plain(k, o) {
    const g = o.g && o.g.length ? { g: [...o.g] } : {};          // the groups it is in, outermost first
    if (k === 'c') return { id: o.id, type: o.type, x: o.x, y: o.y, ...(o.q?.length ? { q: o.q.map((p) => [...p]) } : {}), ...(o.rot ? { rot: o.rot } : {}), ...(o.flip ? { flip: true } : {}), props: { ...o.props, ...(o.props.mix ? { mix: o.props.mix.map((r) => ({ ...r })) } : {}) }, ...(o.name ? { name: o.name } : {}), ...g };
    return { id: o.id, x: o.x, y: o.y, w: o.w, h: o.h, img: o.img, ...(o.opacity !== undefined && o.opacity !== 1 ? { opacity: o.opacity } : {}), ...(o.locked ? { locked: true } : {}), ...g };
  }

  /** Something from a file, a link or another browser -> a valid object, or null. */
  accept(k, r) {
    if (!r || typeof r !== 'object') return null;
    const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
    const id = typeof r.id === 'string' && r.id.length <= 64 ? r.id : uid();
    const o = this.acceptBare(k, r, num, id);
    if (!o) return null;
    if (Array.isArray(r.g)) { const g = r.g.filter((x) => typeof x === 'string' && x.length <= 64).slice(0, 32); if (g.length) o.g = g; }
    return o;
  }
  acceptBare(k, r, num, id) {
    if (k === 'c') {
      const d = Object.hasOwn(TYPES, r.type) ? TYPES[r.type] : null;
      if (!d) return null;
      const far = (v) => clamp(num(v), -1e5, 1e5), props = defaultProps(r.type), given = r.props && typeof r.props === 'object' ? r.props : {};
      for (const p of d.props) if (Object.hasOwn(given, p.key)) props[p.key] = validProp(p, given[p.key]);
      const c = { id, type: r.type, x: far(r.x), y: far(r.y), rot: norm180(num(r.rot)), ...(r.flip && d.annotation ? { flip: true } : {}), name: typeof r.name === 'string' ? r.name.slice(0, 40) : undefined, props };
      if (d.pts) {
        const q = Array.isArray(r.q) ? r.q.filter((p) => Array.isArray(p)).map((p) => [far(p[0]), far(p[1])]) : [];
        c.q = q.length === d.pts.length ? q : newPoints(r.type);
      }
      return c;
    }
    if (k === 'p') {
      if (typeof r.img !== 'string') return null;
      return { id, x: num(r.x), y: num(r.y), w: Math.max(0.25, num(r.w, 10)), h: Math.max(0.25, num(r.h, 10)), img: r.img, opacity: clamp(num(r.opacity, 1), 0.05, 1), locked: !!r.locked };
    }
    return null;
  }

  /** The scene as a file object. images: include the pictures' data. */
  serialize({ images = true, scope = true } = {}) {
    const c = this.scene;
    const out = {
      v: WB.FORMAT, app: 'chemistrylab', title: this.shownTitle(), created: new Date(c.created || Date.now()).toISOString(),
      board: isSheet(c.board) ? { kind: 'sheet', name: c.board.name, orient: c.board.orient, offPage: c.board.offPage, ...(c.board.name === 'Custom' ? { pw: c.board.pw, ph: c.board.ph } : {}) } : { kind: 'infinite' },
      components: c.components.map((o) => this.plain('c', o)),
      pictures: c.pictures.map((o) => this.plain('p', o)),
      settings: { ...c.settings },
    };
    if (scope) out.scope = this.scope.serialize();
    const keys = new Set(c.pictures.map((p) => p.img));
    if (images && keys.size) {
      out.images = {};
      for (const k of keys) { const im = this.images.get(k); if (im) out.images[k] = im.src; }
    }
    const chats = this.novaAll ? this.novaChats : [];
    if (chats.length) out.nova = { chats: chats.map((c) => ({ id: c.id, title: c.title, board: { created: c.board.created, title: c.board.title }, created: c.created, updated: c.updated, msgs: c.msgs })) };   // Nova's chats travel with the scene
    return out;
  }

  /* The document around the scene: its name and where it is saved. Replacing the scene is an
     undo step (as in Whiteboard), which brings these back too. */
  docState() { return { title: this.title, ref: WB.gallery.ref, fileHandle: this.fileHandle, saveTarget: this.saveTarget }; }
  setDocState(d) {
    this.title = d.title; WB.gallery.ref = d.ref; this.fileHandle = d.fileHandle; this.saveTarget = d.saveTarget;
    this.showTitle();
  }
  shownTitle() { return this.title && this.title.trim() ? this.title : 'Untitled'; }
  showTitle() {
    const el = $('#doc-title');
    if (document.activeElement !== el) el.value = this.shownTitle();
    document.title = `${this.shownTitle()} – Chemistry Lab`;
    WB.sync?.renderCloud?.();
    this.syncNovaBoard?.();
  }

  /**
   * Replace the scene. history: 'reset' (nothing to undo), 'step' (an undoable change), 'none'.
   * doc: the document state after it (title, gallery entry, file), restored by undo/redo.
   */
  setScene(data, { fit = true, history = 'reset', scope, doc } = {}) {
    const before = this.docState();
    if (data.images && typeof data.images === 'object') for (const [k, src] of Object.entries(data.images)) if (typeof src === 'string' && /^data:image\//.test(src)) this.addImage(src, k);
    const comps = (data.components || []).map((r) => this.accept('c', r)).filter(Boolean);
    const pics = (data.pictures || []).map((r) => this.accept('p', r)).filter(Boolean);
    const seen = new Set();
    for (const list of [comps, pics]) for (const o of list) { if (seen.has(o.id)) o.id = uid(); seen.add(o.id); }
    this.scene = { components: comps, pictures: pics, settings: sceneSettings(data.settings), board: normalizeBoard(data.board), created: Date.parse(data.created) || Date.now() };
    for (const c of comps) if (!c.name) c.name = this.nextName(c.type);
    if (doc) this.setDocState({ ...before, ...doc });
    else if (typeof data.title === 'string') this.title = data.title === 'Untitled' ? '' : data.title.slice(0, 80);
    if (this.novaAll) this.loadNova(data);           // (after the title: its chats belong to this scene)
    this.editor.sel.clear();
    this.editor.placing = null;
    this.net = null; this.forgetDangers();
    this.setRunning(false);
    this.recompile();
    this.scope.load(scope ?? data.scope);
    if (this.scope.traces.length && !this.settings.scope && !NARROW()) this.toggleScope(true);
    this.scope.clear();
    this.renderScopeChips();
    if (history === 'reset') { this.history = []; this.hIndex = -1; this.snap = this.snapMap(); this.updateUndo(); }
    else if (history === 'step') this.commit(true, { before, after: this.docState() });
    else this.snap = this.snapMap();
    this.showTitle();
    this.updateSpeedTitle();
    this.refreshInspector(true);
    this.updateSelBar();
    this.autosave();
    if (fit) requestAnimationFrame(() => this.editor.fit(false));
  }
  nextName(type) {
    const pre = TYPES[type].prefix;
    if (!pre) return undefined;
    let n = 1;
    const used = new Set(this.scene.components.map((c) => c.name));
    while (used.has(pre + n)) n++;
    return pre + n;
  }

  /* The bench, set up anew from the scene. What was not changed in itself goes on from where it is: a vessel that is only moved keeps what
     has become of its contents; one whose contents were changed starts with those. */
  recompile() {
    const was = this.net?.world, w = new ChemWorld(this.scene); if (was) w.copyState(was);
    this.net = { world: w, els: w.els, errors: [] };
    if (this.scope?.sync()) this.renderScopeChips();
    this.renderErrors();
    this.editor.dirty = true;
    this.refreshHLock?.(); if (!this.running && this.risks.size && this.risksOf !== this.contents()) this.risks.clear(); this.showDangerSign();
  }

  /** Change made during a gesture or a toggle: worked out again, shown to others, no undo step. */
  live(save = false) {
    this.recompile();
    Live.changed(true);
    if (save) this.autosave();
  }
  snapMap() {
    const m = new Map();
    const c = this.scene;
    for (const o of c.components) m.set(o.id, JSON.stringify({ k: 'c', o: this.plain('c', o) }));
    for (const o of c.pictures) m.set(o.id, JSON.stringify({ k: 'p', o: this.plain('p', o) }));
    m.set('_meta', JSON.stringify({ settings: c.settings, board: c.board }));
    return m;
  }

  /** Commit a finished edit as an undo step. doc: { before, after } when the document itself changed. */
  commit(force = false, doc = null) {
    this.recompile();
    const cur = this.snapMap(), changes = [];
    for (const [id, s] of cur) if (this.snap.get(id) !== s) changes.push({ id, before: this.snap.get(id) ?? null, after: s });
    for (const [id, s] of this.snap) if (!cur.has(id)) changes.push({ id, before: s, after: null });
    this.snap = cur;
    if (changes.length || doc) {
      this.history = this.history.slice(0, this.hIndex + 1);
      this.history.push({ changes, doc });
      if (this.history.length > 300) this.history.shift();
      this.hIndex = this.history.length - 1;
    }
    if (!changes.length && !force) return;
    if (!doc) this.changed();
    Live.changed();
    this.autosave();
    this.refreshInspector();
    this.updateUndo();
    this.updateSelBar();
  }

  /** Something about the scene changed: unsaved now (a gallery scene saves itself shortly). */
  changed() {
    this.unsaved = true;
    WB.sync?.renderCloud?.();
    clearTimeout(this.galT);
    this.changedSince ||= Date.now();
    // Into its gallery file once nothing has changed for a while, or after a few minutes of steady work
    // (leaving the page saves it too, and so does a cloud sync).
    if (WB.gallery.ref && this.saveTarget === 'gallery') this.galT = setTimeout(() => this.quietSave(), Math.min(30000, Math.max(1500, this.changedSince + 180000 - Date.now())));
  }
  async quietSave() {
    if (!this.unsaved || !WB.gallery.ref || this.saveTarget !== 'gallery') return;
    if (this.editor.drag || document.activeElement === $('#doc-title')) { clearTimeout(this.galT); this.galT = setTimeout(() => this.quietSave(), 5000); return; }     // (not in the middle of a move, or of typing its name)
    try { if (await WB.gallery.quietSave()) this.markSaved(); } catch (e) { console.warn('saving to the gallery', e); }
  }
  markSaved() { this.unsaved = false; this.changedSince = 0; clearTimeout(this.galT); WB.sync?.renderCloud?.(); }
  commitSoon() { clearTimeout(this.commitT); this.commitT = setTimeout(() => this.commit(), 400); }
  undo() {
    if (this.hIndex < 0) return;
    const e = this.history[this.hIndex]; if (e.doc) this.forgetDangers();
    this.applyChanges(e.changes, 'before');
    if (e.doc) this.setDocState(e.doc.before);
    this.hIndex--;
    this.updateUndo();
  }
  redo() {
    if (this.hIndex >= this.history.length - 1) return;
    this.hIndex++;
    const e = this.history[this.hIndex]; if (e.doc) this.forgetDangers();
    this.applyChanges(e.changes, 'after');
    if (e.doc) this.setDocState(e.doc.after);
    this.updateUndo();
  }
  applyChanges(changes, side) {
    const c = this.scene;
    for (const ch of [...changes].reverse()) {
      const v = ch[side];
      if (ch.id === '_meta') {
        if (v) { const m = JSON.parse(v); c.settings = sceneSettings(m.settings); c.board = normalizeBoard(m.board); }
        continue;
      }
      const { k, o } = JSON.parse(v || ch[side === 'before' ? 'after' : 'before']), list = k === 'c' ? c.components : c.pictures, i = list.findIndex((q) => q.id === ch.id);
      const obj = v ? this.accept(k, o) : null;
      if (i >= 0) obj ? (list[i] = obj) : list.splice(i, 1); else if (obj) list.push(obj);
    }
    const ids = new Set(this.allObjects().map((o) => o.id));
    this.editor.sel = new Set([...this.editor.sel].filter((id) => ids.has(id)));
    this.recompile();
    this.snap = this.snapMap();
    this.updateSpeedTitle();
    this.changed();
    Live.changed();
    this.autosave();
    this.refreshInspector(true);
    this.updateUndo();
    this.updateSelBar();
  }
  removeObject(id) {
    const c = this.scene;
    c.components = c.components.filter((o) => o.id !== id);
    c.pictures = c.pictures.filter((o) => o.id !== id);
  }
  updateUndo() {
    $('#btn-undo').disabled = this.hIndex < 0;
    $('#btn-redo').disabled = this.hIndex >= this.history.length - 1;
  }
  placeFromGhost(keep) {
    const p = this.editor.placing;
    if (!p) return;
    if (p.sticker) {
      this.insertPieces(p.data, p.x - p.cx, p.y - p.cy, { group: !!p.sticker.group });
      if (!keep) this.editor.cancelPlacing();
      return;
    }
    if (p.from && twoEnded(p) && dist2([0, 0], p.q[p.q.length - 1]) < 0.3) { p.from = null; return; }      // (both ends at one spot: nothing)
    const c = this.accept('c', { id: uid(), type: p.type, x: p.x, y: p.y, q: p.q, rot: p.rot, props: p.props });
    c.name = this.nextName(p.type);
    this.scene.components.push(c);
    keep = keep || p.sticky;
    this.editor.sel = keep ? new Set() : new Set([c.id]);
    if (keep) { p.from = null; p.q = newPoints(p.type); p.props = { ...p.props }; } else this.editor.cancelPlacing();
    this.commit();
    this.selectionChanged();
  }
  placingChanged() {
    const t = this.editor.placing?.type;
    if (!this.editor.placing && this.placeToast) { this.placeToast = false; this.hideToast(); }
    for (const el of document.querySelectorAll('.part, [data-place]')) el.setAttribute('aria-pressed', String(!!t && (el.dataset.type || el.dataset.place) === t));
    // Putting something down (a net label, a sheet, a part…) is the one thing going on: no tool is lit meanwhile.
    const tool = this.editor.placing ? null : this.editor.tool;
    for (const b of document.querySelectorAll('#dock .tool')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    this.updateSelBar();
    this.refreshInspector(true);
  }

  /** Put copies of parts and pictures on the board, moved by (dx, dy), selected. */
  insertPieces(data, dx, dy, { group = false } = {}) {
    if (data.images && typeof data.images === 'object') for (const [k, src] of Object.entries(data.images)) if (typeof src === 'string' && /^data:image\//.test(src)) this.addImage(src, k);
    const names = new Set(this.scene.components.map((c) => c.name));
    const sel = new Set(), gmap = new Map(), outer = group ? 'g' + uid() : null;
    const regroup = (o, r) => {                     // copies are groups of their own, apart from the originals
      const g = (Array.isArray(r.g) ? r.g : []).map((x) => { if (!gmap.has(x)) gmap.set(x, 'g' + uid()); return gmap.get(x); });
      if (outer) g.unshift(outer);
      if (g.length) o.g = g; else delete o.g;
    };
    for (const r of data.components || []) {
      const c = this.accept('c', { ...r, id: uid(), x: r.x + dx, y: r.y + dy });
      if (!c) continue;
      if (!c.name || names.has(c.name)) c.name = this.nextName(c.type);     // (its own name, unless that is taken)
      names.add(c.name);
      regroup(c, r);
      this.scene.components.push(c); sel.add(c.id);
    }
    for (const r of data.pictures || []) {
      if (!this.images.has(r.img)) continue;
      const p = this.accept('p', { ...r, id: uid(), x: r.x + dx, y: r.y + dy });
      if (p) { regroup(p, r); this.scene.pictures.push(p); sel.add(p.id); }
    }
    if (!sel.size) return;
    this.editor.sel = sel;
    this.commit();
    this.selectionChanged();
  }

  /* ---------- pictures ---------- */

  addImage(src, key) {
    if (!key) { let h = 2166136261; for (let i = 0; i < src.length; i += Math.max(1, (src.length / 20000) | 0)) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619); } key = 'i' + (h >>> 0).toString(36) + src.length.toString(36); }
    if (!this.images.has(key)) this.images.set(key, { src, img: null });
    else if (!this.images.get(key).src) this.images.get(key).src = src;
    this.editor.dirty = true;
    return key;
  }
  imageEl(key) {
    const im = this.images.get(key);
    if (!im || !im.src) return null;
    if (!im.img) {
      im.img = new Image();
      im.img.onload = () => { im.ready = true; this.editor.dirty = true; };
      im.img.src = im.src;
    }
    return im.ready ? im.img : null;
  }

  /** Visible board area in grid units. */
  viewRect() {
    const ed = this.editor, ins = this.insets();
    const [x1, y1] = ed.toWorld(ins.left, ins.top), [x2, y2] = ed.toWorld(ed.W - ins.right, ed.H - ins.bottom);
    return { x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) };
  }
  async importFiles(files, at) {
    let added = 0;
    for (const file of files) {
      try {
        const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
        // An export of a scene: its parts come back, editable, as one group (as in Whiteboard).
        const inside = await IO.extractFile(file).catch(() => null);
        if (inside) { if (this.importScene(WB.parse(inside), at)) { added++; continue; } }
        if (IO.isPdf(head)) added += await this.importPdf(file, at);
        else if (/^image\//.test(file.type) || /\.(png|jpe?g|webp|bmp|gif|svg)$/i.test(file.name)) { await this.importPicture(file, at); added++; }
        else if (/\.(chemlb|json)$/i.test(file.name) || file.type === 'application/json') {     // another scene's file: added to this one
          const d = WB.parse(await file.text());
          if (!d.title || d.title === 'Untitled') d.title = file.name.replace(/\.[^.]+$/, '');
          if (this.importScene(d, at)) added++; else this.toast(`“${file.name}” is empty`);
        } else this.toast(`“${file.name}” isn’t a scene, a picture or a PDF`);
      } catch (e) { console.warn(e); this.toast(`Couldn’t import “${file.name}”`); }
    }
    return added;
  }

  /** Around everything among these pieces ({ components, pictures }): [x1, y1, x2, y2], or null. */
  boxOfPieces(d) {
    const boxes = [...(d.components || []).map((r) => this.accept('c', r)).filter(Boolean).map(worldBox), ...(d.pictures || []).map((p) => [p.x, p.y, p.x + p.w, p.y + p.h])];
    return boxes.length ? [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))] : null;
  }

  /** The parts of another scene, put on this one as a group around `at` (or the middle of the view). */
  importScene(d, at) {
    const box = d?.components?.length ? this.boxOfPieces(d) : null;
    if (!box) return false;
    const [x1, y1, x2, y2] = box;
    const v = this.viewRect(), c = at || [v.x + v.w / 2, v.y + v.h / 2];
    let dx = Math.round(c[0] - (x1 + x2) / 2), dy = Math.round(c[1] - (y1 + y2) / 2);
    [dx, dy] = clampMove(this.scene.board, [x1, y1, x2, y2], dx, dy);
    this.insertPieces(d, dx, dy, { group: true });
    this.toast(`“${d.title || 'Scene'}” added as a group`, 'Undo', () => this.undo(), 6000);
    return true;
  }
  pictureRect(pxW, pxH, at, maxFrac = 0.6) {
    const v = this.viewRect(), page = pageOf(this.scene.board);
    let w = pxW / 9.6, h = pxH / 9.6;                         // true size at 96 dpi (0.1 in per grid unit)
    const lim = page && !this.scene.board.offPage ? { w: page.w, h: page.h } : { w: v.w * maxFrac, h: v.h * maxFrac };
    const k = Math.min(1, lim.w / w, lim.h / h);
    w *= k; h *= k;
    const cx = at ? at[0] : v.x + v.w / 2, cy = at ? at[1] : v.y + v.h / 2;
    let x = Math.round((cx - w / 2) * 4) / 4, y = Math.round((cy - h / 2) * 4) / 4;
    if (confined(this.scene.board)) { x = clamp(x, page.x, page.x + page.w - w); y = clamp(y, page.y, page.y + page.h - h); }
    return { x, y, w: Math.round(w * 4) / 4, h: Math.round(h * 4) / 4 };
  }
  async importPicture(file, at) {
    const pic = await IO.pictureFromFile(file);
    const key = this.addImage(pic.src);
    const r = this.pictureRect(pic.w, pic.h, at);
    const p = { id: uid(), ...r, img: key, opacity: 1, locked: false };
    this.scene.pictures.push(p);
    this.editor.sel = new Set([p.id]);
    this.commit();
    this.selectionChanged();
    this.toast('Picture added — drag its corner to resize, or lock it in its parameters to trace over it');
  }
  async importPdf(file, at) {
    this.toast('Reading the PDF…', null, null, 60000);
    let pages;
    try { pages = await WB.readPdf(await file.arrayBuffer(), (i, n) => this.toast(`Reading page ${i} of ${n}…`, null, null, 60000)); }
    catch (e) { console.warn(e); this.toast('That PDF couldn’t be read (pdf.js needs a web server or the internet)'); return 0; }
    const v = this.viewRect();
    let y = at ? at[1] : v.y + 2;
    const sel = new Set();
    for (const pg of pages) {
      const key = this.addImage(pg.src);
      const r = this.pictureRect(pg.w * 1, pg.h * 1, null, 0.9);
      const p = { id: uid(), x: at ? at[0] - r.w / 2 : r.x, y, w: r.w, h: r.h, img: key, opacity: 1, locked: false };
      y += r.h + 2;
      this.scene.pictures.push(p); sel.add(p.id);
    }
    this.editor.sel = sel;
    this.commit();
    this.selectionChanged();
    this.toast(`${pages.length} page${pages.length === 1 ? '' : 's'} added as pictures`);
    return pages.length;
  }
  selectedItems() {
    const s = this.editor.sel, c = this.scene;
    return { comps: c.components.filter((o) => s.has(o.id)), pics: c.pictures.filter((o) => s.has(o.id)) };
  }
  deleteSelection() {
    const s = this.editor.sel;
    if (!s.size) return;
    const c = this.scene;
    c.components = c.components.filter((o) => !s.has(o.id));
    c.pictures = c.pictures.filter((o) => !s.has(o.id));
    s.clear();
    this.commit();
    this.selectionChanged();
  }

  /** Turned a quarter about its middle; a single block, wheel or gear, by 15°. */
  rotateSelection(dir = 1, held = false) {
    if (!this.editor.placing && !this.canTurn()) return;
    const ed = this.editor, p = ed.placing;
    if (p && !p.sticker) { if (p.from) return; if (TYPES[p.type].turns) p.rot = norm180(p.rot + turnOf(p) * dir); else if (p.q) p.q = p.q.map(([x, y]) => (dir > 0 ? [-y, x] : [y, -x])); ed.dirty = true; return; }
    if (ed.drag && !held) return;
    const { comps } = this.selectedItems();
    if (!comps.length) return;
    if (comps.length === 1 && TYPES[comps[0].type].turns) comps[0].rot = norm180((comps[0].rot || 0) + turnOf(comps[0]) * dir);
    else this.turnAll(comps, (x, y, px, py) => (dir > 0 ? [px - (y - py), py + (x - px)] : [px + (y - py), py - (x - px)]), (c) => { c.rot = norm180((c.rot || 0) + 90 * dir); });
    if (held) this.live(); else this.commit();
  }
  /** Moves every point of these parts by fn(x, y, middle x, middle y), what each is then turned by `each`. */
  turnAll(comps, fn, each) {
    const all = comps.flatMap(pointsOf), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const px = Math.round(Math.min(...xs) + Math.max(...xs)) / 2, py = Math.round(Math.min(...ys) + Math.max(...ys)) / 2;
    for (const c of comps) { setPoints(c, pointsOf(c).map(([x, y]) => fn(x, y, px, py))); if (TYPES[c.type].turns) each(c); }
  }

  /** Mirror left to right (or upside down) about its middle. What turns or moves one way then goes the other. */
  flipSelection(vertical = false) {
    const ed = this.editor;
    if (ed.placing || ed.drag || !this.canTurn()) return;
    const { comps } = this.selectedItems();
    this.turnAll(comps, (x, y, px, py) => (vertical ? [x, 2 * py - y] : [2 * px - x, y]), (c) => { c.flip = !c.flip; c.rot = norm180((vertical ? 180 : 0) - (c.rot || 0)); });
    this.commit();
  }

  /* What is copied goes to the device's clipboard, as text (a small scene file), so it can be pasted in
     another window, browser or device sharing the clipboard; and into this browser's storage, for the menus'
     Paste, which can't read the device's clipboard without asking. */
  copy(cut = false) {
    const { comps, pics } = this.selectedItems(), n = comps.length + pics.length;
    if (!n) return;
    this.clipboard = this.piecesText(comps, pics);
    this.pasteCount = 0; this.pasteSpot = '';
    try { localStorage.setItem('chemistrylab.clipboard', this.clipboard); }
    catch { try { localStorage.removeItem('chemistrylab.clipboard'); } catch { /* ignore */ } }     // (too big to keep: this window still has it)
    this.toClipboard(this.clipboard);
    if (cut) this.deleteSelection();
    else this.toast(`Copied ${n} item${n > 1 ? 's' : ''} — double-tap the board to paste there`);
  }
  piecesText(comps, pics) {
    const images = {};
    for (const p of pics) { const im = this.images.get(p.img); if (im?.src) images[p.img] = im.src; }
    return JSON.stringify({ app: 'chemistrylab', clip: 1, components: comps.map((o) => this.plain('c', o)), pictures: pics.map((o) => this.plain('p', o)), ...(Object.keys(images).length ? { images } : {}) });
  }

  /** Text onto the device's clipboard (within a key press or a click). */
  toClipboard(text) {
    const old = () => {                                      // (where the page may not write to it: by a copy event)
      const on = (e) => { e.preventDefault(); e.stopPropagation(); e.clipboardData.setData('text/plain', text); };
      document.addEventListener('copy', on, true);
      try { document.execCommand('copy'); } catch { /* ignore */ }
      document.removeEventListener('copy', on, true);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(old); else old();
  }

  /** What a text from the clipboard holds of a scene: copied pieces, or a whole scene file; or null. */
  clipOf(text) {
    if (typeof text !== 'string' || !/^\s*\{/.test(text) || !text.includes('"components"')) return null;
    const d = safeJSON(text);
    return d && d.app === 'chemistrylab' && Array.isArray(d.components) ? d : null;
  }

  /** The last thing copied, in this window or in another one of this browser. */
  clipText() {
    let kept = null;
    try { kept = localStorage.getItem('chemistrylab.clipboard'); } catch { /* ignore */ }
    return kept || this.clipboard || null;
  }
  canPaste() { return !!this.clipText(); }

  /** Where Ctrl V pastes: under the mouse, when it is over the board (a second time there, a little further on). */
  pasteAtMouse(data) {
    const ed = this.editor, m = ed.mouse;
    if (!m.inside || !Number.isFinite(m.sx)) { this.paste({ data }); return; }
    const spot = Math.round(m.sx) + ',' + Math.round(m.sy), [x, y] = ed.toWorld(m.sx, m.sy);
    this.pasteAgain = spot === this.pasteSpot ? (this.pasteAgain || 0) + 1 : 0;
    this.pasteSpot = spot;
    this.paste({ data, at: [x + 2 * this.pasteAgain, y + 2 * this.pasteAgain] });
  }
  paste({ at, data = safeJSON(this.clipText()) } = {}) {
    const box = data && this.boxOfPieces(data);
    if (!box) return;
    let dx, dy;
    if (at) {
      const [x1, y1, x2, y2] = box;
      dx = Math.round(at[0] - (x1 + x2) / 2); dy = Math.round(at[1] - (y1 + y2) / 2);
      [dx, dy] = clampMove(this.scene.board, box, dx, dy);
    } else {
      this.pasteCount = (this.pasteCount || 0) + 1;
      dx = dy = 2 * this.pasteCount;
    }
    this.insertPieces(data, dx, dy);
  }
  duplicate() {
    const { comps, pics } = this.selectedItems();
    if (comps.length || pics.length) this.insertPieces(JSON.parse(this.piecesText(comps, pics)), 2, 2);
  }
  selectAll() {
    const c = this.scene;
    this.editor.sel = new Set([...c.components.map((o) => o.id), ...c.pictures.filter((p) => !p.locked).map((o) => o.id)]);
    this.selectionChanged();
  }

  /* ---------- groups: nested, as deep as you like ----------
     Each object lists the groups it is in, outermost first (o.g). Selecting one selects everything in
     its outermost group; grouping wraps what is selected in a new outermost group; ungrouping takes
     the outermost one away, so the groups inside it come back as they were. */
  allObjects(c = this.scene) { return [...c.components, ...c.pictures]; }

  /** ids, grown to whole outermost groups. */
  withGroups(ids) {
    const top = new Set();
    for (const o of this.allObjects()) if (ids.has(o.id) && o.g?.length) top.add(o.g[0]);
    if (!top.size) return ids;
    const out = new Set(ids);
    for (const o of this.allObjects()) if (o.g?.length && top.has(o.g[0]) && !(o.locked && o.img)) out.add(o.id);
    return out;
  }
  selectedGroups() {
    const s = this.editor.sel, top = new Set();
    for (const o of this.allObjects()) if (s.has(o.id) && o.g?.length) top.add(o.g[0]);
    return top;
  }

  /** How many separate things are selected (a group counts once). */
  selectedUnits() {
    const s = this.editor.sel, seen = new Set();
    let n = 0;
    for (const o of this.allObjects()) {
      if (!s.has(o.id)) continue;
      if (o.g?.length) { if (!seen.has(o.g[0])) { seen.add(o.g[0]); n++; } } else n++;
    }
    return n;
  }
  groupSelection() {
    if (this.selectedUnits() < 2) return;
    const id = 'g' + uid(), s = this.editor.sel;
    for (const o of this.allObjects()) if (s.has(o.id)) o.g = [id, ...(o.g || [])];
    this.commit();
    this.selectionChanged();
    this.toast('Grouped');
  }
  ungroupSelection() {
    const top = this.selectedGroups();
    if (!top.size) return;
    for (const o of this.allObjects()) if (o.g?.length && top.has(o.g[0])) { o.g = o.g.slice(1); if (!o.g.length) delete o.g; }
    this.commit();
    this.selectionChanged();
    this.toast(top.size > 1 ? `${top.size} groups taken apart` : 'Ungrouped');
  }
  nudge(dx, dy) {
    const { comps, pics } = this.selectedItems();
    if (!comps.length && !pics.length) return;
    // (what is joined to them comes along, as when they are dragged)
    const ed = this.editor, d = {};
    ed.beginMove(d); ed.applyMove(d, dx, dy);
    if (d.holding) Live.release();
    this.commit();
  }

  /* Save the selected parts as a sticker: the sticker gallery opens to choose its folder (as in Whiteboard). */
  saveSelectionAsSticker() {
    const { comps } = this.selectedItems();
    if (!comps.length) { this.toast('Select some parts first, then save them as a sticker'); return; }
    const x1 = Math.floor(Math.min(...comps.map((c) => worldBox(c)[0]))), y1 = Math.floor(Math.min(...comps.map((c) => worldBox(c)[1])));
    const label = comps.length === 1 ? TYPES[comps[0].type].name : 'Sticker';
    WB.stickers.save(WB.serialize({ title: label, components: comps.map((o) => ({ ...this.plain('c', o), x: o.x - x1, y: o.y - y1, name: undefined })) }), label);
  }

  /** A sticker chosen in the sticker gallery: it follows the pointer until a tap or click puts it down. */
  placeSticker(text, opt = {}) {
    let d;
    try { d = WB.parse(text); } catch (e) { this.toast(e.message); return; }
    this.editor.startPlacingSticker({ data: d, group: !!opt.group });
    if (!this.editor.placing) return;
    const v = this.viewRect();
    this.editor.ghostTo(v.x + v.w / 2, v.y + v.h / 2);
    this.editor.mouse.inside = true;
    this.updateSelBar();
    this.toast(`Tap or click where “${d.title}” goes · Esc cancels`, null, null, 5000);
  }

  /* ================= running ================= */

  loop(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - this.last) / 1000));
    this.last = ts;
    this.simTick();
    this.editor.frame(dt);
    if (this.settings.scope && this.scope.dirty) { this.scope.render(); this.scope.dirty = false; }
    this.scopeSheet?.step(dt);
    if (ts - (this.lastUi || 0) > 120) { this.lastUi = ts; this.updateLive(); }
    requestAnimationFrame((t) => this.loop(t));
  }

  /* Runs the scene for the real time since it last ran. It never owes time: one that fell behind goes on at the
     set speed, not faster. How fast it really ran, over the last half second, shows under the clock. */
  simTick() {
    const now = performance.now(), wall = Math.max(0, (now - (this.lastSim || now)) / 1000), dt = Math.min(0.05, wall);
    this.lastSim = now;
    if (!this.running || !this.world || this.world.error) { this.meter = null; return; }
    const ran = this.runFrame(dt);
    const m = wall > 3 ? (this.meter = null) : (this.meter ||= { wall: 0, ran: 0, rate: 0 });     // (asleep meanwhile: measured anew)
    if (!m) return;
    m.wall += wall; m.ran += ran;
    if (m.wall < 0.5) return;
    const set = simRate(this.scene.settings), got = m.ran / m.wall;
    m.rate = this.gotRate = Math.abs(got / set - 1) < 0.02 ? set : got;
    m.wall = m.ran = 0;
    const behind = got < set * 0.8;
    if (behind || this.behind) { this.behind = behind; this.updateSpeedTitle(); }
  }

  /** The speed it really runs at, under the clock: orange when that is less than the one set. */
  showRealSpeed() {
    const out = $('#real-speed'), r = this.running && !this.world?.error ? this.meter?.rate : 0;
    out.textContent = r > 0 ? fmtQ(r, '×', 2) : '—';
    out.classList.toggle('behind', r > 0 && r < simRate(this.scene.settings) * 0.95);
  }

  /** Returns the bench time it ran (with the part of a step it carries over). Faster means longer steps, up to half a second. */
  runFrame(dt) {
    const h = this.stepLength(), had = this.stepAcc || 0, want = simRate(this.scene.settings) * dt / h + had, n = Math.floor(want), done = n > 0 ? this.runSteps(n) : 0;
    this.stepAcc = done === n ? want - n : 0;
    return Math.max(0, done + this.stepAcc - had) * h;
  }
  stepLength() { return clamp(simRate(this.scene.settings) / 60, STEP / 2, 0.5); }
  runSteps(n) {
    const t0 = performance.now(), w = this.world, h = this.stepLength(); w.rate = simRate(this.scene.settings);
    let i = 0;
    for (; i < n; i++) {
      try { w.step(h); } catch (e) { console.error('a step', e); w.error = `This can’t be worked out: ${e.message}`; this.setRunning(false); this.renderErrors(); break; }
      if (this.scope.traces.length) this.scope.sample(w.t);
      this.bench?.tick(w);
      if (this.askDanger(w)) { i++; break; }
      if (performance.now() - t0 > 22) { i++; break; }
    }
    return i;
  }

  /* ---------- pouring by hand, while it runs ---------- */
  /** What a vessel in the hand would pour into with the mouse at (x, y): the vessel the mouse is on, or right above. Only the mouse counts, not
      where the vessel in the hand is. keep: the one it is on already, which it leaves a little further out (so that it can't flicker at the edge). */
  pourTarget(c, [x, y], keep = null) {
    const el = this.elOf(c), w = this.world; if (!this.running || !w || !el?.mix || c.type === 'burette' || c.type === 'funnel' || (c.props.cork && !el.popped)) return null;
    if (!keep && !(el.mix.V > 1e-6 || Object.keys(el.mix.s).length)) return null; let best = null, d = Infinity;
    for (const v of w.vessels()) {
      if (v === el || v.d.tool || v.c.type === 'burette' || (v.c.props.cork && !v.popped)) continue; const [mx, my] = mouthOf(v.c), half = Math.max(...profile(v.c).map((q) => q[1])), more = v.c.id === keep ? 0.8 : 0, up = Math.max(0, my - y), side = Math.abs(x - mx);
      if (side > half + 0.4 + more || y > v.c.y + 0.5 + more || up > 20 + more) continue; const q = up + 0.3 * side; if (q < d) { d = q; best = v.c.id; }
    }
    return best;
  }
  /** What a pipette goes into with its tip at (x, y) and the mouse at (mx, my): the vessel its tip is in (or just above), else the one the mouse is on. */
  pipetteTarget([x, y], [mx, my], keep = null) {
    const w = this.world; if (!this.running || !w) return null; let best = null, d = Infinity;
    for (const v of w.standing()) {
      if (v.c.type === 'burette' || (v.c.props.cork && !v.popped)) continue; const [vx, top, r] = mouthOf(v.c), half = Math.max(...profile(v.c).map((q) => q[1])) + (v.c.id === keep ? 0.8 : 0), more = v.c.id === keep ? 0.8 : 0;
      const tip = Math.abs(x - vx) < half + 0.3 && y > top - 1.5 - more && y < v.c.y + 1 + more, hand = Math.abs(mx - vx) < half && my > top - 0.5 - more && my < v.c.y + 0.5 + more; if (!tip && !hand) continue;
      const q = (tip ? 0 : 100) + r + 0.1 * Math.abs((tip ? x : mx) - vx); if (q < d) { d = q; best = v.c.id; }
    }
    return best;
  }
  /** Where a pipette's tip is held in vessel v: under the surface to draw up (going down with it), over it to let out. x: where the hand has it. */
  pipettePose(c, v, pip, x) {
    const [mx, my, r] = mouthOf(v.c), room = Math.max(0, r - profile(c)[2][1] - 0.1), s = this.world.surface(v);
    return [clamp(x, mx - room, mx + room), pip === 'in' ? s + Math.min(1.2, 0.7 * (v.c.y - s)) : Math.min(my + 2, s - 0.6)];
  }
  /** Where vessel c is held to pour into `to`, tilted by k, its body on the other side: its (x, y). No part of it is in the vessel. */
  pourPose(c, to, side, k) {
    const deg = (k * 180) / Math.PI, prof = profile(c), H = prof[prof.length - 1][0], r = prof[prof.length - 1][1], [tx, ty, tr] = mouthOf(to), [ux, uy] = turnBy(side * r, -0.3 * H, deg), x = tx - side * (0.6 + 0.35 * tr) - ux, py = ty - 1.2 - uy; let lift = 0;
    const body = prof.flatMap(([h, q]) => [-1, 1].map((s) => turnBy(s * q, 0.7 * H - h, deg)));
    const half = Math.max(...profile(to).map((q) => q[1])) + 0.2; for (const [bx, by] of body) if (Math.abs(x + bx - tx) < half) lift = Math.max(lift, py + by - (ty - 0.4));
    return [x, py - lift + 0.7 * H];
  }
  /** Begin to pour from c by hand ({ to, side }), or stop (null). */
  pourHand(c, p = null) { if (this.world) this.world.pouring = c && p ? { from: c.id, to: p.to, side: p.side, rate: 0.8, ...(p.pip ? { pip: p.pip } : {}) } : null; this.editor.dirty = true; }

  runPressed() { this.setRunning(!this.running); }
  setRunning(on) {
    if (on && this.world?.error) { this.net = null; this.scope.clear(); this.recompile(); }
    this.running = !!on;
    if (!on && this.world) this.world.pouring = null;
    const b = $('#btn-run');
    b.innerHTML = on ? ICONS.pause : ICONS.play;
    b.title = on ? 'Pause (Space)' : 'Run (Space)';
    b.setAttribute('aria-label', on ? 'Pause' : 'Run');
    b.setAttribute('aria-pressed', String(!!on));
    if (this.editor) { this.editor.dirty = true; }
  }

  /** Back to the start, as it was built, to build on. */
  resetSim() {
    this.net = null; this.stepAcc = 0;
    this.scope.clear(); this.bench?.reset();
    this.setRunning(false);
    this.recompile();
    this.refreshInspector(true);
  }
  stepOnce() {
    if (this.running) this.setRunning(false);
    if (this.world?.error) return;
    this.runSteps(Math.max(1, Math.round(1 / this.stepLength() * Math.min(1, simRate(this.scene.settings) / 10))));
    this.editor.dirty = true;
  }

  /* ================= bars and menus ================= */

  buildBars() {
    const ic = (id, name) => { const e = $(id); e.innerHTML = ICONS[name]; return e; };
    $('#btn-undo').onclick = () => this.undo();
    $('#btn-redo').onclick = () => this.redo();
    ic('#btn-step', 'step').onclick = () => this.stepOnce();
    ic('#btn-reset', 'reset').onclick = () => this.resetSim();
    $('#btn-bench').onclick = () => this.openBench();
    ic('#btn-scope', 'scope').onclick = () => this.toggleScope();
    ic('#btn-inspector', 'inspector').onclick = () => this.togglePanel();
    $('#speed-icon').innerHTML = ICONS.gauge;
    $('#btn-run').onclick = () => this.runPressed();
    this.initToast();
    this.setRunning(false);
    // The speed: scene time per second, RATE_MIN to RATE_MAX on a logarithmic slider, in round steps.
    const span = Math.log10(RATE_MAX / RATE_MIN);
    this.slider($('#speed'), {
      get: () => Math.log10(simRate(this.scene.settings) / RATE_MIN) / span,
      set: (t) => { this.scene.settings.rate = clamp(roundRate(RATE_MIN * Math.pow(10, t * span)), RATE_MIN, RATE_MAX); this.behind = false; this.gotRate = 0; this.meter = null; this.updateSpeedTitle(); },
      end: () => this.commit(),
    });
    this.initHLock();
    // The name: shown as "Untitled" until it has one; typing it renames the scene (and its gallery file on the next save).
    const title = $('#doc-title');
    title.addEventListener('input', () => { const v = title.value.trim(); this.title = v && v !== 'Untitled' ? v.slice(0, 80) : ''; document.title = `${this.shownTitle()} – Chemistry Lab`; this.autosave(); this.unsaved = true; Live.changed(true); });
    let named = '';
    title.addEventListener('focus', () => { named = this.title; });
    title.addEventListener('blur', () => { title.value = this.shownTitle(); if (this.title !== named) this.changed(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.quietSave(); });
    title.addEventListener('focus', () => title.select());
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') title.blur(); e.stopPropagation(); });
    let wide = innerWidth;
    window.addEventListener('resize', () => {
      // (a phone's keyboard or address bar coming and going changes only the height: what is open stays)
      if (innerWidth !== wide || !matchMedia('(pointer: coarse)').matches) this.closeMenus();
      else if ($('#search-menu').classList.contains('open')) this.placeSearch();
      wide = innerWidth;
      this.applyPanels();
    });
  }
  updateSpeedTitle() {
    const s = this.scene.settings, rate = simRate(s), sp = $('#speed');
    const behind = this.running && this.behind && this.gotRate > 0;
    sp.title = behind ? `This computer keeps up with ${fmtQ(this.gotRate, '×', 2)} here`
      : `Speed: ${fmtQ(rate, '×')} real time`;
    sp.classList.toggle('behind', behind);
    $('#speed-label').textContent = fmtQ(rate, '×', 2);
    sp.refresh?.();
  }
  viewChanged() {
    if (this.zoomRaf) return;
    this.zoomRaf = requestAnimationFrame(() => { this.zoomRaf = 0; $('#btn-zoom').textContent = `${Math.round(this.editor.zoom * 100)}%`; });
  }

  /* The menu and the zoom menu, as in Whiteboard: fixed menus that open under their buttons. */
  buildMenus() {
    const ed = this.editor;
    const mid = () => { const ins = this.insets(); return [ins.left + (ed.W - ins.left - ins.right) / 2, ins.top + (ed.H - ins.top - ins.bottom) / 2]; };
    this.ACTIONS = {
      new: () => this.openSheets('new'),
      examples: () => this.openExamples(),
      nova: () => this.toggleNova(),
      gallery: () => WB.gallery.open(),
      'save-gallery': () => this.saveDefault(),
      'save-to': () => this.saveAs(),
      open: () => this.openFrom(),
      stickers: () => WB.stickers.open(),
      copy: () => this.copy(),
      paste: () => this.paste(),
      export: () => this.openExport(),
      import: () => $('#import-input').click(),
      share: () => this.openShare(),
      'open-link': () => this.openSheet('#open-link', '#open-link-input'),
      settings: () => this.openSettings(),
      'zoom-in': () => ed.zoomAt(...mid(), 1.25),
      'zoom-out': () => ed.zoomAt(...mid(), 0.8),
      'zoom-100': () => { if (!this.settings.zoomLock) ed.zoomTo(100); },
      'zoom-fit': () => { if (!this.settings.zoomLock) ed.fit(true); },
      'zoom-lock': () => this.setZoomLock(!this.settings.zoomLock),
    };
    this.syncZoomLock();
    for (const b of document.querySelectorAll('#menu .mi, #zoom-menu .mi')) b.addEventListener('click', () => { this.closeMenus(); this.ACTIONS[b.dataset.act](); });
    $('#btn-menu').addEventListener('click', () => this.toggleMenu('#menu', '#btn-menu'));
    $('#btn-zoom').addEventListener('click', () => this.toggleMenu('#zoom-menu', '#btn-zoom'));
    $('#live-pill').addEventListener('click', () => { this.toggleMenu('#people-menu', '#live-pill'); if ($('#people-menu').classList.contains('open')) this.renderPeople(); });
    $('#people-share').addEventListener('click', () => { this.closeMenus(); this.openShare(); });
    document.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.menu, #btn-menu, #btn-zoom, #btn-search, #live-pill, #btn-mode, #lang-btn, .dd')) this.closeMenus();
    }, true);
  }
  toggleMenu(sel, btn) {
    const m = $(sel), open = !m.classList.contains('open');
    this.closeMenus();
    if (!open) return;
    if (sel === '#menu') {
      $('#mi-save-gallery span').textContent = this.fileHandle && this.saveTarget === 'file' ? `Save to “${this.fileHandle.name}”` : 'Save to gallery';
      this.squeezeMenu(m);
    }
    m.classList.add('open');
    $(btn).setAttribute('aria-expanded', 'true');
  }

  /* Where the menu doesn't fit the screen, items step aside in their data-squeeze order (as in Whiteboard). */
  squeezeMenu(menu) {
    const items = [...menu.querySelectorAll('[data-squeeze]')].sort((a, b) => a.dataset.squeeze - b.dataset.squeeze);
    items.forEach((b) => b.classList.remove('squeezed'));
    const room = innerHeight - menu.getBoundingClientRect().top - 12;
    for (const b of items) { if (menu.scrollHeight <= room) break; b.classList.add('squeezed'); }
    let prev = null;
    for (const el of menu.children) {
      if (el.tagName === 'HR') { el.classList.toggle('squeezed', !prev || prev.tagName === 'HR'); if (!el.classList.contains('squeezed')) prev = el; }
      else if (!el.classList.contains('squeezed')) prev = el;
    }
  }
  closeMenus() {
    for (const m of document.querySelectorAll('.menu.open')) if (m.id !== 'g-menu') m.classList.remove('open');
    this.pickAnchor?.setAttribute('aria-expanded', 'false');
    for (const b of document.querySelectorAll('#btn-menu, #btn-zoom, #btn-search, #live-pill, #btn-mode, #lang-btn, .dd, .err-more')) b.setAttribute('aria-expanded', 'false');
  }

  /* Zoom lock (the zoom menu, as in Whiteboard): the zoom stays where it is. Pinching only moves the
     board, and zoom in, zoom out, actual size and fit are off until it is unlocked. */
  setZoomLock(on) {
    this.settings.zoomLock = !!on; this.saveSettings(); this.syncZoomLock();
    this.toast(on ? 'Zoom locked' : 'Zoom unlocked');
  }
  syncZoomLock() {
    const on = !!this.settings.zoomLock;
    $('#btn-zoom').classList.toggle('locked', on);
    for (const m of document.querySelectorAll('#zoom-menu [data-act]')) {
      if (m.dataset.act === 'zoom-lock') m.setAttribute('aria-checked', String(on));
      else m.disabled = on;
    }
  }

  /* The sideways lock (beside undo, on a sheet, as in Whiteboard): the sheet stays centred left to
     right, and moving the board only scrolls it up and down. */
  hLocked() { return !!this.settings.hLock && isSheet(this.scene.board); }
  initHLock() {
    $('#btn-hlock').addEventListener('click', () => {
      this.settings.hLock = !this.settings.hLock; this.saveSettings(); this.refreshHLock();
      this.toast(this.settings.hLock ? 'The sheet stays centred: moving scrolls it up and down' : 'The sheet moves freely again');
      if (this.settings.hLock) this.editor.viewAnim = null;
    });
  }
  refreshHLock() {
    const sheet = isSheet(this.scene.board), b = $('#btn-hlock');
    if (b.hidden === sheet) { b.hidden = $('#hlock-sep').hidden = !sheet; }
    b.setAttribute('aria-pressed', String(this.hLocked()));
  }

  /** An example scene, its notes and name in the interface's language (they are the app's words). */
  exampleData(ex) {
    const d = ex.build(), t = (s) => (WB.l10n ? WB.l10n.t(s) : s);
    for (const c of d.components || []) if (c.type === 'text' && typeof c.props?.text === 'string') c.props.text = c.props.text.split('\n').map(t).join('\n');          // (line by line: the equations among them are the same everywhere)
    d.title = t(ex.name);
    return d;
  }
  setCursor() { const t = this.editor.tool; this.editor.cv.style.cursor = t === 'hand' ? 'grab' : t === 'laser' ? 'none' : 'default'; }
  setTool(t) {
    this.editor.tool = t;
    if (this.editor.placing) this.editor.cancelPlacing();
    for (const b of document.querySelectorAll('#dock .tool')) b.setAttribute('aria-pressed', String(b.dataset.tool === t));
    this.setCursor();
    this.editor.cv.classList.toggle('t-laser', t === 'laser');
    if (t !== 'laser') this.editor.laserOff();
  }

  /* Theme and canvas colour, as in Whiteboard's settings. */
  applyTheme() {
    const s = this.settings, root = document.documentElement;
    const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    const c = s.canvas === 'light' ? '#ffffff' : s.canvas === 'dark' ? '#1c1c1e' : s.canvas === 'custom' ? s.canvasCustom : '';
    if (c) root.style.setProperty('--canvas', c); else root.style.removeProperty('--canvas');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#1c1c1e' : '#ffffff';
    if (!this.themeWatch) {
      this.themeWatch = matchMedia('(prefers-color-scheme: dark)');
      this.themeWatch.addEventListener('change', () => this.settings.theme === 'system' && this.applyTheme());
    }
    if (this.editor) { this.editor.readColors(); this.drawPaletteIcons(); this.scope.dirty = true; }
  }
  canvasColor() { return getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim() || '#ffffff'; }

  /* ================= panels ================= */

  togglePanel(force) {
    this.settings.inspector = force ?? !this.settings.inspector;
    this.applyPanels();
    this.saveSettings();
    if (this.settings.inspector) this.refreshInspector(true);
  }

  /* The graph runs across the free width above whatever lies at the bottom. A panel at the side
     makes it move over only if it reaches down into the graph's height: a short parameters
     panel leaves the graph its full width. */
  fitScopeSides() {
    const R = this.scopeRoom;
    if (!R) return;
    const root = document.documentElement, h = Math.round(this.scopeH || this.settings.scopeH) + 10;
    const top = R.off.bottom - h;
    let l = R.U.l, r = R.U.r;
    for (const { el, edge } of R.sides) {
      const b = el.getBoundingClientRect();
      if (!b.width || b.bottom + R.GAP <= top) continue;
      if (edge === 'left') l = Math.max(l, b.right + R.GAP); else r = Math.min(r, b.left - R.GAP);
    }
    root.style.setProperty('--scope-l', Math.round(l) + 'px');
    root.style.setProperty('--scope-r', Math.round(innerWidth - r) + 'px');
  }
  applyPanels() {
    document.body.classList.toggle('no-inspector', !this.settings.inspector);
    document.body.classList.toggle('scope-open', !!this.settings.scope);
    $('#btn-inspector').setAttribute('aria-pressed', String(!!this.settings.inspector));
    $('#btn-scope').setAttribute('aria-pressed', String(!!this.settings.scope));
    if (this.PANELS) this.layoutPanels();
  }

  /* ================= docked panels (Whiteboard's "Docked panels") =================
     The dock, the simulation bar and the parameters can be dragged by their body (anywhere that
     isn't a control; the parameters by their heading). Let go, a panel docks at the nearest edge of
     the screen: upright at the left or right, lying flat at the top or bottom (the parameters only
     at the left or right). At the top, a panel that fits between the title bar and the undo bar
     sits in that row; otherwise below them. Panels at the same edge stack, the dock nearest it. */
  initPanels() {
    const ALL = ['left', 'right', 'top', 'bottom'];
    this.PANELS = [
      { el: $('#dock'), key: 'dockEdge', def: 'bottom', edges: ALL },
      { el: $('#bar-sim'), key: 'simEdge', def: 'top', edges: ALL },
      { el: $('#inspector'), key: 'inspEdge', def: 'left', edges: ['left', 'right'] },
    ];
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;left:var(--pad);top:var(--top);right:var(--padr);bottom:var(--bottom)';
    document.body.appendChild(probe);
    this.insetProbe = probe;
    const CONTROLS = 'button, input, textarea, a, .fslider, [role="slider"], #parts, .menu';
    const nearest = (p, x, y) => {
      const d = { left: x, right: innerWidth - x, top: y, bottom: innerHeight - y };
      return p.edges.reduce((a, b) => (d[b] < d[a] ? b : a));
    };
    for (const p of this.PANELS) {
      const el = p.el;
      el.addEventListener('pointerdown', (e) => {
        if ((e.button !== 0 && e.pointerType === 'mouse') || e.target.closest(CONTROLS) || this.panelDrag) return;
        if (el.id === 'inspector' && !e.target.closest('.ihead')) return;      // (the rest of it scrolls)
        e.preventDefault();
        this.closeMenus();
        el.setPointerCapture(e.pointerId);
        const r = el.getBoundingClientRect();
        this.panelDrag = { p, id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false };
      });
      el.addEventListener('pointermove', (e) => {
        const d = this.panelDrag;
        if (!d || d.p !== p || e.pointerId !== d.id) return;
        if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
        if (!d.moved) { d.moved = true; el.classList.remove('docked-snap'); el.classList.add('docked-drag'); }
        // Turning upright or flat near an edge of the other kind, keeping the same spot along it under the pointer.
        const edge = nearest(p, e.clientX, e.clientY), wasUp = el.classList.contains('vert');
        if (UPRIGHT(edge) !== wasUp && el.id !== 'inspector') {
          const t = wasUp ? d.oy / el.offsetHeight : d.ox / el.offsetWidth;
          this.orient(p, edge);
          el.style.maxWidth = el.style.maxHeight = '';
          if (wasUp) { d.ox = t * el.offsetWidth; d.oy = el.offsetHeight / 2; } else { d.oy = t * el.offsetHeight; d.ox = el.offsetWidth / 2; }
        }
        const w = el.offsetWidth, h = el.offsetHeight;
        el.style.left = clamp(e.clientX - d.ox, 4 - w / 2, innerWidth - w / 2 - 4) + 'px';
        el.style.top = clamp(e.clientY - d.oy, 4 - h / 2, innerHeight - h / 2 - 4) + 'px';
      });
      const end = (e) => {
        const d = this.panelDrag;
        if (!d || d.p !== p || e.pointerId !== d.id) return;
        this.panelDrag = null;
        if (!d.moved) return;
        if (e.type !== 'pointercancel') { this.settings[p.key] = nearest(p, e.clientX, e.clientY); this.saveSettings(); }
        for (const q of this.PANELS) q.el.classList.add('docked-snap');
        $('#scope').classList.add('docked-snap');
        this.layoutPanels();
        clearTimeout(this.snapT);
        this.snapT = setTimeout(() => { this.PANELS.forEach((q) => q.el.classList.remove('docked-snap')); $('#scope').classList.remove('docked-snap'); }, 380);
        el.classList.remove('docked-drag');
        this.editor.dirty = true;
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    }
    addEventListener('resize', () => this.layoutPanels());
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (!this.panelDrag) this.layoutPanels(); });
      [...this.PANELS.map((p) => p.el), $('#bar-file'), $('#bar-view')].forEach((el) => ro.observe(el));
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this.layoutPanels());
    this.layoutPanels();
  }
  edgeOf(p) { const e = this.settings[p.key]; return p.edges.includes(e) ? e : p.def; }
  orient(p, edge) {
    const up = UPRIGHT(edge);
    p.el.classList.toggle('vert', up); p.el.classList.toggle('horiz', !up);
    p.el.dataset.edge = edge;
  }
  layoutPanels() {
    if (!this.PANELS) return;
    const GAP = 8, root = document.documentElement;
    const r = this.insetProbe.getBoundingClientRect(), f = $('#bar-file').getBoundingClientRect(), v = $('#bar-view').getBoundingClientRect();
    const U = { l: r.left, r: r.right, t: r.top, b: r.bottom, below: Math.max(f.bottom, v.bottom) + GAP,
      row: { l: f.right + GAP * 2, r: v.left - GAP * 2, mid: (Math.min(f.top, v.top) + Math.max(f.bottom, v.bottom)) / 2 } };
    const off = { left: U.l, right: U.r, top: U.below, bottom: U.b };
    let rowFree = true, inRow = false;
    const sides = [];                                         // upright panels at the sides, for the graph
    const insp = $('#inspector'), overlay = NARROW();          // (on a phone the parameters lie over the board)
    // Flat panels first (they set the room top and bottom), then the upright ones between them.
    const flat = this.PANELS.filter((p) => !UPRIGHT(this.edgeOf(p))), up = this.PANELS.filter((p) => UPRIGHT(this.edgeOf(p)));
    // The row between the top bars goes to the simulation bar first (it fits there), then to the dock.
    let rowOwner = null;
    for (const p of [...flat].sort((a, b) => (a.el.id === 'bar-sim' ? -1 : b.el.id === 'bar-sim' ? 1 : 0))) {
      if (this.edgeOf(p) !== 'top' || (this.panelDrag && this.panelDrag.p === p && this.panelDrag.moved)) continue;
      this.orient(p, 'top');
      p.el.style.maxWidth = '';
      if (p.el.offsetWidth <= U.row.r - U.row.l) { rowOwner = p; break; }
    }
    for (const p of [...flat, ...up]) {
      const el = p.el, edge = this.edgeOf(p), upright = UPRIGHT(edge), shown = el !== insp || this.settings.inspector;
      if (this.panelDrag && this.panelDrag.p === p && this.panelDrag.moved) {   // still being dragged: it keeps its place in the stack
        if (!upright) { const h = el.offsetHeight; if (edge === 'top') off.top += h + GAP; else off.bottom -= h + GAP; }
        continue;
      }
      this.orient(p, edge);
      el.style.maxWidth = upright ? '' : Math.max(120, U.r - U.l) + 'px';
      el.style.maxHeight = upright ? Math.max(120, off.bottom - off.top) + 'px' : '';
      if (el.id === 'dock') this.fitDock(upright ? off.bottom - off.top : U.r - U.l);
      const w = el.offsetWidth, h = el.offsetHeight;
      let x, y;
      if (upright) {
        y = el === insp ? off.top : clamp((U.t + U.b) / 2 - h / 2, off.top, Math.max(off.top, off.bottom - h));
        x = edge === 'left' ? off.left : off.right - w;
        if (shown && !(el === insp && overlay)) { if (edge === 'left') off.left += w + GAP; else off.right -= w + GAP; }
        if (shown && !(el === insp && overlay)) sides.push({ el, edge });
      } else if (p === rowOwner) {
        // In the row of the top bars, level with them: centred on the screen if it fits there, else between the bars.
        inRow = true;
        x = clamp((U.l + U.r) / 2 - w / 2, U.row.l, U.row.r - w);
        y = Math.max(4, U.row.mid - h / 2);
        off.top = Math.max(off.top, y + h + GAP);
      } else {
        x = clamp((U.l + U.r) / 2 - w / 2, U.l, Math.max(U.l, U.r - w));
        y = edge === 'top' ? off.top : off.bottom - h;
        if (edge === 'top') { off.top += h + GAP; rowFree = false; } else off.bottom -= h + GAP;
      }
      el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
      if (el === insp) el.style.setProperty('--hx', edge === 'left' ? '-12px' : '12px');
    }
    // Nova's panel: at the right, between what lies at the top and the bottom; the board makes room.
    if (this.novaOpen) {
      const nv = $('#nova'), w = Math.min(360, Math.max(260, innerWidth - 40)), narrow = innerWidth <= 640;
      nv.style.width = (narrow ? innerWidth - 16 : w) + 'px';
      nv.style.left = Math.round(narrow ? 8 : off.right - w) + 'px';
      nv.style.top = Math.round(off.top) + 'px';
      nv.style.height = Math.max(200, Math.round(off.bottom - off.top)) + 'px';
      if (!narrow) { off.right -= w + GAP; sides.push({ el: nv, edge: 'right' }); }
    }
    // With Nova open, the selection bar centres in the room left of it.
    if (this.novaOpen && innerWidth > 640) root.style.setProperty('--selbar-x', Math.round((U.l + off.right) / 2) + 'px');
    else root.style.removeProperty('--selbar-x');
    // The graph: across the free width, above whatever lies at the bottom.
    this.scopeRoom = { U, off, sides, GAP };
    this.fitScopeSides();
    root.style.setProperty('--scope-b', Math.round(innerHeight - off.bottom) + 'px');
    const scope = this.settings.scope ? Math.round(this.scopeH || this.settings.scopeH) + 10 : 0;
    root.style.setProperty('--toast-b', Math.round(innerHeight - off.bottom + scope + 14) + 'px');
    this.lay = { top: off.top, left: off.left, right: innerWidth - off.right, bottom: innerHeight - off.bottom + scope };
    this.selRow = inRow ? null : Math.round(U.below);
    this.selBelow = Math.round(inRow ? off.top : U.below);
    root.style.setProperty('--banner-top', Math.round(this.selBelow + (inRow ? 0 : 56)) + 'px');
    this.fitSelBar();
    this.editor.dirty = true;
  }

  /* Where the dock doesn't fit along its edge, the parts scroll; on a narrow screen lying flat, the
     parts take a row of their own above the tools. */
  fitDock(room) {
    const dock = $('#dock');
    dock.classList.toggle('two-rows', dock.classList.contains('horiz') && innerWidth <= 640);
    void room;
  }

  /* The selection bar: in the row of the top bars when it fits there (only its icons if need be, as
     in Whiteboard); otherwise just under them (or under a panel in that row). */
  fitSelBar() {
    this.fitSelBarRow();
    // Under the error banner when that is up, never over it (its list and the selection's Delete would meet).
    const bar = $('#sel-bar'), bn = $('#banner'), root = document.documentElement;
    if (!bar.classList.contains('on') || bn.hidden) return;
    const br = bn.getBoundingClientRect(), set = parseFloat(root.style.getPropertyValue('--selbar-top')), h = bar.offsetHeight;
    const top = Number.isFinite(set) ? set : bar.getBoundingClientRect().top;
    if (top < br.bottom + 6 && top + h > br.top - 6) root.style.setProperty('--selbar-top', Math.round(br.bottom + 8) + 'px');
  }
  fitSelBarRow() {
    const bar = $('#sel-bar'), root = document.documentElement;
    if (!bar.classList.contains('on') || this.selBelow === undefined) return;
    const hits = () => {
      const r = bar.getBoundingClientRect();
      return ['#bar-file', '#bar-view', '#bar-sim', '#dock', '#nova', ...(this.settings.inspector && !NARROW() ? ['#inspector'] : [])].some((s) => { const q = $(s).getBoundingClientRect(); return q.width && r.left < q.right + 8 && r.right > q.left - 8 && r.top < q.bottom && r.bottom > q.top; });
    };
    bar.classList.remove('compact', 'wrap'); bar.style.left = bar.style.maxWidth = '';
    if (this.selRow !== null) {
      root.style.removeProperty('--selbar-top');
      if (!hits()) return;
      bar.classList.add('compact');
      if (!hits()) return;
      bar.classList.remove('compact');
    }
    root.style.setProperty('--selbar-top', this.selBelow + 'px');
    // Between the panels at the sides, where they reach up to its row.
    let l = 0, r = innerWidth;
    for (const { el, edge } of this.scopeRoom?.sides || []) {
      const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
      if (!(y < this.selBelow + bar.offsetHeight + 4)) continue;
      if (edge === 'left') l = Math.max(l, x + el.offsetWidth); else r = Math.min(r, x);
    }
    const room = r - l - 16;
    if (bar.offsetWidth > room) bar.classList.add('compact');
    if (bar.offsetWidth > room) { bar.classList.add('wrap'); bar.style.maxWidth = room + 'px'; }      // still too wide (a phone): two rows
    // In the middle of the screen, as the row above; moved aside only as far as a panel makes it.
    const half = bar.offsetWidth / 2 + 8;
    bar.style.left = Math.round(r - l < 2 * half ? (l + r) / 2 : clamp(innerWidth / 2, l + half, r - half)) + 'px';
  }

  /** Put a popover beside a docked panel, on the side away from its edge. */
  besidePanel(m, r, edge, gap) {
    const mw = m.offsetWidth, mh = m.offsetHeight;
    let x, y, o;
    if (edge === 'right') { x = r.left - gap - mw; y = r.top + r.height / 2 - mh / 2; o = `calc(100% + ${gap}px) 50%`; }
    else if (edge === 'top') { x = r.left + r.width / 2 - mw / 2; y = r.bottom + gap; o = `50% -${gap}px`; }
    else if (edge === 'bottom') { x = r.left + r.width / 2 - mw / 2; y = r.top - gap - mh; o = `50% calc(100% + ${gap}px)`; }
    else { x = r.right + gap; y = r.top + r.height / 2 - mh / 2; o = `-${gap}px 50%`; }
    m.style.left = clamp(x, 8, Math.max(8, innerWidth - mw - 8)) + 'px';
    m.style.top = clamp(y, 8, Math.max(8, innerHeight - mh - 8)) + 'px';
    m.style.transformOrigin = o;
  }

  /* ================= the app's own controls (no browser widgets anywhere) ================= */

  /** A dropdown: a button showing the choice, opening a menu of the choices (Whiteboard's menu look). */
  dropdown(options, value, onSet) {
    const b = document.createElement('button');
    b.className = 'dd'; b.type = 'button';
    b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false');
    const show = (v) => {
      value = v;
      const o = options.find((x) => String(x.value) === String(v));
      b.innerHTML = `<span>${escapeHtml(o ? o.label : String(v))}</span>${ICONS.chevDown}`;
    };
    show(value);
    b.addEventListener('click', (e) => { e.preventDefault(); this.pick(b, options, value, (v) => { show(v); onSet(v); }); });
    b.setValue = show;
    return b;
  }
  pick(anchor, options, value, onPick) {
    const m = $('#pick-menu');
    if (m.classList.contains('open') && this.pickAnchor === anchor) { this.closeMenus(); return; }
    this.closeMenus();
    this.pickAnchor = anchor;
    m.innerHTML = '';
    if (options.length > 24) {                             // a long list: with a box to find something in it
      const f = document.createElement('input'); f.type = 'text'; f.className = 'pickfind'; f.placeholder = 'Search'; f.setAttribute('aria-label', 'Search'); f.spellcheck = false;
      f.oninput = () => { const q = f.value.trim().toLowerCase(); for (const el of m.querySelectorAll('.mi')) el.hidden = !!q && !el.textContent.toLowerCase().includes(q) && !el.dataset.en.includes(q); for (const h of m.querySelectorAll('h4')) h.hidden = !!q; };
      f.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { const b = [...m.querySelectorAll('.mi')].find((x) => !x.hidden); b?.click(); } else if (e.key === 'Escape') this.closeMenus(); };
      m.appendChild(f); if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => f.focus(), 40);
    }
    let group = '';
    for (const o of options) {
      if (o.group && o.group !== group) { const h = document.createElement('h4'); h.textContent = group = o.group; m.appendChild(h); }
      const it = document.createElement('button');
      it.className = 'mi'; it.setAttribute('role', 'option');
      it.setAttribute('aria-selected', String(String(o.value) === String(value)));
      it.innerHTML = `<span>${escapeHtml(o.label)}</span><i class="tick"></i>`;
      it.dataset.en = o.label.toLowerCase(); it.onclick = () => { this.closeMenus(); onPick(o.value); };
      m.appendChild(it);
    }
    const r = anchor.getBoundingClientRect();
    m.style.left = '0px';                                  // (measured where there is room: its lines aren't to break)
    m.style.minWidth = Math.max(160, r.width) + 'px';
    m.style.maxHeight = Math.max(140, Math.min(360, Math.max(innerHeight - r.bottom, r.top) - 20)) + 'px';
    m.classList.add('open');
    anchor.setAttribute('aria-expanded', 'true');
    const w = m.offsetWidth, h = m.offsetHeight, below = innerHeight - r.bottom - 12 >= h || r.top < innerHeight - r.bottom;
    m.style.left = clamp(r.left, 8, Math.max(8, innerWidth - w - 8)) + 'px';
    m.style.top = clamp(below ? r.bottom + 6 : r.top - 6 - h, 8, Math.max(8, innerHeight - h - 8)) + 'px';
    m.style.transformOrigin = `${Math.round(r.left + r.width / 2 - parseFloat(m.style.left))}px ${below ? -6 : h + 6}px`;
    m.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  /** A slider in Whiteboard's look (a filled squircle bar): drag or tap along it; arrows step it. */
  makeSlider(label) {
    const el = document.createElement('div');
    el.className = 'fslider wide'; el.tabIndex = 0;
    el.setAttribute('role', 'slider'); el.setAttribute('aria-label', label);
    el.innerHTML = '<div class="fslider-fill"></div><output></output>';
    return el;
  }
  slider(el, { get, set, end, text }) {
    let id = null;
    const vert = () => !!el.closest('#bar-sim.vert');
    const at = (e) => { const r = el.getBoundingClientRect(); return clamp(vert() ? (r.bottom - e.clientY) / r.height : (e.clientX - r.left) / r.width, 0, 1); };
    const show = () => {
      const t = clamp(get(), 0, 1);
      el.style.setProperty('--t', t.toFixed(4));
      el.setAttribute('aria-valuenow', String(Math.round(t * 100)));
      const out = el.querySelector(':scope > output');
      if (out && text) out.textContent = text();
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault(); e.stopPropagation();
      el.setPointerCapture(e.pointerId); id = e.pointerId;
      el.classList.add('active');
      set(at(e)); show();
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) { set(at(e)); show(); } });
    const up = (e) => { if (e.pointerId !== id) return; id = null; el.classList.remove('active'); end?.(); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => {
      const d = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02 }[e.key];
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      set(clamp(get() + d, 0, 1)); show(); end?.();
    });
    el.refresh = show;
    show();
    return el;
  }

  /* Hover texts in the app's own look (never the browser's): every title="…" becomes one. A
     trailing "(key)" shows as a key; "Name — description" puts the description under the name. */
  initTips() {
    const tip = document.createElement('div');
    tip.id = 'tip'; tip.className = 'glass'; tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
    const take = (el) => { const t = el.getAttribute('title'); el.removeAttribute('title'); if (t) el.dataset.tip = t; else delete el.dataset.tip; if (el === target && tip.classList.contains('on')) show(el); };
    const sweep = (node) => { if (node.nodeType !== 1) return; if (node.hasAttribute('title')) take(node); for (const el of node.querySelectorAll('[title]')) take(el); };
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'attributes') { if (m.target.hasAttribute('title')) take(m.target); }
        else for (const n of m.addedNodes) sweep(n);
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
    let target = null, timer = 0, lastHide = 0;
    sweep(document.body);
    const hide = () => { clearTimeout(timer); if (tip.classList.contains('on')) lastHide = performance.now(); tip.classList.remove('on'); };
    const show = (el) => {
      const raw = el.dataset.tip || '';
      if (!raw || !el.isConnected) return;
      const [head, ...rest] = raw.split(' — ');
      const m = head.match(/^(.*?)\s*\(([^()]{1,18})\)$/);
      tip.innerHTML = `<b>${escapeHtml(m ? m[1] : head)}</b>${m ? `<kbd>${escapeHtml(m[2])}</kbd>` : ''}${rest.length ? `<p>${escapeHtml(rest.join(' — '))}</p>` : ''}`;
      tip.classList.toggle('long', !!rest.length);
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, gap = 8;
      const edge = el.closest('[data-edge]')?.dataset.edge;
      let x = r.left + r.width / 2 - w / 2, y = r.bottom + gap;
      if (edge === 'left') { x = r.right + gap; y = r.top + r.height / 2 - h / 2; }
      else if (edge === 'right') { x = r.left - gap - w; y = r.top + r.height / 2 - h / 2; }
      else if (edge === 'bottom' || y + h > innerHeight - 8) y = r.top - gap - h;
      tip.style.left = clamp(x, 8, Math.max(8, innerWidth - w - 8)) + 'px';
      tip.style.top = clamp(y, 8, Math.max(8, innerHeight - h - 8)) + 'px';
      tip.classList.add('on');
    };
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest('[data-tip]');
      if (el === target) return;
      hide(); target = el;
      if (!el || el.closest('.menu.open, .docked-drag') || document.body.classList.contains('dragging-part')) return;
      timer = setTimeout(() => show(el), performance.now() - lastHide < 600 ? 80 : 600);   // the next one comes quickly
    });
    document.addEventListener('pointerdown', () => { hide(); target = null; }, true);
    addEventListener('keydown', hide, true);
    addEventListener('wheel', hide, { passive: true, capture: true });
    addEventListener('blur', hide);
  }

  /** The board's free area, inside the docked panels (set by layoutPanels). */
  insets() { return this.lay || { top: 70, left: 0, right: 0, bottom: 80 }; }

  /* ================= the dock ================= */

  buildDock() {
    for (const b of document.querySelectorAll('#dock .tool')) b.addEventListener('click', () => this.setTool(b.dataset.tool));
    // Text: like any part, tapped to place (again and again) or dragged out onto the board.
    for (const b of document.querySelectorAll('#dock [data-place]')) this.bindPartDrag(b, b.dataset.place);
    $('#btn-sticker').addEventListener('click', () => WB.stickers.open());
    $('#btn-search').addEventListener('click', () => this.toggleSearch());
    const host = $('#parts');
    this.fillParts();
    // A mouse wheel scrolls the parts sideways.
    host.addEventListener('wheel', (e) => { if (!$('#dock').classList.contains('vert') && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { host.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    const search = $('#search');
    search.addEventListener('input', () => this.renderSearch());
    search.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const first = $('#search-results .part');
        if (first) { this.closeMenus(); search.blur(); this.startPlacing(first.dataset.type, true); }
      } else if (e.key === 'Escape') { this.closeMenus(); search.blur(); }
    });
    requestAnimationFrame(() => this.drawPaletteIcons());
  }

  get cats() { return CATEGORIES; }
  partsOf(cat) { return Object.values(TYPES).filter((d) => d.cat === cat); }
  /* The parts in the dock, by category (text has its own button at the left). */
  fillParts() {
    const host = $('#parts');
    host.innerHTML = '';
    let first = true;
    for (const cat of this.cats) {
      const types = this.partsOf(cat).filter((d) => d.type !== 'text');
      if (!types.length) continue;
      if (!first) { const s = document.createElement('span'); s.className = 'psep'; s.title = cat; host.appendChild(s); }
      first = false;
      for (const d of types) host.appendChild(this.partButton(d));
    }
    requestAnimationFrame(() => this.drawPaletteIcons());
  }
  partButton(d) {
    const it = document.createElement('button');
    it.className = 'part';
    it.dataset.type = d.type;
    it.title = d.desc ? `${d.name} — ${d.desc}` : d.name;
    it.setAttribute('aria-label', d.name);
    it.setAttribute('aria-pressed', 'false');
    it.innerHTML = `<canvas></canvas><span>${escapeHtml(d.name)}</span>`;
    this.bindPartDrag(it, d.type);
    return it;
  }

  /* The browser's graphics process can restart (the tab goes blank for a moment): what was drawn is gone then, and the
     browser says so when there is something to draw on again. */
  repaintAll() {
    clearTimeout(this.repaintT);
    this.repaintT = setTimeout(() => { this.editor.dirty = true; this.scope.dirty = true; this.drawPaletteIcons(); this.refreshInspector(true); }, 60);
  }
  drawPaletteIcons() {
    const colors = { ...this.editor.colors };
    for (const el of document.querySelectorAll('.part')) if (el.dataset.type && TYPES[el.dataset.type]) Editor.drawIcon(el.querySelector('canvas'), el.dataset.type, colors);
  }

  /* A part in the dock (or the search, or the parts browser): dragged out, it lands where it is let go
     and that is all; tapped or clicked, it is put down at every tap or click until cancelled (a tap
     on it again, the toast's Done, Esc, or a right click). With a finger, a drag along the dock (or up
     and down the search and the parts browser) scrolls it; one across it, or holding still first, picks
     the part up. The drag is followed on the whole window: what it began on may close under it. */
  bindPartDrag(el, type) {
    el.draggable = false;
    el.addEventListener('dragstart', (e) => e.preventDefault());
    el.addEventListener('contextmenu', (e) => { if (this.partHeld) e.preventDefault(); });
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const id = e.pointerId, sx = e.clientX, sy = e.clientY, touch = e.pointerType === 'touch', list = el.closest('#parts, #search-results');
      const along = !list || (list.id === 'parts' && !el.closest('#dock')?.classList.contains('vert')) ? 'x' : 'y';
      let dragging = false, gone = false, at = [sx, sy];
      const pick = () => {
        dragging = true;
        clearTimeout(holdT);
        this.startPlacing(type, false);
        if (this.editor.placing) this.editor.placing.drop = true;
        this.closeMenus();
        document.body.classList.add('dragging-part');
        this.editor.ghostAt(...at);
      };
      // (held still for a moment: picked up, whichever way it then goes)
      const holdT = touch && list ? setTimeout(() => { if (!gone && !dragging) { this.partHeld = true; try { navigator.vibrate?.(12); } catch { /* ignore */ } pick(); } }, 350) : 0;
      const move = (ev) => {
        if (gone || ev.pointerId !== id) return;
        at = [ev.clientX, ev.clientY];
        const dx = ev.clientX - sx, dy = ev.clientY - sy, a = Math.abs(along === 'x' ? dx : dy), b = Math.abs(along === 'x' ? dy : dx);
        if (!dragging) {
          if (touch && list && a > 10 && a > b * 1.4) { stop(); gone = true; return; }   // scrolling the list
          if (Math.hypot(dx, dy) > (touch ? 10 : 6)) pick();
        }
        if (dragging) { ev.preventDefault(); this.editor.ghostAt(ev.clientX, ev.clientY); }
      };
      const noScroll = (ev) => { if (dragging && ev.cancelable) ev.preventDefault(); };
      const stop = () => {
        clearTimeout(holdT);
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', up, true);
        el.removeEventListener('touchmove', noScroll);
        document.body.classList.remove('dragging-part');
        setTimeout(() => { this.partHeld = false; }, 50);
      };
      const up = (ev) => {
        if (ev.pointerId !== id) return;
        stop();
        if (gone) return;
        el.blur();                     // (the board's keys are the board's: R turns what was put down, without lighting this button up)
        if (dragging) {
          if (ev.type === 'pointerup' && this.editor.overBoard(ev.clientX, ev.clientY)) this.editor.dropAt(ev.clientX, ev.clientY);
          else this.editor.cancelPlacing();
        } else if (ev.type === 'pointerup') {
          if (this.editor.placing?.type === type) { this.editor.cancelPlacing(); return; }
          this.closeMenus();
          this.startPlacing(type, true);
        }
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', up, true);
      el.addEventListener('touchmove', noScroll, { passive: false });
    });
  }

  /** Opens or closes a burette, lights or puts out a burner: by its handle. */
  turnTap(c) { if (Live.heldByOther(c.id)) return; const k = 'open' in c.props ? 'open' : 'on'; c.props[k] = !c.props[k]; this.commit(); this.refreshInspector(true); }
  /** Start putting down parts of a type. sticky: one at every tap or click until cancelled. */
  startPlacing(type, sticky) {
    if (!TYPES[type]) return;
    this.editor.startPlacing(type);
    this.editor.placing.sticky = !!sticky;
    this.placingChanged();
    if (sticky && twoEnded(this.editor.placing) && !this.toldEnds) { this.toldEnds = true; this.toast('Drag from one end to the other, or click both', null, null, 5000); }
  }

  /** Finding a part: beside the dock, as big as there is room for beside the bars, up to a comfortable size. */
  placeSearch() {
    const m = $('#search-menu'), r = $('#dock').getBoundingClientRect(), edge = $('#dock').dataset.edge || 'bottom', side = edge === 'left' || edge === 'right', bars = this.insets();
    const w = Math.min(820, side ? innerWidth - r.width - 48 : innerWidth - 24, Math.max(440, innerWidth * 0.6));
    const top = Math.max(16, bars.top + 8);
    const room = edge === 'bottom' ? r.top - 10 - top : edge === 'top' ? innerHeight - r.bottom - 10 - 16 : innerHeight - top - 16;
    const small = Math.min(innerHeight * 0.46, 340) + 60;                       // (what it always was: on a phone the board stays in sight)
    const h = w < 560 ? small : clamp(room, Math.min(small, innerHeight - 32), 680);
    m.style.setProperty('--find-w', Math.round(w) + 'px'); m.style.setProperty('--find-h', Math.round(h) + 'px');
    m.classList.toggle('roomy', w >= 560);
    this.besidePanel(m, r, edge, 10);
  }
  toggleSearch() {
    const m = $('#search-menu');
    if (m.classList.contains('open')) { this.closeMenus(); return; }
    this.closeMenus();
    this.setTool('select');                                // (looking for a part ends what was going on: a part being put down, the laser)
    $('#search').value = '';
    this.renderSearch();
    m.classList.add('open');
    this.placeSearch();
    $('#btn-search').setAttribute('aria-expanded', 'true');
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => $('#search').focus(), 50);
  }
  renderSearch() {
    const q = $('#search').value.trim().toLowerCase();
    const host = $('#search-results');
    host.innerHTML = ''; host.scrollTop = 0;
    const tr = (t) => (WB.l10n ? WB.l10n.t(t) : t);
    const hit = (d) => !q || [d.name, d.cat, d.desc || ''].some((t) => t.toLowerCase().includes(q) || tr(t).toLowerCase().includes(q));
    for (const cat of this.cats) {
      const list = this.partsOf(cat).filter(hit);
      if (!list.length) continue;
      const h = document.createElement('h3');
      h.className = 'g-cat'; h.textContent = cat;
      host.appendChild(h);
      for (const d of list) host.appendChild(this.partButton(d));
    }
    requestAnimationFrame(() => { for (const el of host.querySelectorAll('.part')) Editor.drawIcon(el.querySelector('canvas'), el.dataset.type, this.editor.colors); });
  }

  /* ================= selection bar ================= */

  buildSelBar() {
    const set = (id, icon, label, fn) => { const b = $(id); b.innerHTML = ICONS[icon] + `<span>${label}</span>`; b.onclick = fn; };
    const icon = (id, name, fn) => { const b = $(id); b.innerHTML = ICONS[name]; b.onclick = fn; };
    icon('#sel-rotl', 'rotl', () => this.rotateSelection(-1));
    icon('#sel-rotate', 'rotate', () => this.rotateSelection(1));
    icon('#sel-flip', 'flip', () => this.flipSelection());
    icon('#sel-flipv', 'flipv', () => this.flipSelection(true));
    set('#sel-group', 'group', 'Group', () => this.groupSelection());
    set('#sel-ungroup', 'ungroup', 'Ungroup', () => this.ungroupSelection());
    set('#sel-copy', 'copy', 'Copy', () => this.copy());
    set('#sel-duplicate', 'copy', 'Duplicate', () => this.duplicate());
    set('#sel-sticker', 'sticker', 'Save as sticker', () => this.saveSelectionAsSticker());
    icon('#sel-ai', 'spark', () => { const { refs } = this.novaRefs(); this.openNova({ about: this.selectedItems().comps.map((c) => refs.get(c)) }); });
    $('#sel-delete').onclick = () => this.deleteSelection();
  }
  /** (Glassware stands upright: only a note can be turned.) */
  canTurn() { const { comps } = this.selectedItems(); return comps.length > 0 && comps.every((c) => TYPES[c.type].turns); }
  updateSelBar() {
    const { comps, pics } = this.selectedItems();
    const n = comps.length + pics.length;
    const show = n > 0 && !this.editor.placing;
    $('#sel-bar').classList.toggle('on', show);
    if (!show) return;
    $('#sel-count').textContent = n === 1 ? (comps.length ? comps[0].name || TYPES[comps[0].type].name : '1 picture') : `${n} selected`;
    const still = !this.canTurn();
    $('#sel-rotate').hidden = $('#sel-rotl').hidden = $('#sel-flip').hidden = $('#sel-flipv').hidden = still;
    $('#sel-sticker').hidden = $('#sel-ai').hidden = !comps.length;
    $('#sel-group').hidden = this.selectedUnits() < 2;
    $('#sel-ungroup').hidden = !this.selectedGroups().size;
    if (n > 1 && this.selectedUnits() === 1) $('#sel-count').textContent = 'Group';
    this.fitSelBar();
  }

  /* ================= the parameters panel ================= */

  selectionChanged() {
    this.refreshInspector();
    this.updateSelBar();
    this.editor.dirty = true;
  }
  editComponent(c) {
    this.editor.sel = new Set([c.id]);
    this.selectionChanged();
    if (!this.settings.inspector) this.togglePanel(true);
    this.refreshInspector(true);
    // Its first value (a mass, a stiffness, a text).
    const main = TYPES[c.type].props.find((p) => !p.hidden && !p.more && !(p.when && !p.when(c.props)) && (!p.type || p.type === 'int' || p.type === 'multiline'));
    requestAnimationFrame(() => { const f = (main && $(`#insp .irow[data-key="${main.key}"] :is(input, textarea)`)) || $('#insp input'); if (f && !matchMedia('(pointer: coarse)').matches) { f.focus(); f.select?.(); } });
  }
  refreshInspector(force = false) {
    const host = $('#insp');
    if (!host) return;
    if (!force && host.contains(document.activeElement) && document.activeElement.matches('input[type=text], textarea') && this.inspectorKey === this.selKey()) return;
    const top = $('#inspector').scrollTop, same = this.inspectorKey === this.selKey();
    this.inspectorKey = this.selKey();
    this.liveRows = null;
    if (!this.settings.inspector) return;
    const { comps, pics } = this.selectedItems();
    host.innerHTML = '';
    if (comps.length === 1 && !pics.length) this.inspectComponent(host, comps[0]);
    else if (pics.length === 1 && !comps.length) this.inspectPicture(host, pics[0]);
    else if (comps.length + pics.length > 1) this.inspectMulti(host, comps, pics);
    else this.inspectScene(host);
    if (same) $('#inspector').scrollTop = top;
  }
  selKey() { return [...this.editor.sel].sort().join(','); }
  section(host, title) {
    const s = document.createElement('div');
    s.className = 'isec';
    if (title) s.innerHTML = `<h4>${escapeHtml(title)}</h4>`;
    host.appendChild(s);
    return s;
  }
  header(host, title, sub, type) {
    const h = document.createElement('div');
    h.className = 'ihead';
    h.innerHTML = `${type ? '<canvas class="iicon"></canvas>' : ''}<div><div class="ititle">${escapeHtml(title)}</div>${sub ? `<div class="isub">${escapeHtml(sub)}</div>` : ''}</div><button class="iclose" title="Hide parameters (I)">${ICONS.close}</button>`;
    h.querySelector('.iclose').onclick = () => this.togglePanel(false);
    host.appendChild(h);
    if (type) requestAnimationFrame(() => Editor.drawIcon(h.querySelector('canvas'), type, this.editor.colors));
    return h;
  }
  row(sec, label, control) {
    const r = document.createElement('label');
    r.className = 'irow';
    r.innerHTML = `<span class="ilabel">${escapeHtml(label)}</span>`;
    r.appendChild(control);
    sec.appendChild(r);
    return r;
  }
  numberInput(value, unit, onSet, { min, max, int } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'inum';
    const inp = document.createElement('input');
    inp.type = 'text'; inp.inputMode = 'decimal'; inp.spellcheck = false;
    inp.value = fmtEdit(value);
    wrap.appendChild(inp);
    if (unit) { const u = document.createElement('span'); u.className = 'unit'; u.textContent = unit; wrap.appendChild(u); inp.style.paddingRight = 16 + unit.length * 7 + 'px'; }
    const fits = (v) => Number.isFinite(v) && (min === undefined || v >= min) && (max === undefined || v <= max);
    const valid = () => { const v = parseQ(inp.value, unit), w = int ? Math.round(v) : v; return fits(w) ? w : null; };
    inp.oninput = () => wrap.classList.toggle('invalid', valid() === null);
    const apply = () => {
      const v = valid();
      if (v === null) { inp.value = fmtEdit(value); wrap.classList.remove('invalid'); wrap.classList.add('shake'); setTimeout(() => wrap.classList.remove('shake'), 400); return; }
      if (v !== value) { value = v; onSet(v); }
      inp.value = fmtEdit(v);
    };
    inp.onchange = apply;
    inp.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { inp.blur(); }
      else if (e.key === 'Escape') { inp.value = fmtEdit(value); inp.blur(); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const v = valid() ?? value;
        const dec = int ? 10 : Math.pow(10, Math.floor(Math.log10(Math.abs(v) || 1) + 1e-9));
        const nv = +(v + (e.key === 'ArrowUp' ? 1 : -1) * dec * (e.shiftKey ? 1 : 0.1)).toPrecision(6);
        if (fits(nv)) { inp.value = fmtEdit(nv); apply(); }
      }
    };
    return wrap;
  }

  /** A switch, as in Whiteboard's settings. */
  toggle(value, onSet) {
    const t = document.createElement('button');
    t.className = 'switch'; t.setAttribute('role', 'switch'); t.setAttribute('aria-checked', String(!!value));
    t.onclick = (e) => { e.preventDefault(); const v = t.getAttribute('aria-checked') !== 'true'; t.setAttribute('aria-checked', String(v)); onSet(v); };
    return t;
  }
  propControl(c, p) {
    const set = (v) => { c.props[p.key] = v; this.commit(); };
    const v = c.props[p.key];
    if (p.type === 'mix') return this.mixControl(c, v, set);
    if (p.type === 'bool') return this.toggle(v, (x) => { set(x); this.refreshInspector(true); });
    if (p.type === 'color') {
      const box = document.createElement('div');
      box.className = 'tints'; box.setAttribute('role', 'radiogroup');
      for (const [name, col] of Object.entries(TINTS)) {
        const b = document.createElement('button');
        b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(v === name)); b.style.setProperty('--c', col); b.title = name; b.setAttribute('aria-label', name);
        b.onclick = (e) => { e.preventDefault(); set(p.def === '' && v === name ? '' : name); this.refreshInspector(true); };
        box.appendChild(b);
      }
      return box;
    }
    if (p.type === 'select') return this.dropdown(p.options.map((o) => ({ value: o, label: p.names[o] })), v, (x) => { set(x); this.refreshInspector(true); });
    if (p.type === 'multiline') {
      // Several lines: Enter starts a new line; Ctrl Enter (or leaving it) is done.
      const t = document.createElement('textarea');
      t.value = v ?? ''; t.spellcheck = false; t.rows = Math.min(8, Math.max(2, String(v ?? '').split('\n').length));
      t.oninput = () => { c.props[p.key] = t.value; t.rows = Math.min(8, Math.max(2, t.value.split('\n').length)); this.live(); };
      t.onchange = () => this.commit();
      t.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) t.blur(); if (e.key === 'Escape') t.blur(); };
      return t;
    }
    if (p.type === 'range') {
      const snap = (t) => { const x = p.min + t * (p.max - p.min); return +(Math.round(x / p.step) * p.step).toFixed(6); };
      return this.slider(this.makeSlider(p.label), {
        get: () => (c.props[p.key] - p.min) / (p.max - p.min),
        set: (t) => { c.props[p.key] = snap(t); this.live(); },
        text: () => (p.max <= 1 ? `${Math.round(c.props[p.key] * 100)}%` : `${+(+c.props[p.key]).toPrecision(4)}`),
        end: () => this.commit(),
      });
    }
    return this.numberInput(v, typeof p.unit === 'function' ? p.unit(c.props) : p.unit, set, { min: p.min, max: p.max, int: p.type === 'int' });
  }
  /** A vessel's contents: what, how much, in what unit; and a button for one more. */
  mixControl(c, list, set) {
    const box = document.createElement('div'); box.className = 'mixes';
    const change = (fn) => { const L = list.map((r) => ({ ...r })); fn(L); set(L); this.refreshInspector(true); }, shelf = SHELF_CATS.flatMap((cat) => Object.entries(SHELF).filter(([, q]) => q.cat === cat && !q.last).map(([k, q]) => ({ value: k, label: q.name, group: cat }))); shelf.push({ value: 'ice', label: 'Ice' });
    list.forEach((r, i) => {
      const q = SHELF[r.s], row = document.createElement('div'); row.className = 'mixrow';
      row.appendChild(this.dropdown(shelf, r.s, (s) => change((L) => { L[i] = { s, a: SHELF[s].def, u: SHELF[s].u[0] }; })));
      const x = document.createElement('button'); x.className = 'ibtn sm'; x.innerHTML = ICONS.close; x.title = 'Take it out'; x.onclick = (e) => { e.preventDefault(); change((L) => L.splice(i, 1)); }; row.appendChild(x);
      const amt = document.createElement('div'); amt.className = 'amt';
      amt.appendChild(this.numberInput(r.a, '', (v) => change((L) => { L[i].a = v; }), { min: 0, max: r.u === 'M' ? Chem.mostOf(r.s) : r.u === 'drops' ? 500 : 2000 }));
      const unit = { M: 'mol/L', g: 'g', mL: 'mL', drops: 'drops' };
      if (q.u.length > 1) amt.appendChild(this.dropdown(q.u.map((u) => ({ value: u, label: unit[u] })), r.u, (u) => change((L) => { const M = Chem.solids[q.as].M, V = Math.max(1, c.props.V) / 1000, a = u === 'g' ? r.a * V * M : r.a / M / V; L[i] = { s: r.s, a: +Math.min(a, u === 'M' ? Chem.mostOf(r.s) : 2000).toPrecision(3), u }; })));
      else { const u = document.createElement('span'); u.className = 'ival'; u.textContent = unit[r.u]; u.style.alignSelf = 'center'; amt.appendChild(u); }
      row.appendChild(amt);
      const note = document.createElement('small'), f = q.f || Chem.solids[q.as]?.text; note.textContent = [f, q.hz && this.t(HAZARDS[q.hz])].filter(Boolean).join(' · '); note.dataset.l10n = 'off'; if (note.textContent) row.appendChild(note);
      box.appendChild(row);
    });
    const add = document.createElement('button'); add.type = 'button'; add.className = 'sel-btn wide mixadd'; add.textContent = 'Add a substance'; add.disabled = list.length >= 10; add.onclick = (e) => { e.preventDefault(); this.pick(add, shelf, null, (s) => change((L) => L.push({ s, a: SHELF[s].def, u: SHELF[s].u[0] }))); };
    box.appendChild(add); return box;
  }
  t(s) { return WB.l10n ? WB.l10n.t(s) : s; }
  actions(host, list) {
    const acts = document.createElement('div');
    acts.className = 'actions';
    for (const [icon, label, fn, cls] of list) {
      const b = document.createElement('button');
      b.className = `sel-btn ${cls || ''}`;
      b.innerHTML = `${ICONS[icon]}<span>${label}</span>`;
      b.onclick = fn;
      acts.appendChild(b);
    }
    this.section(host).appendChild(acts);
    return acts;
  }
  inspectComponent(host, c) {
    const d = TYPES[c.type];
    this.header(host, d.name, d.desc, c.type);
    const s1 = this.section(host);
    if (d.prefix) {
      const i = document.createElement('input');
      i.type = 'text'; i.value = c.name || ''; i.spellcheck = false;
      i.onchange = () => { c.name = i.value.trim().slice(0, 40) || this.nextName(c.type); this.commit(); };
      i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); };
      this.row(s1, 'Name', i);
    }
    const put = (sec, p) => { const r = this.row(sec, p.label, this.propControl(c, p)); r.dataset.key = p.key; if (p.tip) r.title = p.tip; if (p.type === 'multiline' || p.type === 'color' || p.type === 'mix') r.classList.add('col'); };
    const shown = d.props.filter((p) => !p.hidden && !(p.when && !p.when(c.props)));
    for (const p of shown) if (!p.more) put(s1, p);
    if (d.actions) this.actions(host, d.actions.map(([label, fn]) => ['enter', label, () => { const el = this.elOf(c); Object.assign(c.props, fn(el)); this.commit(); this.refreshInspector(true); }, 'wide']));
    // What is in it now, and what goes on; then live values, each with a button that graphs it.
    if (d.vessel) { const s = this.section(host, 'In it now'), box = document.createElement('div'), eq = document.createElement('div'); box.className = 'species'; eq.className = 'eqs'; box.dataset.l10n = eq.dataset.l10n = 'off'; s.appendChild(box); this.eqSec = this.section(host, 'What happens'); this.eqSec.appendChild(eq); const none = document.createElement('div'); none.className = 'eqs'; this.gapSec = this.section(host, 'Not modeled'); this.gapSec.appendChild(none); this.speciesBox = { box, eq, none, id: c.id, sec: s }; } else this.speciesBox = null;
    if (d.measures) this.valueRows(this.section(host, 'Live values'), c.id, d.measures, () => { const el = this.elOf(c); return el && this.world ? d.measures.map((m) => fmtQ(m.get(el, this.world), m.unit, m.key === 'T' ? 4 : 3)) : []; });
    this.showSpecies();
  }
  showSpecies() {
    const q = this.speciesBox; if (!q?.box.isConnected) return; const el = this.world?.els.get(q.id), m = el?.mix; if (!m) return;
    const G = this.world.gaps(el), gk = G.map((g) => g.kind + g.text).join();
    if (gk !== q.gaps) { q.gaps = gk; this.gapSec.hidden = !G.length; q.none.innerHTML = Object.entries(GAP_WORDS).map(([kind, [say]]) => { const L = G.filter((g) => g.kind === kind).slice(0, 5); return L.length ? `<p>${say}</p>` + L.map((g) => `<div data-l10n="off">${escapeHtml(g.text)}</div>`).join('') : ''; }).join(''); }
    const L = m.list().filter((x) => x.solid ? x.g > 1e-5 : x.c > ((x.key === 'N2' || x.key === 'O2') ? 3e-4 : 1e-7)).slice(0, 12), key = L.map((x) => x.key + (x.solid ? x.g.toPrecision(3) : x.c.toPrecision(3))).join() + [...m.seen.keys()].join(); if (key === q.key) return; q.key = key;
    q.sec.hidden = !L.length; q.box.innerHTML = L.map((x) => `<span>${escapeHtml(x.solid ? `${x.key === 'ice' ? this.t('Ice') : x.text} ↓` : Chem.all[x.key].name ? this.t(x.text) : x.text)}</span><b>${escapeHtml(x.solid ? fmtQ(x.g, 'g') : fmtQ(x.c, 'mol/L'))}</b>`).join('');
    const E = [...m.seen.keys()]; this.eqSec.hidden = !E.length; const last = E.slice(-5); q.eq.innerHTML = last.map((e) => `<div>${escapeHtml(e)}${Chem.guessed.has(e) ? ' ≈' : ''}</div>`).join('') + (last.some((e) => Chem.guessed.has(e)) ? `<p>${escapeHtml(this.t('≈ How fast this goes is only an estimate'))}</p>` : '');
  }
  /** While it runs: says once of each thing that would happen in reality, but isn't modeled, that it isn't. */
  tellGaps() {
    const w = this.world; if (!this.running || !w || w.error) return; const told = (w.told ||= new Set());
    for (const v of w.vessels()) { const G = w.gaps(v).filter((g) => !told.has(v.c.id + g.kind + g.text)); if (!G.length) continue; for (const g of G) told.add(v.c.id + g.kind + g.text); this.toast(GAP_WORDS[G[0].kind][1](G[0].text), null, null, 7000); }
  }
  /** Something that would be dangerous for real begins: the simulation waits until it is decided. Cancelling is what closing the window does too.
      What was accepted once in this scene (accepted: the kinds) isn't asked again, also after a reset: only its sign shows (risks: kind → where). */
  askDanger(w) {
    if ($('#danger').classList.contains('open')) return false; const D = w.dangers(this.risks); if (!D.length) return false;
    const add = (L) => { for (const d of L) this.risks.set(d.key, d); this.risksOf = this.contents(); this.showDangerSign(); }, fresh = D.filter((d) => !this.accepted.has(d.key)), known = D.filter((d) => this.accepted.has(d.key));
    if (known.length) add(known); if (!fresh.length) return false;
    this.setRunning(false); if (this.editor.drag) this.editor.abandon();
    const scene = this.scene;                                                          // (not w: putting down what was in the hand sets the bench up anew)
    this.dangerDone = (go) => {
      this.dangerDone = null; if (this.scene !== scene) return; if (!go) { this.resetSim(); return; }
      for (const d of fresh) this.accepted.add(d.key); add(fresh); this.setRunning(true);
    };
    this.showDanger(fresh, false); return true;
  }
  /** What is in the vessels at the start: once that is changed, the signs go, until the dangers are there again. */
  contents() { return this.scene.components.filter((c) => TYPES[c.type]?.vessel).map((c) => c.id + stateKey(c)).join(); }
  forgetDangers() { this.accepted = new Set(); this.risks = new Map(); }
  /** The window: again: only to read once more what was accepted. */
  showDanger(D, again) {
    const name = (id) => this.scene.components.find((c) => c.id === id)?.name || '';
    $('#danger-list').innerHTML = D.map(({ key, eq, id, acid }) => { const d = DANGERS[key], at = [name(id), eq].filter(Boolean).join(' · '); return `<section><h2>${dangerSign(d.sign)}<span>${escapeHtml(d.name)}</span></h2>${at ? `<p class="danger-at" data-l10n="off">${escapeHtml(at)}</p>` : ''}<h3>What happens here</h3><p>${escapeHtml(acid ? d.acid : d.what)}</p><h3>What it could lead to</h3><p>${escapeHtml(d.risk)}</p><h3>If this happens in real life</h3><p>${escapeHtml(d.act)}</p></section>`; }).join('');
    $('#danger-again').hidden = !again; $('#danger-first').hidden = again; $('#danger-note').hidden = again;
    this.openSheet('#danger', again ? '#danger-close' : '#danger-cancel'); $('#danger-list').scrollTop = 0;
  }
  /** The signs that stay on the screen while something dangerous that was accepted goes on: one for each kind, side by side. A click tells about all of them, those of its own kind first. */
  showDangerSign() {
    const box = $('#danger-sign'), S = new Map(), t = (s) => (WB.l10n ? WB.l10n.t(s) : s); for (const d of this.risks.values()) { const k = DANGERS[d.key].sign; S.set(k, [...(S.get(k) || []), d.key]); }
    box.hidden = !S.size; for (const b of [...box.children]) if (!S.has(b.dataset.sign)) b.remove();
    for (const [k, keys] of S) {
      let b = box.querySelector(`[data-sign="${k}"]`); if (!b) { b = document.createElement('button'); b.dataset.sign = k; b.innerHTML = dangerSign(k); box.append(b); b.onclick = () => this.showDanger([...this.risks.values()].sort((p, q) => (DANGERS[q.key].sign === k) - (DANGERS[p.key].sign === k)), true); }
      const names = keys.map((q) => t(DANGERS[q].name)); b.title = `${t('Dangerous: read again why')} — ${names.join(' · ')}`; b.setAttribute('aria-label', [t('Dangerous: read again why'), ...names].join('. '));
    }
  }
  /** Rows of values that keep up with the motion: a name, the value, and a button for the graph. */
  valueRows(sec, id, list, read) {
    const box = document.createElement('div');
    box.className = 'readouts';
    for (const m of list) {
      const r = document.createElement('div');
      r.className = 'ro';
      r.innerHTML = `<span>${escapeHtml(m.label)}</span><b></b><button class="ro-graph" aria-pressed="${this.scope.has(id, m.key)}" title="Graph">${ICONS.wave}</button>`;
      r.querySelector('button').onclick = () => this.scopeToggle(id, m.key);
      box.appendChild(r);
    }
    sec.appendChild(box);
    this.liveRows = { box, read };
    this.updateLive();
  }
  inspectPicture(host, p) {
    this.header(host, 'Picture', 'Drag to move · drag its corner to resize (Shift: freely)');
    const s = this.section(host);
    this.row(s, 'Opacity', this.slider(this.makeSlider('Opacity'), {
      get: () => ((p.opacity ?? 1) - 0.05) / 0.95,
      set: (t) => { p.opacity = Math.round((0.05 + 0.95 * t) * 100) / 100; this.live(); },
      text: () => `${Math.round((p.opacity ?? 1) * 100)}%`,
      end: () => this.commit(),
    }));
    this.row(s, 'Width', this.numberInput(p.w * GRID_MM, 'mm', (v) => { const k = v / GRID_MM / p.w; p.w *= k; p.h *= k; this.commit(); this.refreshInspector(true); }, { min: 1 }));
    this.row(s, 'Locked', this.toggle(p.locked, (v) => { p.locked = v; if (v) { this.editor.sel.delete(p.id); this.selectionChanged(); } this.commit(); }));
    const tip = document.createElement('div');
    tip.className = 'itip';
    tip.textContent = 'A locked picture stays put beneath the scene: handy for tracing a schematic. Press and hold it (or right-click) to unlock it.';
    s.appendChild(tip);
    const toFront = () => { const c = this.scene; c.pictures = [...c.pictures.filter((q) => q !== p), p]; this.commit(); };
    const toBack = () => { const c = this.scene; c.pictures = [p, ...c.pictures.filter((q) => q !== p)]; this.commit(); };
    this.actions(host, [['chevron', 'To front', toFront], ['back', 'To back', toBack]]);
  }
  inspectMulti(host, comps, pics) {
    this.header(host, `${comps.length + pics.length} items selected`, [comps.length && `${comps.length} part${comps.length > 1 ? 's' : ''}`, pics.length && `${pics.length} picture${pics.length > 1 ? 's' : ''}`].filter(Boolean).join(' · '));
  }
  inspectScene(host) {
    const cs = this.scene.settings, n = this.scene.components.filter((c) => !TYPES[c.type].annotation).length;
    this.header(host, this.shownTitle(), `${n} part${n === 1 ? '' : 's'}`);
    const acts = this.actions(host, [['scope', 'Measurements…', () => this.openBench(), 'wide']]); acts.parentNode.insertAdjacentHTML('afterbegin', '<h4>Measuring</h4>');
    const btn = document.createElement('button'); btn.className = 'sel-btn wide'; btn.textContent = boardLabel(this.scene.board); btn.title = 'Change the board size'; btn.onclick = () => this.openSheets('change');
    const b = document.createElement('div'); b.className = 'actions'; b.appendChild(btn); this.section(host, 'Board').appendChild(b);
    const s = this.section(host, 'Room'); this.row(s, 'Temperature', this.numberInput(cs.room, '°C', (v) => { cs.room = v; this.commit(); }, { min: -30, max: 60 }));
    const tip = document.createElement('div'); tip.className = 'itip'; tip.textContent = 'The bench is seen from the side; a grid step is 1 cm. While it runs, drag a vessel and hold the mouse over another one to pour.'; s.appendChild(tip);
  }
  openBench() { this.openSheet('#bench'); this.bench.render(); }
  updateLive() {
    $('#clock').textContent = fmtTime(this.world?.t || 0);
    this.showRealSpeed();
    this.showSpecies(); this.tellGaps();
    const lr = this.liveRows;
    if (!lr || !this.settings.inspector) return;
    lr.read().forEach((v, i) => { const b = lr.box.children[i]?.querySelector('b'); if (b && b.textContent !== v) b.textContent = v; });
  }

  /* ================= scope ================= */

  buildScope() {
    const opts = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600];
    const dd = this.dropdown(opts.map((o) => ({ value: o, label: `${fmtSI(o, 's')}/div` })), this.scope.timeDiv, (v) => { this.scope.timeDiv = +v; this.scope.clear(); this.autosave(); });
    dd.id = 'scope-tdiv'; dd.title = 'Time per division';
    $('#scope-tdiv').replaceWith(dd);
    // Scrolling over the screen steps the time per division (down: more time on screen).
    let wheelAcc = 0;
    $('#scope-canvas').addEventListener('wheel', (e) => {
      e.preventDefault();
      const dy = e.deltaMode ? e.deltaY * 16 : e.deltaY, coarse = e.deltaMode !== 0 || Math.abs(dy) >= 50;
      wheelAcc = coarse ? Math.sign(dy) : wheelAcc + dy / 60;
      if (Math.abs(wheelAcc) < 1) return;
      const step = Math.sign(wheelAcc); wheelAcc = 0;
      const i = opts.reduce((b, o, k) => (Math.abs(Math.log(o / this.scope.timeDiv)) < Math.abs(Math.log(opts[b] / this.scope.timeDiv)) ? k : b), 0);
      const v = opts[clamp(i + step, 0, opts.length - 1)];
      if (v === this.scope.timeDiv) return;
      this.scope.timeDiv = v; dd.setValue(v); this.scope.dirty = true; this.autosave();
    }, { passive: false });
    // Each trace in a band of its own, so they don't overlap.
    const split = $('#scope-split');
    split.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 7.5c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 16.5c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/><path d="M3 12h18" stroke-dasharray="2 2.5"/></svg>';
    const showSplit = () => split.setAttribute('aria-pressed', String(!!this.scope.split));
    split.onclick = () => { this.scope.split = !this.scope.split; showSplit(); this.scope.dirty = true; this.autosave(); };
    this.showScopeSplit = showSplit;
    showSplit();
    $('#scope-freeze').innerHTML = ICONS.pause;
    $('#scope-freeze').onclick = () => {
      this.scope.frozen = !this.scope.frozen;
      $('#scope-freeze').classList.toggle('on', this.scope.frozen);
      $('#scope-freeze').innerHTML = this.scope.frozen ? ICONS.play : ICONS.pause;
    };
    $('#scope-clear').innerHTML = ICONS.clear;
    $('#scope-clear').onclick = () => this.scope.clear();
    $('#scope-close').innerHTML = ICONS.close;
    $('#scope-close').onclick = () => this.toggleScope(false);

    // Resizable sheet: 1:1 drag with rubber-banding, spring settle with velocity hand-off
    const sheet = $('#scope');
    const spring = new Spring(this.settings.scopeH, { response: 0.35, damping: 0.85 });
    const MIN = 150, MAX = () => Math.max(220, innerHeight - 260);
    const apply = () => {
      this.scopeH = Math.round(spring.value);
      document.documentElement.style.setProperty('--scope-h', `${this.scopeH}px`);
      this.fitScopeSides();
      if (this.settings.scope && this.lay) {          // the board's free area and the messages make room for it
        const root = document.documentElement, base = parseFloat(root.style.getPropertyValue('--scope-b')) || 0;
        this.lay.bottom = base + this.scopeH + 10;
        root.style.setProperty('--toast-b', `${base + this.scopeH + 24}px`);
      }
      this.scope.dirty = true;
    };
    apply();
    let drag = null;
    this.scopeSheet = { step: (dt) => { if (!drag && spring.step(dt)) apply(); } };
    const grab = $('#scope-grab');
    grab.addEventListener('pointerdown', (e) => {
      grab.setPointerCapture(e.pointerId);
      drag = { y: e.clientY, h: spring.value, hist: [[e.clientY, e.timeStamp]] };
      sheet.classList.add('resizing');
    });
    grab.addEventListener('pointermove', (e) => {
      if (!drag) return;
      let h = drag.h + (drag.y - e.clientY);
      const mx = MAX();
      if (h > mx) h = mx + rubberband(h - mx, 200);
      if (h < MIN) h = MIN - rubberband(MIN - h, 200);
      spring.set(h); apply();
      drag.hist.push([e.clientY, e.timeStamp]);
      if (drag.hist.length > 6) drag.hist.shift();
    });
    const end = (e) => {
      if (!drag) return;
      const h0 = drag.hist[0], h1 = drag.hist[drag.hist.length - 1];
      const dt = (h1[1] - h0[1]) / 1000;
      const v = dt > 0 && e.timeStamp - h1[1] < 80 ? -(h1[0] - h0[0]) / dt : 0;
      drag = null;
      sheet.classList.remove('resizing');
      const projected = spring.value + (v / 1000) * 0.99 / (1 - 0.99);
      if (projected < MIN - 70) { this.toggleScope(false); spring.set(MIN); apply(); return; }
      const target = clamp(projected, MIN, MAX());
      spring.to(target, v);
      this.settings.scopeH = Math.round(target);
      this.saveSettings();
    };
    grab.addEventListener('pointerup', end);
    grab.addEventListener('pointercancel', end);
  }
  toggleScope(force) {
    this.settings.scope = force ?? !this.settings.scope;
    this.applyPanels();
    this.saveSettings();
    this.scope.dirty = true;
    this.renderScopeChips();
  }
  scopeToggle(id, kind) {
    const i = this.scope.traces.findIndex((t) => t.id === id && t.kind === kind);
    if (i >= 0) this.scope.remove(i);
    else { this.scope.add(id, kind); if (!this.settings.scope) this.toggleScope(true); }
    this.renderScopeChips();
    this.refreshInspector(true);
    this.editor.dirty = true;
    this.autosave();
  }
  renderScopeChips() {
    const host = $('#scope-traces');
    host.innerHTML = '';
    this.scope.traces.forEach((t, i) => {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.innerHTML = `<i style="background:${t.color}"></i>${escapeHtml(this.scope.labelOf(t))}<button title="Remove">${ICONS.close}</button>`;
      chip.querySelector('button').onclick = () => { this.scope.remove(i); this.renderScopeChips(); this.refreshInspector(true); this.autosave(); };
      host.appendChild(chip);
    });
    $('#scope-tdiv').setValue?.(this.scope.timeDiv);
  }

  /* ================= context menu ================= */

  /** A menu at a point (a part's or the board's): items [{ label, key, sub, action, disabled, danger } | { sep }]. */
  menu(anchor, items, at) {
    const m = $('#ctx-menu');
    this.closeMenus();
    m.innerHTML = '';
    for (const it of items) {
      if (it.sep) { if (m.lastChild && m.lastChild.tagName !== 'HR') m.appendChild(document.createElement('hr')); continue; }
      const b = document.createElement('button');
      b.className = 'mi' + (it.danger ? ' danger' : '');
      b.setAttribute('role', 'menuitem');
      b.disabled = !!it.disabled;
      b.innerHTML = `<span class="ml">${escapeHtml(it.label)}${it.sub ? `<small>${escapeHtml(it.sub)}</small>` : ''}</span>${it.key ? `<kbd>${it.key}</kbd>` : ''}`;
      b.onclick = () => { this.closeMenus(); it.action(); };
      m.appendChild(b);
    }
    if (m.lastChild && m.lastChild.tagName === 'HR') m.lastChild.remove();
    let x, y;
    if (anchor) { const r = anchor.getBoundingClientRect(); x = r.left; y = r.bottom + 6; } else [x, y] = at;
    m.classList.add('open');
    const w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = `${clamp(x, 8, innerWidth - w - 8)}px`;
    m.style.top = `${clamp(y + h > innerHeight - 8 ? y - h : y, 8, Math.max(8, innerHeight - h - 8))}px`;
  }
  contextMenu(x, y, hit, at) {
    const ed = this.editor, target = hit?.kind === 'comp' ? hit.comp : null, thing = target || (hit?.kind === 'pic' && !hit.pic.locked ? hit.pic : null);
    if (thing && !ed.sel.has(thing.id)) { ed.sel = this.withGroups(new Set([thing.id])); this.selectionChanged(); }
    const where = at || (() => { const r = ed.cv.getBoundingClientRect(); return ed.toWorld(x - r.left, y - r.top); })();
    const has = ed.sel.size > 0, items = [];
    if (target) items.push({ label: 'Edit values…', action: () => this.editComponent(target) });
    if (target && TYPES[target.type].measures) items.push({ label: 'Graph…', action: () => this.menu(null, TYPES[target.type].measures.map((m) => ({ label: m.label, key: this.scope.has(target.id, m.key) ? '✓' : '', action: () => this.scopeToggle(target.id, m.key) })), [x, y]) });
    if (target) items.push(
      { label: 'Bring to front', action: () => this.reorder(target, true) },
      { label: 'Send to back', action: () => this.reorder(target, false) }, { sep: true });
    if (hit?.kind === 'pic') items.push({ label: hit.pic.locked ? 'Unlock picture' : 'Lock picture', action: () => { hit.pic.locked = !hit.pic.locked; if (hit.pic.locked) ed.sel.delete(hit.pic.id); this.commit(); this.selectionChanged(); } });
    if (has) {
      items.push(
        ...(this.canTurn() ? [{ label: 'Rotate right', key: 'R', action: () => this.rotateSelection(1) }, { label: 'Rotate left', key: '⇧ R', action: () => this.rotateSelection(-1) }, { sep: true }] : []),
        { label: 'Cut', key: 'Ctrl X', action: () => this.copy(true) },
        { label: 'Copy', key: 'Ctrl C', action: () => this.copy() },
        { label: 'Duplicate', key: 'Ctrl D', action: () => this.duplicate() },
        { label: 'Save as sticker', action: () => this.saveSelectionAsSticker() },
        { sep: true },
        ...(this.selectedUnits() > 1 ? [{ label: 'Group', key: 'G', action: () => this.groupSelection() }] : []),
        ...(this.selectedGroups().size ? [{ label: 'Ungroup', key: '⇧ G', action: () => this.ungroupSelection() }] : []),
        { sep: true },
        { label: 'Delete', key: 'Del', danger: true, action: () => this.deleteSelection() },
        { sep: true },
      );
    }
    items.push(
      { label: 'Paste here', key: 'Ctrl V', disabled: !this.canPaste(), action: () => this.paste({ at: where }) },
      { label: 'Select all', key: 'Ctrl A', action: () => this.selectAll() },
      { label: 'Import here…', action: () => { this.importAt = where; $('#import-input').click(); } },
      { label: 'Fit to content', key: 'Ctrl 1', disabled: !!this.settings.zoomLock, action: () => ed.fit() },
    );
    this.menu(null, items, [x, y]);
  }
  /** In front of the other parts of its kind, or behind them. */
  reorder(c, front) { const s = this.scene, rest = s.components.filter((o) => o !== c); s.components = front ? [...rest, c] : [c, ...rest]; this.commit(true); }

  /* ================= sheets ================= */

  openSheet(sel, focus) {
    this.closeMenus();
    const el = $(sel);
    el.classList.add('open');
    this.sheetStack = (this.sheetStack || []).filter((s) => s !== sel).concat(sel);
    el.style.zIndex = Math.min(39, 29 + this.sheetStack.length);          // (the one opened last on top, wherever it is in the page)
    if (focus) setTimeout(() => $(focus)?.focus(), 60);
  }
  closeSheet(sel) {
    $(sel).classList.remove('open');
    this.sheetStack = (this.sheetStack || []).filter((s) => s !== sel);
    if (sel === '#confirm' && this.confirmDone) this.confirmDone(null);
    if (sel === '#danger') this.dangerDone?.(false);
  }
  closeSheets() { for (const s of document.querySelectorAll('.scrim.open')) this.closeSheet('#' + s.id); }
  topSheet() { return (this.sheetStack || []).slice(-1)[0]; }
  sheetOpen() { return !!document.querySelector('.scrim.open'); }
  buildSheets() {
    for (const scrim of document.querySelectorAll('.scrim')) {
      scrim.addEventListener('pointerdown', (e) => { if (e.target === scrim) this.closeSheet('#' + scrim.id); });
      for (const b of scrim.querySelectorAll('[data-close]')) b.addEventListener('click', () => this.closeSheet('#' + scrim.id));
    }
    // Settings' links. Invite others (Whiteboard's): the app's address as a big QR code, and as a link to copy.
    $('#invite-link').addEventListener('click', (e) => {
      e.preventDefault();
      try { $('#invite-qr').innerHTML = WB.qrSvg(APP_URL, 8); } catch { $('#invite-qr').textContent = ''; }
      const a = $('#invite-url'); a.href = APP_URL; a.textContent = APP_URL.replace(/^https:\/\//, '').replace(/\/$/, '');
      this.openSheet('#invite');
    });
    $('#invite-copy').addEventListener('click', () => {
      const done = () => this.toast('Link copied'), fail = () => this.toast('This browser doesn\'t allow copying here');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(APP_URL).then(done, fail); else fail();
    });
    $('#apps-link').addEventListener('click', (e) => { e.preventDefault(); this.openSheet('#apps'); });
    // segmented controls: [data-seg] with [data-value] buttons
    this.segs = {};
    for (const seg of document.querySelectorAll('.seg[data-seg]')) {
      for (const b of seg.querySelectorAll('button')) {
        b.setAttribute('role', 'radio');
        b.onclick = () => { const f = this.segs[seg.dataset.seg]; if (f) f(b.dataset.value); };
      }
    }
    for (const i of document.querySelectorAll('input[type="file"][accept]')) i.accept = acceptFor(i.accept);
    $('#file-input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) this.openFile(f); };
    $('#import-input').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; const at = this.importAt; this.importAt = null; if (fs.length) await this.importFiles(fs, at); };
    $('#danger-cancel').onclick = $('#danger-close').onclick = () => this.closeSheet('#danger');
    $('#danger-go').onclick = () => { const done = this.dangerDone; this.dangerDone = null; this.closeSheet('#danger'); done?.(true); };
    $('#danger-reset').onclick = () => { this.closeSheet('#danger'); this.resetSim(); };
    $('#confirm-ok').onclick = () => this.confirmDone?.(true);
    $('#confirm-alt').onclick = () => this.confirmDone?.('alt');
    $('#confirm-input').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') this.confirmDone?.(true); };
    this.buildSheetSizes();
    this.bench = new Bench(this);
    this.buildExport();
    this.buildShare();
    this.buildSettings();
  }
  setSeg(name, value) {
    const seg = document.querySelector(`.seg[data-seg="${name}"]`);
    if (seg) for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.value === String(value)));
  }

  /** A question with OK / Cancel (and optionally a third choice, or a text field). */
  ask(text, { ok = 'OK', alt = null, input = null, danger = false } = {}) {
    return new Promise((res) => {
      $('#confirm-text').textContent = text;
      $('#confirm-ok').textContent = ok;
      $('#confirm-ok').classList.toggle('danger', danger);
      $('#confirm-alt').hidden = !alt;
      if (alt) $('#confirm-alt').textContent = alt;
      const inp = $('#confirm-input');
      inp.hidden = input === null;
      if (input !== null) inp.value = input;
      this.confirmDone = (v) => {
        this.confirmDone = null;
        $('#confirm').classList.remove('open');
        this.sheetStack = (this.sheetStack || []).filter((s) => s !== '#confirm');
        res(v === true && input !== null ? inp.value.trim() : v);
      };
      this.openSheet('#confirm', input !== null ? '#confirm-input' : null);
      if (input !== null) setTimeout(() => inp.select(), 80);
    });
  }
  async confirm(text, ok) { return (await this.ask(text, { ok, danger: /delete/i.test(ok) })) === true; }
  async prompt(text, value) { const v = await this.ask(text, { ok: 'Save', input: value || '' }); return typeof v === 'string' ? v : null; }

  /** A new, empty scene (as Whiteboard's "New board": Undo brings the old one back). */
  newBoard(board = { kind: 'infinite' }, message) {
    Live.stop();
    this.setScene({ components: [], board }, { fit: false, history: 'step', doc: { title: '', ref: null, fileHandle: null, saveTarget: 'gallery' } });
    this.markSaved();
    const ed = this.editor;
    if (isSheet(board)) requestAnimationFrame(() => ed.fit(false, 'page'));
    else { ed.scale = 24; ed.ox = innerWidth / 2; ed.oy = innerHeight / 2; ed.dirty = true; this.viewChanged(); }
    this.toast(message || 'New scene', 'Undo', () => this.undo(), 6000);
  }
  buildSheetSizes() {
    this.segs.orient = (v) => { this.settings.orient = v; this.saveSettings(); this.setSeg('orient', v); this.renderSizes(); };
    $('#sheet-off').onclick = () => { this.settings.offPage = !this.settings.offPage; this.saveSettings(); $('#sheet-off').setAttribute('aria-checked', String(this.settings.offPage)); };
    $('#sheet-infinite').onclick = () => this.chooseBoard({ kind: 'infinite' });
  }

  /** mode 'new': a new scene (an endless board or a sheet); 'change': the open scene's board. The same window. */
  openSheets(mode) {
    this.sheetMode = mode;
    const b = this.scene.board;
    if (mode !== 'new' && isSheet(b)) { this.settings.orient = b.orient; this.settings.offPage = b.offPage; }
    $('#sheets-title').textContent = mode === 'new' ? 'New scene' : 'Board size';
    $('#sheets-note').textContent = mode === 'new' ? 'An endless board, or a sheet of paper. Undo brings the current scene back.' : `Now: ${boardLabel(b)}. The scene stays where it is.`;
    this.setSeg('orient', this.settings.orient);
    $('#sheet-off').setAttribute('aria-checked', String(!!this.settings.offPage));
    this.renderSizes();
    this.openSheet('#sheets');
  }
  renderSizes() {
    const list = $('#sz-list'), land = this.settings.orient === 'landscape', cur = this.scene.board;
    list.innerHTML = '';
    for (const [cat, unit, sizes] of PAPER) {
      const h3 = document.createElement('h3'); h3.textContent = cat; list.appendChild(h3);
      const grid = document.createElement('div'); grid.className = 'sz-grid'; list.appendChild(grid);
      for (const [name, a, b] of sizes) {
        const w = land ? b : a, h = land ? a : b;
        const btn = document.createElement('button'); btn.className = 'sz-tile';
        if (this.sheetMode !== 'new' && isSheet(cur) && cur.name === name && cur.orient === (land ? 'landscape' : 'portrait')) btn.classList.add('on');
        const shape = document.createElement('i'), k = 40 / Math.max(w, h);
        shape.style.width = Math.round(w * k) + 'px'; shape.style.height = Math.round(h * k) + 'px';
        shape.style.margin = `${Math.round((44 - h * k) / 2)}px 0 ${Math.round((44 - h * k) / 2) + 4}px`;   // centred in a 44 px box
        const label = document.createElement('b'); label.textContent = name;
        const dims = document.createElement('small'); dims.textContent = `${w} × ${h} ${unit}`;
        btn.append(shape, label, dims);
        btn.onclick = () => this.chooseBoard(makeSheet(name, land ? 'landscape' : 'portrait', this.settings.offPage));
        grid.appendChild(btn);
      }
    }
  }
  chooseBoard(board) {
    this.closeSheet('#sheets');
    if (this.sheetMode === 'new') { this.newBoard(board, isSheet(board) ? `New scene on ${board.name}, ${board.orient}` : 'New scene'); return; }
    this.scene.board = normalizeBoard(board);
    this.commit();
    this.refreshInspector(true);
    this.editor.fit(true, isSheet(board) ? 'page' : 'content');
    const p = pageOf(this.scene.board), b = this.editor.contentBounds();
    if (p && b && (b[0] < p.x || b[1] < p.y || b[2] > p.x + p.w || b[3] > p.y + p.h)) this.toast('Some of the scene lies off the sheet', 'Undo', () => this.undo(), 6000);
    else this.toast(boardLabel(this.scene.board));
  }

  /* ---------- examples: a window like the gallery ---------- */

  openExamples() {
    const host = $('#ex-grid'), late = [];
    host.innerHTML = '';
    for (const [ex, first] of EXAMPLE_GROUPS.flatMap((g) => EXAMPLES.filter((e) => e.group === g).map((e, i) => [e, !i && g]))) {
      if (first) { const h = document.createElement('h3'); h.textContent = first; host.appendChild(h); }
      const tile = document.createElement('div'); tile.className = 'g-tile';
      const icon = document.createElement('button'); icon.className = 'g-icon'; icon.setAttribute('aria-label', 'Open: ' + ex.name);
      { const c = document.createElement('canvas'); c.width = 360; c.height = 270; icon.appendChild(c); late.push({ at: icon, go: async () => c.replaceWith(await this.previewKept(this.exampleData(ex))) }); }
      const name = document.createElement('span'); name.className = 'g-name'; name.textContent = ex.name;
      const desc = document.createElement('span'); desc.className = 'g-desc'; desc.textContent = ex.desc || '';
      icon.onclick = () => { this.closeSheet('#examples'); this.loadExample(ex); };
      tile.append(icon, name, desc);
      host.appendChild(tile);
    }
    this.openSheet('#examples');
    // They are drawn one after the other, what is in sight first: the window opens at once.
    const go = this.exRun = {}, next = async () => {
      if (this.exRun !== go || !late.length || !$('#examples').classList.contains('open')) return;
      const box = host.getBoundingClientRect(), k = late.findIndex((q) => { const r = q.at.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom; });
      await late.splice(Math.max(0, k), 1)[0].go(); setTimeout(next);
    };
    setTimeout(next, 30);
  }
  loadExample(ex) {
    Live.stop();
    this.setScene(this.exampleData(ex), { fit: false, history: 'step', doc: { title: WB.l10n ? WB.l10n.t(ex.name) : ex.name, ref: null, fileHandle: null, saveTarget: 'gallery' } });
    this.markSaved();
    if (this.settings.scope !== !!this.scope.traces.length && !NARROW()) this.toggleScope(!!this.scope.traces.length);     // (the graph, for those that have something on it)
    this.setRunning(true);
    requestAnimationFrame(() => this.editor.fit(true));
    this.toast(ex.name, 'Undo', () => this.undo(), 6000);
  }

  /* A preview of a scene, drawn on the canvas colour (gallery tiles and examples). */
  previewCanvas(d, images) {
    const bg = this.canvasColor(), ink = isDarkColor(bg) ? { fg: '#f5f5f7', muted: '#a1a1a6' } : { fg: '#1d1d1f', muted: '#6e6e73' };
    const c = Editor.thumbnail(d, { ...this.editor.colors, ...ink, bg, fill: bg }, 360, 270, images);
    c.style.background = bg;
    return c;
  }
  /* Previews are kept (in this browser), by what is in them and the colors. */
  async previewKept(d) {
    const bg = this.canvasColor(), text = $('#app-version').textContent + bg + (WB.l10n?.lang || '') + JSON.stringify([d.components.map((c) => ({ ...c, id: 0 })), d.settings]);      // (an example's parts get new ids every time)
    let h = 2166136261, k = 5381; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h = Math.imul(h ^ c, 16777619); k = (Math.imul(k, 33) + c) | 0; }
    const key = (h >>> 0).toString(36) + (k >>> 0).toString(36);
    this.thumbs ||= (async () => new Map((await Store.kv.get('previews')) || []))();
    const all = await this.thumbs, had = all.get(key);
    if (had) { all.delete(key); all.set(key, had); const im = new Image(); im.src = had; im.alt = ''; im.style.background = bg; im.className = 'kept'; return im; }
    const c = this.previewCanvas(d);
    all.set(key, c.toDataURL('image/webp', 0.85));
    while (all.size > 300) all.delete(all.keys().next().value);
    clearTimeout(this.thumbsT); this.thumbsT = setTimeout(() => Store.kv.set('previews', [...all]), 1500);
    return c;
  }
  async previewOf(d) {
    if (!d.pictures?.length) return this.previewKept(d);
    const imgs = new Map();
    for (const p of d.pictures || []) {
      const src = d.images && d.images[p.img];
      if (src && !imgs.has(p.img)) { try { imgs.set(p.img, await IO.loadImage(src)); } catch { /* left out */ } }
    }
    return this.previewCanvas(d, (k) => imgs.get(k));
  }

  /* ---------- export ---------- */

  buildExport() {
    const x = this.settings.export;
    const set = (k) => (v) => { x[k] = v; this.saveSettings(); this.renderExport(); };
    for (const k of ['format', 'area', 'style', 'scale', 'bg']) this.segs[k] = set(k);
    for (const b of document.querySelectorAll('[data-xswitch]')) b.onclick = () => { const k = b.dataset.xswitch; x[k] = !x[k]; this.saveSettings(); this.renderExport(); };
    $('#btn-export').onclick = () => this.doExport();
  }
  openExport() { this.renderExport(); this.openSheet('#export'); }
  renderExport() {
    const x = this.settings.export;
    const page = isSheet(this.scene.board), hasSel = this.editor.sel.size > 0, csv = x.format === 'csv';
    if (x.area === 'page' && !page) x.area = 'scene';
    if (x.area === 'selection' && !hasSel) x.area = page ? 'page' : 'scene';
    for (const k of ['format', 'area', 'style', 'scale', 'bg']) this.setSeg(k, x[k]);
    document.querySelector('.seg[data-seg="area"] [data-value="page"]').disabled = !page;
    document.querySelector('.seg[data-seg="area"] [data-value="selection"]').disabled = !hasSel;
    const vector = x.format === 'svg' || x.format === 'pdf';
    $('#picture-block').hidden = csv;
    $('#scale-block').hidden = vector;
    const opaque = x.format === 'jpeg' || x.format === 'bmp' || x.format === 'pdf';
    document.querySelector('.seg[data-seg="bg"] [data-value="none"]').disabled = opaque;
    if (opaque && x.bg === 'none') { x.bg = 'board'; this.setSeg('bg', 'board'); }
    for (const b of document.querySelectorAll('[data-xswitch]')) b.setAttribute('aria-checked', String(!!x[b.dataset.xswitch]));
    $('#format-note').textContent = {
      png: 'Lossless picture, transparency allowed.', jpeg: 'Small photo-style picture, no transparency.', webp: 'Small modern picture format.',
      bmp: 'Uncompressed bitmap, for older programs.', svg: 'Vector drawing: sharp at any size, editable in Inkscape or Illustrator.',
      pdf: page ? `Vector PDF at the sheet’s real size (${this.scene.board.name}).` : 'Vector PDF, 0.1 inch per grid step.',
      csv: 'What the graph shows, as a table for a spreadsheet.',
    }[x.format];
    const r = csv ? null : this.exportRect();
    $('#exp-size').textContent = csv ? (this.scope.n ? '' : 'The graph is empty: add something to it, and run the scene.')
      : r ? (vector ? `${Math.round(r.w * GRID_MM)} × ${Math.round(r.h * GRID_MM)} mm` : (() => { const k = this.rasterScale(r); return `${Math.round(r.w * k)} × ${Math.round(r.h * k)} pixels`; })()) : 'Nothing to export yet.';
    $('#btn-export').disabled = csv ? !this.scope.n : !r;
  }
  exportRect() {
    const x = this.settings.export;
    if (x.area === 'page' && isSheet(this.scene.board)) return pageOf(this.scene.board);
    if (x.area === 'view') return this.viewRect();
    const { comps, pics } = x.area === 'selection' ? this.selectedItems() : { comps: this.scene.components, pics: this.scene.pictures };
    const boxes = [...comps.map((c) => this.editor.boxNow(c)), ...(x.pictures ? pics.map((p) => [p.x, p.y, p.x + p.w, p.y + p.h]) : [])];
    if (!boxes.length) return null;
    const b = [Math.min(...boxes.map((q) => q[0])), Math.min(...boxes.map((q) => q[1])), Math.max(...boxes.map((q) => q[2])), Math.max(...boxes.map((q) => q[3]))], m = 2;
    return { x: b[0] - m, y: b[1] - m, w: b[2] - b[0] + 2 * m, h: b[3] - b[1] + 2 * m };
  }
  rasterScale(r) {
    let k = 16 * +this.settings.export.scale;
    const max = 16000;
    k = Math.min(k, max / r.w, max / r.h, Math.sqrt(100e6 / (r.w * r.h)));
    return k;
  }
  async doExport() {
    const x = this.settings.export;
    if (x.format === 'csv') {
      this.closeSheet('#export');
      if (await this.saveBlob(new Blob(['\ufeff' + this.scope.csv()], { type: 'text/csv' }), `${this.safeName()}.csv`, 'CSV file', 'csv')) this.toast('Exported CSV');
      return;
    }
    const r = this.exportRect();
    if (!r) return;
    const btn = $('#btn-export');
    btn.disabled = true;
    try {
      const page = isSheet(this.scene.board);
      const boardBg = page ? this.editor.colors.paper : this.editor.colors.bg;
      const bg = x.bg === 'none' && !['jpeg', 'bmp', 'pdf'].includes(x.format) ? null : x.bg === 'light' ? '#ffffff' : x.bg === 'dark' ? '#1c1c1e' : x.bg === 'none' ? '#ffffff' : boardBg;
      const dark = bg ? isDarkColor(bg) : document.documentElement.dataset.theme === 'dark';
      const opt = { x: r.x, y: r.y, w: r.w, h: r.h, style: x.style, bg, grid: x.grid, pictures: x.pictures, dark };
      const payload = x.embed ? await IO.filePayload(this.fileText()) : null;     // the .chemlb itself, pictures and all
      const name = this.safeName();
      let blob;
      if (x.format === 'svg' || x.format === 'pdf') {
        const v = new IO.VectorCtx();
        const k = 7.2;                          // points per grid step (0.1 in)
        this.editor.renderExport(v, { ...opt, scale: k });
        blob = x.format === 'svg'
          ? new Blob([IO.toSVG(v.ops, r.w * k, r.h * k, { payload, mm: [r.w * GRID_MM, r.h * GRID_MM] })], { type: 'image/svg+xml' })
          : await IO.toPDF(v.ops, r.w * k, r.h * k, { payload, title: this.shownTitle() });
      } else {
        const k = this.rasterScale(r);
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.ceil(r.w * k)); cv.height = Math.max(1, Math.ceil(r.h * k));
        const ctx = cv.getContext('2d');
        this.editor.renderExport(ctx, { ...opt, scale: k });
        if (x.format === 'bmp') blob = IO.canvasToBMP(cv);
        else blob = await IO.canvasToBlob(cv, `image/${x.format}`, 0.92);
        if (payload) blob = await IO.embedPayload(blob, payload, cv.width, cv.height);
      }
      const ext = x.format === 'jpeg' ? 'jpg' : x.format;
      this.closeSheet('#export');
      if (await this.saveBlob(blob, `${name}.${ext}`, `${x.format.toUpperCase()} file`, ext)) this.toast(`Exported ${x.format.toUpperCase()}`);
    } catch (e) {
      console.error(e);
      this.toast(`Export failed: ${e.message || e}`);
    } finally { btn.disabled = false; }
  }

  /* ---------- share & live ---------- */

  buildShare() {
    $('#share-copy').onclick = async () => {
      const t = $('#share-link').value;
      try { await navigator.clipboard.writeText(t); }
      catch { const i = $('#share-link'); i.focus(); i.select(); try { document.execCommand('copy'); } catch { return; } }
      this.toast('Link copied');
    };
    $('#share-send').onclick = () => navigator.share?.({ title: this.shownTitle(), url: $('#share-link').value }).catch(() => {});
    $('#share-link').addEventListener('focus', (e) => e.target.select());
    $('#live-stop').onclick = () => { Live.stop(); this.toast('Live sharing stopped. The scene stays here.'); this.renderShare(); };
    $('#open-link-go').onclick = () => this.openLinkText($('#open-link-input').value);
    $('#open-link-input').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') this.openLinkText(e.target.value); };
  }

  /* Sharing makes the scene live (as in Whiteboard, where the browser can): the same link both
     carries a copy of it and lets whoever opens it edit this one with you while it is open here. */
  async openShare() {
    if (WB.p2p?.supported && !Live.on()) this.startLive(null, { color: 0 });       // the one who starts it points in red
    else if (!WB.p2p?.supported) this.toast('This browser can’t share scenes live. The link opens a copy.');
    await this.renderShare();
    this.openSheet('#share');
  }
  async renderShare() {
    let code = '';
    try { code = await Share.encode(this.serialize({ images: false })); } catch (e) { console.warn(e); }
    const room = Live.code();
    const url = Share.link(code, room);
    $('#share-link').value = url;
    $('#share-stats').textContent = `${url.length.toLocaleString()} characters`;
    const warn = $('#share-warn');
    warn.innerHTML = '';
    const say = (t) => { const li = document.createElement('li'); li.textContent = t; warn.appendChild(li); };
    if (url.length > 8000) say('A link this long may not fit in some chat apps; a file (Save as…) works too.');
    if (this.scene.pictures.length) say(room ? 'Pictures aren’t in the link itself; they reach the others over the live connection.' : 'Pictures aren’t included in links (they would make them far too long).');
    warn.hidden = !warn.children.length;
    $('#share-send').hidden = !navigator.share;
    this.refreshLive();
  }

  /* The live box in the share window and the Live badge by the name (Whiteboard's refreshLive). */
  refreshLive() {
    const st = Live.status(), pill = $('#live-pill'), on = st.on;
    pill.hidden = !on;
    $('#live-box').hidden = !on;
    if (!on) return;
    const text = st.peers ? `Live: ${st.peers} more here` : st.failed ? 'Couldn’t connect directly. Try another network, add a TURN server in Settings, or the link still opens a copy.'
      : st.connecting ? 'Connecting…' : !st.trackers ? 'Live: waiting for others to open the link' : 'Live: waiting for others to open the link';
    $('#live-state').textContent = text;
    pill.querySelector('span').textContent = st.peers ? String(st.peers + 1) : 'Live';
    const room = st.code;
    if (room && $('#live-code').textContent !== room) {
      // For phones: the address with only the room in it (a whole scene may not fit in a QR code).
      const join = Share.link('', room);
      $('#live-code').textContent = room;
      try { $('#live-qr').innerHTML = /^https?:/.test(join) ? WB.qrSvg(join, 3) : ''; } catch { $('#live-qr').textContent = ''; }
      $('#live-qr').hidden = !$('#live-qr').innerHTML;
    }
    pill.classList.toggle('alone', !st.peers);
    $('#live-box').classList.toggle('alone', !st.peers);
    pill.title = text;
  }

  /* ---- Who is here (Whiteboard's people list) ----
     The Live badge by the scene's name opens a list of everyone on it, each with their pointer
     colour and name. Tapping your own name lets you type a nickname, which the others see in the
     list and by your laser pointer. It is kept on this device (Settings → Live boards shows it too). */
  renderPeople() {
    const list = $('#people-list');
    list.textContent = '';
    for (const p of Live.people()) {
      const li = document.createElement('li');
      const dot = document.createElement('i'); dot.style.background = p.color;
      const name = document.createElement(p.me ? 'button' : 'span');
      name.className = 'pp-name';
      name.textContent = p.name || `Guest ${p.index + 1}`;
      li.append(dot, name);
      if (p.me) {
        const you = document.createElement('small'); you.textContent = 'you' + (p.name ? '' : ' · tap to set your name');
        li.append(you);
        li.classList.add('me');
        name.title = 'Set your name';
        name.addEventListener('click', () => this.editNickname(name));
      }
      list.appendChild(li);
    }
  }
  editNickname(name) {
    const input = document.createElement('input');
    input.className = 'field pp-edit'; input.maxLength = 24; input.value = Live.myName(); input.placeholder = 'Your name';
    input.spellcheck = false; input.autocomplete = 'off';
    name.replaceWith(input);
    input.focus();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      if (save) this.setNickname(input.value);
      this.renderPeople();
    };
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  }

  /** My name on live scenes: set from the people list or in Settings; both show the same one. */
  setNickname(v) {
    const name = String(v).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24);
    this.settings.nick = name; this.saveSettings();
    Live.setName(name);
    const f = $('#nick');
    if (f && document.activeElement !== f) f.value = name;
  }
  startLive(roomCode, opt) {
    if (!WB.p2p?.supported) { this.toast('This browser can’t share scenes live. The link opens a copy.'); return; }
    const room = roomCode || WB.p2p.newRoom();
    Live.start(room, opt).catch((e) => { console.warn(e); this.toast('Couldn’t start the live board'); });
  }
  liveStatus(st) {
    this.refreshLive();
    if ($('#share').classList.contains('open') && (st.code || '') !== this.sharedRoom) { this.sharedRoom = st.code || ''; this.renderShare(); }
    this.editor.dirty = true;
  }
  async openLinkText(text) {
    const p = Share.parseLink(text);
    if (!p) { this.toast('That isn’t a scene link or a session code'); return; }
    this.closeSheet('#open-link');
    await this.openLinkParts(p, true);
  }
  async openLinkParts(p) {
    let data = null;
    if (p.c) {
      try { data = await Share.decode(p.c); }
      catch { this.toast('That link could not be read'); if (!p.r) return; }
    }
    Live.stop();
    if (data) this.setScene(data, { fit: true, history: 'step', doc: { title: data.title === 'Untitled' ? '' : data.title || '', ref: null, fileHandle: null, saveTarget: 'gallery' } });
    else if (p.r) this.setScene({ components: [] }, { fit: false, history: 'step', doc: { title: '', ref: null, fileHandle: null, saveTarget: 'gallery' } });
    this.markSaved();
    if (p.r && WB.p2p?.supported) {
      const room = WB.p2p.roomOf(p.r);
      if (room) {
        this.startLive(room, { joining: !data });
        this.toast(data ? 'Opened the shared scene · joining its live board…' : 'Joining the live board…', null, null, 4000);
      }
    } else if (data) this.toast('Opened the shared scene', 'Undo', () => this.undo(), 6000);
  }

  /* ---------- settings (laid out like Whiteboard's) ---------- */

  buildSettings() {
    const s = this.settings;
    this.segs.theme = (v) => { s.theme = v; this.applyTheme(); this.saveSettings(); this.setSeg('theme', v); };
    const cc = $('#canvas-color');
    const mixCanvas = (toggle) => WB.picker[toggle ? 'toggle' : 'open']({ anchor: cc, color: s.canvasCustom,
      onChange: (c) => { s.canvasCustom = c; cc.style.setProperty('--c', c); this.saveSettings(); this.applyTheme(); } });
    this.segs.canvas = (v) => {
      s.canvas = v; this.applyTheme(); this.saveSettings(); this.setSeg('canvas', v); $('#canvas-custom').hidden = v !== 'custom';
      if (v === 'custom') mixCanvas(false); else WB.picker.close();     // straight to the colour mixer (as in Whiteboard)
    };
    cc.style.setProperty('--c', s.canvasCustom);
    cc.addEventListener('click', () => mixCanvas(true));
    $('#settings .sheet').addEventListener('scroll', () => WB.picker.close(), { passive: true });
    WB.picker.snapshot = () => {                 // what the pipette samples: the board as shown
      const src = this.editor.cv, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), bg = this.canvasColor();
      c.width = src.width; c.height = src.height;
      g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0);
      return { canvas: c, dpr: this.editor.dpr, background: bg };
    };
    this.segs.grid = (v) => { s.gridStyle = v; this.saveSettings(); this.setSeg('grid', v); this.editor.dirty = true; };
    const sw = (host, label, key, note) => {
      const r = document.createElement('div');
      r.className = 'row';
      r.innerHTML = `<div><span>${escapeHtml(label)}</span>${note ? `<p class="note">${escapeHtml(note)}</p>` : ''}</div>`;
      r.appendChild(this.toggle(s[key], (v) => { s[key] = v; this.saveSettings(); this.editor.dirty = true; }));
      host.appendChild(r);
    };
    const disp = $('#set-display');
    sw(disp, 'Values', 'showValues', 'What is in each vessel, under it.');
    sw(disp, 'Part names', 'showNames');
    sw(disp, 'Readouts on hover', 'tooltips', 'With a mouse or a hovering pen.');
    const ph = $('#pour-hold'); ph.value = s.pourHold; ph.onchange = () => { const v = parseFloat(ph.value.replace(',', '.')); s.pourHold = Number.isFinite(v) ? clamp(v, 0, 5) : DEFAULT_SETTINGS.pourHold; ph.value = s.pourHold; this.saveSettings(); }; ph.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ph.blur(); };
    const field = (id, key) => { const i = $(id); i.value = s[key] || ''; i.oninput = () => { s[key] = i.value.trim(); this.saveSettings(); }; i.onkeydown = (e) => e.stopPropagation(); };
    field('#turn-url', 'turnUrl'); field('#turn-user', 'turnUser'); field('#turn-pass', 'turnPass');
    const nick = $('#nick');
    nick.value = s.nick || '';
    nick.onchange = () => this.setNickname(nick.value);
    nick.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') nick.blur(); };
    this.initLang();
  }

  /* Settings → Language (Whiteboard's): fourteen, each named in itself and in English; everything
     about language shown in the language chosen and in English. */
  initLang() {
    const menu = $('#lang-menu'), btn = $('#lang-btn');
    for (const [code, own, english] of WB.LANGS) {
      const b = document.createElement('button');
      b.className = 'mi'; b.dataset.lang = code; b.lang = code; b.setAttribute('role', 'menuitemradio');
      const name = document.createElement('span');
      name.textContent = own;
      if (code !== 'en') { const e = document.createElement('i'); e.lang = 'en'; e.textContent = english; name.appendChild(e); }
      b.appendChild(name);
      menu.appendChild(b);
    }
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lang]');
      if (!b) return;
      this.settings.lang = b.dataset.lang; this.saveSettings();
      this.closeMenus();
      this.applyLang();
    });
    btn.addEventListener('click', () => {
      const open = !menu.classList.contains('open'), r = btn.getBoundingClientRect();
      this.closeMenus();
      if (!open) return;
      menu.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
      menu.style.left = clamp(r.right - menu.offsetWidth, 8, Math.max(8, innerWidth - menu.offsetWidth - 8)) + 'px';
      menu.style.top = clamp(r.bottom + 8, 8, Math.max(8, innerHeight - menu.offsetHeight - 12)) + 'px';
    });
    this.applyLang();
  }
  applyLang() {
    const code = WB.l10n.set(this.settings.lang || WB.systemLang()), cur = WB.LANGS.find((l) => l[0] === code) || WB.LANGS[2], en = code === 'en';
    const word = WB.l10n.t('Language');
    $('#lang-title').textContent = $('#lbl-lang').textContent = en ? 'Language' : `${word} · Language`;
    $('#lang-btn').textContent = en ? 'English' : `${cur[1]} · ${cur[2]}`;
    for (const b of document.querySelectorAll('#lang-menu .mi')) b.setAttribute('aria-checked', String(b.dataset.lang === code));
    if (this.editor) { this.drawPaletteIcons?.(); this.editor.dirty = true; }
    if (this.scope) this.scope.dirty = true;
    if (this.novaOpen) this.renderNova();                // (its welcome is translated as it is drawn)
  }
  openSettings() {
    const s = this.settings;
    this.setSeg('theme', s.theme); this.setSeg('canvas', s.canvas); this.setSeg('grid', s.gridStyle);
    $('#canvas-custom').hidden = s.canvas !== 'custom';
    this.syncAi?.();
    this.openSheet('#settings');
  }

  /* Settings → AI (as in Whiteboard): provider, key, model (and the server for an OpenAI-compatible one).
     js/ai.js keeps the key in this browser only. */
  initAi() {
    const ai = WB.ai, models = {};
    const modelList = () => models[ai.get().provider];
    const menu = $('#ai-model-menu'), input = $('#ai-model');
    let at = 0;
    const open = (filter) => {
      const list = modelList() || [], cur = input.value.trim();
      const q = (filter || '').toLowerCase(), shown = q && !list.includes(filter) ? list.filter((m) => m.toLowerCase().includes(q)) : list;
      menu.textContent = '';
      for (const m of shown) {
        const b = document.createElement('button');
        b.className = 'mi'; b.dataset.model = m; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(m === cur));
        const t = document.createElement('span'); t.textContent = m; b.appendChild(t);
        menu.appendChild(b);
      }
      if (!shown.length) return this.closeAiModels();
      const r = input.getBoundingClientRect();
      at = r.top;
      menu.style.minWidth = menu.style.width = r.width + 'px';
      menu.style.left = clamp(r.left, 8, Math.max(8, innerWidth - r.width - 8)) + 'px';
      const below = innerHeight - r.bottom - 16, above = r.top - 16, room = below >= 180 || below >= above ? below : above;
      menu.style.maxHeight = Math.max(120, Math.min(320, room)) + 'px';
      menu.classList.add('open');
      menu.style.top = (room === below ? r.bottom + 6 : r.top - 6 - menu.offsetHeight) + 'px';
      input.setAttribute('aria-expanded', 'true');
      menu.querySelector('.mi[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    };
    this.closeAiModels = () => { if (menu.classList.contains('open')) { menu.classList.remove('open'); input.setAttribute('aria-expanded', 'false'); } };
    const sync = this.syncAi = () => {
      const c = ai.get(), p = c.provider, P = ai.PROVIDERS[p];
      for (const b of document.querySelectorAll('#ai-provider [role="radio"]')) b.setAttribute('aria-checked', String(b.dataset.value === p));
      $('#ai-key').value = c.keys[p] || '';
      input.value = c.models[p] || '';
      input.placeholder = P.model || 'model name';
      $('#ai-base-row').hidden = p !== 'custom';
      $('#ai-base').value = c.baseUrl;
      const link = $('#ai-key-link');
      if (P.keyUrl) link.href = P.keyUrl; else link.removeAttribute('href');
      this.closeAiModels();
    };
    $('#ai-provider').addEventListener('click', (e) => { const b = e.target.closest('[data-value]'); if (b) { ai.set({ provider: b.dataset.value }); sync(); } });
    for (const id of ['#ai-key', '#ai-model', '#ai-base']) $(id).addEventListener('keydown', (e) => e.stopPropagation(), true);
    $('#ai-key').addEventListener('input', (e) => ai.setKey(ai.get().provider, e.target.value.trim()));
    input.addEventListener('input', (e) => { ai.setModel(ai.get().provider, e.target.value.trim()); if (modelList()) open(e.target.value.trim()); });
    input.addEventListener('focus', () => { if (modelList()) open(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && menu.classList.contains('open')) { e.preventDefault(); menu.querySelector('.mi')?.focus(); }
      else if (e.key === 'Escape' && menu.classList.contains('open')) { e.preventDefault(); this.closeAiModels(); }
    });
    menu.addEventListener('keydown', (e) => {
      const items = [...menu.querySelectorAll('.mi')], i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const j = i + (e.key === 'ArrowDown' ? 1 : -1); if (j < 0) input.focus(); else items[j]?.focus(); }
      else if (e.key === 'Escape') { e.stopPropagation(); this.closeAiModels(); input.focus(); }
    });
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-model]');
      if (!b) return;
      input.value = b.dataset.model; ai.setModel(ai.get().provider, b.dataset.model);
      this.closeAiModels();
    });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#ai-model-menu, #ai-model, #ai-list')) this.closeAiModels(); }, true);
    $('#ai-base').addEventListener('input', (e) => ai.set({ baseUrl: e.target.value.trim() }));
    $('#ai-list').addEventListener('click', async () => {
      if (menu.classList.contains('open')) return this.closeAiModels();
      if (modelList()) return open();
      const btn = $('#ai-list'), p = ai.get().provider;
      btn.disabled = true; btn.textContent = '…';
      try {
        models[p] = await ai.listModels();
        if (ai.get().provider === p) open();
        if (!models[p].length) this.toast('0 models available');
      } catch (e) { this.toast(`The provider said: ${e.message || e}`, null, null, 6000); }
      finally { btn.disabled = false; btn.textContent = 'Show available'; }
    });
    $('#ai-forget').addEventListener('click', () => { ai.forget(); sync(); this.toast('API keys removed'); });
    sync();
  }

  /* ================= keyboard (Whiteboard's keys, plus the scene's own) ================= */

  bindKeys() {
    document.addEventListener('contextrestored', () => this.repaintAll(), true);
    /* The menu shows its shortcuts only where there is a keyboard to press them (as Whiteboard): the device is worked with a mouse or a
       touchpad, or a key was pressed outside a text field (an on-screen keyboard only appears inside one, so that was a real one). */
    const sawKeyboard = () => document.documentElement.classList.add('has-kbd');
    if (matchMedia('(pointer: fine)').matches) sawKeyboard();
    window.addEventListener('keydown', (e) => {
      const t = e.target, field = t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type !== 'range') || t?.isContentEditable;
      if (!field || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab' || e.key?.startsWith('Arrow')) sawKeyboard();
    }, true);
    window.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), ed = this.editor;
      const typing = (e.target instanceof HTMLInputElement && e.target.type !== 'range') || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT';
      if (e.key === 'Escape') {
        if (typing) { e.target.blur(); return; }
        const top = this.topSheet();
        if (top) { this.closeSheet(top); return; }
        if (document.querySelector('.menu.open')) { this.closeMenus(); return; }
        if (ed.placing) ed.cancelPlacing();
        else if (ed.drag) ed.abandon();
        else if (ed.sel.size) { ed.sel.clear(); this.selectionChanged(); }
        else if (ed.tool !== 'select') this.setTool('select');
        return;
      }
      if (typing) return;
      const open = this.sheetOpen();
      if (mod) {
        if (k === 'a' && !open) { e.preventDefault(); this.selectAll(); return; }
        if (k === 'd' && this.editor.sel.size && !open) { e.preventDefault(); this.duplicate(); return; }
        if ((k === 'c' || k === 'x') && !e.shiftKey && this.editor.sel.size && !open && !String(window.getSelection())) { e.preventDefault(); this.copy(k === 'x'); return; }
        if (k === 'v' && !open) { clearTimeout(this.keyPasteT); this.keyPasteT = setTimeout(() => this.pasteAtMouse(), 80); return; }   // (the paste event, where there is one, decides: see 'paste')
        const act = e.shiftKey && 'milp'.includes(k) ? null : {
          z: e.shiftKey ? () => this.redo() : () => this.undo(), y: () => this.redo(), s: e.shiftKey ? () => this.saveAs() : () => this.saveDefault(), o: () => this.openFrom(),
          g: this.ACTIONS.gallery, b: this.ACTIONS.nova, e: this.ACTIONS.export, m: this.ACTIONS.stickers, i: this.ACTIONS.import, l: this.ACTIONS.share, p: this.ACTIONS.settings,
          0: this.ACTIONS['zoom-100'], 1: this.ACTIONS['zoom-fit'], '=': this.ACTIONS['zoom-in'], '+': this.ACTIONS['zoom-in'], '-': this.ACTIONS['zoom-out'],
        }[k];
        if (act) { e.preventDefault(); if (!open || k === 's') { this.closeMenus(); act(); } }
        return;
      }
      // Alt N (Whiteboard's new sheet) or Shift N: a new scene (by the key's place: on a Mac, Option N types a character).
      if (e.altKey && !e.shiftKey && e.code === 'KeyN' && !open) { e.preventDefault(); this.closeMenus(); this.openSheets('new'); return; }
      if (e.altKey || open) return;
      if (e.shiftKey && (k === 'n' || k === 'l')) { e.preventDefault(); this.closeMenus(); if (k === 'n') this.openSheets('new'); else this.ACTIONS['open-link'](); return; }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { ed.spaceDown = true; this.spaceUsed = false; ed.cv.classList.add('panning'); } return; }
      const small = 0.1;                                  // (a millimetre)
      switch (e.key) {
        case 'Delete': case 'Backspace':
          if (ed.sel.size) { e.preventDefault(); this.deleteSelection(); }
          return;
        case 'ArrowLeft': e.preventDefault(); this.nudge(e.shiftKey ? -1 : -small, 0); return;
        case 'ArrowRight': e.preventDefault(); this.nudge(e.shiftKey ? 1 : small, 0); return;
        case 'ArrowUp': e.preventDefault(); this.nudge(0, e.shiftKey ? -1 : -small); return;
        case 'ArrowDown': e.preventDefault(); this.nudge(0, e.shiftKey ? 1 : small); return;
        case '+': case '=': this.ACTIONS['zoom-in'](); return;
        case '-': case '_': this.ACTIONS['zoom-out'](); return;
        case '/': e.preventDefault(); this.toggleSearch(); return;
        case 'Enter': { if (ed.placing?.path?.length > 2) { e.preventDefault(); ed.finishOutline(ed.placing.path); return; } const { comps } = this.selectedItems(); if (comps.length === 1) { e.preventDefault(); this.editComponent(comps[0]); } return; }
        case '.': this.stepOnce(); return;
        case '0': this.resetSim(); return;
      }
      const place = (type) => this.startPlacing(type, true);
      switch (k) {
        case 'v': this.setTool('select'); break;
        case 'b': place('beaker'); break;
        case 'k': place('flask'); break;
        case 'u': place('burette'); break;
        case 'p': place('phmeter'); break;
        case 'w': place('wire'); break;
        case 'j': place('bottle'); break;
        case 'e': this.openBench(); break;
        case 'h': this.setTool(ed.tool === 'hand' ? 'select' : 'hand'); break;
        case 'l': this.setTool(ed.tool === 'laser' ? 'select' : 'laser'); break;
        case 't': e.preventDefault(); place('text'); break;
        case 's': e.preventDefault(); this.closeMenus(); WB.stickers.open(); break;
        case 'r': this.rotateSelection(e.shiftKey ? -1 : 1); break;
        case 'g': if (e.shiftKey) this.ungroupSelection(); else this.groupSelection(); break;
        case 'm': this.flipSelection(e.shiftKey); break;
        case 'f': if (!this.settings.zoomLock) ed.fit(true, 'content'); break;
        case 'i': this.togglePanel(); break;
        case 'o': this.toggleScope(); break;
        default: return;
      }
    });
    for (const kind of ['keydown', 'keyup']) window.addEventListener(kind, (e) => { const d = this.editor.drag; if (e.key === 'Shift' && d?.kind === 'turn' && d.to) { d.shift = kind === 'keydown'; this.editor.applyTurn(d); } });
    window.addEventListener('keyup', (e) => {
      if (e.code !== 'Space') return;
      const ed = this.editor;
      if (!ed.spaceDown) return;
      ed.spaceDown = false;
      ed.cv.classList.remove('panning');
      if (!this.spaceUsed && !this.sheetOpen()) this.runPressed();   // a tap of Space runs or pauses; held, it moves the board
    });
    window.addEventListener('blur', () => { this.editor.spaceDown = false; this.editor.cv.classList.remove('panning'); });
    // Pasting: parts copied here (or a whole scene file's text) come back as parts, whatever window they were
    // copied in; a picture goes onto the board; with anything else in it, the last parts copied in this browser.
    document.addEventListener('paste', (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (this.sheetOpen()) return;
      clearTimeout(this.keyPasteT);
      e.preventDefault();
      const clip = this.clipOf(e.clipboardData?.getData('text/plain'));
      if (clip) { this.pasteAtMouse(clip); return; }
      const files = [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type));
      if (files.length) { const m = this.editor.mouse; this.importFiles(files, m.inside ? this.editor.toWorld(m.sx, m.sy) : undefined); return; }
      this.pasteAtMouse();
    });
  }

  /* ================= files (as in Whiteboard: Save to gallery, Save as…, Open from…) ================= */

  bindDrop() {
    const zone = $('#drop-zone');
    let depth = 0;
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; depth++; zone.classList.add('on'); e.preventDefault(); });
    window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) zone.classList.remove('on'); });
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0; zone.classList.remove('on');
      const files = [...e.dataTransfer.files];
      const r = this.editor.cv.getBoundingClientRect();
      const at = this.editor.toWorld(e.clientX - r.left, e.clientY - r.top);
      const rest = [];
      for (const f of files) {
        if (/\.(json|scene)$/i.test(f.name) || f.type === 'application/json') { await this.openFile(f); continue; }
        const payload = (await IO.extractFile(f).catch(() => null)) || (await IO.payloadOf(f).catch(() => null));
        if (payload) { await this.openFile(f); continue; }
        rest.push(f);
      }
      if (rest.length) this.importFiles(rest, at);
    });
  }
  safeName() { return String(this.shownTitle()).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled'; }
  fileText() { return WB.serialize(this.serialize()); }

  /** Ctrl S: back into the device file it came from, or into the gallery, whichever was used last. */
  saveDefault() { return this.fileHandle && this.saveTarget === 'file' ? this.saveFile() : WB.gallery.save(); }
  async writeFileHandle(h) {
    const text = this.fileText();
    if (h.queryPermission && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') {
      throw Object.assign(new Error('the browser did not allow changing the file'), { name: 'NotAllowedError' });
    }
    const w = await h.createWritable({ keepExistingData: false });
    await w.write(new Blob([text], { type: 'application/json' }));
    await w.close();
    const back = await (await h.getFile()).text();
    if (back !== text) throw new Error('the file on disk still holds different content');
  }
  fileSaved(h) {
    this.fileHandle = h; this.saveTarget = 'file'; this.markSaved();
    this.toast(`Saved “${h.name}”`);
  }
  async saveFile() {
    if (!this.fileHandle) return this.saveAs();
    try { await this.writeFileHandle(this.fileHandle); this.fileSaved(this.fileHandle); }
    catch (e) {
      if (e.name === 'AbortError' || e.name === 'NotAllowedError') return this.toast(`Couldn’t save into “${this.fileHandle.name}”`, 'Save as…', () => this.saveAs(), 9000);
      this.report('Could not save the file', e);
    }
  }

  /** "Save as…": the browser's save dialog, a .chemlb file (readable JSON). */
  async saveAs() {
    const name = this.safeName() + WB.EXT;
    if (!window.showSaveFilePicker || location.protocol === 'file:') {       // no save dialog here
      IO.download(new Blob([this.fileText()], { type: 'application/json' }), name);
      return this.toast('Saved to Downloads');
    }
    let h;
    try {
      const opts = { id: 'chemistrylab-file', suggestedName: this.fileHandle ? this.fileHandle.name : name, types: SCENE_TYPES };
      if (this.fileHandle) opts.startIn = this.fileHandle;
      h = await window.showSaveFilePicker(opts);
    } catch (e) {
      if (e.name !== 'AbortError') this.report('Could not save the file', e);
      return;
    }
    if (!this.title) { this.title = h.name.replace(/\.chemlb$/i, '') || ''; this.showTitle(); this.autosave(); }
    try { await this.writeFileHandle(h); this.fileSaved(h); }
    catch (e) { this.report('Could not save the file', e); }
  }

  /** "Open from…": the browser's open dialog (so Ctrl S can save back into the file), or the plain file chooser. */
  async openFrom() {
    if (!window.showOpenFilePicker || location.protocol === 'file:') return $('#file-input').click();
    let h;
    try { [h] = await window.showOpenFilePicker({ id: 'chemistrylab-file', types: OPEN_TYPES, excludeAcceptAllOption: false }); }
    catch (e) { if (e.name !== 'AbortError') $('#file-input').click(); return; }
    this.openFile(await h.getFile(), /\.(chemlb|json)$/i.test(h.name) ? h : null);
  }

  /** Save a finished export: the save dialog where there is one, else Downloads. */
  async saveBlob(blob, name, description, ext) {
    if (window.showSaveFilePicker && location.protocol !== 'file:' && !IOS && !/Android/.test(navigator.userAgent)) {
      let h;
      try { h = await window.showSaveFilePicker({ id: 'chemistrylab-export', suggestedName: name, types: [{ description, accept: { [blob.type || 'application/octet-stream']: ['.' + ext] } }] }); }
      catch (e) { if (e.name === 'AbortError') return false; h = null; }
      if (h) { const w = await h.createWritable(); await w.write(blob); await w.close(); return true; }
    }
    IO.download(blob, name);
    return true;
  }
  async openFile(file, handle = null) {
    try {
      let data = null;
      if (/\.(chemlb|json)$/i.test(file.name) || file.type === 'application/json') {
        const text = await file.text();
        const raw = safeJSON(text);
        if (raw && /GALLERY|STICKERS/.test(raw.format || '')) { this.toast('That’s a gallery backup: use Restore… in the gallery'); return; }
        data = WB.parse(text);
      } else {
        const inside = await IO.extractFile(file).catch(() => null);     // an export: the scene file it carries
        const payload = inside ? null : await IO.payloadOf(file);
        if (inside) data = WB.parse(inside);
        else if (payload) data = await Share.decode(payload);
        else {
          if (await this.confirm(`“${file.name}” has no scene inside. Put it on the board as a picture?`, 'Import')) this.importFiles([file]);
          return;
        }
      }
      Live.stop();
      const title = data.title && data.title !== 'Untitled' ? data.title : file.name.replace(/\.[^.]+$/, '');
      this.setScene(data, { history: 'step', doc: { title, ref: null, fileHandle: handle, saveTarget: handle ? 'file' : 'gallery' } });
      this.markSaved();
      this.toast(`Opened “${this.shownTitle()}”`, 'Undo', () => this.undo(), 6000);
    } catch (e) { console.warn(e); this.toast(e.message === 'eNewer' ? WB.t('eNewer') : 'That file isn’t a scene this app can read'); }
  }

  /* ================= persistence ================= */

  saveSettings() { try { localStorage.setItem(LS_SETTINGS, JSON.stringify(this.settings)); } catch { /* ignore */ } }
  autosave() {
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => {
      Store.kv.set('autosave', { file: this.serialize(), refPath: WB.gallery.refPath ? WB.gallery.refPath() : null, unsaved: this.unsaved });
    }, 400);
  }
  async load() {
    const p = Share.parseHash(location.hash);
    if (p.c || p.r) {
      history.replaceState(null, '', location.pathname + location.search);
      await this.openLinkParts(p);
      this.history = []; this.hIndex = -1; this.updateUndo();
      return;
    }
    let data = null, refPath = null;
    const saved = await Store.kv.get('autosave');
    if (saved && saved.file && Array.isArray(saved.file.components)) { data = saved.file; refPath = saved.refPath || null; this.unsaved = !!saved.unsaved; }
    if (!data) data = this.exampleData(EXAMPLES[0]);
    this.setScene(data, { fit: false });
    if (refPath && WB.gallery.restoreRef) await WB.gallery.restoreRef(refPath);
    this.showTitle();
    if (!saved) this.setRunning(true);                     // (the first time: something that moves)
    requestAnimationFrame(() => this.editor.fit(false));
  }
  initModules() {
    Live.init({
      scene: () => this.scene,
      plain: (k, o) => this.plain(k, o),
      meta: () => ({ settings: this.scene.settings, board: this.serialize({ images: false, scope: false }).board, title: this.title }),
      imageSrc: (k) => this.images.get(k)?.src || null,
      addImage: (k, src) => this.addImage(src, k),
      accept: (k, r) => this.accept(k, r),
      applyRemote: (changes) => this.applyRemote(changes),
      applyMeta: (m) => this.applyMeta(m),
      status: (st) => this.liveStatus(st),
      nickname: () => this.settings.nick || '',
      turn: () => ({ url: this.settings.turnUrl, user: this.settings.turnUser, pass: this.settings.turnPass }),
      redraw: () => { this.editor.dirty = true; },
      pointer: (id, p) => this.editor.remotePointer(id, p),
      peopleChanged: () => { this.refreshLive(); if ($('#people-menu').classList.contains('open')) this.renderPeople(); },
      /* Someone else took hold of these: they can't stay selected here. */
      unselect: (ids) => {
        let n = 0;
        for (const id of ids) if (this.editor.sel.delete(id)) n++;
        if (n) { this.selectionChanged(); this.refreshInspector(); }
      },
      /* Someone else got hold of what I was working on at the same moment: they keep it. */
      yieldHold: () => { this.editor.yieldHold(); this.toast('Someone else is working on that'); },
      joined: () => { this.editor.fit(true); this.toast('Joined: you’re editing together'); },
    });
    const toast = (t, a, f, ms) => this.toast(t, a, f, ms);
    const report = (what, step, e) => this.report(what, e, step);
    // The gallery and the sticker gallery (js/gallery.js, Whiteboard's).
    WB.gallery.init({
      serialize: () => this.fileText(),
      title: () => this.shownTitle(),
      load: (text, gref) => this.loadGalleryText(text, gref),
      retitle: (label) => { this.title = label; this.showTitle(); this.autosave(); Live.changed(); },
      commit: () => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); },
      placeSticker: (text, opt) => this.placeSticker(text, opt),
      saved: () => { this.saveTarget = 'gallery'; this.markSaved(); },
      filesCopy: () => false,
      canvasColor: () => this.canvasColor(),
      preview: (d) => this.previewOf(d),
      emptyFile: () => WB.serialize({ title: 'Untitled', components: [], board: { kind: 'infinite' } }),
      toast, report, openSheet: (s) => this.openSheet(s), closeSheets: () => this.closeSheets(),
    });
    // Cloud sync (js/sync.js, Whiteboard's): a scene arriving from another device, for the one on screen.
    WB.sync.init({
      toast, report,
      reloadBoard: (text, gref) => {
        if (this.unsaved || Live.on()) return false;
        let d;
        try { d = WB.parse(text); } catch { return false; }
        this.setScene(d, { fit: false, history: 'step', doc: { title: d.title === 'Untitled' ? '' : d.title, ref: gref, fileHandle: null, saveTarget: 'gallery' } });
        this.markSaved();
        this.toast(WB.t('syncBoardUpdated'));
        return true;
      },
      loadBoard: (text, gref) => this.loadGalleryText(text, gref),
      unsaved: () => this.unsaved,
      offGallery: () => !!this.fileHandle && this.saveTarget === 'file',
      beforeSync: () => this.quietSave(),
    });
  }

  /** A scene opened from the gallery. */
  loadGalleryText(text, gref) {
    let d;
    try { d = WB.parse(text); } catch (e) { this.toast(e.message === 'eNewer' ? WB.t('eNewer') : e.message); return; }
    Live.stop();
    this.setScene(d, { history: 'step', doc: { title: d.title === 'Untitled' ? '' : d.title, ref: gref || null, fileHandle: null, saveTarget: 'gallery' } });
    this.markSaved();
    this.toast(`Opened “${this.shownTitle()}”`, 'Undo', () => this.undo(), 6000);
  }

  /** Changes from others in a live session. */
  applyRemote(changes) {
    const c = this.scene;
    for (const ch of changes) {
      if (ch.dead) { this.removeObject(ch.id); this.editor.sel.delete(ch.id); this.snap.delete(ch.id); continue; }
      const list = ch.k === 'c' ? c.components : c.pictures;
      const i = list.findIndex((o) => o.id === ch.id);
      if (i >= 0) list[i] = ch.o; else list.push(ch.o);
      if (ch.k === 'c' && !ch.o.name) ch.o.name = this.nextName(ch.o.type);
      this.snap.set(ch.id, JSON.stringify({ k: ch.k, o: this.plain(ch.k, ch.o) }));
    }
    // something being dragged here that someone else changed: let go of it
    const d = this.editor.drag;
    if (d?.pts && changes.some((ch) => d.pts.some((q) => q.o.c.id === ch.id))) this.editor.abandon();
    this.recompile();
    this.refreshInspector();
    this.updateSelBar();
    this.autosave();
  }
  applyMeta(m) {
    const c = this.scene;
    if (m.settings && typeof m.settings === 'object') c.settings = sceneSettings(m.settings);
    if (m.board) c.board = normalizeBoard(m.board);
    if (typeof m.title === 'string' && document.activeElement !== $('#doc-title')) { this.title = m.title === 'Untitled' ? '' : m.title.slice(0, 80); this.showTitle(); }
    this.snap.set('_meta', JSON.stringify({ settings: c.settings, board: c.board }));
    this.updateSpeedTitle();
    this.recompile();
    this.refreshInspector();
    this.autosave();
  }
  /** My laser pointer on a live scene (in grid steps; null: put away). */
  livePointer(at) { if (Live.on()) Live.pointer(at && { x: at[0], y: at[1], sheet: '' }); }

  /* ================= feedback ================= */

  hideToast() { clearTimeout(this.toastT); $('#toast').classList.remove('on'); }
  toast(msg, action, fn, ms = 2800) {
    const t = $('#toast');
    this.placeToast = false;
    $('#toast-text').textContent = msg;
    t.classList.toggle('long', msg.length > 60);
    const a = $('#toast-action');
    a.hidden = !action;
    if (action) { a.textContent = action; a.onclick = (e) => { e.stopPropagation(); t.classList.remove('on'); fn(); }; }
    clearTimeout(this.toastGone); this.toastSwipe = null; t.style.transition = t.style.transform = t.style.opacity = '';
    t.classList.add('on');
    this.toastAway(ms);
  }
  /** The message goes away by itself, this much later. */
  toastAway(ms) { clearTimeout(this.toastT); this.toastT = setTimeout(() => $('#toast').classList.remove('on'), ms); }
  /* A message can be put away early, as in Whiteboard: tap it, or swipe it down (it follows the finger). Its button still works. */
  initToast() {
    const el = $('#toast');
    const away = (dy) => {
      clearTimeout(this.toastT);
      el.style.transition = 'transform 180ms ease-in, opacity 160ms ease';
      el.style.transform = `translate(-50%, ${Math.round(dy + 48)}px)`; el.style.opacity = '0';
      this.toastGone = setTimeout(() => { el.style.transition = 'none'; el.classList.remove('on'); el.style.transform = el.style.opacity = ''; void el.offsetWidth; el.style.transition = ''; }, 200);
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#toast-action') || !el.classList.contains('on') || (e.pointerType === 'mouse' && e.button !== 0)) return;
      this.toastSwipe = { id: e.pointerId, y0: e.clientY, x0: e.clientX, t0: performance.now(), dy: 0, moved: false };
      clearTimeout(this.toastT);                                       // (held: it waits)
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.toastSwipe;
      if (!d || e.pointerId !== d.id) return;
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      d.moved = true;
      const raw = e.clientY - d.y0;
      d.dy = raw > 0 ? raw : raw / 4;                                  // up only a little, with resistance
      el.style.transition = 'none';
      el.style.transform = `translate(-50%, ${d.dy}px)`;
      el.style.opacity = String(Math.max(0.2, 1 - Math.max(0, d.dy) / 120));
    });
    const end = (e) => {
      const d = this.toastSwipe;
      if (!d || e.pointerId !== d.id) return;
      this.toastSwipe = null;
      const sel = getSelection && String(getSelection()), fast = d.dy / Math.max(1, performance.now() - d.t0) > 0.35;
      if (e.type === 'pointerup' && (!d.moved ? !sel : d.dy > 36 || (fast && d.dy > 12))) return away(Math.max(0, d.dy));
      el.style.transition = ''; el.style.transform = el.style.opacity = '';  // back in place, and it goes away by itself as usual
      if (el.classList.contains('on')) this.toastAway(2500);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /** Something went wrong: say what, and at which step, in the browser's own words. */
  report(what, e, step) {
    console.error(what, step || '', e);
    this.toast(`${what}${step ? ` (${step})` : ''}: ${e && e.message ? e.message : e}`, null, null, 8000);
  }

  /* What is wrong, in the banner at the top: why it stopped, and what is not joined as it should be; the first one, and
     with more, a list of them all under it. Each one clicked goes to where it is. */
  renderErrors() {
    const err = this.world?.error, all = [...(err ? [{ msg: err, places: [] }] : []), ...(this.net?.errors || [])];
    const b = $('#banner'), menu = $('#err-menu');
    this.errorList = all;
    if (!all.length) { const was = !b.hidden; b.hidden = true; menu.classList.remove('open'); if (was) this.fitSelBar(); return; }
    b.textContent = '';
    const first = document.createElement('button');
    first.className = 'err-msg'; first.textContent = all[0].msg;
    if (all[0].places?.length) first.title = 'Show where it is';
    first.onclick = () => { this.closeMenus(); this.goToError(all[0]); };
    b.appendChild(first);
    if (all.length > 1) {
      const more = document.createElement('button');
      more.className = 'err-more'; more.setAttribute('aria-haspopup', 'menu');
      more.setAttribute('aria-expanded', String(menu.classList.contains('open')));
      more.innerHTML = `<span>${escapeHtml(`${all.length} problems`)}</span>${ICONS.chevDown}`;
      more.onclick = (e) => { e.stopPropagation(); this.toggleErrorList(); };
      b.appendChild(more);
    }
    if (err) {
      const r = document.createElement('button');
      r.id = 'banner-reset'; r.textContent = 'Back to the start';
      r.onclick = () => this.resetSim();
      b.appendChild(r);
    }
    b.hidden = false;
    this.fitSelBar();
    if (menu.classList.contains('open')) this.fillErrorList();
  }
  fillErrorList() {
    const m = $('#err-menu');
    m.textContent = '';
    for (const e of this.errorList || []) {
      const it = document.createElement('button');
      it.className = 'mi err-mi'; it.setAttribute('role', 'menuitem');
      const t = document.createElement('span'); t.textContent = e.msg; it.appendChild(t);
      it.disabled = !e.places?.length;
      it.onclick = () => { this.closeMenus(); this.goToError(e); };
      m.appendChild(it);
    }
    const r = $('#banner').getBoundingClientRect();
    m.style.top = Math.round(r.bottom + 8) + 'px';
    m.style.left = Math.round(clamp(r.left + r.width / 2 - m.offsetWidth / 2, 8, innerWidth - m.offsetWidth - 8)) + 'px';
  }
  toggleErrorList() {
    const m = $('#err-menu'), open = m.classList.contains('open');
    this.closeMenus();
    if (open) return;
    m.classList.add('open');
    this.fillErrorList();
    document.querySelector('#banner .err-more')?.setAttribute('aria-expanded', 'true');
  }

  /** Show where an error is. */
  goToError(e) {
    const pl = e.places?.[0];
    if (!pl) return;
    const comp = this.scene.components.find((c) => c.id === pl.id);
    if (comp) { this.editor.sel = this.withGroups(new Set([comp.id])); this.selectionChanged(); }
    const bx = comp ? this.editor.boxNow(comp) : [pl.x, pl.y, pl.x, pl.y], mx = (bx[0] + bx[2]) / 2, my = (bx[1] + bx[3]) / 2;
    const ins = this.insets(), ed = this.editor, s = clamp(Math.max(ed.scale, 28), 2, 60);
    const cx = ins.left + (ed.W - ins.left - ins.right) / 2, cy = ins.top + (ed.H - ins.top - ins.bottom) / 2;
    ed.animateTo(s, cx - mx * s, cy - my * s);
    ed.errPulse = { x: mx, y: my, t: performance.now() };
    ed.dirty = true;
  }
}

function safeJSON(s) { try { return s ? JSON.parse(s) : null; } catch { return null; } }
function isDarkColor(c) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.fillStyle = c;
  const v = ctx.fillStyle;
  if (v[0] !== '#') return false;
  const n = parseInt(v.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 128;
}

Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(NovaMixin));
window.app = new App();
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});        // offline support (not while developing locally)
}
void reducedMotion;
