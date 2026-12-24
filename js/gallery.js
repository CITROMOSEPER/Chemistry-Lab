/* Gallery (ported from Whiteboard, kept the same so both apps work alike): the app's own file
   explorer, confined to one folder named "Chemistry Lab gallery". Scenes are .chemlb files (readable JSON).

   Where that folder lives:
   - On computers whose browser can work with real folders (Chrome, Edge), the user picks a
     place once (the picker opens in Documents) and "Whiteboard gallery" is created there.
     The choice is remembered. A web page cannot write to Documents without being shown it.
   - Everywhere else (phones, tablets, Firefox, Safari) the gallery lives in the browser's
     own private storage for this app. It works the same but is not visible to other apps.

   Names: what the gallery shows is a board's title or a folder's label, so two entries may
   show the same name. On disk each gets a readable, valid, unique file name derived from it
   ("Lesson 3.whtbd", "Lesson 3 (2).whtbd"). Folder labels that differ from the folder's
   real name are kept in a small ".gallery.json" file beside them. */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const $ = (s, r = document) => r.querySelector(s);
  const tr = (k, v) => WB.t(k, v);
  const INDEX = '.gallery.json';

  /* ---- Three collections ----------------------------------------------
     The same window and code serve three collections: the gallery of boards, the sticker
     gallery, and Chemistry Lab's parts (the parts browser: custom part files, js/parts.js). Each has its own folder, its own remembered place and its own file type. Only one
     is shown at a time; setMode() puts the other one's state aside and brings this one's back. */
  const MODES = {
    boards: { dir: 'Chemistry Lab gallery', ext: '.chemlb', kv: 'gallery', title: 'mGallery', setup: 'gSetup',
      backupExt: '.chemlbgallery', backupFormat: 'CHEMLB-GALLERY', backupName: 'Chemistry Lab gallery backup' },
    stickers: { dir: 'Chemistry Lab stickers', ext: '.chemlbsticker', kv: 'stickers', title: 'mStickers', setup: 'sSetup',
      backupExt: '.chemlbstickers', backupFormat: 'CHEMLB-STICKERS', backupName: 'Chemistry Lab stickers backup' },
    parts: { dir: 'Chemistry Lab parts', ext: '.chemlbpart', kv: 'parts', title: 'mParts', setup: 'pSetup',
      backupExt: '.chemlbparts', backupFormat: 'CHEMLB-PARTS', backupName: 'Chemistry Lab parts backup' },
  };
  /* A part file is Markdown, not a board: its name and its copies are read and written as text. */
  const isParts = () => mode === 'parts';
  const docTitle = (text) => (isParts() ? partTitle(text) : WB.parse(text).title);
  const withTitle = (text, label, copy) => {
    if (isParts()) return retitlePart(text, label, copy);
    const d = WB.parse(text); d.title = label; return WB.serialize(d, d.view);
  };
  let mode = 'boards', cfg = MODES.boards, DIR_NAME = cfg.dir, EXT = cfg.ext;
  const kvKey = (name) => cfg.kv + name;     // 'galleryDir', 'stickersDir', ...
  const parked = {};                         // the collection not shown: its root, kind, path and parent name
  function setMode(m) {
    if (m === mode) return;
    parked[mode] = { root, kind, path, parentName };
    mode = m; cfg = MODES[m]; DIR_NAME = cfg.dir; EXT = cfg.ext;
    ({ root, kind, path, parentName } = parked[m] || { root: null, kind: null, path: [], parentName: '' });
    moving = null; saving = false; pendingSave = false; renameNext = null;
  }
  let sticker = null;   // the sticker waiting to be saved: { text, label }

  let host = null;        // set by the app: how to read and replace the open board
  let root = null;        // the gallery folder
  let parentName = '';    // the folder that holds it, when known (a folder can only be seen downwards)
  let kind = null;        // 'folder' (a real folder) | 'browser' (private browser storage)
  let path = [];          // folders entered below the root: [{ handle, label }]
  let moving = null;      // { item, from } while choosing a destination
  let saving = false;     // choosing the folder for a board that is not in the gallery yet
  let renameNext = null;  // name of a just-created entry whose label should open for typing
  let pendingSave = false, token = 0;

  /* ---- Small key-value store (remembers the chosen folder) ------------ */
  const dbp = new Promise((res) => {
    try {
      const r = indexedDB.open('chemistrylab-gallery', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
  async function kvGet(k) {
    const d = await dbp;
    if (!d) return null;
    return new Promise((res) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
  }
  async function kvSet(k, v) {
    const d = await dbp;
    if (!d) return;
    // Remembering is best effort: if the browser will not store it, the gallery still works for this visit.
    return new Promise((res) => {
      try { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = t.onerror = t.onabort = () => res(); }
      catch (e) { res(); }
    });
  }

  /* ---- A folder tree kept in the browser's database -------------------
     Used where the browser offers no file storage at all, which is the case for a page opened
     straight from a local file. It imitates the parts of the folder interface the gallery uses,
     so everything else works unchanged. The whole tree is one record, rewritten on each change.
     Each collection has one tree object, shared by everyone using it (the window and cloud sync),
     and each folder handle carries the store it belongs to, so a write always lands in its own tree. */
  const missing = (name) => Object.assign(new Error('"' + name + '" was not found'), { name: 'NotFoundError' });
  class VFile {
    constructor(node, name, store) { this.node = node; this.name = name; this.kind = 'file'; this.store = store; }
    async getFile() { return new File([this.node.files.get(this.name) || ''], this.name); }
    async createWritable() {
      let data = '';
      return {
        write: async (d) => { data = typeof d === 'string' ? d : await d.text(); },
        close: async () => { this.node.files.set(this.name, data); await this.store.flush(); },
      };
    }
  }
  class VDir {
    constructor(node, name, store) { this.node = node; this.name = name; this.kind = 'directory'; this.store = store; }
    async *entries() {
      for (const [n, d] of [...this.node.dirs]) yield [n, new VDir(d, n, this.store)];
      for (const n of [...this.node.files.keys()]) yield [n, new VFile(this.node, n, this.store)];
    }
    async *keys() { for (const n of [...this.node.dirs.keys()]) yield n; for (const n of [...this.node.files.keys()]) yield n; }
    async *values() { for await (const [, h] of this.entries()) yield h; }
    async getFileHandle(name, o) {
      if (!this.node.files.has(name)) { if (!(o && o.create)) throw missing(name); this.node.files.set(name, ''); await this.store.flush(); }
      return new VFile(this.node, name, this.store);
    }
    async getDirectoryHandle(name, o) {
      if (!this.node.dirs.has(name)) { if (!(o && o.create)) throw missing(name); this.node.dirs.set(name, { dirs: new Map(), files: new Map() }); await this.store.flush(); }
      return new VDir(this.node.dirs.get(name), name, this.store);
    }
    async removeEntry(name) {
      if (!this.node.files.delete(name) && !this.node.dirs.delete(name)) throw missing(name);
      await this.store.flush();
    }
    async isSameEntry(o) { return !!o && o.node === this.node; }
    async resolve(o) {                       // the path from here down to `o`, or null when it is not inside
      const find = (n, p) => {
        if (n === o.node) return p;
        for (const [k, d] of n.dirs) { const r = find(d, p.concat(k)); if (r) return r; }
        return null;
      };
      return find(this.node, []);
    }
  }
  const vroots = {};          // collection → its root VDir (one tree each, loaded once)
  function virtualRoot(c) {
    c = c || cfg;
    return vroots[c.kv] || (vroots[c.kv] = (async () => {
      const key = c.kv + 'Tree', saved = await kvGet(key);
      const tree = saved && saved.dirs instanceof Map ? saved : { dirs: new Map(), files: new Map() };
      return new VDir(tree, c.dir, { flush: () => kvSet(key, tree) });
    })());
  }

  /* ---- Built-in stickers ------------------------------------------------
     A folder that is part of the app (js/builtins.js), shown first in the sticker gallery. It reads
     like any folder but can't be changed: no new folders, saving, renaming, moving, copying or
     deleting, and nothing can be dropped into it. It needs no sticker folder to be chosen first.
     Its stickers are made when listed, in the ink colour of the current canvas. */
  class BFile {
    constructor(it, cat) { this.it = it; this.cat = cat; this.label = it.label; this.name = it.key + EXT; this.kind = 'file'; this.builtin = true; }
    async getFile() { return new File([this.it.make()], this.name); }
  }
  class BDir {
    constructor(name, kids) { this.name = name; this.kids = kids; this.kind = 'directory'; this.builtin = true; }
    async *entries() { for (const k of this.kids()) yield [k.name, k]; }
    async *keys() { for (const k of this.kids()) yield k.name; }
    async *values() { for (const k of this.kids()) yield k; }
    async getFileHandle(name) { const k = this.kids().find((h) => h.kind === 'file' && h.name === name); if (!k) throw missing(name); return k; }
    async getDirectoryHandle(name) { throw Object.assign(new Error('the built-in stickers cannot be changed'), { name: 'NotAllowedError' }); }
    async removeEntry() { throw Object.assign(new Error('the built-in stickers cannot be changed'), { name: 'NotAllowedError' }); }
    async isSameEntry(o) { return o === this; }
    async resolve() { return null; }
  }
  // One folder, its stickers listed under their categories' headings (like the sizes of a new sheet).
  const BUILTIN = new BDir('builtin', () => WB.builtins.tree(WB.builtins.inkFor(host.canvasColor())).flatMap((c) => c.items.map((it) => new BFile(it, tr(c.key)))));
  // The built-in parts: every part of the app, under its category (placed as it is, or copied to edit).
  const BUILTIN_PARTS = new BDir('builtinparts', () => CATEGORIES.flatMap((cat) => Object.values(TYPES)
    .filter((d) => d.cat === cat && !d.custom && !d.hidden && !d.hasSheet)
    .map((d) => new BFile({ key: d.type, label: d.name, make: () => partFromBuiltin(d.type), type: d.type }, cat))));
  const builtinRoot = () => (mode === 'parts' ? BUILTIN_PARTS : BUILTIN);
  const hasBuiltin = () => mode !== 'boards';
  const isBuiltin = (h) => !!(h && h.builtin);
  const inBuiltin = () => hasBuiltin() && path.length > 0 && isBuiltin(path[0].handle);
  const BUILTIN_ICON = '<svg viewBox="0 0 64 52" aria-hidden="true"><path d="M4 10a6 6 0 0 1 6-6h13.5a6 6 0 0 1 4.6 2.2L31 10h23a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="currentColor"/><path d="M4 18h56v24a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#fff" fill-opacity="0.22"/><path d="M32 19.5l2.9 7.1 7.6.4-5.9 4.8 2 7.4L32 35l-6.6 4.2 2-7.4-5.9-4.8 7.6-.4z" fill="#fff"/></svg>';
  const BUILTIN_COLOR = '#af52de';

  /* ---- Where the gallery lives ---------------------------------------- */
  /* A page opened straight from a local file may show the folder dialog, but the browser then
     refuses to let it change anything that already exists, so real folders are only offered
     when the app runs from a web address or as an installed app. */
  const fromLocalFile = location.protocol === 'file:';
  const canPickFolder = () => typeof window.showDirectoryPicker === 'function' && !fromLocalFile;
  const canUseBrowser = () => typeof indexedDB !== 'undefined';
  /* Folders can be dragged in from the file manager (Chrome and Edge on computers). */
  const canDrop = () => canPickFolder() && typeof DataTransferItem !== 'undefined' && 'getAsFileSystemHandle' in DataTransferItem.prototype;

  /* Can files in the browser's private storage be written from this page? Safari on iPhone and
     iPad offers that storage but, outside background workers, cannot write into its files. */
  const canWriteFiles = () => typeof FileSystemFileHandle !== 'undefined' && 'createWritable' in FileSystemFileHandle.prototype;
  async function browserRoot(c) {
    // Ask the browser to keep this site's storage instead of clearing it by itself when space runs
    // low. (Clearing browsing data by hand still removes it: only a real folder survives that.)
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    let files = null;
    try { files = await (await navigator.storage.getDirectory()).getDirectoryHandle(c.dir, { create: true }); } catch (e) {}
    if (files && canWriteFiles()) return files;
    // No usable file storage (a page opened from a local file, or Safari): keep the gallery in the database.
    const dir = await virtualRoot(c);
    // Folders made there before this check existed are carried over once, so nothing seems to vanish.
    if (files && !dir.node.dirs.size && !dir.node.files.size) { try { await copyTree(files, dir); } catch (e) {} }
    return dir;
  }
  async function useBrowser() {
    root = await browserRoot(cfg); kind = 'browser'; path = [];
    await kvSet(kvKey('Dir'), { kind: 'browser' });
    return true;
  }
  /* A folder can only look downwards, so a gallery folder chosen directly cannot tell which folder
     holds it. Every parent folder chosen before is remembered, and asked whether the gallery is
     directly inside it; that names the parent whenever it is one the app has seen. */
  async function rememberParent(dir) {
    const known = (await kvGet('galleryParents')) || [];
    for (const p of known) { try { if (await p.isSameEntry(dir)) return; } catch (e) {} }
    await kvSet('galleryParents', [dir, ...known].slice(0, 12));
  }
  async function findParent(dir) {
    for (const p of (await kvGet('galleryParents')) || []) {
      try { const steps = await p.resolve(dir); if (steps && steps.length === 1) return p.name; } catch (e) {}
    }
    return '';
  }
  /* 'ready' | 'setup' (nothing chosen yet) | 'allow' (the folder needs permission again) | 'none' (no storage at all) */
  async function connect(ask) {
    if (root) return 'ready';
    const saved = await kvGet(kvKey('Dir'));
    try {
      if (saved && saved.kind === 'folder' && saved.handle) {
        let p = await saved.handle.queryPermission({ mode: 'readwrite' });
        if (p !== 'granted' && ask) p = await saved.handle.requestPermission({ mode: 'readwrite' });
        if (p !== 'granted') return 'allow';
        root = saved.handle; kind = 'folder'; parentName = saved.parent || (await findParent(root));
        if (mode === 'boards') adoptPending().catch(() => {});         // permission given again: the open board finds its file
        return 'ready';
      }
      if ((saved && saved.kind === 'browser') || !canPickFolder()) return canUseBrowser() && (await useBrowser()) ? 'ready' : 'none';
    } catch (e) { return canPickFolder() ? 'setup' : 'none'; }
    return 'setup';
  }

  /* The gallery folder of collection `m` for cloud sync: without asking anything or changing what the
     window shows. null when none is set up yet, or a chosen folder needs permission again. */
  async function rootFor(m) {
    if (m === mode && root) return root;
    if (parked[m] && parked[m].root) return parked[m].root;
    const c = MODES[m], saved = await kvGet(c.kv + 'Dir');
    if (saved && saved.kind === 'folder' && saved.handle) {
      try { return (await saved.handle.queryPermission({ mode: 'readwrite' })) === 'granted' ? saved.handle : null; } catch (e) { return null; }
    }
    if ((saved && saved.kind === 'browser') || (!canPickFolder() && canUseBrowser())) return browserRoot(c);
    return null;
  }
  /* Cloud sync changed files here: show them, unless a name is being typed. */
  function synced(m) {
    if (m !== mode || !$('#gallery').classList.contains('open') || document.querySelector('.g-name-edit')) return;
    show();
  }
  const touched = () => { if (WB.sync) WB.sync.touch(); };    // a change here: cloud sync follows

  /* ---- Names ----------------------------------------------------------- */
  /* A label as a valid file or folder name on every system. */
  function clean(label) {
    let s = String(label).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80).trim();
    if (!s) s = 'Untitled';
    if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s += '_';
    return s;
  }
  async function namesIn(dir) {
    const used = new Set();
    for await (const n of dir.keys()) used.add(n.toLowerCase());
    return used;
  }
  /* base + ext, or "base (2)" + ext, ... whichever is free in dir. `keep` is a name that may be reused. */
  async function freeName(dir, base, ext, keep) {
    const used = await namesIn(dir);
    if (keep) used.delete(keep.toLowerCase());
    let name = base + ext;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} (${i})${ext}`;
    return name;
  }
  const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();   // Windows and macOS treat these as one file
  const stem = (name) => name.slice(0, -EXT.length);

  /* ---- Files ----------------------------------------------------------- */
  async function writeFile(dir, name, data) {
    const h = await dir.getFileHandle(name, { create: true });
    const w = await h.createWritable();
    await w.write(data); await w.close();
    touched();
    return h;
  }
  async function copyTree(src, dst) {
    for await (const [n, h] of src.entries()) {
      if (h.kind === 'directory') await copyTree(h, await dst.getDirectoryHandle(n, { create: true }));
      else await writeFile(dst, n, await h.getFile());
    }
  }
  async function readIndex(dir) {
    try { return JSON.parse(await (await (await dir.getFileHandle(INDEX)).getFile()).text()) || {}; } catch (e) { return {}; }
  }
  /* What the index knows about a folder: its label (when it differs from the real name) and its colour. */
  const metaOf = (idx, name) => { const v = idx[name]; return typeof v === 'string' ? { label: v } : v || {}; };
  /* Record a folder's label and colour (meta null = forget it). `oldName` drops the entry of a renamed folder. */
  async function setMeta(dir, name, meta, oldName) {
    const idx = await readIndex(dir), m = {};
    if (oldName) delete idx[oldName];
    if (meta && meta.label && meta.label !== name) m.label = meta.label;
    if (meta && meta.color) m.color = meta.color;
    if (m.color) idx[name] = m; else if (m.label) idx[name] = m.label; else delete idx[name];
    if (Object.keys(idx).length) await writeFile(dir, INDEX, JSON.stringify(idx, null, 1));
    else { try { await dir.removeEntry(INDEX); touched(); } catch (e) {} }
  }
  /* Entries of a folder: [{ kind: 'dir' | 'file', name, handle, label, color }], folders first. */
  async function list(dir) {
    if (isBuiltin(dir)) {
      const out = [];
      for await (const [name, h] of dir.entries()) out.push({ kind: 'file', name, handle: h, label: h.label, cat: h.cat, builtin: true });
      return out;
    }
    const idx = await readIndex(dir), out = [];
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind === 'directory') { const m = metaOf(idx, name); out.push({ kind: 'dir', name, handle, label: m.label || name, color: m.color || '' }); }
      else if (name.toLowerCase().endsWith(EXT)) out.push({ kind: 'file', name, handle, label: stem(name) });
    }
    return out.sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label, undefined, { numeric: true }) : a.kind === 'dir' ? -1 : 1));
  }
  const here = () => (path.length ? path[path.length - 1].handle : root);

  /* ---- Which gallery file the open board is ---------------------------
     WB.gallery.ref = { dir, name }. A folder handle can't be kept in the autosave (the browser's
     own tree isn't one at all), so it is also kept as a path from the gallery folder,
     { dirs: [names], name }, which the autosave stores. After a reload that path is found again,
     so the board saves over its own file and stays synced. A chosen folder that needs permission
     again is found once it is given (opening the gallery, or the next save). */
  let openRef = null, refPath = null, pendingPath = null;
  function setRef(v) {
    openRef = v || null; refPath = null; pendingPath = null;
    if (openRef) {
      const r0 = openRef;
      rootFor('boards').then((r) => (r ? r.resolve(r0.dir) : null)).then((dirs) => {
        if (openRef === r0 && Array.isArray(dirs)) refPath = { dirs, name: r0.name };
      }, () => {});
    }
    if (WB.sync && WB.sync.renderCloud) WB.sync.renderCloud();
  }
  async function adoptPending() {
    const p = pendingPath;
    if (!p || openRef) return;
    const r = await rootFor('boards');
    if (!r || pendingPath !== p) return;
    try {
      let dir = r;
      for (const n of p.dirs) dir = await dir.getDirectoryHandle(n);
      await dir.getFileHandle(p.name);
      if (pendingPath !== p) return;
      setRef({ dir, name: p.name });
      refPath = p;
    } catch (e) { if (e && e.name === 'NotFoundError' && pendingPath === p) pendingPath = null; }   // gone from the gallery since: a new board now
  }
  function restoreRef(p) {
    if (!p || typeof p.name !== 'string' || !Array.isArray(p.dirs) || !p.dirs.every((n) => typeof n === 'string')) return;
    setRef(null); pendingPath = p;
    return adoptPending().catch(() => {});
  }

  /* ---- Operations ------------------------------------------------------ */
  async function isOpenBoard(dir, name) {
    const r = WB.gallery.ref;
    return !!r && sameName(r.name, name) && (await r.dir.isSameEntry(dir));
  }
  async function rename(dir, item, label) {
    label = label.trim();
    if (!label || label === item.label) return;
    if (item.kind === 'file') {
      const text = withTitle(await (await item.handle.getFile()).text(), label);
      let name = await freeName(dir, clean(label), EXT, item.name);
      if (sameName(name, item.name)) name = item.name;                 // only the letter case changed: keep the file
      await writeFile(dir, name, text);
      if (name !== item.name) await dir.removeEntry(item.name);
      if (await isOpenBoard(dir, item.name)) { WB.gallery.ref = { dir, name }; host.retitle(label); }
      return;
    }
    let name = await freeName(dir, clean(label), '', item.name);
    if (sameName(name, item.name)) name = item.name;
    if (name !== item.name) {                                          // folders cannot be renamed in place: copy, then remove
      await copyTree(item.handle, await dir.getDirectoryHandle(name, { create: true }));
      await dir.removeEntry(item.name, { recursive: true });
    }
    await setMeta(dir, name, { label, color: item.color }, item.name);
  }
  async function remove(dir, item) {
    await dir.removeEntry(item.name, { recursive: true });
    touched();
    if (item.kind === 'dir') await setMeta(dir, item.name, null);
    else if (await isOpenBoard(dir, item.name)) WB.gallery.ref = null;
  }
  async function duplicate(dir, item) {
    const label = tr('gCopy', { t: item.label });
    if (item.kind === 'file') {
      const text = withTitle(await (await item.handle.getFile()).text(), label, true);    // (a part's copy is a part of its own: a new id)
      await writeFile(dir, await freeName(dir, clean(label), EXT), text);
    } else {
      const name = await freeName(dir, clean(label), '');
      await copyTree(item.handle, await dir.getDirectoryHandle(name, { create: true }));
      await setMeta(dir, name, { label, color: item.color });
    }
  }
  async function move(item, from, to) {
    if (await from.isSameEntry(to)) return;
    if (item.kind === 'dir' && ((await item.handle.isSameEntry(to)) || (await item.handle.resolve(to)))) return;   // not into itself
    if (item.kind === 'file') {
      const name = await freeName(to, clean(stem(item.name)), EXT), wasOpen = await isOpenBoard(from, item.name);
      await writeFile(to, name, await item.handle.getFile());
      await from.removeEntry(item.name);
      if (wasOpen) WB.gallery.ref = { dir: to, name };
    } else {
      const name = await freeName(to, clean(item.label), '');
      await copyTree(item.handle, await to.getDirectoryHandle(name, { create: true }));
      await from.removeEntry(item.name, { recursive: true });
      await setMeta(from, item.name, null);
      await setMeta(to, name, { label: item.label, color: item.color });
    }
  }

  /* Save the open board into the gallery: over its own file if it came from here, otherwise as a new one. */
  async function save() {
    host.commit();
    const state = await connect(true);
    if (state !== 'ready') { pendingSave = true; return open(); }       // choose the folder first, then the save goes ahead
    pendingSave = false;
    await adoptPending();                                                // a board reopened after a reload: its own file
    const base = clean(host.title());
    let ref = WB.gallery.ref;
    try { if (ref) await ref.dir.getFileHandle(ref.name); } catch (e) { ref = null; }
    if (ref) {
      // Already in the gallery: save over its file. If the board was renamed since, it becomes
      // a new file next to the old one, which is left as it was.
      const unchanged = sameName(stem(ref.name).replace(/ \(\d+\)$/, ''), base);
      return writeBoard(ref.dir, unchanged ? ref.name : await freeName(ref.dir, base, EXT));
    }
    // Not in the gallery yet. With folders to choose from, ask where it goes; otherwise it goes straight in.
    let folders = false;
    try { for await (const h of root.values()) if (h.kind === 'directory') { folders = true; break; } } catch (e) { return fail(e, 'reading the gallery'); }
    if (!folders) return writeBoard(root, await freeName(root, base, EXT));
    saving = true; moving = null; path = [];
    host.openSheet('#gallery');
    show();
  }
  /* Before a cloud sync: the open board, if it came from the gallery, saved over its file without
     a word (as a renamed board becomes a new file next to it, like a save). False when it isn't there. */
  async function quietSave() {
    await adoptPending();
    const ref = WB.gallery.ref, ext = MODES.boards.ext;
    if (!ref) return false;
    try { await ref.dir.getFileHandle(ref.name); } catch (e) { return false; }
    const base = clean(host.title()), old = ref.name.slice(0, -ext.length).replace(/ \(\d+\)$/, '');
    const name = sameName(old, base) ? ref.name : await freeName(ref.dir, base, ext);
    const text = host.serialize(), h = await writeFile(ref.dir, name, text);
    if ((await h.getFile()).size === 0 && text.length) throw new Error('the file is empty after writing');
    WB.gallery.ref = { dir: ref.dir, name };
    if (host.saved) host.saved();
    return true;
  }
  async function writeBoard(dir, name) {
    try {
      const text = host.serialize(), h = await writeFile(dir, name, text);
      if ((await h.getFile()).size === 0 && text.length) throw new Error('the file is empty after writing');
      WB.gallery.ref = { dir, name };
      if (host.saved) host.saved();
      host.toast(tr('tSavedGallery'));
      if ($('#gallery').classList.contains('open')) show();
      if (mode === 'boards' && host.filesCopy && host.filesCopy()) shareCopy(name, text);
      else setTimeout(nudge, 2500);
    } catch (e) { host.report(tr('tSaveFail'), 'saving to the gallery', e); }
  }

  /* ---- A copy in Files (iPhone and iPad) ------------------------------------
     There a website can't write into a folder in Files, but it can hand a file to the share sheet,
     where "Save to Files" (or a Shortcut that saves into a fixed folder, see the README) takes it.
     So with this switched on, every save to the gallery also offers the board's file there. */
  function shareCopy(name, text) {
    const file = new File([text], name, { type: 'application/octet-stream' });
    if (!(navigator.canShare && navigator.canShare({ files: [file] }))) return;
    const go = () => navigator.share({ files: [file] }).catch((e) => {
      if (e.name === 'NotAllowedError') host.toast(tr('tCopyReady'), tr('gShare'), go, 15000);   // the tap went stale while saving
    });
    go();
  }

  /* ---- Changes since the last backup ------------------------------------------
     Each backup remembers a fingerprint of every board it held. Boards that are new or different
     since then are "changes": a changes-only backup holds just those (with all folders and their
     names and colours), and restores like any backup, so several of them can be restored in a row. */
  const fingerprint = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + t.length; };
  const isBoard = (e) => !e.dir && e.path.toLowerCase().endsWith(EXT);
  async function changes() {
    const last = await kvGet(kvKey('Backed'));                 // { at, prints: { path: fingerprint } }
    const entries = await collect(root, '', []);
    return { entries, last, changed: entries.filter((e) => isBoard(e) && (!last || last.prints[e.path] !== fingerprint(e.text))) };
  }
  async function rememberBackup(entries, partial) {
    const prev = partial ? await kvGet(kvKey('Backed')) : null, prints = prev ? { ...prev.prints } : {};
    for (const e of entries) if (isBoard(e)) prints[e.path] = fingerprint(e.text);
    await kvSet(kvKey('Backed'), { at: Date.now(), prints });
  }
  /* A gallery kept by the browser can vanish with the browser's data, so after a save it suggests a
     backup (at most once a day): when 3 or more boards are unsaved in any backup, or any has
     waited 3 days. A gallery in a real folder is already safe and is left alone. */
  async function nudge() {
    if (kind !== 'browser' || !root) return;
    try {
      if (Date.now() - ((await kvGet(kvKey('Nudged'))) || 0) < 20 * 3600e3) return;
      const { changed, last } = await changes();
      const days = last ? (Date.now() - last.at) / 864e5 : 0;
      if (!(changed.length >= 3 || (last && changed.length && days >= 3))) return;
      await kvSet(kvKey('Nudged'), Date.now());
      host.toast(tr('tBackupNudge', { n: changed.length }), tr('gBackupNow'), () => backup(!!last), 12000);
    } catch (e) {}
  }

  /* "Add boards…": board files picked from the device (several at once) go into the folder shown.
     A board already there with the same content is skipped. */
  async function addBoards(files) {
    const dir = here();
    let added = 0;
    try {
      for (const f of files) {
        let text, d;
        try { text = await f.text(); d = WB.parse(text); } catch (e) { continue; }
        let same = false;
        for await (const [n, h] of dir.entries()) {
          if (h.kind === 'file' && n.toLowerCase().endsWith(EXT) && (await (await h.getFile()).text()) === text) { same = true; break; }
        }
        if (same) continue;
        const base = clean(f.name.toLowerCase().endsWith(EXT) ? f.name.slice(0, -EXT.length) : d.title);
        await writeFile(dir, await freeName(dir, base, EXT), text);
        added++;
      }
    } catch (e) { fail(e, 'adding boards'); }
    host.toast(added ? tr('tAddedBoards', { n: added }) : tr('tAddedNone'), null, null, 6000);
    show();
  }

  /* ---- The window ------------------------------------------------------ */
  const FOLDER_ICON = '<svg viewBox="0 0 64 52" aria-hidden="true"><path d="M4 10a6 6 0 0 1 6-6h13.5a6 6 0 0 1 4.6 2.2L31 10h23a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="currentColor"/><path d="M4 18h56v24a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#fff" fill-opacity="0.28"/></svg>';
  const FOLDER_COLORS = ['', '#34c759', '#ff9500', '#ff3b30', '#af52de', '#ffcc00', '#ff2d55', '#8e8e93'];   // '' = the default blue
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  async function open() {
    host.commit();
    saving = false;
    host.openSheet('#gallery');
    await show(true);
  }

  /* ---- Stickers --------------------------------------------------------
     A sticker is a small board (a .wbsticker file, in the .whtbd format) holding the objects it
     was made from, moved to start at 0, 0. Saving one opens the sticker gallery to choose its
     folder; afterwards its name is open for typing. Choosing one puts it on the board. */
  async function saveSticker(text, label) {
    host.commit();
    setMode('stickers');
    sticker = { text, label };
    const state = await connect(true);
    if (state !== 'ready') { pendingSave = true; host.openSheet('#gallery'); return show(); }   // choose where stickers live first
    saving = true; moving = null; path = [];
    host.openSheet('#gallery');
    show();
  }
  async function writeSticker(dir) {
    const st = sticker;
    sticker = null; saving = false;
    try {
      const name = await freeName(dir, clean(st.label), EXT);
      await writeFile(dir, name, st.text);
      renameNext = name;                        // ready to be named
      host.toast(tr('tStickerSaved'));
    } catch (e) { fail(e, 'saving the sticker'); }
    show();
  }

  /* ---- Drag and drop ---------------------------------------------------
     Pick up a tile by its picture and drop it on a folder, on a step of the path at the top,
     or on the back arrow. With a mouse or pen it lifts as soon as it moves; with a finger it
     lifts after a short press, so that a swipe still scrolls the list. */
  const hyp = Math.hypot;
  let dragging = false, dragged = false;       // dragged: a drag just ended, swallow the click that follows
  document.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });
  function draggable(icon, tile, item) {
    const ghost = $('#g-ghost');
    let d = null;
    const target = (x, y) => {
      const t = document.elementFromPoint(x, y);
      if (!t) return null;
      const over = t.closest('.g-tile');
      if (over && over !== tile && over._dir) return over;
      const step = t.closest('.g-crumb, #g-back');
      return step && step._dir ? step : null;
    };
    const mark = (t) => { document.querySelectorAll('.drop').forEach((n) => n.classList.remove('drop')); if (t) t.classList.add('drop'); };
    const place = (x, y) => { ghost.style.transform = `translate3d(${x + 14}px, ${y + 14}px, 0)`; mark(target(x, y)); };
    const lift = () => {
      d.on = true; dragging = true;
      try { icon.setPointerCapture(d.id); } catch (e) {}
      ghost.textContent = item.label; ghost.classList.add('on'); tile.classList.add('dragging');
      $('#g-menu').classList.remove('open');
    };
    icon.addEventListener('pointerdown', (e) => {
      if (e.button || moving || saving) return;
      d = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType === 'touch', timer: 0 };
      if (d.touch) d.timer = setTimeout(() => { if (d && !d.on) { lift(); place(d.x, d.y); } }, 380);
    });
    icon.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.id) return;
      const far = hyp(e.clientX - d.x, e.clientY - d.y) > 8;
      if (!d.on) {
        if (d.touch) { if (far) { clearTimeout(d.timer); d = null; } return; }   // moved before lifting: it is a scroll
        if (!far) return;
        lift();
      }
      place(e.clientX, e.clientY);
    });
    const end = async (e) => {
      if (!d || e.pointerId !== d.id) return;
      const was = d;
      d = null; clearTimeout(was.timer);
      if (!was.on) return;
      dragging = false; ghost.classList.remove('on'); tile.classList.remove('dragging');
      const t = e.type === 'pointerup' ? target(e.clientX, e.clientY) : null;
      mark(null);
      dragged = true; setTimeout(() => { dragged = false; }, 150);
      if (!t) return;
      try { await move(item, here(), t._dir); } catch (err) { fail(err, 'moving'); }
      show();
    };
    icon.addEventListener('pointerup', end);
    icon.addEventListener('pointercancel', end);
  }
  /* Say what went wrong and at which step, in the browser's own words, so a failure is never silent.
     The same line stays visible in the gallery window until something succeeds. */
  let lastError = '';
  function fail(e, step) {
    step = step || 'gallery';
    lastError = `${step}: ${e ? (e.name || 'Error') + (e.message ? ': ' + e.message : '') : 'failed'}`;
    host.report(tr('gError'), step, e);
  }

  /* Draw the current state: setup, permission request, or the folder being browsed. */
  async function show(ask) {
    const my = ++token, grid = $('#g-grid'), msg = $('#g-msg');
    let state;
    if (inBuiltin()) state = 'ready';                       // part of the app: nothing to connect to
    else { try { state = await connect(!!ask); } catch (e) { state = 'setup'; } }
    if (my !== token) return;
    const browsing = state === 'ready', builtinTile = !browsing && hasBuiltin();
    if (isParts() && browsing) host.partsChanged?.();          // (the parts in the dock follow the library)
    grid.hidden = !browsing && !builtinTile; msg.hidden = browsing;
    $('#g-crumbs').hidden = !browsing;
    $('#g-new').hidden = !browsing || inBuiltin();
    $('#g-new-board').hidden = !browsing || mode !== 'boards';
    $('#gallery-title').textContent = tr(cfg.title);
    const back = $('#g-back');
    back.disabled = !browsing || !path.length;
    back._dir = browsing && path.length ? (path.length > 1 ? path[path.length - 2].handle : root) : null;   // also a drop target
    if (isBuiltin(back._dir)) back._dir = null;                 // nothing is dropped into the built-in stickers
    renderBar(); renderFoot(browsing);
    if (!browsing) {
      msg.textContent = '';
      msg.appendChild(el('p', '', tr(state === 'allow' ? 'gAllow' : state === 'none' ? 'gError' : cfg.setup)));
      if (state === 'setup' && canDrop()) msg.appendChild(el('p', '', tr('gDrop')));
      const row = el('div', 'g-actions');
      if (state === 'allow') row.appendChild(button(tr('gAllowBtn'), 'primary', () => show(true)));
      if (state === 'setup' || state === 'allow') row.appendChild(button(tr(state === 'allow' ? 'gChange' : 'gChoose'), state === 'allow' ? 'pill-btn quiet' : 'primary', pickFolder));
      if (state === 'setup' && canUseBrowser()) row.appendChild(button(tr('gPrivate'), 'pill-btn quiet', async () => { try { await useBrowser(); afterConnect(); } catch (e) { fail(e); } }));
      msg.appendChild(row);
      if (lastError) msg.appendChild(el('p', 'g-error', lastError));
      if (builtinTile) { grid.textContent = ''; grid.appendChild(builtinTileEl()); }   // usable before a sticker folder is chosen
      return;
    }
    // Breadcrumbs
    const crumbs = $('#g-crumbs');
    crumbs.textContent = '';
    [{ label: tr(cfg.title) }, ...path].forEach((p, i) => {
      if (i) crumbs.appendChild(el('span', 'g-sep', '›'));
      const b = el('button', i === path.length ? 'g-crumb here' : 'g-crumb', p.label);
      b._dir = isBuiltin(p.handle) ? null : p.handle || root;     // nothing can be dropped into the built-in stickers
      b.addEventListener('click', () => { path = path.slice(0, i); show(); });
      crumbs.appendChild(b);
    });
    // Tiles
    let items;
    try { items = await list(here()); }
    catch (e) {
      // The folder is gone or unreadable. Back to the top once; if the gallery folder itself fails, ask for it again.
      fail(e);
      if (path.length) { path = []; return show(); }
      root = null; await kvSet(kvKey('Dir'), null);
      return show();
    }
    if (my !== token) return;
    grid.textContent = '';
    if (hasBuiltin() && !path.length) grid.appendChild(builtinTileEl());
    if (!items.length && !(hasBuiltin() && !path.length)) grid.appendChild(el('p', 'g-empty', tr('gEmpty')));
    const files = [];
    let cat = null;
    for (const item of items) {
      if (item.cat && item.cat !== cat) { cat = item.cat; grid.appendChild(el('h3', 'g-cat', cat)); }
      if (item.builtin) { const t = builtinTileEl(item); grid.appendChild(t); if (item.kind === 'file') files.push({ item, icon: t.firstChild, name: t.lastChild }); continue; }
      const tile = el('div', 'g-tile'), icon = el('button', 'g-icon'), more = el('button', 'g-more', '⋯'), name = el('button', 'g-name', item.label);
      if (item.kind === 'dir') { icon.innerHTML = FOLDER_ICON; if (item.color) icon.style.color = item.color; tile._dir = item.handle; }
      else files.push({ item, icon, name });
      icon.setAttribute('aria-label', tr('gOpen') + ': ' + item.label);
      icon.addEventListener('click', () => { if (dragged) { dragged = false; return; } openItem(item); });
      draggable(icon, tile, item);
      if (renameNext === item.name) { renameNext = null; setTimeout(() => { if (name.isConnected) editName(item, name); }, 0); }
      name.addEventListener('click', () => editName(item, name));
      more.setAttribute('aria-label', item.label);
      more.addEventListener('click', (e) => { e.stopPropagation(); itemMenu(item, more); });
      tile.addEventListener('contextmenu', (e) => { e.preventDefault(); itemMenu(item, more); });
      tile.append(icon, more, name);
      grid.appendChild(tile);
    }
    // Previews and real titles, one file at a time so a big folder stays responsive.
    for (const f of files) {
      if (my !== token) return;
      try {
        if (isParts()) {
          if (f.item.builtin) f.icon.appendChild(host.builtinPartPreview(f.item.handle.it.type));
          else {
            const text = await (await f.item.handle.getFile()).text(), t = partTitle(text);
            if (my !== token) return;
            f.item.label = t; if (f.name.isConnected && f.name.tagName === 'BUTTON') f.name.textContent = t;
            f.icon.appendChild(host.partPreview(text));
          }
          if (my !== token) return;
          await new Promise((r) => setTimeout(r, 0));
          continue;
        }
        const d = WB.parse(await (await f.item.handle.getFile()).text());
        if (my !== token) return;
        if (d.title && d.title !== 'Untitled') { f.item.label = d.title; if (f.name.isConnected && f.name.tagName === 'BUTTON') f.name.textContent = d.title; }
        f.icon.appendChild(await host.preview(d));
      } catch (e) { f.icon.classList.add('broken'); }
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  function button(text, cls, fn) { const b = el('button', cls, text); b.addEventListener('click', fn); return b; }
  /* A tile of the built-in stickers (the folder itself when no item is given): it opens, and that is all. */
  function builtinTileEl(item) {
    item = item || { kind: 'dir', name: 'builtin', handle: builtinRoot(), label: tr(isParts() ? 'pBuiltIn' : 'sBuiltIn'), builtin: true, top: true };
    const tile = el('div', 'g-tile builtin'), icon = el('button', 'g-icon'), name = el('span', 'g-name', item.label);
    if (item.kind === 'dir') { icon.innerHTML = item.top ? BUILTIN_ICON : FOLDER_ICON; icon.style.color = BUILTIN_COLOR; }
    icon.setAttribute('aria-label', tr('gOpen') + ': ' + item.label);
    icon.title = item.label;
    icon.addEventListener('click', () => openItem(item));
    if (isParts() && item.kind === 'file') {
      // A built-in part can't be changed, but it can be copied into your parts and changed there.
      const more = el('button', 'g-more', '⋯');
      more.setAttribute('aria-label', item.label);
      more.addEventListener('click', (e) => { e.stopPropagation(); itemMenu(item, more); });
      tile.addEventListener('contextmenu', (e) => { e.preventDefault(); itemMenu(item, more); });
      tile.append(icon, more, name);
      return tile;
    }
    tile.append(icon, name);
    return tile;
  }


  function openItem(item) {
    if (item.kind === 'dir') { path.push({ handle: item.handle, label: item.label }); return show(); }
    if (moving || saving) return;
    const dir = here();
    if (isParts() && item.builtin) { host.placePart(null, item.handle.it.type); return; }
    item.handle.getFile().then((f) => f.text()).then((text) => {
      host.closeSheets();
      if (isParts()) host.placePart(text);
      else if (mode === 'stickers') host.placeSticker(text, { exact: !!item.builtin, group: !!item.builtin });   // built-in ones at the size they were drawn for, as one group
      else host.load(text, { dir, name: item.name });
    }).catch(fail);
  }

  /* Rename in place: the name becomes a text field. */
  function editName(item, nameEl) {
    const input = el('input', 'g-name-edit');
    input.type = 'text'; input.value = item.label; input.maxLength = 80; input.spellcheck = false;
    nameEl.replaceWith(input);
    input.focus(); input.select();
    let done = false;
    const finish = async (commit) => {
      if (done) return;
      done = true;
      const dir = here();
      if (commit && input.value.trim() && input.value.trim() !== item.label) { try { await rename(dir, item, input.value); } catch (e) { fail(e); } }
      show();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }

  function itemMenu(item, anchor) {
    const menu = $('#g-menu'), dir = here();
    menu.textContent = '';
    const add = (label, fn, danger) => { const b = el('button', 'mi' + (danger ? ' danger' : ''), label); b.addEventListener('click', () => { menu.classList.remove('open'); fn(); }); menu.appendChild(b); };
    if (isParts() && item.kind === 'file') {
      add(tr('pPlace'), () => openItem(item));
      if (item.builtin) { add(tr('pEditCopy'), () => host.editBuiltinCopy(item.handle.it.type)); return placeMenu(menu, anchor); }
      add(tr('pEdit'), async () => { try { host.editPart(await (await item.handle.getFile()).text(), { dir, name: item.name }); } catch (e) { fail(e); } });
      add(tr('pExport'), async () => { try { host.downloadPart(await (await item.handle.getFile()).text(), item.name); } catch (e) { fail(e); } });
    } else add(tr('gOpen'), () => openItem(item));
    add(tr('gRename'), () => { const n = [...document.querySelectorAll('#g-grid .g-name')].find((b) => b.previousSibling === anchor); if (n) editName(item, n); });
    add(tr('gDuplicate'), async () => { try { await duplicate(dir, item); } catch (e) { fail(e); } show(); });
    add(tr('gMove'), () => { moving = { item, from: dir }; renderBar(); });
    add(tr('delete'), () => { renderBar({ ask: tr('gDeleteAsk', { t: item.label }), yes: tr('delete'), danger: true, run: async () => { try { await remove(dir, item); } catch (e) { fail(e); } show(); } }); }, true);
    if (item.kind === 'dir') {                                         // folder colour
      const row = el('div', 'g-colors');
      for (const c of FOLDER_COLORS) {
        const b = el('button', 'swatch');
        b.style.setProperty('--c', c || 'var(--accent)');
        b.setAttribute('aria-checked', String((item.color || '') === c));
        b.setAttribute('aria-label', c || 'blue');
        b.addEventListener('click', async () => {
          menu.classList.remove('open');
          try { await setMeta(dir, item.name, { label: item.label, color: c }); } catch (e) { fail(e, 'colouring'); }
          show();
        });
        row.appendChild(b);
      }
      menu.appendChild(row);
    }
    placeMenu(menu, anchor);
  }
  function placeMenu(menu, anchor) {
    const r = anchor.getBoundingClientRect();
    menu.classList.add('open');
    menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - menu.offsetHeight - 8)) + 'px';
  }

  /* The strip at the bottom: asks before deleting, or shows where a move is going. */
  function renderBar(confirm) {
    const bar = $('#g-bar');
    bar.textContent = '';
    if (confirm) {
      bar.appendChild(el('span', '', confirm.ask));
      bar.appendChild(button(tr('cancel'), 'pill-btn quiet', () => renderBar()));
      bar.appendChild(button(confirm.yes, 'pill-btn' + (confirm.danger ? ' danger' : ''), () => { renderBar(); confirm.run(); }));
    } else if (saving && mode === 'stickers' && sticker) {
      bar.appendChild(el('span', '', tr(inBuiltin() ? 'sBuiltInNoSave' : 'sSaving')));
      bar.appendChild(button(tr('cancel'), 'pill-btn quiet', () => { saving = false; sticker = null; host.closeSheets(); }));
      if (!inBuiltin()) bar.appendChild(button(tr('gSaveHere'), 'pill-btn', () => writeSticker(here())));
    } else if (saving) {
      bar.appendChild(el('span', '', tr('gSaving', { t: host.title() })));
      bar.appendChild(button(tr('cancel'), 'pill-btn quiet', () => { saving = false; host.closeSheets(); }));
      bar.appendChild(button(tr('gSaveHere'), 'pill-btn', async () => {
        saving = false;
        const dir = here();
        host.closeSheets();
        writeBoard(dir, await freeName(dir, clean(host.title()), EXT));
      }));
    } else if (moving) {
      bar.appendChild(el('span', '', tr('gMoving', { t: moving.item.label })));
      bar.appendChild(button(tr('cancel'), 'pill-btn quiet', () => { moving = null; renderBar(); }));
      if (!inBuiltin()) bar.appendChild(button(tr('gMoveHere'), 'pill-btn', async () => {
        const m = moving; moving = null;
        try { await move(m.item, m.from, here()); } catch (e) { fail(e); }
        show();
      }));
    }
    bar.hidden = !bar.childNodes.length;
  }
  function renderFoot(browsing) {
    const foot = $('#g-foot');
    foot.textContent = '';
    if (!browsing) return;
    if (inBuiltin()) { foot.appendChild(el('span', '', tr(isParts() ? 'pBuiltInNote' : 'sBuiltInNote'))); return; }
    const info = el('span', '', kind === 'browser' ? tr(fromLocalFile ? 'gLocalNote' : 'gBrowserNote') + (canDrop() ? ' ' + tr('gDropShort') : '') : parentName);
    if (WB.sync && WB.sync.on()) { const s = el('span', '', WB.sync.label(true)); s.id = 'g-sync'; info.append(el('br'), s); }
    foot.appendChild(info);
    const links = el('div', 'g-links');
    if (isParts()) links.append(button(tr('pNew'), 'g-link', () => host.newPart()), button(tr('pImport'), 'g-link', () => host.importPart()));
    links.append(button(tr('gBackup'), 'g-link', () => backup(false)), button(tr('gRestore'), 'g-link', () => $('#restore-input').click()));
    if (mode === 'boards') links.appendChild(button(tr('gAddBoards'), 'g-link', () => $('#addboards-input').click()));
    if (canPickFolder()) links.appendChild(button(tr(kind === 'browser' ? 'gChoose' : 'gChange'), 'g-link', pickFolder));
    foot.appendChild(links);
    // After a first backup: a smaller one with only what changed since.
    const my = token;
    changes().then(({ changed, last }) => {
      if (my !== token || !last || !changed.length) return;
      links.insertBefore(button(tr('gBackupChanges', { n: changed.length }), 'g-link', () => backup(true)), links.children[1]);
    }).catch(() => {});
  }

  /* ---- Backup and restore -------------------------------------------------
     The whole gallery as one file: every folder and every file in it (boards, and the small
     index that keeps folder names and colours), so it can live somewhere safe, such as the
     Files app on a phone, where a browser-kept gallery cannot. Restoring adds it back into the
     gallery shown now: nothing there is overwritten, and a board whose name is taken but whose
     content differs is kept beside it under a new name.
       { "format": "WHTBD-GALLERY", "version": 1, "created": "…",
         "entries": [ { "path": "math", "dir": true }, { "path": "math/Lesson.whtbd", "text": "…" }, … ] } */
  async function collect(dir, prefix, out) {
    for await (const [name, h] of dir.entries()) {
      if (name === '.gallery-test') continue;
      const p = prefix + name;
      if (h.kind === 'directory') { out.push({ path: p, dir: true }); await collect(h, p + '/', out); }
      else out.push({ path: p, text: await (await h.getFile()).text() });
    }
    return out;
  }
  async function backup(onlyChanges) {
    onlyChanges = onlyChanges === true;
    const name = `${cfg.backupName}${onlyChanges ? ' (changes)' : ''} ${new Date().toISOString().slice(0, 10)}${cfg.backupExt}`;
    // On computers the save dialog comes first, while the click still counts as the user's own action.
    let handle = null;
    if (typeof window.showSaveFilePicker === 'function' && !fromLocalFile && !/iP(hone|ad|od)|Android/.test(navigator.userAgent)) {
      try { handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: cfg.backupName, accept: { 'application/json': [cfg.backupExt] } }] }); }
      catch (e) { if (e.name === 'AbortError') return host.toast(tr('tBackupCancel'), null, null, 7000); handle = null; }
    }
    let file, entries;
    try {
      const c = await changes();
      entries = c.entries;
      if (onlyChanges) {
        if (!c.changed.length) return host.toast(tr('tNoChanges'), null, null, 5000);
        const keep = new Set(c.changed.map((e) => e.path));
        entries = entries.filter((e) => e.dir || keep.has(e.path) || e.path.split('/').pop() === INDEX);
      }
      const text = JSON.stringify({ format: cfg.backupFormat, version: 1, created: new Date().toISOString(), partial: onlyChanges || undefined, entries });
      file = new File([text], name, { type: 'application/json' });
      if (handle) {
        const w = await handle.createWritable();
        await w.write(file); await w.close();
        await rememberBackup(entries, onlyChanges);
        return host.toast(tr('tBackedUp', { t: handle.name }));
      }
    } catch (e) { return fail(e, 'backing up the gallery'); }
    // Phones: the share sheet, where "Save to Files" lets the person pick any folder.
    const share = () => navigator.share({ files: [file], title: name }).then(() => { rememberBackup(entries, onlyChanges); host.toast(tr('tBackedUp', { t: name })); }, (e) => {
      if (e.name === 'NotAllowedError') host.toast(tr('tBackupReady'), tr('gShare'), share, 15000);   // the tap went stale while the file was made
      else if (e.name !== 'AbortError') saveDownload(file);
    });
    if (navigator.canShare && navigator.canShare({ files: [file] })) return share();
    saveDownload(file);
    rememberBackup(entries, onlyChanges);
  }
  function saveDownload(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    host.toast(tr('tBackedUpDl', { t: file.name }), null, null, 7000);
  }
  async function restore(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { data = null; }
    if (!data || data.format !== cfg.backupFormat || !Array.isArray(data.entries)) return host.toast(tr(mode === 'stickers' ? 'tRestoreBadStickers' : 'tRestoreBad'), null, null, 7000);
    if (data.version > 1) return host.toast(tr('eNewer'), null, null, 7000);
    const state = await connect(true);
    if (state !== 'ready') { await open(); return host.toast(tr('tRestoreFirst'), null, null, 7000); }
    let added = 0, renamed = 0;
    try {
      // Folders first (shortest paths first, so parents exist), then files.
      const ok = (p) => typeof p === 'string' && p && !p.split('/').some((n) => !n || n === '.' || n === '..' || /[\\:*?"<>|\u0000-\u001f]/.test(n));
      const dirOf = async (parts) => { let d = root; for (const n of parts) d = await d.getDirectoryHandle(n, { create: true }); return d; };
      const entries = data.entries.filter((e) => e && ok(e.path));
      for (const e of entries.filter((e) => e.dir).sort((a, b) => a.path.length - b.path.length)) await dirOf(e.path.split('/'));
      for (const e of entries.filter((e) => !e.dir && typeof e.text === 'string')) {
        const parts = e.path.split('/'), name = parts.pop(), dir = await dirOf(parts);
        let have = null;
        try { have = await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (err) {}
        if (have === e.text) continue;                                   // already there, unchanged
        if (have === null) { await writeFile(dir, name, e.text); if (name.endsWith(EXT)) added++; continue; }
        if (name === INDEX) {                                            // folder names and colours: keep both sides' entries
          let theirs = {}; try { theirs = JSON.parse(e.text) || {}; } catch (err) {}
          const merged = { ...theirs, ...(await readIndex(dir)) };
          await writeFile(dir, INDEX, JSON.stringify(merged, null, 1));
          continue;
        }
        if (!name.toLowerCase().endsWith(EXT)) continue;
        // Same name, different board: keep both, unless an earlier restore already put this exact board beside it.
        let copy = false;
        for await (const [n, h] of dir.entries()) {
          if (h.kind === 'file' && n.toLowerCase().endsWith(EXT) && (await (await h.getFile()).text()) === e.text) { copy = true; break; }
        }
        if (copy) continue;
        await writeFile(dir, await freeName(dir, stem(name), EXT), e.text);
        added++; renamed++;
      }
    } catch (e) { fail(e, 'restoring the backup'); }
    host.toast(added ? tr('tRestored', { n: added }) + (renamed ? ' ' + tr('tRestoredKept', { n: renamed }) : '') : tr('tRestoredNone'), null, null, 7000);
    if ($('#gallery').classList.contains('open')) show();
  }
  /* Choose the gallery folder, checking each step so that a failure names the step that failed. */
  async function pickFolder() {
    let step = 'folder dialog';
    try {
      const picked = await window.showDirectoryPicker({ id: 'chemistrylab-gallery', mode: 'readwrite', startIn: 'documents' });
      step = 'permission to change files in "' + picked.name + '"';
      if ((await picked.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        throw Object.assign(new Error('the browser did not grant it'), { name: 'NotAllowedError' });
      }
      step = 'creating the folder "' + DIR_NAME + '"';
      const dir = picked.name === DIR_NAME ? picked : await picked.getDirectoryHandle(DIR_NAME, { create: true });
      step = 'writing a test file in the folder';
      await writeFile(dir, '.gallery-test', 'ok');
      step = 'removing the test file';
      await dir.removeEntry('.gallery-test');
      root = dir; kind = 'folder'; path = [];
      if (dir === picked) parentName = await findParent(dir);  // picked "Whiteboard gallery" itself: its parent is known only if seen before
      else { parentName = picked.name; await rememberParent(picked); }
      step = 'remembering the folder';
      await kvSet(kvKey('Dir'), { kind: 'folder', handle: root, parent: parentName });
    } catch (e) {
      if (e && e.name === 'AbortError') {
        // Either a real cancel, or the browser cancelled by itself (it does on some systems even
        // after a folder was chosen). Dragging the folder in works without the dialog.
        lastError = tr('gPickAbort');
        return show();
      }
      fail(e, step);
      return show();
    }
    lastError = '';
    WB.gallery.ref = null;
    afterConnect();
  }
  /* A folder dragged in from the file manager becomes the gallery itself. This needs no folder
     dialog, which some systems' browsers cancel no matter what is chosen. Editing it still needs
     the browser's permission; that question can only be asked right after a click, so when the
     drop alone cannot ask, the gallery shows its Allow button and asks on that click. */
  async function useFolder(handle) {
    host.commit();
    lastError = '';
    try {
      await kvSet(kvKey('Dir'), { kind: 'folder', handle });
      root = null; path = []; parentName = ''; WB.gallery.ref = null;
      let p = await handle.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted') { try { p = await handle.requestPermission({ mode: 'readwrite' }); } catch (e) { /* needs a click: the Allow button asks */ } }
      if (p === 'granted') {
        await writeFile(handle, '.gallery-test', 'ok');
        await handle.removeEntry('.gallery-test');
        root = handle; kind = 'folder'; parentName = await findParent(handle);
      }
    } catch (e) { fail(e, 'using the folder "' + handle.name + '"'); }
    if (!$('#gallery').classList.contains('open')) host.openSheet('#gallery');
    if (root) afterConnect(); else show();
  }
  function afterConnect() {
    if (pendingPart && isParts()) { const p = pendingPart; pendingPart = null; return writePart(p.text, null).then((ref) => { show(); if (ref) host.partWritten?.(ref, p.text); }); }
    if (pendingSave && mode === 'stickers' && sticker) { pendingSave = false; saving = true; path = []; return show(); }
    if (pendingSave) { host.closeSheets(); return save(); }
    show();
  }

  function init(h) {
    host = h;
    // New folder / new board: created in the folder being shown, with the name ready to be typed over.
    $('#g-new').addEventListener('click', async () => {
      const dir = here(), label = tr('gNewFolder');
      try {
        const name = await freeName(dir, clean(label), '');
        await dir.getDirectoryHandle(name, { create: true });
        await setMeta(dir, name, { label });
        touched();
        renameNext = name;
      } catch (e) { fail(e, 'creating a folder'); }
      show();
    });
    $('#g-new-board').addEventListener('click', async () => {
      const dir = here(), label = tr('untitled'), kind = '';
      if (kind === null) return;
      try {
        const name = await freeName(dir, clean(label), EXT);
        await writeFile(dir, name, host.emptyFile(kind));
        renameNext = name;
      } catch (e) { fail(e, 'creating a board'); }
      show();
    });
    $('#g-back').addEventListener('click', () => { if (path.length) { path.pop(); show(); } });
    const ri = $('#restore-input');
    if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) ri.removeAttribute('accept');   // iOS greys out types it does not know
    ri.addEventListener('change', () => { const f = ri.files[0]; ri.value = ''; if (f) restore(f); });
    const ai = $('#addboards-input');
    if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) ai.removeAttribute('accept');
    ai.addEventListener('change', () => { const fs = [...ai.files]; ai.value = ''; if (fs.length) addBoards(fs); });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#g-menu, .g-more')) $('#g-menu').classList.remove('open'); }, true);
    $('#g-grid').addEventListener('scroll', () => $('#g-menu').classList.remove('open'), { passive: true });
  }

  /* The gallery board that was created at `created` (ms), wherever it is now (renamed or moved
     since, too): { text, ref } or null. A file named `hint` is looked at first. Only the start of
     each file is read until the one is found (the creation time is near the top of a .whtbd file). */
  async function findBoard(created, hint) {
    if ((await connect(true)) !== 'ready') return null;
    const want = Number(created), seen = [];
    const isIt = async (h) => {
      const head = await (await h.getFile()).slice(0, 1200).text();
      const m = /"created"\s*:\s*"([^"]+)"/.exec(head);
      return !!m && Date.parse(m[1]) === want;
    };
    const walk = async (dir, depth) => {
      const dirs = [];
      for await (const [name, h] of dir.entries()) {
        if (h.kind === 'directory') { if (depth < 12) dirs.push(h); continue; }
        if (!name.toLowerCase().endsWith(EXT)) continue;
        seen.push([dir, name, h]);
        if (hint && sameName(name, hint) && (await isIt(h).catch(() => false))) return { dir, name, h };
      }
      for (const d of dirs) { const r = await walk(d, depth + 1); if (r) return r; }
      return null;
    };
    let hit = await walk(root, 0);
    for (let i = 0; !hit && i < seen.length; i++) if (await isIt(seen[i][2]).catch(() => false)) hit = { dir: seen[i][0], name: seen[i][1], h: seen[i][2] };
    return hit ? { text: await (await hit.h.getFile()).text(), ref: { dir: hit.dir, name: hit.name } } : null;
  }

  /* Saving a part from the part editor: over its own file, or as a new one in the folder shown (or
     the top). The first time, the parts window asks where your parts live. Returns { dir, name }. */
  let pendingPart = null;
  async function writePart(text, ref) {
    const state = await connect(true);
    if (state !== 'ready') { pendingPart = { text }; host.openSheet('#gallery'); show(); host.toast(tr('pFirst'), null, null, 6000); return null; }
    let dir = ref && ref.dir, name = ref && ref.name;
    try { if (dir) await dir.getFileHandle(name); } catch (e) { dir = null; }
    if (!dir) { dir = path.length && !inBuiltin() ? here() : root; name = await freeName(dir, clean(partTitle(text)), EXT); }
    await writeFile(dir, name, text);
    touched();
    if (host.partsChanged) host.partsChanged();
    if ($('#gallery').classList.contains('open')) show();
    return { dir, name };
  }

  const inMode = (m, fn) => (...a) => { setMode(m); return fn(...a); };
  // A folder dragged in goes to the collection on screen, or to the boards when none is.
  const dropFolder = (h) => { if (!$('#gallery').classList.contains('open')) setMode('boards'); return useFolder(h); };
  WB.stickers = { open: inMode('stickers', open), save: saveSticker };
  WB.partsLib = { open: inMode('parts', open), write: inMode('parts', writePart) };
  WB.gallery = { init, open: inMode('boards', open), save: inMode('boards', save), quietSave, findBoard: inMode('boards', findBoard), useFolder: dropFolder, canDrop,
    get ref() { return openRef; }, set ref(v) { setRef(v); },
    /* for the autosave: the open board's file as a path from the gallery folder, and back */
    refPath: () => refPath || pendingPath, restoreRef,
    /* for cloud sync (js/sync.js) */ kv: { get: kvGet, set: kvSet }, rootFor, synced,
    collections: () => Object.keys(MODES).map((m) => ({ mode: m, dir: MODES[m].dir, ext: MODES[m].ext })), /* the open board's file in the gallery: { dir, name } */ _clean: clean, _state: () => ({ kind, root: root && root.name, path: path.map((p) => p.label) }) };
})();
