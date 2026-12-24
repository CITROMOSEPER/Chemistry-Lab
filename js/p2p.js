/* Chemistry Lab (from Whiteboard): browsers talking straight to each other (WebRTC), for live scenes.

   Finding each other ("signalling") goes two ways at once, so one service being down or blocked
   doesn't matter:
     - public WebTorrent trackers, and
     - public Nostr relays (on the ordinary web port 443, which school and office networks rarely
       block, and run by many different people).
   Both are free, need no account, and only ever see
     - a name for the room made from its code by a slow one-way function (see roomKeys), never the code itself, and
     - the connection offers and answers, encrypted with a key made from the room code (AES-GCM),
       so they can't read the network addresses inside them either.
   STUN servers (Google, Cloudflare) tell each browser its public address so they can reach each
   other through home routers. After that, everything goes over encrypted (DTLS) data channels
   directly between browsers; the trackers and relays aren't needed any more.

   Not everyone connects to everyone. Each person keeps a few direct links (LINKS), and every
   message is passed along from link to link until everyone has it (each one is numbered by its
   sender, so nobody takes it twice). That way
     - a room can hold far more people than one browser could keep connections to, and
     - two people whose networks can't reach each other still share the board, through anyone
       both of them can reach.
   Who is in the room is known from a short "here" every few seconds that travels the same way.
   Networks that block direct connections for everybody need a TURN relay (Settings). None is
   built in: a password in public code would be anyone's to use up.

   WB.p2p.join(room, { ice, onPeer(id), onLink(id), onLeave(id), onMessage(id, msg), onStatus(st), onProgress(id, got, n) }) -> room
     onPeer   someone is in the room (directly linked or not)
     onLink   a direct link to them opened: the place to swap whole boards
     room.send(msg, to?)   a JSON-able message to one person, or to all of them
     room.leave()
   Messages of any size: long ones are cut into pieces and put together again on arrival. */
(function () {
  const WB = window.WB;
  const TRACKERS = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev', 'wss://tracker.files.fm:7073/announce'];
  const RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.nostr.band'];
  const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const OFFERS = 3;            // ready-made offers handed to each tracker, for that many newcomers
  const ANNOUNCE_MS = 30000;   // re-announce (with fresh offers) this often, while links are wanted
  const CONNECT_MS = 15000;    // give a connection this long to open
  const LINKS = 5;             // direct links each person looks for
  const MAX_LINKS = 9;         // ...and accepts at most (above LINKS only for someone with none at all)
  const MAX_PEOPLE = 80;
  const HERE_MS = 5000;        // "I'm here", this often
  const GONE_MS = 17000;       // not heard from for this long: gone
  const PIECE = 16000;         // characters per data channel message (safe in every browser)
  const KIND = 25050;          // Nostr: an ephemeral event kind (relays pass these on without keeping them)

  const enc = new TextEncoder(), dec = new TextDecoder();
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const bin = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return s; };
  const hex = (s) => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const b64 = (bytes) => btoa(bin(bytes));
  const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  const ID_RE = /^[0-9a-f]{40}$/;

  /* The room's name at the trackers and relays and its encryption key, both made from the room code
     with a deliberately slow function (PBKDF2, 600 000 rounds of SHA-256). A room code has about 40
     bits of chance in it, so with a fast hash someone watching a tracker could try every code against
     the room's name in minutes, then join the room. At this cost, trying them all takes a graphics
     card years, while joining costs each person a fraction of a second, once. (Versions before this
     one used plain hashes, so they don't meet newer ones in a room.) */
  const ROUNDS = 600000;
  const roomKeys = (room) => roomKeys.c.get(room) || (roomKeys.c.set(room, (async () => {
    const base = await crypto.subtle.importKey('raw', enc.encode(room), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('chemistrylab-live-room-v1'), iterations: ROUNDS }, base, 52 * 8));
    const key = await crypto.subtle.importKey('raw', bits.slice(20), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { infoHash: bin(bits.slice(0, 20)), key };
  })()), roomKeys.c.get(room));
  roomKeys.c = new Map();         // worked out once per room per visit (rejoining after a drop is instant)

  async function seal(key, text) {
    const iv = rand(12), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return b64(out);
  }
  async function unseal(key, t) {
    const all = unb64(t);
    return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12)));
  }
  /* Wait until the connection knows all its addresses (an offer is sent once, with no updates). */
  const gathered = (pc) => new Promise((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(res, 4000);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });

  /* ---- Nostr signatures (BIP-340 Schnorr on secp256k1) ------------------------------------
     Relays only pass on signed events. Each visit signs with a throwaway key of its own: the
     signature proves nothing about the person, it only satisfies the relays. */
  const Pp = 2n ** 256n - 0x1000003d1n;
  const Nn = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];
  const mod = (a, m = Pp) => { const r = a % m; return r >= 0n ? r : r + m; };
  function inv(a, m = Pp) {
    let r0 = mod(a, m), r1 = m, s0 = 1n, s1 = 0n;
    while (r1 !== 0n) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
    return mod(s0, m);
  }
  function add(P, Q) {
    if (!P) return Q;
    if (!Q) return P;
    const [x1, y1] = P, [x2, y2] = Q;
    let l;
    if (x1 === x2) { if (mod(y1 + y2) === 0n) return null; l = mod(3n * x1 * x1 * inv(2n * y1)); }
    else l = mod((y2 - y1) * inv(x2 - x1));
    const x3 = mod(l * l - x1 - x2);
    return [x3, mod(l * (x1 - x3) - y1)];
  }
  function mul(k, P = G) { let R = null; for (; k > 0n; k >>= 1n) { if (k & 1n) R = add(R, P); P = add(P, P); } return R; }
  const n2b = (n) => { const b = new Uint8Array(32); for (let i = 31; i >= 0; i--) { b[i] = Number(n & 255n); n >>= 8n; } return b; };
  const b2n = (b) => { let n = 0n; for (const x of b) n = (n << 8n) | BigInt(x); return n; };
  const cat = (...parts) => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  const sha = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const tagged = async (tag, ...parts) => { const t = await sha(enc.encode(tag)); return sha(cat(t, t, ...parts)); };
  async function schnorr(msg, sk, aux) {
    const P = mul(sk), d = P[1] % 2n === 0n ? sk : Nn - sk;
    const a = await tagged('BIP0340/aux', aux || rand(32)), db = n2b(d), t = db.map((x, i) => x ^ a[i]);
    const k0 = mod(b2n(await tagged('BIP0340/nonce', t, n2b(P[0]), msg)), Nn);
    if (k0 === 0n) throw new Error('bad nonce');
    const R = mul(k0), k = R[1] % 2n === 0n ? k0 : Nn - k0;
    const e = mod(b2n(await tagged('BIP0340/challenge', n2b(R[0]), n2b(P[0]), msg)), Nn);
    return cat(n2b(R[0]), n2b(mod(k + e * d, Nn)));
  }
  function nostrKey() {
    let sk = 0n;
    while (sk === 0n || sk >= Nn) sk = b2n(rand(32));
    return { sk, pub: toHex(n2b(mul(sk)[0])) };
  }
  async function nostrEvent(nk, content, tags) {
    const ev = { pubkey: nk.pub, created_at: Math.floor(Date.now() / 1000), kind: KIND, tags, content };
    const id = await sha(enc.encode(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content])));
    ev.id = toHex(id);
    ev.sig = toHex(await schnorr(id, nk.sk));
    return ev;
  }

  async function join(room, h) {
    const { infoHash, key } = await roomKeys(room);
    const myId = bin(rand(20)), me = hex(myId), topic = hex(infoHash);
    const ice = { iceServers: STUN.concat(h.ice || []) };
    const links = new Map();        // id -> { pc, dc, offerer, open, timer, queue, parts }: my direct links
    const people = new Map();       // id -> last heard (ms): everyone in the room I know of
    let offers = new Map();         // tracker offer id -> { pc, dc }  (this round's, not yet answered)
    let left = false, others = false, failed = 0;
    const sockets = [];             // trackers and relays

    const openLinks = () => { let n = 0; for (const l of links.values()) if (l.open) n++; return n; };
    const status = () => {
      if (left) return;
      let connecting = 0;
      for (const l of links.values()) if (!l.open) connecting++;
      h.onStatus({ me, peers: people.size, links: openLinks(), connecting, trackers: sockets.filter((s) => s.ws && s.ws.readyState === 1).length, others, failed });
    };
    /* Would I take a link to someone with `n` links of their own? */
    const wanted = (id, n) => id !== me && !links.has(id) && (links.size < LINKS || (n === 0 && links.size < MAX_LINKS));

    /* ---- Direct links ---- */
    function bindChannel(id, l, dc) {
      l.dc = dc;
      dc.bufferedAmountLowThreshold = 256 * 1024;
      dc.onopen = () => {
        if (links.get(id) !== l || left) return dc.close();
        l.open = true; clearTimeout(l.timer); failed = 0;
        heard(id);
        h.onLink && h.onLink(id);
        status();
      };
      dc.onclose = () => drop(id, l);
      dc.onmessage = (e) => receive(id, l, e.data);
      dc.onbufferedamountlow = () => pump(l);
    }
    /* Keep at most one link per person. When two appear at once (each answered the other's offer),
       both sides keep the one offered by the smaller id, so they keep the same one. */
    function register(id, pc, offerer, n) {
      const old = links.get(id);
      if (old) {
        if (old.offerer <= offerer) { pc.close(); return null; }
        drop(id, old, true);
      }
      if (links.size >= MAX_LINKS || (links.size >= LINKS && n !== 0)) { pc.close(); return null; }
      const l = { pc, dc: null, offerer, open: false, queue: [], parts: new Map() };
      l.timer = setTimeout(() => { if (!l.open) { failed++; drop(id, l); } }, CONNECT_MS);
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { if (!l.open) failed++; drop(id, l); } };
      links.set(id, l);
      status();
      return l;
    }
    function drop(id, l, quiet) {
      if (links.get(id) !== l) return;
      links.delete(id);
      clearTimeout(l.timer);
      try { l.dc && l.dc.close(); } catch (e) {}
      try { l.pc.close(); } catch (e) {}
      // Lost the direct link: they may still be reachable through others; if not, they go quiet soon.
      if (l.open && !quiet && people.has(id)) people.set(id, Math.min(people.get(id), Date.now() - GONE_MS + 6000));
      if (!quiet && links.size < LINKS) wantMore();
      status();
    }

    /* ---- Messages: numbered, passed along, taken once ----
       On the wire: {"o": sender, "q": number, "t": to (optional), "m": message} or "c": "here" / "bye". */
    let seq = 0;
    const seen = new Map();          // "sender:number" -> when
    function mark(k) {
      seen.set(k, Date.now());
      if (seen.size > 20000) { const old = Date.now() - 120000; for (const [x, t] of seen) { if (t < old || seen.size > 15000) seen.delete(x); else break; } }
    }
    function chunks(text) {
      if (text.length <= PIECE) return [text];
      const n = Math.ceil(text.length / PIECE), tag = (++seq).toString(36) + me.slice(0, 4), out = [];
      for (let i = 0; i < n; i++) out.push('\u0001' + tag + ':' + i + ':' + n + ':' + text.slice(i * PIECE, (i + 1) * PIECE));
      return out;
    }
    function transmit(l, text) { l.queue.push(...chunks(text)); pump(l); }
    /* To the one it's for if they're a direct link, else on to every link but the one it came from. */
    function forward(text, to, sender, came) {
      const direct = to && links.get(to);
      if (direct && direct.open) return transmit(direct, text);
      for (const [id, l] of links) if (l.open && id !== came && id !== sender) transmit(l, text);
    }
    function emit(env) {
      env.o = me; env.q = ++seq;
      mark(me + ':' + env.q);
      forward(JSON.stringify(env), env.t, me, null);
    }
    const send = (msg, to) => { if (!left) emit(to ? { t: to, m: msg } : { m: msg }); };
    function pump(l) {
      const dc = l.dc;
      while (l.queue.length && dc && dc.readyState === 'open' && dc.bufferedAmount < 1024 * 1024) {
        try { dc.send(l.queue.shift()); } catch (e) { return; }
      }
    }
    function receive(id, l, data) {
      if (typeof data !== 'string') return;
      if (data.charCodeAt(0) === 1) {
        const a = data.indexOf(':'), b = data.indexOf(':', a + 1), c = data.indexOf(':', b + 1);
        const tag = data.slice(1, a), i = +data.slice(a + 1, b), n = +data.slice(b + 1, c);
        if (!(n > 0 && n < 100000 && i >= 0 && i < n)) return;
        let m = l.parts.get(tag);
        if (!m) { if (l.parts.size > 16) return; m = { n, got: 0, list: new Array(n) }; l.parts.set(tag, m); }
        if (m.list[i] == null) { m.list[i] = data.slice(c + 1); m.got++; }
        if (m.n >= 4 && h.onProgress) h.onProgress(id, m.got, m.n);    // a big message on its way (a whole board, a picture)
        if (m.got < m.n) return;
        l.parts.delete(tag);
        data = m.list.join('');
      }
      let env;
      try { env = JSON.parse(data); } catch (e) { return; }
      if (!env || typeof env !== 'object' || typeof env.o !== 'string' || !ID_RE.test(env.o) || !(env.q > 0) || env.o === me) return;
      const k = env.o + ':' + env.q;
      if (seen.has(k)) return;
      mark(k);
      const to = typeof env.t === 'string' ? env.t : null;
      if (to !== me) forward(data, to, env.o, id);           // pass it on, unchanged
      if (env.c === 'bye') return gone(env.o);
      heard(env.o);
      if (env.c || (to && to !== me) || !env.m || typeof env.m !== 'object') return;
      try { h.onMessage(env.o, env.m); } catch (e) { console.error('live message', e); }
    }

    /* ---- Who is here ---- */
    function heard(id) {
      const was = people.has(id);
      if (!was && people.size >= MAX_PEOPLE) return;
      people.set(id, Date.now());
      if (!was) { h.onPeer(id); status(); }
    }
    function gone(id) {
      if (!people.delete(id)) return;
      h.onLeave(id);
      status();
    }
    const beat = setInterval(() => {
      if (left) return;
      if (links.size) emit({ c: 'here' });
      const old = Date.now() - GONE_MS;
      for (const [id, t] of [...people]) if (t < old) gone(id);
    }, HERE_MS);

    /* ---- Trackers: everyone hands out ready-made offers; whoever wants a link answers one ---- */
    async function makeOffers() {
      for (const o of offers.values()) if (!o.taken) try { o.pc.close(); } catch (e) {}
      const round = new Map();
      offers = round;
      if (links.size >= LINKS) return round;                  // enough links: don't ask for more
      await Promise.all(Array.from({ length: OFFERS }, async () => {
        const pc = new RTCPeerConnection(ice), dc = pc.createDataChannel('wb', { ordered: true });
        await pc.setLocalDescription(await pc.createOffer());
        await gathered(pc);
        round.set(bin(rand(20)), { pc, dc, sdp: await seal(key, JSON.stringify({ sdp: pc.localDescription.sdp, n: openLinks() })) });
      }));
      return round;
    }
    let round = null;
    async function announce(s, first) {
      if (left || !s.ws || s.ws.readyState !== 1) return;
      const list = [...(await round).entries()].filter(([, o]) => !o.taken);
      if (left || s.ws.readyState !== 1) return;
      s.ws.send(JSON.stringify({ action: 'announce', info_hash: infoHash, peer_id: myId, numwant: list.length, uploaded: 0, downloaded: 0, left: 1,
        event: first ? 'started' : undefined, offers: list.map(([offer_id, o]) => ({ offer_id, offer: { type: 'offer', sdp: o.sdp } })) }));
    }
    async function onOffer(s, m) {
      const id = hex(m.peer_id);
      let o;
      try { o = JSON.parse(await unseal(key, m.offer.sdp)); } catch (e) { return; }
      if (!o || typeof o.sdp !== 'string' || !wanted(id, o.n)) return;
      const pc = new RTCPeerConnection(ice), l = register(id, pc, id, o.n);
      if (!l) return;
      pc.ondatachannel = (e) => bindChannel(id, l, e.channel);
      try {
        await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        await gathered(pc);
        if (left || links.get(id) !== l || s.ws.readyState !== 1) return;
        s.ws.send(JSON.stringify({ action: 'announce', info_hash: infoHash, peer_id: myId, to_peer_id: m.peer_id, offer_id: m.offer_id,
          answer: { type: 'answer', sdp: await seal(key, JSON.stringify({ sdp: pc.localDescription.sdp })) } }));
      } catch (e) { drop(id, l, true); }
    }
    async function onAnswer(m) {
      const o = offers.get(m.offer_id), id = hex(m.peer_id);
      if (!o || o.taken || id === me) return;
      let a;
      try { a = JSON.parse(await unseal(key, m.answer.sdp)); } catch (e) { return; }
      if (o.taken || !a || typeof a.sdp !== 'string') return;
      o.taken = true;
      const l = register(id, o.pc, me, 0);                     // my own offer: taken whenever there is room
      if (!l) return;
      bindChannel(id, l, o.dc);
      try { await o.pc.setRemoteDescription({ type: 'answer', sdp: a.sdp }); } catch (e) { drop(id, l, true); }
    }
    function tracker(url) {
      const s = { url, ws: null, retry: 0 };
      const connect = () => {
        if (left) return;
        try { s.ws = new WebSocket(url); } catch (e) { return; }
        s.ws.onopen = () => { s.retry = 0; status(); announce(s, true); };
        s.ws.onmessage = (e) => {
          let m;
          try { m = JSON.parse(e.data); } catch (err) { return; }
          if (!m || m.info_hash !== infoHash || m.peer_id === myId) return;
          if ((m.complete || 0) + (m.incomplete || 0) > 1 && !others) { others = true; status(); }
          if (m.offer && m.offer_id && typeof m.offer.sdp === 'string') onOffer(s, m);
          else if (m.answer && m.offer_id && typeof m.answer.sdp === 'string') onAnswer(m);
        };
        s.ws.onclose = () => { status(); if (!left) setTimeout(connect, Math.min(60000, 3000 * 2 ** s.retry++)); };
        s.ws.onerror = () => {};
      };
      connect();
      return s;
    }

    /* ---- Nostr relays: "hi" now and then; of two who want a link, the smaller id offers ---- */
    const nk = nostrKey(), evSeen = new Set(), sub = toHex(rand(8));
    let hiAt = 0;
    async function publish(obj) {
      if (left) return;
      const ev = await nostrEvent(nk, await seal(key, JSON.stringify({ ...obj, f: me })), [['x', topic]]);
      evSeen.add(ev.id);
      for (const s of sockets) if (s.nostr && s.ws && s.ws.readyState === 1) try { s.ws.send(JSON.stringify(['EVENT', ev])); } catch (e) {}
    }
    function hi() { if (Date.now() - hiAt > 3000 && links.size < LINKS) { hiAt = Date.now(); publish({ y: 'hi', n: openLinks() }).catch(() => {}); } }
    async function nostrOffer(id) {
      const pc = new RTCPeerConnection(ice), dc = pc.createDataChannel('wb', { ordered: true }), l = register(id, pc, me, 0);
      if (!l) return;
      bindChannel(id, l, dc);
      try {
        await pc.setLocalDescription(await pc.createOffer());
        await gathered(pc);
        if (left || links.get(id) !== l) return;
        await publish({ y: 'offer', t: id, sdp: pc.localDescription.sdp, n: openLinks() });
      } catch (e) { drop(id, l, true); }
    }
    async function nostrAnswer(id, o) {
      const pc = new RTCPeerConnection(ice), l = register(id, pc, id, o.n);
      if (!l) return;
      pc.ondatachannel = (e) => bindChannel(id, l, e.channel);
      try {
        await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        await gathered(pc);
        if (left || links.get(id) !== l) return;
        await publish({ y: 'answer', t: id, sdp: pc.localDescription.sdp });
      } catch (e) { drop(id, l, true); }
    }
    async function onNostr(ev) {
      if (!ev || typeof ev.id !== 'string' || evSeen.has(ev.id) || typeof ev.content !== 'string') return;
      evSeen.add(ev.id);
      if (evSeen.size > 5000) evSeen.clear();
      let o;
      try { o = JSON.parse(await unseal(key, ev.content)); } catch (e) { return; }      // not this room (or not ours)
      const id = o && o.f;
      if (typeof id !== 'string' || !ID_RE.test(id) || id === me || left) return;
      if (!others) { others = true; status(); }
      if (o.y === 'hi') {
        if (!wanted(id, o.n)) return;
        if (me < id) nostrOffer(id); else hi();               // the other one offers: let them know I'm here
      } else if (o.t !== me || typeof o.sdp !== 'string') return;
      else if (o.y === 'offer') { if (wanted(id, o.n)) nostrAnswer(id, o); }
      else if (o.y === 'answer') {
        const l = links.get(id);
        if (l && !l.open && l.offerer === me && l.pc.signalingState === 'have-local-offer') l.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp }).catch(() => drop(id, l, true));
      }
    }
    function relay(url) {
      const s = { url, ws: null, retry: 0, nostr: true };
      const connect = () => {
        if (left) return;
        try { s.ws = new WebSocket(url); } catch (e) { return; }
        s.ws.onopen = () => {
          s.retry = 0; status();
          s.ws.send(JSON.stringify(['REQ', sub, { kinds: [KIND], '#x': [topic], since: Math.floor(Date.now() / 1000) - 60 }]));
          hiAt = 0; hi();
        };
        s.ws.onmessage = (e) => {
          let m;
          try { m = JSON.parse(e.data); } catch (err) { return; }
          if (Array.isArray(m) && m[0] === 'EVENT' && m[1] === sub) onNostr(m[2]);
        };
        s.ws.onclose = () => { status(); if (!left) setTimeout(connect, Math.min(60000, 3000 * 2 ** s.retry++)); };
        s.ws.onerror = () => {};
      };
      connect();
      return s;
    }

    /* Fewer links than wanted (someone left): ask for more now rather than at the next round. */
    let moreTimer = 0;
    function wantMore() {
      if (moreTimer || left) return;
      moreTimer = setTimeout(() => { moreTimer = 0; if (left || links.size >= LINKS) return; round = makeOffers(); for (const s of sockets) if (!s.nostr) announce(s, false); hiAt = 0; hi(); }, 1500);
    }

    round = makeOffers();
    for (const url of TRACKERS) sockets.push(tracker(url));
    for (const url of RELAYS) sockets.push(relay(url));
    const tick = setInterval(() => {
      if (links.size >= LINKS) return;
      round = makeOffers(); for (const s of sockets) if (!s.nostr) announce(s, false);
      hi();
    }, ANNOUNCE_MS);
    status();

    return {
      me,
      send,
      leave() {
        if (left) return;
        try { emit({ c: 'bye' }); for (const l of links.values()) pump(l); } catch (e) {}
        clearInterval(tick); clearInterval(beat); clearTimeout(moreTimer);
        for (const s of sockets) {
          try {
            if (!s.nostr && s.ws.readyState === 1) s.ws.send(JSON.stringify({ action: 'announce', info_hash: infoHash, peer_id: myId, numwant: 0, uploaded: 0, downloaded: 0, left: 1, event: 'stopped' }));
            if (s.nostr && s.ws.readyState === 1) s.ws.send(JSON.stringify(['CLOSE', sub]));
            s.ws.close();
          } catch (e) {}
        }
        left = true;
        // A moment for the "bye" to leave before the links close.
        const all = [...links];
        setTimeout(() => { for (const [id, l] of all) drop(id, l, true); }, 300);
        Promise.resolve(round).then((r) => { for (const o of r.values()) if (!o.taken) try { o.pc.close(); } catch (e) {} });
      },
    };
  }

  /* A new room code, easy to read out and type: 8 characters like K7QM-4XHC, from letters and
     digits that can't be mistaken for each other (no 0/O, 1/I/L). About 40 random bits: too many
     to try them all at the cost roomKeys puts on each try. */
  const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function newRoom() {
    let s = '';
    while (s.length < 8) for (const b of rand(16)) if (b < 248 && s.length < 8) s += CODE[b % 31];   // (248 = 8 × 31: no bias)
    return s.slice(0, 4) + '-' + s.slice(4);
  }
  /* A room code as typed or found in a link -> the room, or null. Short codes are forgiving about
     case, spaces and dashes; the longer codes of earlier versions are taken as they are. */
  function roomOf(text) {
    const t = String(text || '').trim(), short = t.toUpperCase().replace(/[\s-]+/g, '');
    if (short.length === 8 && [...short].every((c) => CODE.includes(c))) return short.slice(0, 4) + '-' + short.slice(4);
    return /^[A-Za-z0-9_-]{12,64}$/.test(t) ? t : null;
  }

  WB.p2p = { join, newRoom, roomOf, supported: typeof RTCPeerConnection === 'function' && !!(window.crypto && crypto.subtle), _schnorr: schnorr };
})();
