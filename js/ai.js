/* AI with the user's own key: the settings part of Whiteboard's js/ai.js (providers, the key, the
   model and the list of models a key can use). There is no Chemistry Lab server: the browser calls the
   provider directly, and the key stays in this browser's storage (localStorage "chl.ai"), never in
   scenes, files or share links. Used by Nova (js/nova.js). */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});

  const PROVIDERS = {
    gemini: { name: 'Google Gemini', model: 'gemini-flash-lite-latest', keyUrl: 'https://aistudio.google.com/apikey' },
    openai: { name: 'OpenAI', model: 'gpt-5-mini', keyUrl: 'https://platform.openai.com/api-keys' },
    anthropic: { name: 'Anthropic Claude', model: 'claude-opus-5-5', keyUrl: 'https://console.anthropic.com/settings/keys' },
    custom: { name: 'OpenAI-compatible', model: '', keyUrl: '' },
  };
  const KEY = 'chl.ai';
  function load() {
    let c = {};
    try { c = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
    return { provider: PROVIDERS[c.provider] ? c.provider : 'gemini', keys: c.keys || {}, models: c.models || {}, baseUrl: c.baseUrl || '' };
  }
  let cfg = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} }

  const ai = {
    PROVIDERS,
    get: () => cfg,
    set(patch) { cfg = Object.assign(cfg, patch); save(); },
    setKey(p, k) { cfg.keys[p] = k; save(); },
    setModel(p, m) { cfg.models[p] = m; save(); },
    model: (p = cfg.provider) => (cfg.models[p] || PROVIDERS[p].model || '').trim(),
    key: (p = cfg.provider) => (cfg.keys[p] || '').trim(),
    ready: () => !!(ai.key() || cfg.provider === 'custom') && !!ai.model() && (cfg.provider !== 'custom' || !!cfg.baseUrl),
    forget() { cfg.keys = {}; save(); },
  };

  const base = () => (cfg.baseUrl || '').replace(/\/+$/, '');
  async function fail(res) {
    let msg = '';
    try { const j = await res.json(); msg = (j.error && (j.error.message || j.error.type || j.error)) || j.message || ''; } catch (e) {}
    const err = new Error(typeof msg === 'string' && msg ? msg : 'HTTP ' + res.status);
    err.status = res.status;
    throw err;
  }

  /* Claude models that take output_config.effort, and the server-side refusal fallback (as in Whiteboard). */
  const claudeNew = (m) => /^claude-(opus-5|sonnet-5|haiku-5|fable-5|opus-4-[678]|sonnet-4-6)/.test(m);
  const claudeFallback = (m) => /^claude-(opus-5-5|opus-5$|sonnet-5-5|fable-5-[12])/.test(m);

  /* A conversation (Nova, js/nova.js): turns [{ role: 'user' | 'assistant', text }],
     oldest first, ending with the user's; `pic` (a data: URL, PNG or JPEG, or a list of them) goes
     with that last turn.
     Asks for a JSON reply where the provider can be told to. Returns the reply text. */
  ai.chat = async function (system, turns, pic, signal) {
    const p = cfg.provider, key = ai.key(), model = ai.model();
    // Strict alternation, starting with the user (Anthropic and Gemini require it).
    const list = [];
    for (const t of turns) {
      const role = t.role === 'assistant' ? 'assistant' : 'user';
      if (!list.length && role !== 'user') continue;
      if (list.length && list[list.length - 1].role === role) list[list.length - 1].text += '\n\n' + t.text;
      else list.push({ role, text: String(t.text) });
    }
    if (!list.length || list[list.length - 1].role !== 'user') throw new Error('nothing to ask');
    const pics = (Array.isArray(pic) ? pic : pic ? [pic] : []).map((u) => ({ url: u, mime: u.slice(5, u.indexOf(';')), data: u.split(',')[1] }));
    const last = list.length - 1;
    if (p === 'gemini') {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: list.map((t, i) => ({ role: t.role === 'assistant' ? 'model' : 'user',
            parts: (i === last ? pics.map((q) => ({ inline_data: { mime_type: q.mime, data: q.data } })) : []).concat([{ text: t.text }]) })),
          generationConfig: { responseMimeType: 'application/json' },
        }),
      });
      if (!res.ok) await fail(res);
      const j = await res.json(), cand = j.candidates && j.candidates[0];
      if (!cand || !cand.content) throw new Error((j.promptFeedback && j.promptFeedback.blockReason) || 'no answer');
      return cand.content.parts.map((q) => q.text || '').join('');
    }
    if (p === 'anthropic') {
      const body = {
        model, max_tokens: 16000, system,
        messages: list.map((t, i) => ({ role: t.role,
          content: (i === last ? pics.map((q) => ({ type: 'image', source: { type: 'base64', media_type: q.mime, data: q.data } })) : []).concat([{ type: 'text', text: t.text }]) })),
      };
      const headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
      if (claudeNew(model)) body.output_config = { effort: 'medium' };      // explaining maths deserves some thought, but a chat must stay quick
      if (claudeFallback(model)) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
      const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal, headers, body: JSON.stringify(body) });
      if (!res.ok) await fail(res);
      const j = await res.json();
      if (j.stop_reason === 'refusal') throw new Error('the model declined this request');
      return (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    }
    const url = p === 'openai' ? 'https://api.openai.com/v1/chat/completions' : base() + '/chat/completions';
    const body = {
      model,
      messages: [{ role: 'system', content: system }].concat(list.map((t, i) => ({ role: t.role,
        content: i === last && pics.length ? [{ type: 'text', text: t.text }].concat(pics.map((q) => ({ type: 'image_url', image_url: { url: q.url } }))) : t.text }))),
    };
    if (p === 'openai') body.response_format = { type: 'json_object' };
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers.Authorization = 'Bearer ' + key;
    const res = await fetch(url, { method: 'POST', signal, headers, body: JSON.stringify(body) });
    if (!res.ok) await fail(res);
    const j = await res.json(), m = j.choices && j.choices[0] && j.choices[0].message;
    if (!m) throw new Error('no answer');
    if (m.refusal) throw new Error(m.refusal);
    return typeof m.content === 'string' ? m.content : (m.content || []).map((q) => q.text || '').join('');
  };

  function json(text) {
    const t = String(text).replace(/```(?:json)?/gi, '');
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b < a) throw new Error('the reply was not understood');
    return JSON.parse(repair(t.slice(a, b + 1)));
  }
  /* Models write LaTeX into JSON strings with single backslashes. Some of those are invalid JSON
     (\O, \(, \,), which makes the whole reply unreadable, and some are worse: valid escapes that
     quietly change the maths (\frac becomes a form feed and "rac", \times a tab and "imes", \nu a
     line break and "u"). So a backslash before a LaTeX command, or before anything JSON doesn't
     know, is taken literally; raw line breaks inside strings and trailing commas are fixed too. */
  const TEX_CMDS = new Set(('frac dfrac tfrac text textbf textit textrm times theta Theta tau tan tanh to top triangle tilde therefore ' +
    'beta bar bf big Big bigcirc binom boxed bot bullet backslash because ' +
    'nabla ne neq nu not ni neg nleq ngeq notin newline ' +
    'rho right rightarrow Rightarrow rm rangle rfloor rceil rvert ' +
    'forall flat frown').split(' '));
  function repair(s) {
    let out = '', inStr = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (!inStr) {
        if (ch === '"') inStr = true;
        else if (ch === ',') { const rest = /^\s*[}\]]/.exec(s.slice(i + 1)); if (rest) continue; }   // trailing comma
        out += ch;
        continue;
      }
      if (ch === '"') { inStr = false; out += ch; continue; }
      if (ch === '\\') {
        const c = s[i + 1] || '';
        if (c === '"' || c === '\\' || c === '/') { out += ch + c; i++; continue; }
        if (c === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) { out += s.slice(i, i + 6); i += 5; continue; }
        const word = (/^[a-zA-Z]+/.exec(s.slice(i + 1)) || [''])[0];
        if (word && (TEX_CMDS.has(word) || !'bfnrt'.includes(c))) { out += '\\\\' + word; i += word.length; continue; }
        if ('bfnrt'.includes(c) && c) { out += ch + c; i++; continue; }
        out += '\\\\';                             // \( \, \; and the like: a literal backslash
        continue;
      }
      const code = ch.charCodeAt(0);
      if (code < 0x20) { out += ch === '\n' ? '\\n' : ch === '\t' ? '\\t' : ch === '\r' ? '' : ' '; continue; }
      out += ch;
    }
    return out;
  }
  ai.json = json;

  /* The models this key can use, by id. */
  ai.listModels = async function () {
    const p = cfg.provider, key = ai.key();
    if (p === 'gemini') {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
      if (!res.ok) await fail(res);
      const j = await res.json();
      return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
    }
    if (p === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } });
      if (!res.ok) await fail(res);
      return ((await res.json()).data || []).map((m) => m.id);
    }
    const res = await fetch((p === 'openai' ? 'https://api.openai.com/v1' : base()) + '/models', { headers: key ? { Authorization: 'Bearer ' + key } : {} });
    if (!res.ok) await fail(res);
    return ((await res.json()).data || []).map((m) => m.id).sort();
  };

  WB.ai = ai;
})();
