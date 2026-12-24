'use strict';
// Live sessions: everyone who opened the same share link edits the same scene, with the changes
// going straight between the browsers (js/p2p.js, from Whiteboard). It works like Whiteboard's
// live boards (its js/live.js), and feels the same:
//
// Every part and picture has an id and a version: a Lamport clock with the session as
// tie-breaker. A change sends the whole object as it is now; the newer version wins everywhere, and
// a deleted object leaves a tombstone so an older copy can't come back. When two people link up
// they swap everything they have, and both end up with the newest of each object. The scene's
// settings, board and name travel the same way as one more object.
//
// Holding: while someone drags, reshapes or resizes things, those things are theirs. The others see
// them framed in that person's colour and can't select or change them until they are let go. A move
// is sent as how far it has gone so far (cheap, ~30 times a second) and glides on the others'
// screens; letting go sends the objects as they ended up, so everyone has exactly the same again.
// If two people grab the same thing at the same moment, the one with the smaller id keeps it.
//
// Pointers: nobody sees anyone's mouse. Only a laser pointer is shown to the others, while it is
// out, in its owner's colour with their name. Everyone has a colour: red for whoever started the
// session, a different one for each person who joined (a newcomer takes the first one nobody has).
//
// Each browser runs its own simulation of the shared scene. Undo only undoes your own steps.

const Live = (() => {
  const COLORS = ['#ff3b30', '#34c759', '#007aff', '#ff9500', '#af52de', '#ff2d55', '#30b0c7', '#ffcc00', '#5856d6', '#a2845e', '#00c7be', '#8e8e93', '#ff6482'];
  let host = null, room = null, code = '', sid = '', clock = 0, me = '';
  let vers = new Map();          // id -> { t, p, dead }
  let known = new Map();         // id -> JSON of the object as last sent or received
  let metaV = { t: 0, p: '' }, metaKnown = '';
  const sentImages = new Set(), asked = new Set();
  let st = { peers: 0, connecting: 0, trackers: 0, failed: 0 };
  let flushT = 0, lastFlush = 0, loading = false;
  // people
  let myColor = null, myName = '';
  const colors = new Map();      // peer -> colour number (null: not chosen yet)
  const names = new Map();       // peer -> nickname
  // my laser pointer
  let ptr = null, ptrSent = 0, ptrT = 0;
  // holding
  const locks = new Map();       // object id -> peer holding it (others)
  const mine = new Set();        // ids I hold
  let moving = false;            // I'm moving what I hold: its objects go out when I let go
  let drag = null, dragT = 0, dragSent = 0;
  const drags = new Map();       // peer -> { dx, dy, tx, ty }: how far their move is shown here, and has gone
  const stretch = new Map();     // peer -> Set of ids of parts whose ends follow their move
  let glideRaf = 0, glideAt = 0;

  const newer = (a, b) => !b || a.t > b.t || (a.t === b.t && a.p > b.p);
  const on = () => !!room;
  const cleanName = (n) => (typeof n === 'string' ? n.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24) : '');

  function objects() {
    const c = host.scene(), m = new Map();
    for (const o of c.components) m.set(o.id, { k: 'c', o });
    for (const o of c.pictures || []) m.set(o.id, { k: 'p', o });
    return m;
  }
  const json = (k, o) => JSON.stringify(host.plain(k, o));

  /* ---- Joining and leaving ---- */
  /** opt.joining: the scene comes from the others · opt.color: my colour (0, red: I start it). */
  async function start(r, opt = {}) {
    stop();
    code = r;
    sid = Math.random().toString(36).slice(2, 10);
    clock = 0; vers = new Map(); known = new Map(); sentImages.clear(); asked.clear();
    colors.clear(); names.clear();
    myColor = Number.isInteger(opt.color) && opt.color >= 0 && opt.color < COLORS.length ? opt.color : null;
    myName = cleanName(host.nickname());
    for (const [id, { k, o }] of objects()) { vers.set(id, { t: 0, p: '' }); known.set(id, json(k, o)); }
    metaV = { t: 0, p: '' }; metaKnown = JSON.stringify(host.meta());
    loading = !!opt.joining;
    st = { peers: 0, connecting: 0, trackers: 0, failed: 0 };
    const ice = [];
    const t = host.turn();
    if (t && t.url) ice.push({ urls: t.url.split(/[\s,]+/).filter(Boolean), username: t.user || undefined, credential: t.pass || undefined });
    const my = room = { pending: true };
    host.status(status());
    let rm;
    try {
      rm = await WB.p2p.join(r, {
        ice,
        // Someone is here (perhaps reached only through others): who I am, where I point, what I hold.
        onPeer: (id) => {
          send(helloMsg(), id);
          if (ptr) send(ptrMsg(), id);
          if (mine.size) send({ k: 'lock', ids: [...mine], ends: [...(drag?.ends || [])] }, id);
          host.status(status());
        },
        // A direct link to them: swap whole scenes.
        onLink: (id) => sendState(id),
        onLeave: (id) => {
          colors.delete(id); names.delete(id);
          dropLocks(id);
          host.pointer(id, null);
          host.status(status()); host.peopleChanged(); host.redraw();
        },
        onMessage: (id, m) => { if (room === rm) handle(id, m); },
        onStatus: (s) => { if (room === rm) { st = s; host.status(status()); } },
        onProgress: () => {},
      });
    } catch (e) { if (room === my) room = null; host.status(status()); throw e; }
    if (room !== my) { rm.leave(); return; }
    room = rm;
    me = rm.me || sid;
    host.status(status());
  }
  function stop() {
    if (room && room.leave) room.leave();
    room = null; code = '';
    clearTimeout(flushT); flushT = 0;
    clearTimeout(ptrT); ptrT = 0; ptr = null;
    clearTimeout(dragT); dragT = 0; drag = null;
    for (const id of [...colors.keys()]) host && host.pointer(id, null);
    colors.clear(); names.clear(); locks.clear(); mine.clear(); drags.clear(); stretch.clear(); moving = false;
    loading = false;
    if (host) { host.status(status()); host.peopleChanged(); host.redraw(); }
  }
  function status() {
    return { on: !!room, code, peers: st.peers || 0, connecting: st.connecting || 0, trackers: st.trackers || 0, failed: st.failed || 0, loading };
  }

  /* ---- What I changed ---- */
  /** After any change (soon: during a gesture, at most every 60 ms). While I move what I hold, nothing
      goes out: the others see the move glide, and get the objects when I let go. */
  function changed(soon) {
    if (!room || moving) return;
    if (soon) {
      if (flushT) return;
      const wait = Math.max(0, 60 - (performance.now() - lastFlush));
      flushT = setTimeout(flush, wait);
      return;
    }
    clearTimeout(flushT); flushT = 0;
    flush();
  }
  function flush() {
    flushT = 0; lastFlush = performance.now();
    if (!room || !room.send) return;
    const ops = [], now = objects();
    for (const [id, { k, o }] of now) {
      const s = json(k, o);
      if (known.get(id) === s) continue;
      known.set(id, s);
      const v = { t: ++clock, p: sid };
      vers.set(id, v);
      ops.push(op(id, k, o, v));
    }
    for (const id of [...known.keys()]) {
      if (now.has(id)) continue;
      known.delete(id);
      const v = { t: ++clock, p: sid, dead: true };
      vers.set(id, v);
      ops.push({ id, t: v.t, p: v.p, dead: 1 });
    }
    if (ops.length) send({ k: 'ops', ops });
    const m = JSON.stringify(host.meta());
    if (m !== metaKnown) { metaKnown = m; metaV = { t: ++clock, p: sid }; send({ k: 'meta', t: metaV.t, p: metaV.p, meta: host.meta() }); }
  }
  function op(id, k, o, v) {
    const out = { id, k, t: v.t, p: v.p, o: host.plain(k, o) };
    const key = mediaKey(k, o);
    if (key && !sentImages.has(key)) { const src = host.imageSrc(key); if (src) { out.src = src; sentImages.add(key); } }
    return out;
  }
  /* The data an object needs that is kept apart, by key: a picture's image. */
  function mediaKey(k, o) { const key = k === 'p' ? o.img : null; return typeof key === 'string' && key ? key : null; }
  function send(m, to) { if (room && room.send) room.send(m, to); }
  function sendState(to) {
    if (!room || !room.send) return;
    if (!moving) flush();
    const items = [];
    for (const [id, { k, o }] of objects()) {
      if (moving && mine.has(id)) continue;           // (on its way: it comes when I let go)
      const v = vers.get(id) || { t: 0, p: '' };
      const it = { id, k, t: v.t, p: v.p, o: host.plain(k, o) };
      const key = mediaKey(k, o);
      if (key) it.src = host.imageSrc(key);
      items.push(it);
    }
    for (const [id, v] of vers) if (v.dead) items.push({ id, t: v.t, p: v.p, dead: 1 });
    send({ k: 'state', items, meta: host.meta(), mt: metaV.t, mp: metaV.p }, to);
  }

  /* ---- What others changed ---- */
  const stamp = (t) => (Number.isFinite(t) && t >= 0 && t < 1e13 ? +t : 0);
  function handle(from, m) {
    if (!m || typeof m !== 'object') return;
    if (m.k === 'ops' && Array.isArray(m.ops)) {
      if (drags.delete(from)) host.redraw();         // where they let go comes with these: no more gliding
      apply(m.ops);
    } else if (m.k === 'state' && Array.isArray(m.items)) {
      apply(m.items);
      if (m.meta) applyMeta({ t: stamp(m.mt), p: String(m.mp || ''), meta: m.meta });
      if (loading) { loading = false; host.status(status()); host.joined(); }
    } else if (m.k === 'meta' && m.meta) applyMeta({ t: stamp(m.t), p: String(m.p || ''), meta: m.meta });
    else if (m.k === 'hello' || m.k === 'hi') {
      names.set(from, cleanName(m.name));
      gotColor(from, m.c);
      host.status(status()); host.peopleChanged();
    } else if (m.k === 'ptr') {
      if (m.off) host.pointer(from, null);
      else if (Number.isFinite(m.x) && Number.isFinite(m.y) && Math.abs(m.x) < 1e7 && Math.abs(m.y) < 1e7) {
        host.pointer(from, { x: +m.x, y: +m.y, sheet: typeof m.s === 'string' ? m.s.slice(0, 2000) : '', color: colorOf(from), name: names.get(from) || '', t: Number.isFinite(m.t) ? +m.t : undefined });
      }
    } else if (m.k === 'lock' && Array.isArray(m.ids)) gotLock(from, m.ids.slice(0, 100000), Array.isArray(m.ends) ? m.ends.slice(0, 100000) : []);
    else if (m.k === 'unlock') dropLocks(from);
    else if (m.k === 'drag') gotDrag(from, m);
    else if (m.k === 'img?' && typeof m.key === 'string') {
      const src = host.imageSrc(m.key);
      if (src) send({ k: 'img', key: m.key, src }, from);
    } else if (m.k === 'img' && typeof m.key === 'string' && typeof m.src === 'string') {
      if (/^data:(image\/(png|jpeg|webp|gif|bmp|svg\+xml));base64,/.test(m.src)) host.addImage(m.key, m.src);
    }
  }
  function apply(list) {
    const changes = [];
    for (const it of list) {
      if (!it || typeof it.id !== 'string' || it.id.length > 64) continue;
      const v = { t: stamp(it.t), p: String(it.p || '') };
      if (it.dead) v.dead = true;
      if (!newer(v, vers.get(it.id))) continue;
      clock = Math.max(clock, v.t);
      vers.set(it.id, v);
      if (v.dead) { known.delete(it.id); changes.push({ id: it.id, dead: true }); continue; }
      if (!['c', 'p'].includes(it.k) || !it.o || typeof it.o !== 'object') continue;
      const key = mediaKey(it.k, it.o);
      if (key) {
        if (it.src && typeof it.src === 'string' && /^data:image\//.test(it.src)) host.addImage(key, it.src);
        else if (!host.imageSrc(key) && !asked.has(key)) { asked.add(key); send({ k: 'img?', key }); }
      }
      const obj = host.accept(it.k, { ...it.o, id: it.id });
      if (!obj) continue;
      known.set(it.id, json(it.k, obj));
      changes.push({ id: it.id, k: it.k, o: obj });
    }
    if (changes.length) host.applyRemote(changes);
  }
  function applyMeta(m) {
    if (!newer({ t: m.t, p: m.p }, metaV)) return;
    metaV = { t: m.t, p: m.p };
    clock = Math.max(clock, m.t);
    host.applyMeta(m.meta);
    metaKnown = JSON.stringify(host.meta());
  }

  /* ---- Holding what I work on ---- */
  /** Take these objects (ids). False if someone else holds any of them. ends: parts whose ends follow a move. */
  function hold(ids, ends = []) {
    if (!room) return true;
    for (const id of ids) if (locks.has(id)) return false;
    for (const id of ends) if (locks.has(id)) return false;
    const all = [...ids, ...ends];
    for (const id of all) mine.add(id);
    if (all.length) send({ k: 'lock', ids: all, ends: [...ends] });
    return true;
  }
  /** Take what a move moves: nothing goes out until it is let go, only how far it has gone. */
  function holdMove(ids, ends) {
    if (!hold(ids, ends)) return false;
    if (room) { moving = true; clearTimeout(flushT); flushT = 0; drag = { dx: 0, dy: 0, ends: new Set(ends) }; }
    return true;
  }
  /** Let go of everything I hold, sending it as it is now. */
  function release() {
    clearTimeout(dragT); dragT = 0; drag = null;
    const had = mine.size;
    moving = false;
    mine.clear();
    if (!room) return;
    flush();
    if (had) send({ k: 'unlock' });
  }
  /** My move so far, in grid units (sub-grid too: the others see it follow the pointer). */
  function moveHeld(dx, dy) {
    if (!room || !moving || !drag) return;
    drag.dx = Math.round(dx * 100) / 100; drag.dy = Math.round(dy * 100) / 100;
    if (dragT) return;
    const go = () => { dragT = 0; if (drag) { dragSent = performance.now(); send({ k: 'drag', dx: drag.dx, dy: drag.dy }); } };
    const wait = 33 - (performance.now() - dragSent);
    if (wait <= 0) go(); else dragT = setTimeout(go, wait);
  }
  const heldByOther = (id) => !!(room && id && locks.has(id));
  function gotLock(from, ids, ends) {
    let lost = false;
    const taken = [];
    for (const id of ids) {
      if (typeof id !== 'string') continue;
      if (mine.has(id)) { if (from < me) lost = true; else continue; }
      const had = locks.get(id);
      if (had !== undefined && had !== from && had < from) continue;      // (two grabbed it at once: the smaller id keeps it, here too)
      locks.set(id, from);
      taken.push(id);
    }
    const s = stretch.get(from) || new Set();
    for (const id of ends) if (typeof id === 'string') s.add(id);
    stretch.set(from, s);
    if (lost) {
      mine.clear(); moving = false; clearTimeout(dragT); dragT = 0; drag = null;
      host.yieldHold();
      send({ k: 'unlock' });                       // (so everyone else knows I let go)
    }
    host.unselect(taken);
    host.redraw();
  }
  /* Their hold ends (they let go, or left: then what they were moving is shown where it really is). */
  function dropLocks(from) {
    for (const [id, p] of [...locks]) if (p === from) locks.delete(id);
    drags.delete(from); stretch.delete(from);
    host.redraw();
  }
  function gotDrag(from, m) {
    if (!Number.isFinite(m.dx) || !Number.isFinite(m.dy) || Math.abs(m.dx) > 1e6 || Math.abs(m.dy) > 1e6) return;
    const d = drags.get(from) || { dx: 0, dy: 0, tx: 0, ty: 0 };
    d.tx = +m.dx; d.ty = +m.dy;
    drags.set(from, d);
    if (!glideRaf) { glideAt = performance.now(); glideRaf = requestAnimationFrame(glide); }
  }
  /* Their moves come ~30 times a second, unevenly over the network: what they move glides after
     where it was last said to be (dx, dy: how far it is shown moved; tx, ty: how far it has gone). */
  function glide(now) {
    glideRaf = 0;
    const k = 1 - Math.exp(-Math.min(64, Math.max(0, now - glideAt)) / 45);
    glideAt = now;
    let more = false;
    for (const d of drags.values()) {
      let sx = (d.tx - d.dx) * k, sy = (d.ty - d.dy) * k;
      if (Math.abs(d.tx - d.dx - sx) < 0.005 && Math.abs(d.ty - d.dy - sy) < 0.005) { sx = d.tx - d.dx; sy = d.ty - d.dy; } else more = true;
      d.dx += sx; d.dy += sy;
    }
    host.redraw();
    if (more) glideRaf = requestAnimationFrame(glide);
  }
  /** What others hold, by person: { color, name, ids, ends, dx, dy } (dx, dy: how far it is shown moved). */
  function held() {
    const by = new Map();
    for (const [id, p] of locks) {
      if (!by.has(p)) {
        const d = drags.get(p);
        by.set(p, { color: colorOf(p), name: names.get(p) || '', ids: new Set(), ends: stretch.get(p) || new Set(), dx: d ? d.dx : 0, dy: d ? d.dy : 0 });
      }
      by.get(p).ids.add(id);
    }
    return [...by.values()];
  }

  /* ---- Colours and names ---- */
  function gotColor(from, c) {
    colors.set(from, Number.isInteger(c) && c >= 0 && c < COLORS.length ? c : null);
    const clash = myColor != null && colors.get(from) === myColor && from < me;   // (red too: two can't both have started it)
    if (myColor == null || clash) pickColor();
  }
  function pickColor() {
    const used = new Set(colors.values());
    let c = myColor === 0 && !used.has(0) ? 0 : 1;
    while (used.has(c) && c < COLORS.length - 1) c++;
    myColor = c;
    send(helloMsg());
    host.peopleChanged();
  }
  const helloMsg = () => ({ k: 'hello', c: myColor, name: myName });
  const colorOf = (id) => { const c = colors.get(id); return COLORS[c == null ? 0 : c]; };
  function setName(n) {
    myName = cleanName(n);
    if (room) send(helloMsg());
    host.peopleChanged();
  }
  /** Everyone here (me first), with their colour and name, in colour order (red, who started it, first). */
  function people() {
    const list = [{ me: true, color: COLORS[myColor == null ? 0 : myColor], index: myColor == null ? 0 : myColor, name: myName }];
    for (const [id, c] of colors) list.push({ id, color: COLORS[c == null ? 0 : c], index: c == null ? 0 : c, name: names.get(id) || '' });
    return list.sort((a, b) => a.index - b.index || (a.me ? -1 : b.me ? 1 : 0));
  }

  /* ---- My laser pointer ---- */
  /* In grid units on the sheet I'm on (sheet: its path), null when I'm not pointing; ~30 times a
     second at most. t: when it was sent, by my clock, so the others can space its moves out as they
     were made, however bunched up the network delivers them. */
  const ptrMsg = () => ({ k: 'ptr', x: ptr.x, y: ptr.y, s: ptr.s || undefined, t: Math.round(performance.now()) });
  function pointer(p) {
    if (!room) return;
    if (!p) {
      if (ptr) { ptr = null; clearTimeout(ptrT); ptrT = 0; send({ k: 'ptr', off: 1 }); }
      return;
    }
    ptr = { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, s: p.sheet || '' };
    if (ptrT) return;
    const go = () => { ptrT = 0; if (ptr) { ptrSent = performance.now(); send(ptrMsg()); } };
    const wait = 33 - (performance.now() - ptrSent);
    if (wait <= 0) go(); else ptrT = setTimeout(go, wait);
  }

  return {
    init: (h) => { host = h; }, start, stop, on, changed, status, code: () => code,
    people, setName, myName: () => myName,
    /** My pointer colour (red until I have one). */
    myColor: () => COLORS[myColor == null ? 0 : myColor],
    pointer, hold, holdMove, release, moveHeld, heldByOther, held,
  };
})();
