/*
 * Matrix Studio: data
 * ---------------------------------------------------------------
 * Pure functions for the matrix document: normalising saved state,
 * importing spreadsheet rows, exporting CSV, and packing a whole matrix
 * into a share link. Nothing here touches the page.
 */

/* A matrix document. Every load path (storage, file, link, template) goes through norm(). */
function norm(s) {
  s = s || {};
  const ax = a => ({ min: 0, max: 100, mid: 50, rev: false, ...(a || {}) });
  return {
    title: s.title ?? '',
    subtitle: s.subtitle ?? '',
    note: s.note ?? '',
    xl: { n: '', lo: '', hi: '', ...(s.xl || {}) },
    yl: { n: '', lo: '', hi: '', ...(s.yl || {}) },
    q: Array.from({ length: 4 }, (_, i) => ({ t: '', d: '', ...((s.q || [])[i] || {}) })),
    x: ax(s.x),
    y: ax(s.y),
    pts: Array.isArray(s.pts)
      ? s.pts.map(p =>
          Array.isArray(p)
            ? { n: String(p[0] ?? ''), x: p[1] ?? '', y: p[2] ?? '', s: p[3] ?? '', g: String(p[4] ?? '') }
            : { n: String(p.n ?? ''), x: p.x ?? '', y: p.y ?? '', s: p.s ?? '', g: String(p.g ?? '') },
        )
      : [],
    sizeName: s.sizeName ?? '',
    theme: THEMES.some(t => t.id === s.theme) ? s.theme : THEMES[0].id,
    ov: { ...(s.ov || {}) },
    o: { ...DEF_O, ...(s.o || {}) },
  };
}
const tplState = t => norm(JSON.parse(JSON.stringify(t.s)));

/* CSV / TSV import. Accepts pasted Excel or Sheets cells, comma or semicolon CSV, with or without a header row. */
function splitCSV(l, d) {
  const out = [];
  let cur = '',
    q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (q) {
      if (c === '"') {
        if (l[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === d) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}
function parseTable(txt) {
  const lines = String(txt)
    .replace(/^﻿/, '')
    .replace(/\r/g, '')
    .split('\n')
    .filter(l => l.trim());
  if (!lines.length) return [];
  const f = lines[0],
    d = f.includes('\t') ? '\t' : f.split(';').length > f.split(',').length ? ';' : ',';
  const R = lines.map(l => splitCSV(l, d).map(c => c.trim()));
  let m = { n: 0, x: 1, y: 2, s: 3, g: 4 },
    start = 0;
  const h = R[0].map(c => c.toLowerCase());
  if (num(h[1]) == null && num(h[2]) == null) {
    start = 1;
    const fd = (re, def) => {
      const i = h.findIndex(c => re.test(c));
      return i < 0 ? def : i;
    };
    m = {
      n: fd(/^(name|label|item|title|point)/, 0),
      x: fd(/^x$|^x[\s_(]|horizontal/, 1),
      y: fd(/^y$|^y[\s_(]|vertical/, 2),
      s: fd(/size|value|weight|revenue|volume/, -1),
      g: fd(/group|category|segment|type|team/, -1),
    };
  }
  return R.slice(start)
    .map(r => ({
      n: r[m.n] || '',
      x: num(r[m.x]) ?? '',
      y: num(r[m.y]) ?? '',
      s: m.s >= 0 ? (num(r[m.s]) ?? '') : '',
      g: m.g >= 0 ? r[m.g] || '' : '',
    }))
    .filter(p => p.n || p.x !== '');
}
const toCSV = pts =>
  [
    'name,x,y,size,group',
    ...pts.map(p =>
      [p.n, p.x, p.y, p.s, p.g]
        .map(v => {
          v = String(v ?? '');
          return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
        })
        .join(','),
    ),
  ].join('\n');
const slugify = t =>
  (t || 'matrix')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'matrix';

/* Share links: the whole matrix travels in the URL hash, compressed. No server is involved. */
const b64u = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = str => {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
};
async function encodeShare(state) {
  const json = JSON.stringify(state);
  if ('CompressionStream' in window) {
    const st = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return 'z' + b64u(new Uint8Array(await new Response(st).arrayBuffer()));
  }
  return 'j' + b64u(new TextEncoder().encode(json));
}
async function decodeShare(code) {
  const kind = code[0],
    bytes = unb64u(code.slice(1));
  if (kind === 'z') {
    const st = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return norm(JSON.parse(await new Response(st).text()));
  }
  if (kind === 'j') return norm(JSON.parse(new TextDecoder().decode(bytes)));
  throw new Error('Unknown share format');
}
