'use strict';
// Interface languages: Whiteboard's fourteen. The app is written in English; this translates what it
// shows, by the English text itself (js/lang-data.js: the texts and their translations), so no part
// of the app needs to ask for its strings by key.
//
// Everything in the page is translated as it appears or changes (a MutationObserver): text, and the
// title, aria-label, placeholder and data-tip attributes. Each node remembers its English, so the
// language can change at any time, back to English too. Texts with something in them ("Opened “{0}”")
// are matched as patterns, what fills them translated in turn where it can be. A tooltip's shortcut
// ("Select (V)") and description ("Name — what it does") are translated piece by piece.
//
// Canvases are left alone (a schematic's own texts are the user's), except those of the app's own
// panels (the oscilloscope, the instruments, the analyses), which ask for it with canvas.__l10n.
// Arabic reads right to left: the windows, menus and panels turn round; the schematic does not.
// Elements marked data-l10n="off" (and all inside them) are never touched.
(function () {
  const WB = (window.WB = window.WB || {});
  /* [code, name in its own language, name in English] — sorted by the English name (as in Whiteboard). */
  WB.LANGS = [
    ['ar', 'العربية', 'Arabic'], ['zh', '中文（普通话）', 'Chinese (Mandarin)'], ['en', 'English', 'English'], ['fr', 'Français', 'French'],
    ['de', 'Deutsch', 'German'], ['hi', 'हिन्दी', 'Hindi'], ['hu', 'Magyar', 'Hungarian'], ['it', 'Italiano', 'Italian'], ['ja', '日本語', 'Japanese'],
    ['pt', 'Português', 'Portuguese'], ['ru', 'Русский', 'Russian'], ['es', 'Español', 'Spanish'], ['tr', 'Türkçe', 'Turkish'], ['uk', 'Українська', 'Ukrainian'],
  ];
  const D = WB.L10N || { keys: [] };
  let lang = 'en', map = null, pats = [], cache = new Map();
  /* Any language's translation -> its English (a text already translated is recognised as such). */
  /* Names, the same in every language: never taken for a translation (Portuguese "Nova" is "New"). */
  const NAMES = new Set(['Nova', 'Chemistry Lab', 'Physics Lab', 'Circuit Lab', 'Whiteboard']);
  const rev = new Map();
  // (Nor an English text of the app that happens to be another language's word: "Form" is German for "Shape".)
  const own = new Set(D.keys);
  // (Not a text of one or two letters: a pin's name, “A”, is no translation of anything, however one language says “to”.)
  for (const l of Object.keys(D)) if (l !== 'keys') D[l].forEach((t, i) => { if (t && t.length > 2 && !/\{\w+\}/.test(t) && !NAMES.has(t) && !own.has(t)) rev.set(t, D.keys[i]); });
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function build() {
    map = null; pats = []; cache = new Map();
    const arr = D[lang];
    if (lang === 'en' || !arr) return;
    map = new Map();
    D.keys.forEach((k, i) => {
      const v = arr[i];
      if (!v) return;
      if (!/\{\w+\}/.test(k)) { map.set(k, v); return; }
      const names = [];
      const src = k.split(/(\{\w+\})/).map((p) => (/^\{\w+\}$/.test(p) ? (names.push(p.slice(1, -1)), '(.+?)') : esc(p))).join('');
      pats.push({ re: new RegExp('^' + src + '$', 's'), names, v, fixed: k.replace(/\{\w+\}/g, '').length });
    });
    pats.sort((a, b) => b.fixed - a.fixed);              // (the most specific first)
  }
  /** The translation of an English text (trimmed), or null. */
  function tr(t, depth = 0) {
    if (!map || !t) return null;
    const hit = map.get(t);
    if (hit !== undefined) return hit;
    if (/\s\s/.test(t)) return tr(t.replace(/\s+/g, ' '), depth);       // (spaced out for looks)
    let m = t.match(/^(.*\S) (\([^()]{1,18}\))$/);       // a shortcut in brackets
    if (m && !/[a-z]{4}/.test(m[2])) { const h = tr(m[1], depth + 1); if (h) return h + ' ' + m[2]; }
    if (t.includes(' — ')) {
      const parts = t.split(' — '), out = parts.map((p) => tr(p, depth + 1) ?? p);
      if (out.some((p, i) => p !== parts[i])) return out.join(' — ');
    }
    if (depth > 1 || t.length > 400) return null;
    for (const p of pats) {
      const mm = t.match(p.re);
      if (!mm) continue;
      return p.v.replace(/\{(\w+)\}/g, (_, n) => { const i = p.names.indexOf(n); if (i < 0) return ''; const s = mm[i + 1]; return tr(s, depth + 1) ?? s; });
    }
    return null;
  }
  /** A text as it should read now (whitespace kept), from its English. */
  function shown(en) {
    const t = en.trim();
    if (!t || !/\p{L}/u.test(t)) return en;
    const r = tr(t);
    return r == null ? en : en.replace(t, r);
  }
  /* A text's English: what the node remembers, if it still shows what it was given; else, a text it
     shows now (perhaps already a translation, then recognised as one). */
  function englishOf(cur, en, set) {
    if (en != null && cur === set) return en;
    const t = cur.trim(), back = rev.get(t);
    return back ? cur.replace(t, back) : cur;
  }
  const SKIP = 'script, style, textarea, input, code, pre, [contenteditable], [data-l10n="off"], #nv-log';   // (no text translated in these)
  const SKIP_TREE = 'script, style, code, pre, [contenteditable], [data-l10n="off"], #nv-log';             // (nothing at all; a field's placeholder and tooltip are)
  const ATTRS = ['title', 'aria-label', 'placeholder', 'data-tip'];
  function doText(n) {
    const p = n.parentElement;
    if (!p || p.closest(SKIP)) return;
    const cur = n.nodeValue, en = englishOf(cur, n.__en, n.__set), out = shown(en);
    n.__en = en; n.__set = out;
    if (out !== cur) n.nodeValue = out;
  }
  function doAttr(el, a) {
    if (!el.hasAttribute(a) || el.closest('[data-l10n="off"], #nv-log')) return;
    const cur = el.getAttribute(a), memo = el.__l10nAttr || (el.__l10nAttr = {});     // (not __l10n: on a canvas that asks for its texts to be translated)
    const en = englishOf(cur, memo[a] && memo[a][0], memo[a] && memo[a][1]), out = shown(en);
    memo[a] = [en, out];
    if (out !== cur) el.setAttribute(a, out);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 || root.closest?.(SKIP_TREE)) return;
    for (const a of ATTRS) doAttr(root, a);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP_TREE) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    let n = w.nextNode();
    while (n) {
      if (n.nodeType === 3) doText(n); else for (const a of ATTRS) if (n.hasAttribute(a)) doAttr(n, a);
      n = w.nextNode();
    }
  }
  let obs = null;
  function watch() {
    if (obs) return;
    obs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttr(m.target, m.attributeName);
      }
    });
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function direction() {
    const rtl = lang === 'ar';
    document.documentElement.lang = lang;
    for (const el of document.querySelectorAll('.sheet, .menu, #toast, #sel-bar, #inspector, .instr, #nova, #scope .scope-head')) el.dir = rtl ? 'rtl' : '';
  }

  /* The app's own canvases: their texts too. */
  const P = CanvasRenderingContext2D.prototype, fill = P.fillText, measure = P.measureText;
  const ctr = (ctx, t) => {
    if (!map || typeof t !== 'string' || !(ctx.canvas.__l10n || ctx.__l10n) || !/[A-Za-z]/.test(t)) return t;
    let r = cache.get(t);
    if (r === undefined) { r = shown(t); if (cache.size > 4000) cache.clear(); cache.set(t, r); }
    return r;
  };
  P.fillText = function (t, ...a) { return fill.call(this, ctr(this, t), ...a); };
  P.measureText = function (t) { return measure.call(this, ctr(this, t)); };

  /** The best of these languages for this device's preferences. */
  WB.systemLang = function () {
    for (const l of navigator.languages || [navigator.language || 'en']) {
      const code = String(l).toLowerCase().split('-')[0];
      if (code === 'en' || D[code]) return code;
    }
    return 'en';
  };
  WB.lang = () => lang;
  WB.l10n = {
    /** Switch to a language (code; '' or unknown: English) and translate everything showing. */
    set(code) {
      lang = code && (code === 'en' || D[code]) ? code : 'en';
      build();
      const go = () => { walk(document.body); watch(); direction(); };
      if (document.body) go(); else addEventListener('DOMContentLoaded', go, { once: true });
      return lang;
    },
    /** One text in the current language (its English when there is none). */
    t: (s) => shown(String(s)),
    refresh: () => { direction(); },
  };
})();
