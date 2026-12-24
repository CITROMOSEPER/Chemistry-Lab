'use strict';
// Nova's text as the page shows it: paragraphs, headings, lists, **bold**, *italic*, `code`, tables, links to parts
// [words](#R1), and maths in LaTeX, typeset with plain HTML (the maths is Whiteboard's own, from its js/buddy.js).
// Models mark maths in all sorts of ways: between dollars, one or two, between \( and \), \[ and \], or not at all
// (10\text{ k}\Omega): all of them are understood.
const RichText = (function () {
  const SYM = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
    lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
    times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝',
    infty: '∞', to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔', implies: '⇒', mapsto: '↦',
    sum: '∑', prod: '∏', int: '∫', oint: '∮', partial: '∂', nabla: '∇', degree: '°', circ: '∘', cdots: '⋯', ldots: '…', dots: '…', in: '∈', notin: '∉',
    subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃', angle: '∠', perp: '⊥', parallel: '∥',
    langle: '⟨', rangle: '⟩', vert: '|', mid: '|', lbrace: '{', rbrace: '}', backslash: '\\', prime: '′', therefore: '∴', because: '∵', neg: '¬', land: '∧', lor: '∨',
    quad: ' ', qquad: '  ', ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ', '%': '%', '{': '{', '}': '}', '$': '$', '#': '#', '&': '&', '_': '_', '\\': ' ' };
  const SPACED = new Set('times cdot div pm mp le leq ge geq ne neq approx equiv sim propto to rightarrow leftarrow Rightarrow Leftarrow Leftrightarrow iff implies mapsto in notin subset subseteq'.split(' '));
  const FUNCS = new Set('sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh ln log lg exp lim max min sup inf det gcd deg arg dim ker mod'.split(' '));
  const TEXTY = new Set(['text', 'textrm', 'textbf', 'textit', 'mbox', 'mathrm', 'mathbf', 'operatorname', 'mathit', 'mathsf']);
  function mathNode(src) {
    let i = 0;
    const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
    const raw = () => {                     // a {…} argument as plain text (for \text)
      while (src[i] === ' ') i++;
      if (src[i] !== '{') { const c = src[i] || ''; i++; return c; }
      let depth = 0, out = '';
      for (i++; i < src.length; i++) { const c = src[i]; if (c === '{') depth++; else if (c === '}') { if (!depth) { i++; break; } depth--; } out += c; }
      return out.replace(/\\([{}%$&_#\\ ])/g, '$1');
    };
    const arg = () => { while (src[i] === ' ') i++; const f = document.createDocumentFragment(); if (src[i] === '{') { i++; seq(f, '}'); i++; } else { const a = atom(); if (a) f.appendChild(a); } return f; };
    function seq(into, end) { while (i < src.length && src[i] !== end) { const a = atom(); if (a) into.appendChild(a); } return into; }
    function atom() {
      const c = src[i];
      if (c === '{') { i++; const s = el('span'); seq(s, '}'); i++; return s; }
      if (c === '}') { i++; return null; }
      if (c === '^' || c === '_') { i++; const e = el(c === '^' ? 'sup' : 'sub'); e.appendChild(arg()); return e; }
      if (c === '\\') {
        const m = /^\\([a-zA-Z]+|.?)/.exec(src.slice(i)); i += m[0].length;
        const n = m[1];
        if (n === 'frac' || n === 'dfrac' || n === 'tfrac') { const f = el('span', 'bp-frac'), a = el('span', 'bp-num'), b = el('span', 'bp-den'); a.appendChild(arg()); b.appendChild(arg()); f.append(a, b); return f; }
        if (n === 'sqrt') {
          let idx = '';
          if (src[i] === '[') { const j = src.indexOf(']', i); idx = src.slice(i + 1, j); i = j + 1; }
          const s = el('span', 'bp-sqrt'), r = el('span', 'bp-rad'); r.appendChild(arg());
          if (idx) { const k = el('sup'); k.textContent = idx; s.appendChild(k); }
          s.append('√', r); return s;
        }
        if (TEXTY.has(n)) { const s = el('span', 'bp-up'); s.textContent = raw(); if (n === 'textbf' || n === 'mathbf') s.style.fontWeight = '700'; return s; }
        if (n === 'overline' || n === 'bar') { const s = el('span', 'bp-over'); s.appendChild(arg()); return s; }
        if (n === 'vec' || n === 'hat' || n === 'dot' || n === 'tilde') { const s = el('span'); s.appendChild(arg()); s.append({ vec: '⃗', hat: '̂', dot: '̇', tilde: '̃' }[n]); return s; }
        if (n === 'left' || n === 'right' || n === 'big' || n === 'Big' || n === 'bigg' || n === 'Bigg' || n === 'displaystyle') { if (src[i] === '.') i++; return null; }
        if (FUNCS.has(n)) { const s = el('span', 'bp-up'); s.textContent = n; return s; }
        if (SPACED.has(n)) return document.createTextNode(' ' + SYM[n] + ' ');
        if (n in SYM) return document.createTextNode(SYM[n]);
        const s = el('span', 'bp-up'); s.textContent = n; return s;
      }
      i++;
      if (c === ' ') return null;
      if (/[a-zA-Z]/.test(c)) { const e = el('i'); e.textContent = c; return e; }
      const t = c === '-' ? '−' : c === '*' ? '·' : c === "'" ? '′' : c;
      // Operators and relations get a little room, as in typeset maths (not a sign in front: −3).
      const lead = !src.slice(0, i - 1).trim() || /[({[=,^_]\s*$/.test(src.slice(0, i - 1));
      return document.createTextNode('=<>+-*'.includes(c) && !(lead && (c === '-' || c === '+')) ? ' ' + t + ' ' : t);
    }
    const out = el('span', 'bp-math');
    seq(out, undefined);
    return out;
  }

  const KNOWN = new Set([...Object.keys(SYM), ...FUNCS, ...TEXTY, 'frac', 'dfrac', 'tfrac', 'sqrt', 'overline', 'bar', 'vec', 'hat', 'dot', 'left', 'right']);
  const isMath = (s) => /[_^]\{[^}]+\}/.test(s) || (s.match(/\\([a-zA-Z]+)/g) || []).some((c) => KNOWN.has(c.slice(1)));
  const isOp = (t) => /^(?:[=+\-*/<>≈≤≥·×−]|\\(?:cdot|times|approx|pm|leq?|geq?|div|to|Rightarrow))$/.test(t);
  const isPlain = (t) => /^[-−]?[\d.,]+(?:\\[,;:! ][A-Za-zΩµ]+)?$|^[A-Za-z](?:_\w+)?$|^\(.*\)$/.test(t);
  const HOLD = String.fromCharCode(1);
  /* Maths with no marks round it: from a LaTeX command out to the spaces round it (its {…} included), and on
     over operators to the next piece of the same formula. Gives the text with dollars put round it. */
  function markBare(s) {
    if (!isMath(s)) return s;
    const keep = [];
    s = s.replace(/\$\$[^$]+\$\$|\$(?=\S)[^$\n]*?[^$\s]\$(?!\d)|\$ [^$\n]+ \$|`[^`]*`|\[[^\]\n]*\]\([^)\s]*\)/g, (m) => { keep.push(m); return HOLD + (keep.length - 1) + HOLD; });
    const word = (j) => {                                        // where the piece that starts at j ends: at a space outside braces
      let depth = 0;
      for (; j < s.length; j++) {
        const c = s[j];
        if (c === '\\') { j++; continue; }
        if (c === '{') depth++;
        else if (c === '}') { if (!depth) break; depth--; }
        else if (!depth && (/\s/.test(c) || c === HOLD)) break;
      }
      return Math.min(j, s.length);
    };
    let out = '', i = 0;
    while (i < s.length) {
      if (s[i] === HOLD) { const e = s.indexOf(HOLD, i + 1); out += keep[+s.slice(i + 1, e)]; i = e + 1; continue; }
      const e = word(i);
      if (e === i) { out += s[i++]; continue; }
      const first = s.slice(i, e);
      let any = isMath(first), last = e;
      if (any || isPlain(first)) for (let j = e; ;) {
        while (s[j] === ' ') j++;
        const o = word(j), t = s.slice(j, o);
        if (!t || !isOp(t)) break;
        let k = o; while (s[k] === ' ') k++;
        const p = word(k), u = s.slice(k, p);
        if (!u || !(isMath(u) || isPlain(u.replace(/(?:[.,;:!?]|\*\*)+$/, '')))) break;
        any = any || isMath(u) || t[0] === '\\';
        last = j = p;
      }
      if (!any) { out += first; i = e; continue; }
      // (the bold marks and the punctuation round it stay outside)
      let t = s.slice(i, last), head = '', tail = '';
      const h = /^(?:\*\*|\((?![^)]*\)))+/.exec(t); if (h) { head = h[0]; t = t.slice(head.length); }
      for (;;) {
        const z = /(?:\*\*|[.,;:!?])$/.exec(t) || (t.endsWith(')') && !t.includes('(') && [')']);
        if (!z) break;
        tail = z[0] + tail; t = t.slice(0, -z[0].length);
      }
      out += t ? head + '$' + t + '$' + tail : head + tail;
      i = last;
    }
    return out;
  }

  const INLINE = /\[([^\]\n]+)\]\(#?([^)\s]+)\)|\$\$([^$]+)\$\$|\$((?=\S)[^$\n]*?[^$\s]|(?= )[^$\n]+ )\$(?!\d)|\*\*(.+?)\*\*(?!\*)|__([^_\n]+)__|(?<![\w*])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?!\w)|`([^`\n]+)`/g;
  function inline(el, s, depth = 0) {
    const re = new RegExp(INLINE.source, 'g');
    let i = 0, m;
    const put = (tag, text) => { const e = document.createElement(tag); if (depth < 4) inline(e, text, depth + 1); else e.textContent = text; el.appendChild(e); return e; };
    while ((m = re.exec(s))) {
      if (m.index > i) el.appendChild(document.createTextNode(s.slice(i, m.index)));
      if (m[1] !== undefined) {
        if (/^[a-z]+:|\//i.test(m[2])) put('span', m[1]);                                   // (a web address: only its words)
        else { const a = put('a', m[1]); a.href = '#'; a.dataset.ref = m[2]; }
      } else if (m[3] !== undefined || m[4] !== undefined) el.appendChild(mathNode((m[3] ?? m[4]).trim()));
      else if (m[5] !== undefined || m[6] !== undefined) put('b', m[5] ?? m[6]);
      else if (m[7] !== undefined) put('em', m[7]);
      else { const c = document.createElement('code'); c.textContent = m[8]; el.appendChild(c); }
      i = re.lastIndex;
    }
    if (i < s.length) el.appendChild(document.createTextNode(s.slice(i).replace(/\\([$%#&_{}*])/g, '$1')));
  }

  function render(text) {
    const box = document.createElement('div'), one = (m) => m.replace(/\s*\n\s*/g, ' ').trim();
    text = String(text).replace(/\r/g, '')
      .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => '\n$$' + one(m) + '$$\n')
      .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => '$' + one(m) + '$')
      .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => '$$' + one(m) + '$$');
    const lines = text.split('\n');
    let list = null, kind = '';
    const block = (tag, s, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; inline(e, markBare(s)); box.appendChild(e); };
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n], t = line.trim(), next = lines[n + 1] || '';
      if (!t) { if (!/^\s*(?:[-•*+]|\d+[.)])\s+/.test(next)) list = null; continue; }
      const li = /^\s*(?:([-•*+])|(\d+)[.)])\s+(.*)$/.exec(line);
      if (li) {
        const k = li[1] ? 'ul' : 'ol';
        if (!list || kind !== k) { list = document.createElement(k); kind = k; if (li[2]) list.start = +li[2]; box.appendChild(list); }
        const e = document.createElement('li'); inline(e, markBare(li[3])); list.appendChild(e);
        continue;
      }
      if (list && /^\s{2,}/.test(line)) { const e = list.lastChild; e.append(document.createElement('br')); inline(e, markBare(t)); continue; }
      list = null;
      if (/^```/.test(t)) {
        const code = [];
        while (++n < lines.length && !/^\s*```/.test(lines[n])) code.push(lines[n]);
        const e = document.createElement('pre'); e.textContent = code.join('\n'); box.appendChild(e);
        continue;
      }
      if (/^\|.*\|$/.test(t) && /^\|[\s:|-]+\|$/.test(next.trim())) {
        const e = document.createElement('table');
        const row = (l, tag) => { const r = document.createElement('tr'); for (const c of l.trim().slice(1, -1).split('|')) { const d = document.createElement(tag); inline(d, markBare(c.trim())); r.appendChild(d); } e.appendChild(r); };
        row(t, 'th'); n++;
        while (/^\s*\|.*\|\s*$/.test(lines[n + 1] || '')) row(lines[++n], 'td');
        box.appendChild(e);
        continue;
      }
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(t)) continue;
      const h = /^#{1,6}\s+(.*)$/.exec(t), eq = /^\$\$([^$]+)\$\$[.,]?$/.exec(t);
      if (h) block('p', h[1].replace(/^\*\*(.*)\*\*$/, '$1'), 'rt-h');
      else if (eq) { const e = document.createElement('p'); e.className = 'rt-eq'; e.appendChild(mathNode(eq[1])); box.appendChild(e); }
      else block('p', t);
    }
    return box;
  }
  return { render, math: mathNode };
})();
