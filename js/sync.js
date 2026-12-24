/* Cloud sync (ported from Whiteboard, kept the same so both apps work alike): the gallery and the stickers, kept the same on every device through the user's own
   Dropbox or Google Drive. There is no server of ours in between: the browser signs in with the
   provider (OAuth with a public client ID, no secret) and calls its API directly. The sign-in
   stays in this browser, like the AI key.

   The gallery itself stays on the device and works offline exactly as before; the cloud holds a
   mirror of it, in "Chemistry Lab gallery" and "Chemistry Lab stickers" folders:
     Dropbox:       Apps / <app name> / Whiteboard gallery / …
     Google Drive:  My Drive / Chemistry Lab / Chemistry Lab gallery / …
   Only boards, stickers, folders and the small .gallery.json (folder names and colours) are synced.

   How a sync decides, for each file: it compares the device's copy, the cloud's copy, and what both
   were at the last sync ("base", remembered on this device).
     - Changed on one side only: that side's version goes to the other.
     - Changed on both: both are kept. The cloud's version is added beside this one as a copy
       ("Lesson (other device)"), and this one goes up in its place. Nothing is lost.
     - Deleted on one side and unchanged on the other: deleted on both. Deleted on one side but
       changed on the other: the changed one wins and comes back.
   Because every device remembers its own base, no "deleted" markers are needed in the cloud. */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const tr = (k, v) => WB.t(k, v);
  const $ = (s, r = document) => r.querySelector(s);

  /* Public identifiers of this app at Dropbox and Google. Safe to publish: each only works from the
     web addresses registered with the provider, and neither is a secret. */
  const DROPBOX_KEY = 'ksp6q6fvrtmr145';
  const GOOGLE_CLIENT = '673864619224-vpcg5b4llcvv2iffohunhltvvhon08ra.apps.googleusercontent.com';
  const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.file';   // only files this app made
  const NAMES = { dropbox: 'Dropbox', google: 'Google Drive' };
  const INDEX = '.gallery.json';
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  /* Sign-in needs a web address (the providers send the user back to one) and a secure page. */
  const usable = location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

  let host = null;
  let auth = null;      // { provider, account, access, exp, refresh (Dropbox), rootId (Drive) }
  let status = { phase: 'off', last: 0, error: '', setup: false };
  let running = null, again = false, touchTimer = 0, expiredSaid = false, authWindow = false;
  const kv = () => WB.gallery.kv;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fingerprint = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + t.length; };
  const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const expired = () => Object.assign(new Error('the sign-in has expired'), { expired: true });
  const conflict = () => Object.assign(new Error('changed in the cloud meanwhile'), { conflict: true });

  async function saveAuth() { await kv().set('syncAuth', auth); }
  async function loadAuth() { auth = (await kv().get('syncAuth')) || null; return auth; }

  /* ---- Talking to the provider ------------------------------------------------ */
  async function accessToken() {
    if (!auth) throw expired();
    if (auth.access && Date.now() < auth.exp - 60e3) return auth.access;
    if (auth.provider === 'dropbox' && auth.refresh) { await dropboxRefresh(); return auth.access; }
    throw expired();          // Google gives a browser-only app no refresh token: it needs a tap to sign in again
  }
  /* fetch with the sign-in attached; a stale token is renewed once, a busy server is retried. */
  async function call(url, opt, tries) {
    tries = tries || 0;
    const res = await fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + (await accessToken()) } });
    if (res.status === 401 && tries < 1) { auth.exp = 0; return call(url, opt, tries + 1); }
    if ((res.status === 429 || res.status >= 500) && tries < 4) {
      await sleep((Number(res.headers.get('Retry-After')) || 2 ** tries) * 1000);
      return call(url, opt, tries + 1);
    }
    return res;
  }
  async function failed(res, what) {
    let body = '';
    try { body = await res.text(); } catch (e) {}
    let say = body;
    try { const j = JSON.parse(body); say = j.error_summary || (j.error && (j.error.message || j.error)) || body; } catch (e) {}
    return Object.assign(new Error(`${what}: ${res.status} ${String(say).slice(0, 160)}`), { status: res.status, body });
  }

  /* ---- Dropbox ------------------------------------------------------------------
     Sign-in: OAuth with PKCE, which needs no secret, and gives a refresh token so syncing keeps
     working in the background. The app only sees its own folder (Apps / <app name>). Every file has
     a "rev"; an upload names the rev it replaces, so a file changed meanwhile is never overwritten. */
  // Dropbox reads the arguments of file calls from an HTTP header, which must be plain ASCII.
  const hdr = (o) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  async function dropboxToken(params) {
    const res = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams({ client_id: DROPBOX_KEY, ...params }) });
    if (!res.ok) {
      const e = await failed(res, 'Dropbox sign-in');
      if (res.status === 400 && params.grant_type === 'refresh_token') e.expired = true;   // revoked: sign in again
      throw e;
    }
    return res.json();
  }
  async function dropboxRefresh() {
    const t = await dropboxToken({ grant_type: 'refresh_token', refresh_token: auth.refresh });
    auth.access = t.access_token; auth.exp = Date.now() + t.expires_in * 1000;
    await saveAuth();
  }
  const dropbox = {
    id: 'dropbox',
    async rpc(path, args) {
      const res = await call('https://api.dropboxapi.com/2/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args === undefined ? null : args) });
      if (!res.ok) throw await failed(res, path);
      return res.json();
    },
    /* Everything under /<dir>, as { files, dirs }: lower-case relative path → { path, rev }. */
    async list(dirName) {
      const top = '/' + dirName.toLowerCase(), files = new Map(), dirs = new Map();
      let r;
      try { r = await this.rpc('files/list_folder', { path: '/' + dirName, recursive: true, limit: 2000 }); }
      catch (e) { if (e.status === 409 && /not_found/.test(e.body)) return { files, dirs }; throw e; }
      const all = r.entries.slice();
      while (r.has_more) { r = await this.rpc('files/list_folder/continue', { cursor: r.cursor }); all.push(...r.entries); }
      // Dropbox gives each entry's own name in its real letter case, but not always its folders' names:
      // build each path from the folders' own names.
      const folderName = new Map();
      for (const e of all) if (e['.tag'] === 'folder' && e.path_lower !== top) folderName.set(e.path_lower.slice(top.length + 1), e.name);
      const shown = (rel, name) => {
        const parts = rel.split('/'), out = [];
        let acc = '';
        for (let i = 0; i < parts.length - 1; i++) { acc = acc ? acc + '/' + parts[i] : parts[i]; out.push(folderName.get(acc) || parts[i]); }
        out.push(name);
        return out.join('/');
      };
      for (const e of all) {
        if (!e.path_lower.startsWith(top + '/')) continue;
        const rel = e.path_lower.slice(top.length + 1);
        if (e['.tag'] === 'folder') dirs.set(rel, { path: shown(rel, e.name) });
        else if (e['.tag'] === 'file') files.set(rel, { path: shown(rel, e.name), rev: e.rev });
      }
      return { files, dirs };
    },
    async download(dirName, f) {
      const res = await call('https://content.dropboxapi.com/2/files/download', { method: 'POST', headers: { 'Dropbox-API-Arg': hdr({ path: '/' + dirName + '/' + f.path }) } });
      if (!res.ok) throw await failed(res, 'downloading "' + f.path + '"');
      return res.text();
    },
    /* Over `f` (the cloud's file, which must still be the rev seen) or as a new file. */
    async upload(dirName, path, text, f) {
      const arg = { path: '/' + dirName + '/' + (f ? f.path : path), mode: f ? { '.tag': 'update', update: f.rev } : 'add', autorename: false, mute: true, strict_conflict: true };
      const res = await call('https://content.dropboxapi.com/2/files/upload', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': hdr(arg) }, body: new Blob([text]) });
      if (res.status === 409) throw conflict();
      if (!res.ok) throw await failed(res, 'uploading "' + path + '"');
      return { rev: (await res.json()).rev };
    },
    async remove(dirName, f) {   // Dropbox keeps deleted files for 30 days: they can be restored there
      try { await this.rpc('files/delete_v2', { path: '/' + dirName + '/' + f.path, parent_rev: f.rev }); }
      catch (e) { if (e.status === 409 && /not_found/.test(e.body)) return; if (e.status === 409) throw conflict(); throw e; }
    },
    async mkdir(dirName, path) {
      try { await this.rpc('files/create_folder_v2', { path: '/' + dirName + (path ? '/' + path : ''), autorename: false }); }
      catch (e) { if (!(e.status === 409 && /conflict/.test(e.body))) throw e; }
    },
    async rmdir(dirName, d) {
      try { await this.rpc('files/delete_v2', { path: '/' + dirName + '/' + d.path }); }
      catch (e) { if (!(e.status === 409 && /not_found/.test(e.body))) throw e; }
    },
    async account() { const a = await this.rpc('users/get_current_account'); return a.email || (a.name && a.name.display_name) || ''; },
    async revoke() { try { await call('https://api.dropboxapi.com/2/auth/token/revoke', { method: 'POST' }); } catch (e) {} },
  };

  /* Sign in: a window with Dropbox's page, which sends the user back to this app with a code.
     That window (or this one, after a full-page visit) trades the code for the sign-in. Installed
     on an iPhone or iPad, the app has no second window to give, so it goes there and back itself. */
  async function dropboxSignIn(quiet) {
    if (!ready('dropbox')) return;
    const popup = IOS && standalone() ? null : window.open('', 'cl-auth', 'width=560,height=720');   // opened now, while the tap still counts
    if (quiet && !popup) return;                       // reconnecting by itself: never leave the app for Dropbox's page
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
    localStorage.setItem('chl.syncPkce', JSON.stringify({ verifier, state, popup: !!popup, redirect: redirectUri() }));
    const url = 'https://www.dropbox.com/oauth2/authorize?' + new URLSearchParams({
      client_id: DROPBOX_KEY, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256',
      redirect_uri: redirectUri(), token_access_type: 'offline', state,
    });
    if (popup) popup.location.href = url; else location.assign(url);
  }
  /* Coming back from Dropbox's page: ?code=…&state=… (or ?error=…). */
  async function dropboxReturn() {
    const q = new URLSearchParams(location.search);
    if (!q.has('state') || !(q.has('code') || q.has('error'))) return false;
    let pk = null;
    try { pk = JSON.parse(localStorage.getItem('chl.syncPkce')); } catch (e) {}
    if (!pk || pk.state !== q.get('state')) return false;
    localStorage.removeItem('chl.syncPkce');
    history.replaceState(null, '', location.pathname + location.hash);
    authWindow = pk.popup;
    if (!q.has('code')) { if (!pk.popup) whenReady(() => host.toast(tr('syncCancelled'), null, null, 6000)); else window.close(); return true; }
    try {
      const t = await dropboxToken({ grant_type: 'authorization_code', code: q.get('code'), code_verifier: pk.verifier, redirect_uri: pk.redirect });
      auth = { provider: 'dropbox', access: t.access_token, exp: Date.now() + t.expires_in * 1000, refresh: t.refresh_token, account: '' };
      try { auth.account = await dropbox.account(); } catch (e) {}
      await saveAuth();
      try { localStorage.setItem('chl.syncPing', String(Date.now())); } catch (e) {}   // tells the window that asked
      if (pk.popup) { window.close(); whenReady(() => host.toast(tr('syncClose'), null, null, 60000)); return true; }
      whenReady(connected);
    } catch (e) {
      whenReady(() => host.report(tr('syncSignInFail'), 'Dropbox', e));
    }
    return true;
  }

  /* ---- Google Drive -------------------------------------------------------------
     Sign-in: Google's own sign-in script, in a popup. With the drive.file permission the app sees
     only the files and folders it made, so everything lives in one "Whiteboard" folder in My Drive.
     A browser-only app gets an hour-long sign-in and no way to renew it unseen, so after an hour
     it is renewed at the user's next tap anywhere in the app (see "Reconnecting by itself"). */
  const DRIVE = 'https://www.googleapis.com/drive/v3/files', UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  const FOLDER = 'application/vnd.google-apps.folder';
  let gisP = null;
  function loadGoogle() {
    if (!gisP) gisP = new Promise((res, rej) => {
      if (window.google && google.accounts && google.accounts.oauth2) return res();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res();
      s.onerror = () => { gisP = null; rej(new Error('Google’s sign-in could not be loaded')); };
      document.head.appendChild(s);
    });
    return gisP;
  }
  const googleReady = () => !!(window.google && google.accounts && google.accounts.oauth2);
  /* Must run straight from a tap: the popup is opened at once. */
  function googleToken(hint) {
    return new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT, scope: GOOGLE_SCOPE, login_hint: hint || undefined, prompt: hint ? '' : 'select_account',
        callback: (r) => {
          if (r.error) return reject(new Error(r.error_description || r.error));
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, GOOGLE_SCOPE)) return reject(new Error(tr('syncDriveScope')));
          resolve(r);
        },
        error_callback: (e) => reject(Object.assign(new Error(e.message || e.type || 'cancelled'), { cancelled: e.type === 'popup_closed' })),
      });
      client.requestAccessToken();
    });
  }
  async function googleSignIn(again, quiet) {
    if (!ready('google')) return;
    if (!googleReady()) { loadGoogle().catch(() => {}); if (!quiet) host.toast(tr('syncTryAgain'), null, null, 5000); return; }
    let r;
    try { r = await googleToken(again && auth ? auth.account : ''); }
    catch (e) { if (!e.cancelled && !quiet) host.report(tr('syncSignInFail'), 'Google Drive', e); return; }
    const before = auth && auth.provider === 'google' ? auth : null;
    auth = { provider: 'google', access: r.access_token, exp: Date.now() + Number(r.expires_in) * 1000, account: before ? before.account : '', rootId: before ? before.rootId : '' };
    try { auth.account = await google_.account(); } catch (e) {}
    await saveAuth();
    expiredSaid = false; reTries = 0;
    if (before) { setStatus({ phase: 'idle' }); syncNow(); } else connected();
  }
  const google_ = {
    id: 'google',
    async json(url, opt, what) {
      const res = await call(url, opt || {});
      if (!res.ok) throw await failed(res, what);
      return res.status === 204 ? null : res.json();
    },
    async account() { const a = await this.json('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {}, 'reading the account'); return a.user.emailAddress || ''; },
    /* Once per sync: every file the app can see (only its own), and the "Whiteboard" folder. */
    async begin() {
      const all = [];
      let page = '';
      do {
        const q = new URLSearchParams({ q: 'trashed = false', fields: 'nextPageToken, files(id, name, mimeType, parents, md5Checksum, modifiedTime)', pageSize: '1000', spaces: 'drive' });
        if (page) q.set('pageToken', page);
        const r = await this.json(DRIVE + '?' + q, {}, 'listing Google Drive');
        all.push(...r.files); page = r.nextPageToken;
      } while (page);
      if (!all.some((f) => f.id === auth.rootId && f.mimeType === FOLDER)) {
        const q = new URLSearchParams({ q: `name = 'Chemistry Lab' and mimeType = '${FOLDER}' and 'root' in parents and trashed = false`, fields: 'files(id)', orderBy: 'createdTime' });
        const found = (await this.json(DRIVE + '?' + q, {}, 'finding the Chemistry Lab folder')).files[0];
        auth.rootId = found ? found.id : (await this.json(DRIVE + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Chemistry Lab', mimeType: FOLDER, parents: ['root'] }) }, 'creating the Chemistry Lab folder')).id;
        await saveAuth();
      }
      this.kids = new Map();
      for (const f of all) for (const p of f.parents || []) { if (!this.kids.has(p)) this.kids.set(p, []); this.kids.get(p).push(f); }
      this.ids = {};
    },
    list(dirName) {
      const files = new Map(), dirs = new Map(), ids = (this.ids[dirName] = new Map());
      // Drive allows two items of the same name side by side: the newest one counts.
      const newestFirst = (list) => list.slice().sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime)));
      const top = newestFirst(this.kids.get(auth.rootId) || []).find((f) => f.mimeType === FOLDER && f.name.toLowerCase() === dirName.toLowerCase());
      if (!top) return { files, dirs };
      ids.set('', top.id);
      const walk = (id, rel, shown, depth) => {
        for (const f of newestFirst(this.kids.get(id) || [])) {
          const key = (rel ? rel + '/' : '') + f.name.toLowerCase(), p = (shown ? shown + '/' : '') + f.name;
          if (f.mimeType === FOLDER) { if (dirs.has(key) || depth > 20) continue; dirs.set(key, { path: p, id: f.id }); ids.set(key, f.id); walk(f.id, key, p, depth + 1); }
          else if (!files.has(key) && !dirs.has(key)) files.set(key, { path: p, rev: f.md5Checksum || f.modifiedTime, id: f.id });
        }
      };
      walk(top.id, '', '', 0);
      return { files, dirs };
    },
    /* The id of the folder at `path` ('' = the collection's folder), made when missing. */
    async folder(dirName, path) {
      const ids = this.ids[dirName], key = path.toLowerCase();
      if (ids.has(key)) return ids.get(key);
      const i = path.lastIndexOf('/');
      const parent = !path ? auth.rootId : await this.folder(dirName, i < 0 ? '' : path.slice(0, i));
      const f = await this.json(DRIVE + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: path ? path.slice(i + 1) : dirName, mimeType: FOLDER, parents: [parent] }) }, 'creating a folder');
      ids.set(key, f.id);
      return f.id;
    },
    async download(dirName, f) {
      const res = await call(DRIVE + '/' + f.id + '?alt=media', {});
      if (!res.ok) throw await failed(res, 'downloading "' + f.path + '"');
      return res.text();
    },
    async upload(dirName, path, text, f) {
      if (f) {
        // Drive can't refuse an upload over a file that changed meanwhile, so check just before.
        const now = await this.json(DRIVE + '/' + f.id + '?fields=md5Checksum,modifiedTime,trashed', {}, 'checking "' + path + '"');
        if (now.trashed || (now.md5Checksum || now.modifiedTime) !== f.rev) throw conflict();
        const r = await this.json(UPLOAD + '/' + f.id + '?uploadType=media&fields=id,md5Checksum', { method: 'PATCH', headers: { 'Content-Type': 'application/octet-stream' }, body: new Blob([text]) }, 'uploading "' + path + '"');
        return { rev: r.md5Checksum, id: r.id };
      }
      const i = path.lastIndexOf('/'), parent = await this.folder(dirName, i < 0 ? '' : path.slice(0, i));
      const b = 'wb' + Math.random().toString(36).slice(2);
      const meta = { name: path.slice(i + 1), parents: [parent] };
      const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/octet-stream\r\n\r\n`, text, `\r\n--${b}--`]);
      const r = await this.json(UPLOAD + '?uploadType=multipart&fields=id,md5Checksum', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body }, 'uploading "' + path + '"');
      return { rev: r.md5Checksum, id: r.id };
    },
    async trash(id, what) {        // to Drive's bin, where it can be restored for 30 days
      const res = await call(DRIVE + '/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
      if (!res.ok && res.status !== 404) throw await failed(res, what);
    },
    async remove(dirName, f) { await this.trash(f.id, 'deleting "' + f.path + '"'); },
    async mkdir(dirName, path) { await this.folder(dirName, path); },
    async rmdir(dirName, d) { if (d.id) await this.trash(d.id, 'deleting "' + d.path + '"'); },
    async revoke() { try { if (googleReady() && auth.access) google.accounts.oauth2.revoke(auth.access, () => {}); } catch (e) {} },
  };
  const PROVIDERS = { dropbox, google: google_ };

  /* ---- The device's side ----------------------------------------------------------- */
  const hashes = new Map();   // "mode:path" → { size, mod, hash }: a file unchanged on disk isn't read again
  async function hashOf(key, file) {
    const c = hashes.get(key);
    if (c && file.lastModified && c.size === file.size && c.mod === file.lastModified) return c.hash;
    const hash = fingerprint(await file.text());
    hashes.set(key, { size: file.size, mod: file.lastModified, hash });
    return hash;
  }
  async function scanLocal(root, col) {
    const files = new Map(), dirs = new Map();
    const walk = async (dir, rel, shown, depth) => {
      for await (const [name, h] of dir.entries()) {
        const key = (rel ? rel + '/' : '') + name.toLowerCase(), p = (shown ? shown + '/' : '') + name;
        if (h.kind === 'directory') { if (depth > 20) continue; dirs.set(key, { path: p }); await walk(h, key, p, depth + 1); }
        else if (name === INDEX || name.toLowerCase().endsWith(col.ext)) files.set(key, { path: p, hash: await hashOf(col.mode + ':' + key, await h.getFile()) });
      }
    };
    await walk(root, '', '', 0);
    return { files, dirs };
  }
  const split = (p) => { const i = p.lastIndexOf('/'); return [i < 0 ? '' : p.slice(0, i), p.slice(i + 1)]; };
  async function localDir(root, path, create) {
    let d = root;
    for (const n of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(n, { create: !!create });
    return d;
  }
  async function readLocal(root, path) { const [d, n] = split(path); return (await (await (await localDir(root, d)).getFileHandle(n)).getFile()).text(); }
  async function writeLocal(root, path, text) {
    const [d, n] = split(path), dir = await localDir(root, d, true);
    const w = await (await dir.getFileHandle(n, { create: true })).createWritable();
    await w.write(text); await w.close();
    return dir;
  }
  async function freeName(dir, base, ext) {
    const used = new Set();
    for await (const n of dir.keys()) used.add(n.toLowerCase());
    let name = base + ext;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} (${i})${ext}`;
    return name;
  }
  /* The device's own letter case for folders it already has, so a cloud path never makes a twin folder. */
  function localPath(L, remotePath) {
    const parts = remotePath.split('/'), out = [];
    let k = '';
    parts.forEach((n, i) => {
      k = k ? k + '/' + n.toLowerCase() : n.toLowerCase();
      const known = i < parts.length - 1 ? L.dirs.get(k) : L.files.get(k);
      out.push(known ? split(known.path)[1] : n);
    });
    return out.join('/');
  }
  /* Changed on both sides: the cloud's version is kept beside this one, under a new name and title. */
  async function keepCopy(root, path, text, col) {
    const [d, n] = split(path), dir = await localDir(root, d, true), stem = n.slice(0, -col.ext.length);
    let title = tr('syncCopyName', { t: stem }), out = text;
    try {
      const doc = WB.parse(text);
      title = tr('syncCopyName', { t: doc.title && doc.title !== 'Untitled' ? doc.title : stem });
      doc.title = title; out = WB.serialize(doc, doc.view);
    } catch (e) {}
    const name = await freeName(dir, WB.gallery._clean(title), col.ext);
    await writeLocal(root, (d ? d + '/' : '') + name, out);
  }
  /* Folder names and colours changed on both sides: keep every entry, this device's where both have one. */
  function mergeIndex(theirs, mine) {
    let a = {}, b = {};
    try { a = JSON.parse(theirs) || {}; } catch (e) {}
    try { b = JSON.parse(mine) || {}; } catch (e) {}
    return JSON.stringify({ ...a, ...b }, null, 1);
  }
  /* The board on screen came from a file that was just replaced by a newer one from the cloud. */
  async function boardArrived(root, path, text) {
    const ref = WB.gallery.ref;
    if (!ref || !host) return;
    const [d, n] = split(path);
    if (n.toLowerCase() !== ref.name.toLowerCase()) return;
    let dir;
    try { dir = await localDir(root, d); if (!(await ref.dir.isSameEntry(dir))) return; } catch (e) { return; }
    const gref = { dir, name: n };
    if (host.reloadBoard(text, gref)) return;            // nothing unsaved on it: shown at once
    host.toast(tr('syncBoardChanged'), tr('syncLoad'), () => host.loadBoard(text, gref), 15000);
  }

  /* ---- One sync of one collection ---------------------------------------------------- */
  /* Which gallery this is: 'virtual' (kept in the database), 'browser' (the browser's private files)
     or the chosen folder itself (a handle, which the database can keep). */
  async function rootTag(root) {
    if (!(typeof FileSystemHandle !== 'undefined' && root instanceof FileSystemHandle)) return 'virtual';
    try { if (await (await navigator.storage.getDirectory()).resolve(root)) return 'browser'; } catch (e) {}
    return root;
  }
  async function sameRoot(saved, root) {
    if (typeof saved === 'string') return saved === (await rootTag(root));
    try { return !!saved && typeof saved.isSameEntry === 'function' && (await saved.isSameEntry(root)); } catch (e) { return false; }
  }
  async function syncOne(P, col) {
    const root = await WB.gallery.rootFor(col.mode);
    if (!root) return { setup: true };                   // no gallery on this device yet: nowhere to put anything
    const bkey = 'sync:' + P.id + ':' + col.mode;
    let base = await kv().get(bkey);
    // Another gallery folder than at the last sync: what it lacks wasn't deleted. Start over by merging.
    if (!base || !(await sameRoot(base.root, root))) base = { files: {}, dirs: {} };
    base.root = await rootTag(root);
    const L = await scanLocal(root, col), R = await P.list(col.dir);
    // A side that suddenly holds nothing while the last sync saw several files was more likely lost
    // (browser data cleared, cloud folder removed) than emptied by hand: merge instead of deleting.
    if (Object.keys(base.files).length >= 3 && (!L.files.size || !R.files.size)) base = { root: base.root, files: {}, dirs: {} };
    const save = () => kv().set(bkey, base);
    let changedHere = false;

    for (const k of new Set([...L.files.keys(), ...R.files.keys(), ...Object.keys(base.files)])) {
      const l = L.files.get(k), r = R.files.get(k), b = base.files[k];
      const lc = l ? !b || b.hash !== l.hash : !!b;     // changed (or deleted) here since the last sync
      const rc = r ? !b || b.rev !== r.rev : !!b;       // changed (or deleted) in the cloud
      let act = null;
      if (l && r) act = lc && rc ? 'both' : lc ? 'up' : rc ? 'down' : null;
      else if (l) act = b && !lc ? 'delHere' : 'up';     // gone from the cloud: deleted there, unless changed here since
      else if (r) act = b && !rc ? 'delThere' : 'down';  // gone from here: likewise
      else { delete base.files[k]; continue; }
      if (!act) continue;
      // Before touching the device's copy, make sure it is still what was scanned (not saved again just now).
      const stillSame = async () => { try { return fingerprint(await readLocal(root, l.path)) === l.hash; } catch (e) { return false; } };
      try {
        if (act === 'up') {
          const text = await readLocal(root, l.path);
          if (fingerprint(text) !== l.hash) { again = true; continue; }
          const res = await P.upload(col.dir, l.path, text, r);
          base.files[k] = { hash: l.hash, rev: res.rev };
          R.files.set(k, { path: r ? r.path : l.path, rev: res.rev, id: res.id || (r && r.id) });
        } else if (act === 'down') {
          if (l && !(await stillSame())) { again = true; continue; }
          const text = await P.download(col.dir, r), path = l ? l.path : localPath(L, r.path);
          await writeLocal(root, path, text);
          base.files[k] = { hash: fingerprint(text), rev: r.rev };
          L.files.set(k, { path, hash: base.files[k].hash });
          changedHere = true;
          if (col.mode === 'boards') await boardArrived(root, path, text);
        } else if (act === 'delHere') {
          if (!(await stillSame())) { again = true; continue; }
          const [d, n] = split(l.path);
          await (await localDir(root, d)).removeEntry(n);
          L.files.delete(k); delete base.files[k];
          changedHere = true;
        } else if (act === 'delThere') {
          await P.remove(col.dir, r);
          R.files.delete(k); delete base.files[k];
        } else {                                           // changed on both sides
          const theirs = await P.download(col.dir, r);
          if (fingerprint(theirs) === l.hash) { base.files[k] = { hash: l.hash, rev: r.rev }; await save(); continue; }
          const mine = await readLocal(root, l.path);
          if (fingerprint(mine) !== l.hash) { again = true; continue; }
          if (split(l.path)[1] === INDEX) {
            const merged = mergeIndex(theirs, mine);
            await writeLocal(root, l.path, merged);
            base.files[k] = { hash: fingerprint(merged), rev: (await P.upload(col.dir, l.path, merged, r)).rev };
          } else {
            await keepCopy(root, l.path, theirs, col);
            base.files[k] = { hash: l.hash, rev: (await P.upload(col.dir, l.path, mine, r)).rev };
            again = true;                                  // the copy goes up on the next round
          }
          changedHere = true;
        }
        await save();
      } catch (e) {
        // Changed in the cloud meanwhile, or the file here was renamed or deleted while syncing: next round.
        if (e.conflict || e.name === 'NotFoundError') { again = true; continue; }
        throw e;
      }
    }

    // Folders, after their files: deleted ones deepest first, new ones shallowest first.
    const dkeys = [...new Set([...L.dirs.keys(), ...R.dirs.keys(), ...Object.keys(base.dirs)])];
    const depth = (k) => k.split('/').length;
    const holds = (map, k) => { for (const x of map.keys()) if (x.startsWith(k + '/')) return true; return false; };
    // A folder moved or removed here while syncing: left for the next round.
    const gone = (e) => { if (e.name !== 'NotFoundError') throw e; again = true; };
    for (const k of dkeys.slice().sort((a, b) => depth(b) - depth(a))) try {
      const l = L.dirs.get(k), r = R.dirs.get(k), had = !!base.dirs[k];
      if (l && r) { base.dirs[k] = 1; continue; }
      if (!l && !r) { delete base.dirs[k]; continue; }
      if (had && l && !holds(L.files, k) && !holds(L.dirs, k)) {         // removed in the cloud and empty here
        const [d, n] = split(l.path), parent = await localDir(root, d);
        let empty = true;
        for await (const x of (await parent.getDirectoryHandle(n)).keys()) { if (x) { empty = false; break; } }   // other files of the user's: keep it
        if (empty) { await parent.removeEntry(n); L.dirs.delete(k); delete base.dirs[k]; changedHere = true; }
      } else if (had && r && !holds(R.files, k) && !holds(R.dirs, k)) {  // removed here and empty in the cloud
        await P.rmdir(col.dir, r); R.dirs.delete(k); delete base.dirs[k];
      }
    } catch (e) { gone(e); }
    for (const k of dkeys.slice().sort((a, b) => depth(a) - depth(b))) try {
      const l = L.dirs.get(k), r = R.dirs.get(k);
      if (l && !r) { await P.mkdir(col.dir, l.path); R.dirs.set(k, { path: l.path }); base.dirs[k] = 1; }
      else if (r && !l) { const p = localPath(L, r.path); await localDir(root, p, true); L.dirs.set(k, { path: p }); base.dirs[k] = 1; changedHere = true; }
    } catch (e) { gone(e); }
    await save();
    if (changedHere) WB.gallery.synced(col.mode);
    return {};
  }

  /* ---- Running it ---------------------------------------------------------------------- */
  function syncNow() {
    if (!auth || !usable || authWindow) return Promise.resolve();
    if (running) { again = true; return running; }
    running = (async () => {
      let rounds = 0;
      do {
        again = false;
        if (!navigator.onLine) { setStatus({ phase: 'offline' }); break; }
        setStatus({ phase: 'syncing' });
        // The board on screen, if it is a gallery board with changes, is saved first, so they go too.
        if (host && host.beforeSync) try { await host.beforeSync(); } catch (e) { console.error('saving before sync', e); }
        try {
          let setup = false;
          const P = PROVIDERS[auth.provider];
          const run = async () => {
            if (P.begin) await P.begin();
            for (const col of WB.gallery.collections()) if ((await syncOne(P, col)).setup && col.mode === 'boards') setup = true;
          };
          // One tab at a time, when the app is open in several.
          if (navigator.locks) await navigator.locks.request('cl-sync', run); else await run();
          setStatus({ phase: 'idle', last: Date.now(), error: '', setup });
        } catch (e) {
          // Something here moved while the gallery was being read (a rename, say): simply read it again.
          if (e.name === 'NotFoundError' && rounds < 2) { again = true; continue; }
          if (e.expired) { setStatus({ phase: 'expired' }); armReconnect(); }
          else { console.error('sync', e); setStatus({ phase: 'error', error: (e && e.message) || String(e) }); }
          break;
        }
      } while (again && ++rounds < 3);
    })().finally(() => { running = null; });
    return running;
  }
  function sayExpired() {
    if (expiredSaid || !host) return;
    expiredSaid = true;
    host.toast(tr('syncExpired', { p: NAMES[auth.provider] }), tr('syncReconnect'), reconnect, 20000);
  }
  function reconnect() { if (auth && auth.provider === 'google') googleSignIn(true); else dropboxSignIn().catch((e) => host.report(tr('syncSignInFail'), 'Dropbox', e)); }
  /* ---- Reconnecting by itself -------------------------------------------------------------
     A sign-in that ran out (Google's after an hour; a test app's after some hours) is renewed
     without asking: at the user's next tap anywhere in the app (a sign-in window may only open
     from a tap), the provider's window opens and, as the app was allowed before, closes again by
     itself. A few tries at most, minutes apart; after that syncing stays paused, and Settings and
     the cloud beside the board's name offer Reconnect. Installed on an iPhone or iPad, Dropbox's
     page would take over the whole app, so there it asks as before. */
  let armed = null, reTries = 0, reTimer = 0;
  function armReconnect() {
    if (!auth || armed || !host) return;
    if (auth.provider === 'dropbox' && IOS && standalone()) return sayExpired();
    if (reTries >= 3) return;
    if (auth.provider === 'google') loadGoogle().catch(() => {});
    const go = () => {
      if (!auth || status.phase !== 'expired') return disarm();
      if (auth.provider === 'google' && !googleReady()) return;        // not loaded yet: the next tap
      disarm(); reTries++;
      if (auth.provider === 'google') googleSignIn(true, true);
      else dropboxSignIn(true).catch(() => {});
      clearTimeout(reTimer);
      reTimer = setTimeout(() => { if (auth && status.phase === 'expired') armReconnect(); }, 4 * 60e3);
    };
    armed = go;
    document.addEventListener('pointerup', go, true);
    document.addEventListener('keyup', go, true);
  }
  function disarm() {
    if (!armed) return;
    document.removeEventListener('pointerup', armed, true);
    document.removeEventListener('keyup', armed, true);
    armed = null;
  }
  /* Something in the gallery changed on this device: sync a moment later (several changes, one sync). */
  function touch() {
    if (!auth) return;
    clearTimeout(touchTimer);
    touchTimer = setTimeout(() => { if (status.phase !== 'expired') syncNow(); }, 2500);
  }
  /** Is there an account of the app's own at the provider yet? */
  const ready = (p) => { const k = p === 'google' ? GOOGLE_CLIENT : DROPBOX_KEY; if (!k) host.toast('Cloud sync isn’t set up in this version yet'); return !!k; };
  function connected() {
    expiredSaid = false; reTries = 0; disarm();
    host.toast(tr('syncConnected', { p: NAMES[auth.provider] }), null, null, 5000);
    setStatus({ phase: 'idle', last: 0 });
    syncNow();
  }
  async function disconnect(quiet) {
    if (!auth) return;
    const p = auth.provider;
    await PROVIDERS[p].revoke();
    for (const col of WB.gallery.collections()) await kv().set('sync:' + p + ':' + col.mode, null);
    auth = null; hashes.clear();
    await saveAuth();
    setStatus({ phase: 'off', last: 0, error: '' });
    if (!quiet) host.toast(tr('syncDisconnected', { p: NAMES[p] }), null, null, 7000);
  }

  /* ---- What the user sees: Settings → Sync, and a line in the gallery ------------------- */
  function setStatus(s) { Object.assign(status, s); render(); }
  function ago(t) {
    const s = (Date.now() - t) / 1000;
    if (s < 45) return tr('syncJustNow');
    const rtf = new Intl.RelativeTimeFormat(WB.lang(), { numeric: 'auto' });
    return s < 3600 ? rtf.format(-Math.round(s / 60), 'minute') : s < 86400 ? rtf.format(-Math.round(s / 3600), 'hour') : rtf.format(-Math.round(s / 86400), 'day');
  }
  /* One line about the state of syncing ('' when it is off), led by the provider's name when `named`. */
  function label(named) {
    if (!auth) return '';
    const k = { syncing: 'syncing', offline: 'syncOffline', expired: 'syncPaused', error: 'syncError' }[status.phase];
    const say = k ? tr(k) : status.setup ? tr('syncSetup') : status.last ? tr('syncDone', { t: ago(status.last) }) : tr('syncOn');
    return named ? NAMES[auth.provider] + ': ' + say : say;
  }
  /* The providers' marks, and the actions' icons. */
  const ICONS = {
    dropbox: '<svg viewBox="0 0 24 24" class="sync-logo"><path fill="#0061fe" d="M6 2.5 0.5 6 6 9.5 11.5 6zm12 0L12.5 6 18 9.5 23.5 6zM0.5 13 6 16.5 11.5 13 6 9.5zm17.5-3.5L12.5 13l5.5 3.5 5.5-3.5zM6 17.8l6 3.7 6-3.7-6-3.8z"/></svg>',
    google: '<svg viewBox="0 0 24 24" class="sync-logo"><path fill="#0f9d58" d="M8.2 3.2 1 15.6l3.6 6.2 7.2-12.4z"/><path fill="#ffc107" d="M8.2 3.2h7.6L23 15.6h-7.4z"/><path fill="#4285f4" d="M4.6 21.8 8.3 15.6H23l-3.6 6.2z"/></svg>',
    // Mirrored, so its arrows point the way the icon turns while syncing (clockwise).
    sync: '<svg viewBox="0 0 24 24"><g transform="matrix(-1 0 0 1 24 0)"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20.5V16h-4.5"/></g></svg>',
    unlink: '<svg viewBox="0 0 24 24"><path d="M9.5 14.5 7.8 16.2a3 3 0 0 1-4.2-4.2l3.2-3.2a3 3 0 0 1 3.8-.4"/><path d="M14.5 9.5l1.7-1.7a3 3 0 0 1 4.2 4.2l-3.2 3.2a3 3 0 0 1-3.8.4"/><path d="M4 4l2 2M20 20l-2-2M9 3v2.5M15 21v-2.5"/></svg>',
  };
  /* A button with an icon and a label; all of a row's buttons share its width evenly. */
  const btn = (icon, text, cls, fn) => {
    const b = document.createElement('button');
    b.className = 'sync-btn ' + cls;
    b.innerHTML = ICONS[icon];
    const t = document.createElement('span'); t.textContent = text; b.appendChild(t);
    b.addEventListener('click', fn);
    return b;
  };
  /* The cloud beside the board's name, on a gallery board while syncing is on: a tick when it is
     in step, turning arrows while syncing, a plain cloud while its changes wait for the next sync,
     and an exclamation mark while syncing is paused. A tap syncs now (or reconnects). */
  const CLOUD = '<path class="sc-cloud" d="M7 18.5h10.5a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.5 9.2 4.7 4.7 0 0 0 7 18.5z"/>';
  const CLOUD_MARKS = {
    done: '<path d="m9.6 13.9 1.8 1.8 3.2-3.4"/>',
    syncing: '<g class="sc-spin"><path d="M14.6 13.2a2.6 2.6 0 1 1-.8-1.9"/><path d="M14 10v1.6h-1.6"/></g>',
    waiting: '',
    paused: '<path d="M12 11.6v2.3M12 16.1h.01"/>',
  };
  function renderCloud() {
    const el = $('#sync-cloud');
    if (!el) return;
    const show = !!auth && usable && !!WB.gallery && !!WB.gallery.ref && !(host && host.offGallery && host.offGallery());
    el.hidden = true;
    if (!show) return;
    // Only where it fits: the board's name keeps its width, and the bar stays clear of the undo bar.
    const title = $('#doc-title'), w0 = title.offsetWidth;
    el.hidden = false;
    const f = $('#bar-file').getBoundingClientRect(), v = $('#bar-view').getBoundingClientRect();
    if (title.offsetWidth < Math.min(w0 - 1, 110) || (f.right + 8 > v.left && f.bottom > v.top && v.bottom > f.top)) { el.hidden = true; return; }
    const ph = status.phase;
    const state = ph === 'syncing' ? 'syncing' : ph === 'expired' || ph === 'error' || ph === 'offline' ? 'paused' : host && host.unsaved && host.unsaved() ? 'waiting' : 'done';
    if (el.dataset.state !== state) { el.dataset.state = state; el.innerHTML = '<svg viewBox="0 0 24 24">' + CLOUD + CLOUD_MARKS[state] + '</svg>'; }
    el.title = label(true); el.setAttribute('aria-label', label(true));
  }
  function render() {
    renderCloud();
    const box = $('#sync-btns'), st = $('#sync-status');
    const g = $('#g-sync');
    if (g) g.textContent = label(true);
    if (!box || !host) return;
    box.textContent = '';
    $('#sync-note').textContent = tr(usable ? 'syncNote' : 'syncLocal');
    if (!usable) { st.textContent = ''; return; }
    st.textContent = '';
    if (!auth) {
      st.className = 'sync-off';
      st.textContent = tr('syncOff');
      box.append(btn('dropbox', tr('syncDropbox'), 'provider', () => dropboxSignIn().catch((e) => host.report(tr('syncSignInFail'), 'Dropbox', e))),
        btn('google', tr('syncDrive'), 'provider', () => googleSignIn(false)));
      return;
    }
    // Connected: the account, with its provider's mark, then what syncing is doing.
    st.className = 'sync-account';
    const mark = document.createElement('span'); mark.className = 'sync-mark'; mark.innerHTML = ICONS[auth.provider];
    const text = document.createElement('span'); text.className = 'sync-text';
    const who = document.createElement('strong');
    who.textContent = NAMES[auth.provider] + (auth.account ? ' · ' + auth.account : '');
    const line = document.createElement('span');
    line.textContent = label();
    text.append(who, line);
    if (status.phase === 'error' && status.error) { const e = document.createElement('span'); e.className = 'sync-err'; e.textContent = status.error; text.append(e); }
    st.append(mark, text);
    if (status.phase === 'expired') box.appendChild(btn('sync', tr('syncReconnect'), 'primary', reconnect));
    else box.appendChild(btn('sync', tr('syncNow'), 'primary' + (status.phase === 'syncing' ? ' busy' : ''), () => syncNow()));
    box.appendChild(btn('unlink', tr('syncDisconnect'), 'quiet', () => disconnect()));
  }

  /* Things to do once the app has started (a toast needs the app). */
  let readyFns = [];
  function whenReady(fn) { if (readyFns) readyFns.push(fn); else fn(); }

  function init(h) {
    host = h;
    const fns = readyFns; readyFns = null;
    fns.forEach((f) => f());
    render();
    const cloud = $('#sync-cloud');
    if (cloud) cloud.addEventListener('click', () => { if (status.phase === 'expired') reconnect(); else syncNow(); });
    window.addEventListener('resize', renderCloud);
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => renderCloud()); ['#bar-file', '#bar-view'].forEach((s) => ro.observe($(s))); }
    const settings = $('#settings');
    // Settings opened: show the current state, and have Google's sign-in ready for a tap.
    new MutationObserver(() => { if (settings.classList.contains('open')) { render(); if (usable) loadGoogle().catch(() => {}); } }).observe(settings, { attributes: true, attributeFilter: ['class'] });
    // Signed in from another window (the sign-in popup): pick it up.
    window.addEventListener('storage', async (e) => {
      if (e.key !== 'chl.syncPing') return;
      const was = auth;
      await loadAuth();
      if (auth && !was) connected();
      else if (auth && status.phase === 'expired') { expiredSaid = false; reTries = 0; disarm(); setStatus({ phase: 'idle' }); syncNow(); }   // reconnected in the sign-in window
      else render();
    });
    if (authWindow) return;                            // the sign-in popup itself: it only hands over and closes
    started.then(() => {
      if (!auth) return;
      if (auth.provider === 'google') loadGoogle().catch(() => {});
      setTimeout(syncNow, 1500);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && auth && status.phase !== 'expired' && Date.now() - status.last > 20e3) syncNow(); });
    window.addEventListener('online', () => { if (auth && status.phase !== 'expired') syncNow(); });
    // Changes made on other devices arrive by asking now and then, while the app is in view.
    setInterval(() => { if (!document.hidden && auth && !running && (status.phase === 'idle' || status.phase === 'offline' || status.phase === 'error')) syncNow(); }, 90e3);
  }
  const started = (async () => { if (usable && WB.gallery) { if (!(await dropboxReturn())) await loadAuth(); else if (!auth) await loadAuth(); } })().catch((e) => console.error('sync start', e));

  WB.sync = { init, touch, syncNow, label, render, renderCloud, on: () => !!auth, _test: { PROVIDERS, loadAuth, status: () => status } };
})();
