'use strict';
// Files in and out: exporting the board as PNG, JPEG, WebP, BMP, SVG or PDF, and importing pictures
// and PDFs onto it.
//
// SVG and PDF are real vector files: the same drawing code that paints the screen draws into a
// recording canvas (VectorCtx), whose paths, text and pictures are then written out as SVG elements
// or PDF operators. Every export also carries the scene's own .chemlb file, so opening or importing
// it in Chemistry Lab brings back the editable scene (like Whiteboard's exports).

const IO = (() => {
  const te = new TextEncoder(), td = new TextDecoder();
  const fmt = (v) => { const r = Math.round(v * 100) / 100; return Object.is(r, -0) ? '0' : String(r); };

  /* ---------- colour parsing ---------- */
  const probe = document.createElement('canvas').getContext('2d');
  const colorCache = new Map();
  function parseColor(c) {
    if (typeof c !== 'string') return { r: 0, g: 0, b: 0, a: 1 };
    let v = colorCache.get(c);
    if (v) return v;
    probe.fillStyle = '#000'; probe.fillStyle = c;
    const s = probe.fillStyle;
    if (s[0] === '#') { const n = parseInt(s.slice(1), 16); v = { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 }; }
    else { const m = s.match(/[\d.]+/g) || [0, 0, 0, 1]; v = { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] }; }
    colorCache.set(c, v);
    return v;
  }
  const hex2 = (n) => Math.round(n).toString(16).padStart(2, '0');
  const cssRgb = (c) => `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;

  /* ---------- the recording canvas ---------- */
  class VectorCtx {
    constructor() {
      this.ops = [];
      this.m = [1, 0, 0, 1, 0, 0];
      this.stack = [];
      this.path = [];
      this.cur = null;
      this.st = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic' };
      this.shadowColor = ''; this.shadowBlur = 0; this.shadowOffsetX = 0; this.shadowOffsetY = 0;
      this.measurer = document.createElement('canvas').getContext('2d');
    }
    get fillStyle() { return this.st.fillStyle; } set fillStyle(v) { this.st.fillStyle = v; }
    get strokeStyle() { return this.st.strokeStyle; } set strokeStyle(v) { this.st.strokeStyle = v; }
    get lineWidth() { return this.st.lineWidth; } set lineWidth(v) { if (v > 0) this.st.lineWidth = v; }
    get globalAlpha() { return this.st.globalAlpha; } set globalAlpha(v) { this.st.globalAlpha = clamp(+v, 0, 1); }
    get lineCap() { return this.st.lineCap; } set lineCap(v) { this.st.lineCap = v; }
    get lineJoin() { return this.st.lineJoin; } set lineJoin(v) { this.st.lineJoin = v; }
    get font() { return this.st.font; } set font(v) { this.st.font = v; }
    get textAlign() { return this.st.textAlign; } set textAlign(v) { this.st.textAlign = v; }
    get textBaseline() { return this.st.textBaseline; } set textBaseline(v) { this.st.textBaseline = v; }

    save() { this.stack.push({ m: this.m.slice(), st: { ...this.st } }); }
    restore() { const s = this.stack.pop(); if (s) { this.m = s.m; this.st = s.st; } }
    setTransform(a, b, c, d, e, f) {
      if (typeof a === 'object') ({ a, b, c, d, e, f } = a);
      this.m = [a, b, c, d, e, f];
    }
    getTransform() { const [a, b, c, d, e, f] = this.m; return { a, b, c, d, e, f }; }
    transform(a, b, c, d, e, f) {
      const [A, B, C, D, E, F] = this.m;
      this.m = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
    }
    translate(x, y) { this.transform(1, 0, 0, 1, x, y); }
    scale(x, y) { this.transform(x, 0, 0, y, 0, 0); }
    rotate(t) { const c = Math.cos(t), s = Math.sin(t); this.transform(c, s, -s, c, 0, 0); }
    pt(x, y) { const m = this.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
    unit() { const m = this.m; return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); }

    beginPath() { this.path = []; this.cur = null; }
    moveTo(x, y) { this.path.push(['M', ...this.pt(x, y)]); this.cur = [x, y]; this.start = [x, y]; }
    lineTo(x, y) { if (!this.cur) return this.moveTo(x, y); this.path.push(['L', ...this.pt(x, y)]); this.cur = [x, y]; }
    bezierCurveTo(a, b, c, d, x, y) { if (!this.cur) this.moveTo(a, b); this.path.push(['C', ...this.pt(a, b), ...this.pt(c, d), ...this.pt(x, y)]); this.cur = [x, y]; }
    quadraticCurveTo(a, b, x, y) {
      if (!this.cur) this.moveTo(a, b);
      const [x0, y0] = this.cur;
      this.bezierCurveTo(x0 + (2 / 3) * (a - x0), y0 + (2 / 3) * (b - y0), x + (2 / 3) * (a - x), y + (2 / 3) * (b - y), x, y);
    }
    closePath() { if (this.cur) { this.path.push(['Z']); this.cur = this.start ? [...this.start] : null; } }
    rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
    arc(x, y, r, a0, a1, ccw = false) {
      let sweep = a1 - a0;
      if (!ccw) { if (sweep < 0) sweep = (sweep % (2 * Math.PI)) + 2 * Math.PI; if (a1 - a0 >= 2 * Math.PI) sweep = 2 * Math.PI; }
      else { if (sweep > 0) sweep = (sweep % (2 * Math.PI)) - 2 * Math.PI; if (a0 - a1 >= 2 * Math.PI) sweep = -2 * Math.PI; }
      const sx = x + r * Math.cos(a0), sy = y + r * Math.sin(a0);
      if (this.cur) this.lineTo(sx, sy); else this.moveTo(sx, sy);
      const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
      const step = sweep / n, k = (4 / 3) * Math.tan(step / 4);
      let a = a0;
      for (let i = 0; i < n; i++) {
        const b = a + step;
        const c0 = Math.cos(a), s0 = Math.sin(a), c1 = Math.cos(b), s1 = Math.sin(b);
        this.bezierCurveTo(x + r * (c0 - k * s0), y + r * (s0 + k * c0), x + r * (c1 + k * s1), y + r * (s1 - k * c1), x + r * c1, y + r * s1);
        a = b;
      }
    }
    ellipse(x, y, rx, ry, rot, a0, a1, ccw = false) {
      const m = this.m, had = this.cur;
      this.translate(x, y); this.rotate(rot); this.scale(rx, ry);
      if (had) this.cur = [0, 0];                          // (joined to what came before, wherever that was)
      this.arc(0, 0, 1, a0, a1, ccw);
      this.m = m;
      const c = Math.cos(rot), s = Math.sin(rot), ex = rx * Math.cos(a1), ey = ry * Math.sin(a1);
      this.cur = [x + ex * c - ey * s, y + ex * s + ey * c];
      if (!had) { const sx = rx * Math.cos(a0), sy = ry * Math.sin(a0); this.start = [x + sx * c - sy * s, y + sx * s + sy * c]; }
    }
    roundRect(x, y, w, h, r) {
      r = Array.isArray(r) ? r[0] : r;
      if (w < 0) { x += w; w = -w; }
      if (h < 0) { y += h; h = -h; }
      r = Math.max(0, Math.min(r || 0, w / 2, h / 2));
      this.moveTo(x + r, y);
      this.lineTo(x + w - r, y); if (r) this.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
      this.lineTo(x + w, y + h - r); if (r) this.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
      this.lineTo(x + r, y + h); if (r) this.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
      this.lineTo(x, y + r); if (r) this.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
      this.closePath();
    }
    createLinearGradient(x0, y0, x1, y1) { return { kind: 'lin', p0: this.pt(x0, y0), p1: this.pt(x1, y1), stops: [], addColorStop(o, c) { this.stops.push([o, c]); } }; }
    createRadialGradient(x0, y0, r0, x1, y1, r1) { return { kind: 'rad', c: this.pt(x1, y1), r: r1 * this.unit(), stops: [], addColorStop(o, c) { this.stops.push([o, c]); } }; }
    fill() { if (this.path.length) this.ops.push({ t: 'fill', d: this.path.slice(), style: this.st.fillStyle, alpha: this.st.globalAlpha }); }
    stroke() {
      if (this.path.length) this.ops.push({ t: 'stroke', d: this.path.slice(), style: this.st.strokeStyle, alpha: this.st.globalAlpha, width: this.st.lineWidth * this.unit(), cap: this.st.lineCap, join: this.st.lineJoin });
    }
    fillRect(x, y, w, h) { const p = this.path, c = this.cur; this.beginPath(); this.rect(x, y, w, h); this.fill(); this.path = p; this.cur = c; }
    strokeRect(x, y, w, h) { const p = this.path, c = this.cur; this.beginPath(); this.rect(x, y, w, h); this.stroke(); this.path = p; this.cur = c; }
    setLineDash() { /* whole lines */ }
    clip() { /* what is drawn there stays inside by itself */ }
    clearRect() { /* nothing: the export starts empty */ }
    measureText(t) { this.measurer.font = this.st.font; return this.measurer.measureText(t); }
    fillText(text, x, y) {
      const m = String(this.st.font).match(/(\d+)?\s*([\d.]+)px/);
      const weight = m && m[1] ? +m[1] : (/bold/.test(this.st.font) ? 700 : 400);
      const px = m ? +m[2] : 10;
      const [dx, dy] = this.pt(x, y);
      const mm = this.m, rot = Math.atan2(mm[1], mm[0]);
      this.measurer.font = this.st.font;
      const width = this.measurer.measureText(String(text)).width * this.unit();
      this.ops.push({ t: 'text', text: String(text), x: dx, y: dy, size: px * this.unit(), weight, rot, width, color: this.st.fillStyle, alpha: this.st.globalAlpha, align: this.st.textAlign, baseline: this.st.textBaseline });
    }
    drawImage(img, x, y, w, h) {
      if (w === undefined) { w = img.naturalWidth || img.width; h = img.naturalHeight || img.height; }
      const [a, b, c, d] = this.m;
      const [ex, ey] = this.pt(x, y);
      this.ops.push({ t: 'image', img, m: [a * w, b * w, c * h, d * h, ex, ey], alpha: this.st.globalAlpha });
    }
  }

  const mid = (g) => {
    if (typeof g === 'string') return parseColor(g);
    const cs = g.stops.map(([, c]) => parseColor(c));
    if (!cs.length) return { r: 0, g: 0, b: 0, a: 1 };
    const n = cs.length, s = cs.reduce((a, c) => ({ r: a.r + c.r / n, g: a.g + c.g / n, b: a.b + c.b / n, a: a.a + c.a / n }), { r: 0, g: 0, b: 0, a: 0 });
    return s;
  };

  /** A picture as a data URL (from an <img> or a canvas). */
  function imageURL(img, type = 'image/png', q) {
    if (img.src && /^data:image\//.test(img.src) && type === 'image/png') return img.src;
    const cv = document.createElement('canvas');
    cv.width = img.naturalWidth || img.width; cv.height = img.naturalHeight || img.height;
    const g = cv.getContext('2d');
    if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); }
    g.drawImage(img, 0, 0);
    return cv.toDataURL(type, q);
  }

  /* ---------- SVG ---------- */
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const svgD = (d) => d.map((s) => s[0] + (s.length > 1 ? s.slice(1).map(fmt).join(' ') : '')).join('');

  function toSVG(ops, W, H, opt = {}) {
    let defs = '', body = '', n = 0;
    const paint = (style, alpha, kind) => {
      if (typeof style === 'string') {
        const c = parseColor(style), a = c.a * alpha;
        return ` ${kind}="${cssRgb(c)}"${a < 1 ? ` ${kind}-opacity="${fmt(a)}"` : ''}`;
      }
      const id = 'g' + (++n);
      const stops = style.stops.map(([o, c]) => { const p = parseColor(c); return `<stop offset="${fmt(o)}" stop-color="${cssRgb(p)}"${p.a < 1 ? ` stop-opacity="${fmt(p.a)}"` : ''}/>`; }).join('');
      if (style.kind === 'lin') defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fmt(style.p0[0])}" y1="${fmt(style.p0[1])}" x2="${fmt(style.p1[0])}" y2="${fmt(style.p1[1])}">${stops}</linearGradient>\n`;
      else defs += `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${fmt(style.c[0])}" cy="${fmt(style.c[1])}" r="${fmt(style.r)}">${stops}</radialGradient>\n`;
      return ` ${kind}="url(#${id})"${alpha < 1 ? ` ${kind}-opacity="${fmt(alpha)}"` : ''}`;
    };
    for (const o of ops) {
      if (o.t === 'fill') body += `<path d="${svgD(o.d)}"${paint(o.style, o.alpha, 'fill')}/>\n`;
      else if (o.t === 'stroke') body += `<path d="${svgD(o.d)}" fill="none"${paint(o.style, o.alpha, 'stroke')} stroke-width="${fmt(o.width)}"${o.cap !== 'butt' ? ` stroke-linecap="${o.cap}"` : ''}${o.join !== 'miter' ? ` stroke-linejoin="${o.join}"` : ''}/>\n`;
      else if (o.t === 'text') {
        const anchor = o.align === 'center' ? 'middle' : o.align === 'right' || o.align === 'end' ? 'end' : 'start';
        const base = o.baseline === 'middle' ? 'central' : o.baseline === 'top' ? 'hanging' : o.baseline === 'bottom' ? 'text-after-edge' : 'auto';
        const rot = Math.abs(o.rot) > 1e-3 ? ` transform="rotate(${fmt((o.rot * 180) / Math.PI)} ${fmt(o.x)} ${fmt(o.y)})"` : '';
        body += `<text x="${fmt(o.x)}" y="${fmt(o.y)}" font-size="${fmt(o.size)}" font-weight="${o.weight}" text-anchor="${anchor}" dominant-baseline="${base}"${rot}${paint(o.color, o.alpha, 'fill')}>${esc(o.text)}</text>\n`;
      } else if (o.t === 'image') {
        let href = '';
        try { href = imageURL(o.img); } catch { continue; }
        body += `<image transform="matrix(${o.m.map(fmt).join(' ')})" width="1" height="1" preserveAspectRatio="none"${o.alpha < 1 ? ` opacity="${fmt(o.alpha)}"` : ''} href="${href}"/>\n`;
      }
    }
    const meta = opt.payload ? `<metadata><chemistrylab xmlns="https://chemistrylab.app/ns">${opt.payload}</chemistrylab></metadata>\n` : '';
    const size = opt.mm ? ` width="${fmt(opt.mm[0])}mm" height="${fmt(opt.mm[1])}mm"` : ` width="${fmt(W)}" height="${fmt(H)}"`;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${fmt(W)} ${fmt(H)}"${size} font-family="Helvetica, Arial, sans-serif">\n${meta}${defs ? `<defs>\n${defs}</defs>\n` : ''}${body}</svg>\n`;
  }

  /* ---------- PDF ---------- */
  // WinAnsi codes for characters beyond ASCII that schematics use; the Symbol font covers Greek.
  const WIN = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };
  const SYM = { 'Ω': 0x57, 'Δ': 0x44, 'Φ': 0x46, 'π': 0x70, 'θ': 0x71, 'λ': 0x6c, 'ω': 0x77, 'τ': 0x74, 'φ': 0x66, '≈': 0xbb, '≤': 0xa3, '≥': 0xb3, '±': 0xb1, '∞': 0xa5, '→': 0xae, '·': 0xd7, 'β': 0x62, 'α': 0x61, 'Σ': 0x53, 'ε': 0x65 };
  function runsOf(text) {
    const out = [];
    for (const ch of text) {
      let font = 'T', code;
      const u = ch.codePointAt(0);
      if (u < 128 || (u >= 0xa0 && u <= 0xff && ch !== '·')) code = u;
      else if (WIN[ch]) code = WIN[ch];
      else if (SYM[ch]) { font = 'S'; code = SYM[ch]; }
      else code = 0x3f;
      const last = out[out.length - 1];
      if (last && last.font === font) last.codes.push(code); else out.push({ font, codes: [code], text: ch });
      if (last && last.font === font) last.text += ch;
    }
    return out;
  }
  async function zlib(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  }
  const dataURLBytes = (u) => Uint8Array.from(atob(u.slice(u.indexOf(',') + 1)), (c) => c.charCodeAt(0));

  async function toPDF(ops, W, H, opt = {}) {
    const objs = [];                       // [index] -> Uint8Array | string
    const add = (o) => { objs.push(o); return objs.length; };
    const gstates = new Map(), images = [];
    const gs = (a) => { const k = fmt(a); if (!gstates.has(k)) gstates.set(k, 'G' + gstates.size); return gstates.get(k); };
    let c = `1 0 0 -1 0 ${fmt(H)} cm\n`;
    const col = (st, op) => { const p = mid(st); return { s: `${fmt(p.r / 255)} ${fmt(p.g / 255)} ${fmt(p.b / 255)} ${op}`, a: p.a }; };
    const pathOps = (d) => d.map((s) => (s[0] === 'M' ? `${fmt(s[1])} ${fmt(s[2])} m` : s[0] === 'L' ? `${fmt(s[1])} ${fmt(s[2])} l` : s[0] === 'C' ? `${s.slice(1).map(fmt).join(' ')} c` : 'h')).join('\n');
    const measure = document.createElement('canvas').getContext('2d');
    for (const o of ops) {
      if (o.t === 'fill' || o.t === 'stroke') {
        if (typeof o.style !== 'string' && o.style.kind === 'rad') continue;    // soft glows: screen-only
        const k = col(o.style, o.t === 'fill' ? 'rg' : 'RG'), a = k.a * o.alpha;
        if (a <= 0.003) continue;
        c += 'q\n' + (a < 1 ? `/${gs(a)} gs\n` : '') + k.s + '\n';
        if (o.t === 'stroke') c += `${fmt(o.width)} w ${o.cap === 'round' ? 1 : o.cap === 'square' ? 2 : 0} J ${o.join === 'round' ? 1 : o.join === 'bevel' ? 2 : 0} j\n`;
        c += pathOps(o.d) + (o.t === 'fill' ? '\nf\nQ\n' : '\nS\nQ\n');
      } else if (o.t === 'text') {
        const k = col(o.color, 'rg'), a = k.a * o.alpha;
        const runs = runsOf(o.text);
        let total = 0;
        for (const r of runs) {
          measure.font = `${o.weight >= 600 ? 'bold ' : ''}${o.size}px ${r.font === 'S' ? 'Symbol, "Times New Roman", serif' : 'Helvetica, Arial, sans-serif'}`;
          r.w = measure.measureText(r.text).width; total += r.w;
        }
        const cs = Math.cos(o.rot), sn = Math.sin(o.rot);
        const off = o.baseline === 'middle' ? 0.35 * o.size : o.baseline === 'top' || o.baseline === 'hanging' ? 0.78 * o.size : o.baseline === 'bottom' ? -0.22 * o.size : 0;
        const shift = o.align === 'center' ? -total / 2 : o.align === 'right' || o.align === 'end' ? -total : 0;
        let x = o.x + shift * cs - off * sn, y = o.y + shift * sn + off * cs;
        c += 'q\n' + (a < 1 ? `/${gs(a)} gs\n` : '') + k.s + '\nBT\n';
        for (const r of runs) {
          const font = r.font === 'S' ? 'F3' : o.weight >= 600 ? 'F2' : 'F1';
          c += `/${font} ${fmt(o.size)} Tf ${fmt(cs)} ${fmt(sn)} ${fmt(sn)} ${fmt(-cs)} ${fmt(x)} ${fmt(y)} Tm <${r.codes.map(hex2).join('')}> Tj\n`;
          x += r.w * cs; y += r.w * sn;
        }
        c += 'ET\nQ\n';
      } else if (o.t === 'image') {
        let url;
        try { url = imageURL(o.img, 'image/jpeg', 0.9); } catch { continue; }
        const bytes = dataURLBytes(url);
        const w = o.img.naturalWidth || o.img.width, h = o.img.naturalHeight || o.img.height;
        const name = 'Im' + images.length;
        images.push({ name, bytes, w, h });
        const [a, b, cc, d, e, f] = o.m;
        c += `q\n${o.alpha < 1 ? `/${gs(o.alpha)} gs\n` : ''}${fmt(a)} ${fmt(b)} ${fmt(-cc)} ${fmt(-d)} ${fmt(e + cc)} ${fmt(f + d)} cm\n/${name} Do\nQ\n`;
      }
    }

    // objects: 1 catalog, 2 pages, 3 page, then the rest
    const catalog = add(null), pages = add(null), page = add(null);
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const f3 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>');
    const gsRefs = [];
    for (const [a, name] of gstates) gsRefs.push(`/${name} ${add(`<< /Type /ExtGState /ca ${a} /CA ${a} >>`)} 0 R`);
    const imRefs = [];
    for (const im of images) {
      const head = `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`;
      imRefs.push(`/${im.name} ${add([head, im.bytes, '\nendstream'])} 0 R`);
    }
    const raw = te.encode(c), z = await zlib(raw);
    const content = add([`<< /Length ${(z || raw).length}${z ? ' /Filter /FlateDecode' : ''} >>\nstream\n`, z || raw, '\nendstream']);
    let dataRef = '';
    if (opt.payload) {
      const pb = te.encode(opt.payload);
      dataRef = ` /SceneLab ${add([`<< /Type /SceneLab /Length ${pb.length} >>\nstream\n`, pb, '\nendstream'])} 0 R`;
    }
    const info = add(`<< /Producer (Chemistry Lab) /Title <FEFF${[...String(opt.title || 'Scene')].map((ch) => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('')}> >>`);
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R${dataRef} >>`;
    objs[pages - 1] = `<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`;
    objs[page - 1] = `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${fmt(W)} ${fmt(H)}] /Contents ${content} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R >>${gsRefs.length ? ` /ExtGState << ${gsRefs.join(' ')} >>` : ''}${imRefs.length ? ` /XObject << ${imRefs.join(' ')} >>` : ''} >> >>`;

    const parts = [te.encode('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')];
    let pos = parts[0].length;
    const offsets = [];
    objs.forEach((o, i) => {
      offsets.push(pos);
      const pieces = [`${i + 1} 0 obj\n`, ...(Array.isArray(o) ? o : [o]), '\nendobj\n'].map((p) => (typeof p === 'string' ? te.encode(p) : p));
      for (const p of pieces) { parts.push(p); pos += p.length; }
    });
    let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) xref += String(off).padStart(10, '0') + ' 00000 n \n';
    xref += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
    parts.push(te.encode(xref));
    return new Blob(parts, { type: 'application/pdf' });
  }

  /* ---------- BMP ---------- */
  function canvasToBMP(canvas) {
    const w = canvas.width, h = canvas.height;
    const src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    const row = (w * 3 + 3) & ~3, size = 54 + row * h;
    const buf = new ArrayBuffer(size), dv = new DataView(buf), out = new Uint8Array(buf);
    dv.setUint16(0, 0x4d42, true); dv.setUint32(2, size, true); dv.setUint32(10, 54, true);
    dv.setUint32(14, 40, true); dv.setInt32(18, w, true); dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true); dv.setUint16(28, 24, true); dv.setUint32(34, row * h, true);
    dv.setInt32(38, 2835, true); dv.setInt32(42, 2835, true);
    for (let y = 0; y < h; y++) {
      let o = 54 + (h - 1 - y) * row, i = y * w * 4;
      for (let x = 0; x < w; x++, i += 4) { out[o++] = src[i + 2]; out[o++] = src[i + 1]; out[o++] = src[i]; }
    }
    return new Blob([buf], { type: 'image/bmp' });
  }
  const canvasToBlob = (canvas, mime, q) => new Promise((res, rej) => {
    canvas.toBlob((b) => (b && b.type === mime ? res(b) : rej(new Error('This browser cannot write that format.'))), mime, q);
  });

  /* ---------- the scene inside exported files ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const KEY = 'chemistrylab';

  /** PNG blob + payload text (ASCII) -> PNG blob with a tEXt chunk holding it. */
  async function pngWithPayload(blob, payload) {
    const u = new Uint8Array(await blob.arrayBuffer());
    const data = te.encode(KEY + '\0' + payload);
    const chunk = new Uint8Array(12 + data.length), dv = new DataView(chunk.buffer);
    dv.setUint32(0, data.length);
    chunk.set(te.encode('tEXt'), 4); chunk.set(data, 8);
    dv.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
    const iend = u.length - 12;                    // IEND is always the last 12 bytes
    return new Blob([u.subarray(0, iend), chunk, u.subarray(iend)], { type: 'image/png' });
  }
  function payloadFromPNG(u) {
    if (u.length < 8 || u[0] !== 0x89 || u[1] !== 0x50) return null;
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    for (let p = 8; p + 8 <= u.length;) {
      const len = dv.getUint32(p), type = td.decode(u.subarray(p + 4, p + 8));
      if (type === 'tEXt') {
        const body = td.decode(u.subarray(p + 8, p + 8 + len));
        if (body.startsWith(KEY + '\0')) return body.slice(KEY.length + 1);
      }
      if (type === 'IEND') break;
      p += 12 + len;
    }
    return null;
  }
  function payloadFromSVG(text) { const m = text.match(/<chemistrylab[^>]*>([A-Za-z0-9_\-]+)<\/chemistrylab>/); return m ? m[1] : null; }
  function payloadFromPDF(u) {
    const s = td.decode(u.length > 4e6 ? u.subarray(u.length - 4e6) : u);
    const i = s.indexOf('/Type /SceneLab');
    if (i < 0) return null;
    const j = s.indexOf('stream\n', i), k = s.indexOf('\nendstream', j);
    return j > 0 && k > j ? s.slice(j + 7, k).trim() : null;
  }
  /* ---------- the scene inside its exports (as in Whiteboard) ----------
     The .chemlb file travels as one ASCII run, CHEMLB-DATA:<z|j>:<base64>:END (z: deflated, j: as
     it is), where each format's readers skip unknown data: a PNG text chunk, a WebP extra chunk,
     after the end of a JPEG or BMP, an SVG <metadata> element, an unused PDF stream. Reading is the
     same for every format: find that run anywhere in the file. */
  const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  async function filePayload(text) {
    const raw = te.encode(text), z = await zlib(raw);
    return z ? `CHEMLB-DATA:z:${toB64(z)}:END` : `CHEMLB-DATA:j:${toB64(raw)}:END`;
  }
  /** The .chemlb text inside an export, or null. */
  async function extractFile(file) {
    const s = new TextDecoder('latin1').decode(new Uint8Array(await file.arrayBuffer()));
    const i = s.lastIndexOf('CHEMLB-DATA:');
    if (i < 0) return null;
    const m = /^CHEMLB-DATA:([zj]):([A-Za-z0-9+/=]+):END/.exec(s.slice(i));
    if (!m) return null;
    try {
      let bytes = fromB64(m[2]);
      if (m[1] === 'z') bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
      return td.decode(bytes);
    } catch (e) { return null; }
  }
  const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  const ascii = (u8, at, n) => String.fromCharCode(...u8.subarray(at, at + n));
  /** Put the payload into an exported bitmap (png, jpeg, webp or bmp) of w × h pixels. */
  async function embedPayload(blob, payload, w, h) {
    const u8 = new Uint8Array(await blob.arrayBuffer()), data = te.encode(payload);
    let out = null;
    if (u8[0] === 0x89 && ascii(u8, 1, 3) === 'PNG') {
      const iend = u8.length - 12;                 // a tEXt chunk just before the closing IEND
      if (ascii(u8, iend + 4, 4) === 'IEND') {
        const body = join(te.encode('tEXtCHEMLB\0'), data), chunk = new Uint8Array(body.length + 8), dv = new DataView(chunk.buffer);
        dv.setUint32(0, body.length - 4); chunk.set(body, 4); dv.setUint32(4 + body.length, crc32(body));
        out = join(u8.subarray(0, iend), chunk, u8.subarray(iend));
      }
    } else if (ascii(u8, 0, 4) === 'RIFF' && ascii(u8, 8, 4) === 'WEBP') {
      // Extra chunks are only allowed in the extended layout, so a simple WebP gets a VP8X header first.
      let rest = u8.subarray(12);
      const kind = ascii(u8, 12, 4);
      if (kind !== 'VP8X') {
        const x = new Uint8Array(18), dv = new DataView(x.buffer);
        x.set(te.encode('VP8X')); dv.setUint32(4, 10, true);
        x[8] = kind === 'VP8L' ? 0x10 : 0;
        for (let i = 0; i < 3; i++) { x[12 + i] = ((w - 1) >> (8 * i)) & 255; x[15 + i] = ((h - 1) >> (8 * i)) & 255; }
        rest = join(x, rest);
      }
      const pad = data.length & 1, chunk = new Uint8Array(8 + data.length + pad), dv = new DataView(chunk.buffer);
      chunk.set(te.encode('CRCT')); dv.setUint32(4, data.length, true); chunk.set(data, 8);
      out = join(te.encode('RIFF'), new Uint8Array(4), te.encode('WEBP'), rest, chunk);
      new DataView(out.buffer).setUint32(4, out.length - 8, true);
    } else out = join(u8, data);                   // JPEG and BMP: readers stop at the end of the image
    return new Blob([out || u8], { type: blob.type });
  }

  /** A file's embedded scene payload (share-link encoded text, from older exports), or null. */
  async function payloadOf(file) {
    const u = new Uint8Array(await file.arrayBuffer());
    if (u[0] === 0x89) return payloadFromPNG(u);
    if (td.decode(u.subarray(0, 5)) === '%PDF-') return payloadFromPDF(u);
    const head = td.decode(u.subarray(0, 400));
    if (/<svg|<\?xml/.test(head)) return payloadFromSVG(td.decode(u));
    return null;
  }

  /* ---------- importing pictures ---------- */
  const LONG_SIDE = 2400;
  const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That picture could not be read.')); i.src = src; });
  const readAsDataURL = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });

  /** An image file -> { src (data URL, shrunk if huge), w, h (pixels) }. */
  async function pictureFromFile(file) {
    let src = await readAsDataURL(file);
    let img = await loadImage(src);
    let w = img.naturalWidth || 400, h = img.naturalHeight || 300;
    const big = Math.max(w, h) > LONG_SIDE || src.length > 3e6 || !/^data:image\/(png|jpeg|webp|gif)/.test(src);
    if (big) {
      const k = Math.min(1, LONG_SIDE / Math.max(w, h));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
      const g = cv.getContext('2d');
      g.drawImage(img, 0, 0, cv.width, cv.height);
      const opaque = /jpe?g|bmp/i.test(file.type || file.name);
      src = opaque ? cv.toDataURL('image/jpeg', 0.9) : cv.toDataURL('image/png');
      w = cv.width; h = cv.height;
    }
    return { src, w, h };
  }
  const isPdf = (u) => u.length > 4 && u[0] === 0x25 && u[1] === 0x50 && u[2] === 0x44 && u[3] === 0x46;

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  return { VectorCtx, toSVG, toPDF, canvasToBMP, canvasToBlob, pngWithPayload, payloadOf, filePayload, extractFile, embedPayload, pictureFromFile, isPdf, loadImage, download, crc32 };
})();
