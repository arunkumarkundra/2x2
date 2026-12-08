/*
 * Matrix Studio: rendering
 * ---------------------------------------------------------------
 * scene(state, W, H, opt) lays the matrix out once as a flat list of
 * primitives (rect, line, circle, path, text). The same list is drawn by
 * draw() onto a canvas (screen, PNG export, thumbnails) and by toSVG()
 * as vector markup, so every output matches pixel for pixel.
 * All sizes are in logical units on a 1600-wide canvas.
 */

/* helpers */
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const num = v => {
  if (v === '' || v == null) return null;
  const n = +v;
  return Number.isFinite(n) ? n : null;
};
const cl = t => Math.max(0, Math.min(1, t));
const r2 = v => Math.round(v * 100) / 100;
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const setP = (o, p, v) => {
  const ks = p.split('.'),
    last = ks.pop();
  const t = ks.reduce((a, k) => a[k] ?? (a[k] = {}), o);
  t[last] = v;
};
const rgb = h => {
  h = String(h).replace('#', '');
  if (h.length === 3)
    h = h
      .split('')
      .map(c => c + c)
      .join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = h => {
  const c = rgb(h).map(v => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const cr = (a, b) => {
  const x = lum(a),
    y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const ink4 = c => (cr(c, '#ffffff') >= cr(c, '#111111') ? '#ffffff' : '#111111');
const fmtN = v => String(Math.round(v * 100) / 100);
const mctx = document.createElement('canvas').getContext('2d');
const F = (fam, w, sz) => `${w} ${sz}px "${fam}", system-ui, sans-serif`;
const tw = (s, f) => {
  mctx.font = f;
  return mctx.measureText(s).width;
};
const wrap = (s, f, mw) => {
  const out = [];
  for (const para of String(s).split('\n')) {
    const ws = para.split(/\s+/).filter(Boolean);
    if (!ws.length) {
      out.push('');
      continue;
    }
    let line = '';
    for (const w of ws) {
      const t = line ? line + ' ' + w : w;
      if (line && tw(t, f) > mw) {
        out.push(line);
        line = w;
      } else line = t;
    }
    out.push(line);
  }
  return out;
};
const ell = (s, f, mw) => {
  if (tw(s, f) <= mw) return s;
  while (s.length > 1 && tw(s + '…', f) > mw) s = s.slice(0, -1);
  return s + '…';
};
const ovl = (a, b) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const rng = a => {
  let min = num(a.min) ?? 0,
    max = num(a.max) ?? 100;
  if (!(max > min)) max = min + 1;
  let mid = num(a.mid);
  if (mid == null || mid < min || mid > max) mid = (min + max) / 2;
  return { min, max, mid, rev: !!a.rev };
};
const dims = s => ({ W: 1600, H: ASP[s.o?.aspect] || 1200 });
const rnd = (v, a) => {
  const d = Math.max(0, Math.min(4, 2 - Math.floor(Math.log10(a.max - a.min))));
  return +v.toFixed(d);
};

function theme(s) {
  const b = THEMES.find(t => t.id === s.theme) || THEMES[0];
  const t = { ...b, q: [...b.q], qt: [...b.qt], pq: [...(b.pq || [null, null, null, null])] };
  const v = s.ov || {};
  if (v.font && FP[v.font]) t.f = v.font;
  if (v.bg) {
    t.bg = v.bg;
    for (let i = 0; i < 4; i++) if (b.q[i] === b.bg) t.q[i] = v.bg;
  }
  if (v.ink) {
    t.ink = v.ink;
    t.ax = v.ink;
    for (let i = 0; i < 4; i++) if (b.qt[i] === b.ink) t.qt[i] = v.ink;
  }
  if (v.pt) t.pt = v.pt;
  for (let i = 0; i < 4; i++) {
    const c = v['q' + i];
    if (!c) continue;
    t.q[i] = c;
    t.qt[i] = cr(c, t.ink) >= 4.5 ? t.ink : ink4(c);
    t.pq[i] = cr(c, t.pt) < 2.2 ? t.qt[i] : null;
  }
  return t;
}

/* layout: one scene, drawn to canvas or SVG */
function scene(s, W, H, opt = {}) {
  const T = theme(s),
    o = { ...DEF_O, ...s.o },
    u = W / 1600,
    P = [],
    hits = [],
    refs = [],
    obs = [];
  const fp = FP[T.f] || FP.inter;
  const fnt = (d, w, z) => F(d ? fp.d : fp.b, w || (d ? fp.dw : 400), z);
  const tx = (str, x, y, z, e = {}) =>
    P.push({
      t: 'text',
      s: str,
      x,
      y,
      ff: e.d ? fp.d : fp.b,
      fw: e.w || (e.d ? fp.dw : 400),
      fz: z,
      fill: e.c || T.ink,
      a: e.a || 'left',
      b: e.b || 'alphabetic',
      rot: e.rot || 0,
      op: e.op ?? 1,
      halo: e.halo,
      hw: e.hw,
    });
  if (!opt.transparent) P.push({ t: 'rect', x: 0, y: 0, w: W, h: H, fill: T.bg });
  const pad = 64 * u,
    cw = W - 2 * pad;
  let y = pad;
  const ax = rng(s.x),
    ay = rng(s.y);
  const pts = s.pts
    .map((p, i) => ({ n: p.n, g: String(p.g ?? '').trim(), i, x: num(p.x), y: num(p.y), s: num(p.s) }))
    .filter(p => p.x != null && p.y != null);
  if (s.title) {
    const z = 46 * u,
      f = fnt(1, 0, z),
      y0 = y;
    for (const l of wrap(s.title, f, cw)) {
      tx(l, pad, y + z * 0.92, z, { d: 1 });
      y += z * 1.12;
    }
    refs.push({ ref: 'title', x: pad, y: y0, w: cw, h: y - y0 });
  }
  if (s.subtitle) {
    y += 10 * u;
    const z = 21 * u,
      f = fnt(0, 400, z),
      y0 = y;
    for (const l of wrap(s.subtitle, f, cw)) {
      tx(l, pad, y + z * 0.95, z, { c: T.mut });
      y += z * 1.4;
    }
    refs.push({ ref: 'subtitle', x: pad, y: y0, w: cw, h: y - y0 });
  }
  const groups = [...new Set(pts.map(p => p.g).filter(Boolean))];
  const gcol = g => T.pal[groups.indexOf(g) % T.pal.length];
  const showSize = o.sizeBy && pts.some(p => p.s);
  if (o.legend && (groups.length || showSize)) {
    y += 20 * u;
    const z = 15 * u,
      f = fnt(0, 600, z);
    let lx = pad,
      ly = y + z * 0.7;
    const item = (w, fn) => {
      if (lx + w > W - pad && lx > pad) {
        lx = pad;
        ly += z * 1.9;
      }
      fn(lx, ly);
      lx += w + 28 * u;
    };
    for (const g of groups)
      item(18 * u + tw(g, f), (x, yy) => {
        P.push({ t: 'circle', cx: x + 6 * u, cy: yy, r: 6 * u, fill: gcol(g) });
        tx(g, x + 18 * u, yy, z, { w: 600, b: 'middle' });
      });
    if (showSize) {
      const lab = 'Bubble area: ' + (s.sizeName || 'size');
      item(36 * u + tw(lab, f), (x, yy) => {
        P.push({ t: 'circle', cx: x + 5 * u, cy: yy + 2 * u, r: 4 * u, stroke: T.mut, sw: 1.5 * u });
        P.push({ t: 'circle', cx: x + 20 * u, cy: yy, r: 8 * u, stroke: T.mut, sw: 1.5 * u });
        tx(lab, x + 36 * u, yy, z, { w: 600, b: 'middle', c: T.mut });
      });
    }
    y = ly + z * 0.9;
  }
  y += 30 * u;
  let bot = H - pad;
  if (s.note) {
    const z = 14 * u,
      f = fnt(0, 400, z),
      L = wrap(s.note, f, cw),
      h = L.length * z * 1.45,
      y0 = H - pad - h;
    let ny = y0;
    for (const l of L) {
      tx(l, pad, ny + z, z, { c: T.mut });
      ny += z * 1.45;
    }
    refs.push({ ref: 'note', x: pad, y: y0, w: cw, h });
    bot = y0 - 22 * u;
  }
  const tk = o.ticks,
    fT = 14 * u,
    ff = fnt(0, 400, fT);
  const xt = [ax.min, ax.mid, ax.max],
    yt = [ay.min, ay.mid, ay.max];
  const ytw = tk ? Math.max(...yt.map(v => tw(fmtN(v), ff))) : 0;
  const xAx = o.arrows || s.xl.n || s.xl.lo || s.xl.hi,
    yAx = o.arrows || s.yl.n || s.yl.lo || s.yl.hi;
  const axB = (xAx ? 60 * u : 12 * u) + (tk ? 26 * u : 0),
    axL = (yAx ? 60 * u : 12 * u) + (tk ? ytw + 14 * u : 0);
  const lf = o.lbl * u,
    nKey = o.labels === 'number' && pts.length > 0;
  const keyW = nKey ? Math.min(W * 0.25, 400 * u) : 0;
  const L = pad + axL,
    R = W - pad - (nKey ? keyW + 36 * u : 0),
    Tp = y,
    Bt = Math.max(Tp + 160 * u, bot - axB);
  const sx = v => {
    let t = (v - ax.min) / (ax.max - ax.min);
    if (ax.rev) t = 1 - t;
    return L + cl(t) * (R - L);
  };
  const sy = v => {
    let t = (v - ay.min) / (ay.max - ay.min);
    if (ay.rev) t = 1 - t;
    return Bt - cl(t) * (Bt - Tp);
  };
  const mx = sx(ax.mid),
    my = sy(ay.mid),
    g = (T.gap * u) / 2,
    rad = T.rad * u;
  const QR = [
    [L, Tp, mx - g, my - g],
    [mx + g, Tp, R, my - g],
    [L, my + g, mx - g, Bt],
    [mx + g, my + g, R, Bt],
  ].map(([a, b, c, d]) => ({ x: a, y: b, w: Math.max(0, c - a), h: Math.max(0, d - b) }));
  const dim = i => (o.hl >= 0 && o.hl !== i ? 0.3 : 1);
  QR.forEach((r, i) =>
    P.push(
      T.qs === 'cross'
        ? { t: 'rect', ...r, fill: T.q[i], op: dim(i) }
        : {
            t: 'rect',
            ...r,
            r: rad,
            fill: T.q[i],
            stroke: T.qs === 'outline' ? T.bd || T.ax : null,
            sw: (T.bw || 1.5) * u,
            op: dim(i),
          },
    ),
  );
  if (o.grid)
    for (let k = 1; k < 10; k++) {
      const gx = L + ((R - L) * k) / 10,
        gy = Tp + ((Bt - Tp) * k) / 10;
      P.push({
        t: 'line',
        x1: gx,
        y1: Tp,
        x2: gx,
        y2: Bt,
        stroke: T.grid || T.ink,
        sw: u,
        op: T.grid ? 1 : 0.09,
      });
      P.push({
        t: 'line',
        x1: L,
        y1: gy,
        x2: R,
        y2: gy,
        stroke: T.grid || T.ink,
        sw: u,
        op: T.grid ? 1 : 0.09,
      });
    }
  if (T.qs === 'cross') {
    P.push({ t: 'rect', x: L, y: Tp, w: R - L, h: Bt - Tp, stroke: T.ax, sw: 1.2 * u });
    P.push({ t: 'line', x1: mx, y1: Tp, x2: mx, y2: Bt, stroke: T.ax, sw: 1.8 * u });
    P.push({ t: 'line', x1: L, y1: my, x2: R, y2: my, stroke: T.ax, sw: 1.8 * u });
  }
  const QA =
    o.qpos === 'outer'
      ? [
          ['left', 'top'],
          ['right', 'top'],
          ['left', 'bottom'],
          ['right', 'bottom'],
        ]
      : o.qpos === 'center'
        ? Array(4).fill(['center', 'center'])
        : Array(4).fill(['left', 'top']);
  QR.forEach((r, i) => {
    const q = s.q[i] || {},
      tl = String(q.t || '').trim(),
      dl = o.desc ? String(q.d || '').trim() : '';
    if (!tl && !dl) return;
    const cen = o.qpos === 'center',
      z = (cen ? 30 : 23) * u,
      zd = 15 * u,
      ins = 20 * u,
      mw = Math.max(80 * u, cen ? r.w * 0.84 : Math.min(r.w * 0.62, 440 * u));
    const ft = fnt(1, 0, z),
      fd = fnt(0, 400, zd),
      TL = tl ? wrap(tl, ft, mw) : [],
      DL = dl ? wrap(dl, fd, mw) : [];
    const bh = TL.length * z * 1.1 + (DL.length ? (TL.length ? 8 * u : 0) + DL.length * zd * 1.42 : 0);
    const [ha, va] = QA[i],
      x = ha === 'left' ? r.x + ins : ha === 'right' ? r.x + r.w - ins : r.x + r.w / 2;
    let yy = va === 'top' ? r.y + ins : va === 'bottom' ? r.y + r.h - ins - bh : r.y + r.h / 2 - bh / 2;
    const y0 = yy;
    let mxw = 0;
    for (const l of TL) {
      tx(l, x, yy + z * 0.88, z, { d: 1, c: T.qt[i], a: ha, op: dim(i) });
      mxw = Math.max(mxw, tw(l, ft));
      yy += z * 1.1;
    }
    if (DL.length && TL.length) yy += 8 * u;
    for (const l of DL) {
      tx(l, x, yy + zd, zd, { c: T.qt[i], a: ha, op: 0.78 * dim(i) });
      mxw = Math.max(mxw, tw(l, fd));
      yy += zd * 1.42;
    }
    const box = { x: ha === 'left' ? x : ha === 'right' ? x - mxw : x - mxw / 2, y: y0, w: mxw, h: bh };
    obs.push(box);
    refs.push({ ref: 'q' + i, ...box });
  });
  /* axes */
  const ac = T.ax,
    aw = 2 * u,
    ah = 11 * u,
    fA = 17 * u,
    fE = 15 * u;
  const xa = Bt + 18 * u + (tk ? 26 * u : 0),
    xb = xa + 30 * u;
  if (o.arrows) {
    P.push({ t: 'line', x1: L, y1: xa, x2: R, y2: xa, stroke: ac, sw: aw });
    const hx = ax.rev ? L : R,
      d = ax.rev ? -1 : 1;
    P.push({
      t: 'path',
      d: `M${r2(hx + d * 2 * u)} ${r2(xa)}L${r2(hx - d * ah)} ${r2(xa - ah * 0.6)}L${r2(hx - d * ah)} ${r2(xa + ah * 0.6)}Z`,
      fill: ac,
    });
  }
  if (s.xl.lo) tx(s.xl.lo, ax.rev ? R : L, xb, fE, { c: T.mut, a: ax.rev ? 'right' : 'left' });
  if (s.xl.hi) tx(s.xl.hi, ax.rev ? L : R, xb, fE, { c: T.mut, a: ax.rev ? 'left' : 'right' });
  if (s.xl.n) {
    tx(s.xl.n, (L + R) / 2, xb, fA, { w: 600, a: 'center' });
    const w = tw(s.xl.n, fnt(0, 600, fA));
    refs.push({ ref: 'xl', x: (L + R) / 2 - w / 2, y: xb - fA, w, h: fA * 1.4 });
  }
  const ya = L - 18 * u - (tk ? ytw + 14 * u : 0),
    yb = ya - 14 * u;
  if (o.arrows) {
    P.push({ t: 'line', x1: ya, y1: Bt, x2: ya, y2: Tp, stroke: ac, sw: aw });
    const hy = ay.rev ? Bt : Tp,
      d = ay.rev ? 1 : -1;
    P.push({
      t: 'path',
      d: `M${r2(ya)} ${r2(hy + d * 2 * u)}L${r2(ya - ah * 0.6)} ${r2(hy - d * ah)}L${r2(ya + ah * 0.6)} ${r2(hy - d * ah)}Z`,
      fill: ac,
    });
  }
  if (s.yl.lo) tx(s.yl.lo, yb, ay.rev ? Tp : Bt, fE, { c: T.mut, a: ay.rev ? 'right' : 'left', rot: -90 });
  if (s.yl.hi) tx(s.yl.hi, yb, ay.rev ? Bt : Tp, fE, { c: T.mut, a: ay.rev ? 'left' : 'right', rot: -90 });
  if (s.yl.n) {
    tx(s.yl.n, yb, (Tp + Bt) / 2, fA, { w: 600, a: 'center', rot: -90 });
    const w = tw(s.yl.n, fnt(0, 600, fA));
    refs.push({ ref: 'yl', x: yb - fA, y: (Tp + Bt) / 2 - w / 2, w: fA * 1.4, h: w });
  }
  if (tk) {
    xt.forEach(v => tx(fmtN(v), sx(v), Bt + 22 * u, fT, { c: T.mut, a: 'center' }));
    yt.forEach(v => tx(fmtN(v), L - 12 * u, sy(v), fT, { c: T.mut, a: 'right', b: 'middle' }));
  }
  /* points */
  const smax = Math.max(0, ...pts.map(p => Math.abs(p.s || 0))),
    base = o.ptR * u;
  const qOf = (cx, cy) => (cy < my ? 0 : 2) + (cx < mx ? 0 : 1);
  const items = pts.map(p => {
    const cx = sx(p.x),
      cy = sy(p.y);
    let r = showSize && smax > 0 ? Math.max(4 * u, base * 2.6 * Math.sqrt(Math.abs(p.s || 0) / smax)) : base;
    if (nKey) r = Math.max(r, lf * 0.72);
    const qi = qOf(cx, cy);
    return { p, cx, cy, r, qi, col: p.g ? gcol(p.g) : T.pq[qi] || T.pt };
  });
  [...items]
    .sort((a, b) => b.r - a.r)
    .forEach(it => {
      P.push({
        t: 'circle',
        cx: it.cx,
        cy: it.cy,
        r: it.r,
        fill: it.col,
        stroke: T.q[it.qi],
        sw: 2.5 * u,
        op: (showSize ? 0.9 : 1) * dim(it.qi),
      });
      hits.push({ i: it.p.i, cx: it.cx, cy: it.cy, r: it.r });
      if (nKey)
        tx(String(it.p.i + 1), it.cx, it.cy + 0.5 * u, lf * 0.8, {
          w: 600,
          c: ink4(it.col),
          a: 'center',
          b: 'middle',
          op: dim(it.qi),
        });
      if (opt.sel === it.p.i)
        P.push({
          t: 'circle',
          cx: it.cx,
          cy: it.cy,
          r: it.r + 6 * u,
          stroke: T.ink,
          sw: 2 * u,
          dash: [5 * u, 4 * u],
        });
    });
  if (o.labels === 'name') {
    const f = fnt(0, 600, lf),
      ob = [...obs, ...items.map(it => ({ x: it.cx - it.r, y: it.cy - it.r, w: it.r * 2, h: it.r * 2 }))],
      lb = [];
    items.forEach(it => {
      const nm = String(it.p.n || '').trim();
      if (!nm) return;
      const w = tw(nm, f),
        h = lf * 1.15,
        gp = it.r + 7 * u,
        d = gp * 0.72;
      const C = [
        [it.cx + gp, it.cy, 'left'],
        [it.cx - gp, it.cy, 'right'],
        [it.cx, it.cy - gp - h * 0.45, 'center'],
        [it.cx, it.cy + gp + h * 0.45, 'center'],
        [it.cx + d, it.cy - d - h * 0.35, 'left'],
        [it.cx + d, it.cy + d + h * 0.35, 'left'],
        [it.cx - d, it.cy - d - h * 0.35, 'right'],
        [it.cx - d, it.cy + d + h * 0.35, 'right'],
      ];
      let best = null,
        bs = 1e9;
      C.forEach(([x, yy, a], k) => {
        const b = { x: a === 'left' ? x : a === 'right' ? x - w : x - w / 2, y: yy - h / 2, w, h };
        let sc = k * 0.4;
        for (const q of ob) sc += (ovl(b, q) / (h * h)) * 10;
        sc +=
          ((Math.max(0, L - b.x) +
            Math.max(0, b.x + b.w - R) +
            Math.max(0, Tp - b.y) +
            Math.max(0, b.y + b.h - Bt)) /
            h) *
          12;
        if ((b.x < mx && b.x + b.w > mx) || (b.y < my && b.y + b.h > my)) sc += 2.5;
        if (sc < bs) {
          bs = sc;
          best = { b, x, y: yy, a };
        }
      });
      ob.push(best.b);
      const lq = qOf(best.b.x + best.b.w / 2, best.y);
      lb.push({
        t: 'text',
        s: nm,
        x: best.x,
        y: best.y,
        ff: fp.b,
        fw: 600,
        fz: lf,
        fill: T.qt[lq],
        a: best.a,
        b: 'middle',
        halo: T.q[lq],
        hw: 5 * u,
        op: dim(it.qi),
      });
    });
    P.push(...lb);
  }
  if (nKey) {
    const x0 = R + 36 * u,
      n = items.length;
    let z = Math.min(lf, (Bt - Tp) / (n * 1.8));
    z = Math.max(z, 10 * u);
    const rh = z * 1.8,
      f = fnt(0, 400, z);
    [...items]
      .sort((a, b) => a.p.i - b.p.i)
      .forEach((it, k) => {
        const cy = Tp + k * rh + rh / 2,
          r = z * 0.72;
        P.push({ t: 'circle', cx: x0 + r, cy, r, fill: it.col });
        tx(String(it.p.i + 1), x0 + r, cy + 0.5 * u, z * 0.8, {
          w: 600,
          c: ink4(it.col),
          a: 'center',
          b: 'middle',
        });
        tx(ell(String(it.p.n || ''), f, keyW - 2 * r - 12 * u), x0 + 2 * r + 12 * u, cy, z, { b: 'middle' });
        hits.push({ i: it.p.i, cx: x0 + r, cy, r, key: 1 });
      });
  }
  return {
    P,
    hits,
    refs,
    plot: { L, R, Tp, Bt },
    ax,
    ay,
    inv: {
      x: px => {
        let t = (px - L) / (R - L);
        if (ax.rev) t = 1 - t;
        return ax.min + cl(t) * (ax.max - ax.min);
      },
      y: py => {
        let t = (Bt - py) / (Bt - Tp);
        if (ay.rev) t = 1 - t;
        return ay.min + cl(t) * (ay.max - ay.min);
      },
    },
  };
}

function draw(c, P) {
  for (const p of P) {
    c.save();
    c.globalAlpha = p.op ?? 1;
    if (p.t === 'rect') {
      c.beginPath();
      const r = Math.min(p.r || 0, p.w / 2, p.h / 2);
      if (r > 0 && c.roundRect) c.roundRect(p.x, p.y, p.w, p.h, r);
      else c.rect(p.x, p.y, p.w, p.h);
      if (p.fill) {
        c.fillStyle = p.fill;
        c.fill();
      }
      if (p.stroke) {
        c.strokeStyle = p.stroke;
        c.lineWidth = p.sw;
        c.stroke();
      }
    } else if (p.t === 'line') {
      c.beginPath();
      c.moveTo(p.x1, p.y1);
      c.lineTo(p.x2, p.y2);
      c.strokeStyle = p.stroke;
      c.lineWidth = p.sw;
      c.lineCap = 'round';
      c.stroke();
    } else if (p.t === 'circle') {
      c.beginPath();
      c.arc(p.cx, p.cy, Math.max(0, p.r), 0, Math.PI * 2);
      if (p.fill) {
        c.fillStyle = p.fill;
        c.fill();
      }
      if (p.stroke) {
        c.setLineDash(p.dash || []);
        c.strokeStyle = p.stroke;
        c.lineWidth = p.sw;
        c.stroke();
      }
    } else if (p.t === 'path') {
      const pa = new Path2D(p.d);
      if (p.fill) {
        c.fillStyle = p.fill;
        c.fill(pa);
      }
    } else if (p.t === 'text') {
      c.font = F(p.ff, p.fw, p.fz);
      c.textAlign = p.a;
      c.textBaseline = p.b;
      c.translate(p.x, p.y);
      if (p.rot) c.rotate((p.rot * Math.PI) / 180);
      if (p.halo) {
        c.lineJoin = 'round';
        c.strokeStyle = p.halo;
        c.lineWidth = p.hw;
        c.strokeText(p.s, 0, 0);
      }
      c.fillStyle = p.fill;
      c.fillText(p.s, 0, 0);
    }
    c.restore();
  }
}

function toSVG(P, W, H, fontUrl) {
  const A = { left: 'start', right: 'end', center: 'middle' },
    o = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
      fontUrl ? `<defs><style>@import url('${esc(fontUrl)}');</style></defs>` : '',
    ];
  for (const p of P) {
    const op = p.op != null && p.op !== 1 ? ` opacity="${r2(p.op)}"` : '',
      sk = p.stroke
        ? ` stroke="${esc(p.stroke)}" stroke-width="${r2(p.sw)}"${p.dash ? ` stroke-dasharray="${p.dash.map(r2).join(' ')}"` : ''}`
        : '';
    if (p.t === 'rect') {
      const r = Math.min(p.r || 0, p.w / 2, p.h / 2);
      o.push(
        `<rect x="${r2(p.x)}" y="${r2(p.y)}" width="${r2(p.w)}" height="${r2(p.h)}"${r > 0 ? ` rx="${r2(r)}"` : ''} fill="${p.fill ? esc(p.fill) : 'none'}"${sk}${op}/>`,
      );
    } else if (p.t === 'line')
      o.push(
        `<line x1="${r2(p.x1)}" y1="${r2(p.y1)}" x2="${r2(p.x2)}" y2="${r2(p.y2)}" stroke-linecap="round"${sk}${op}/>`,
      );
    else if (p.t === 'circle')
      o.push(
        `<circle cx="${r2(p.cx)}" cy="${r2(p.cy)}" r="${r2(p.r)}" fill="${p.fill ? esc(p.fill) : 'none'}"${sk}${op}/>`,
      );
    else if (p.t === 'path') o.push(`<path d="${p.d}" fill="${esc(p.fill)}"${op}/>`);
    else if (p.t === 'text') {
      const pos = p.rot
        ? ` x="0" y="0" transform="translate(${r2(p.x)} ${r2(p.y)}) rotate(${p.rot})"`
        : ` x="${r2(p.x)}" y="${r2(p.y)}"`;
      o.push(
        `<text${pos} font-family="${esc(`'${p.ff}', system-ui, sans-serif`)}" font-weight="${p.fw}" font-size="${r2(p.fz)}" fill="${esc(p.fill)}" text-anchor="${A[p.a]}"${p.b === 'middle' ? ' dominant-baseline="central"' : ''}${p.halo ? ` stroke="${esc(p.halo)}" stroke-width="${r2(p.hw)}" stroke-linejoin="round" paint-order="stroke"` : ''}${op}>${esc(p.s)}</text>`,
      );
    }
  }
  o.push('</svg>');
  return o.join('\n');
}
