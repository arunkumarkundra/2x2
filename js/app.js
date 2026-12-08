/*
 * Matrix Studio: application
 * ---------------------------------------------------------------
 * State, undo history, the editing panel, canvas interaction, exports,
 * share links, appearance, install prompt and offline support.
 * Depends on config.js, render.js and data.js (loaded first).
 */
{
  const $ = s => document.querySelector(s),
    $$ = s => [...document.querySelectorAll(s)];
  const KEY = APP.key,
    FONT_URL = $('#fontcss')?.href || '';
  const store = {
    get: k => {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch (e) {}
    },
  };

  /* ---------- state and history ---------- */
  function load() {
    try {
      const j = store.get(KEY);
      if (j) return norm(JSON.parse(j));
    } catch (e) {}
    return tplState(TPL[0]);
  }
  let st = load(),
    sel = -1,
    S = null,
    HS = [],
    hp = -1,
    ht = 0,
    tt = 0,
    drag = null,
    tplDone = false,
    installEvt = null;
  const persist = () => store.set(KEY, JSON.stringify(st));
  function pushH() {
    const j = JSON.stringify(st);
    if (HS[hp] === j) return;
    HS = HS.slice(0, hp + 1);
    HS.push(j);
    if (HS.length > 150) HS.shift();
    hp = HS.length - 1;
    ub();
  }
  function ub() {
    $('#undo').disabled = hp <= 0;
    $('#redo').disabled = hp >= HS.length - 1;
  }
  function restore() {
    st = norm(JSON.parse(HS[hp]));
    sel = -1;
    sync();
    paint();
    persist();
    ub();
    thumbsSoon();
  }
  function undo() {
    clearTimeout(ht);
    pushH();
    if (hp <= 0) return;
    hp--;
    restore();
  }
  function redo() {
    if (hp >= HS.length - 1) return;
    hp++;
    restore();
  }
  function commit(now) {
    paint();
    persist();
    clearTimeout(ht);
    ht = setTimeout(pushH, now ? 0 : 500);
    thumbsSoon();
  }
  function loadDoc(ns, msg) {
    clearTimeout(ht);
    pushH();
    st = ns;
    sel = -1;
    sync();
    commit(1);
    if (msg) toast(msg);
  }
  const thumbsSoon = () => {
    clearTimeout(tt);
    tt = setTimeout(themeThumbs, 350);
  };
  const toast = m => {
    const t = $('#toast');
    t.textContent = m;
    t.classList.add('on');
    clearTimeout(t._t);
    t._t = setTimeout(() => t.classList.remove('on'), 2600);
  };
  const slug = () => slugify(st.title);

  /* ---------- canvas ---------- */
  const cv = $('#cv'),
    stage = $('#stage');
  const narrow = matchMedia('(max-width:860px)');
  function paint() {
    const { W, H } = dims(st);
    if (narrow.matches) {
      const h = Math.round(Math.min(innerHeight * 0.46, ((stage.clientWidth - 24) * H) / W + 24));
      if (stage._h !== h) {
        stage._h = h;
        document.documentElement.style.setProperty('--stageH', h + 'px');
      }
    }
    const cs = getComputedStyle(stage);
    const aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const k = Math.max(0.05, Math.min(aw / W, ah / H)),
      cw = Math.max(40, Math.floor(W * k)),
      ch = Math.max(30, Math.floor(H * k)),
      dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.style.width = cw + 'px';
    cv.style.height = ch + 'px';
    cv.width = Math.round(cw * dpr);
    cv.height = Math.round(ch * dpr);
    const c = cv.getContext('2d');
    c.setTransform(cv.width / W, 0, 0, cv.width / W, 0, 0);
    S = scene(st, W, H, { sel });
    S.k = W / cw;
    draw(c, S.P);
    cv.setAttribute(
      'aria-label',
      `${st.title || 'Untitled matrix'}. 2 by 2 matrix with ${st.pts.length} points.`,
    );
    document.title = st.title ? `${st.title} · ${APP.name}` : APP.name;
    uiBits();
  }
  function uiBits() {
    $('#sizeRow').hidden = !st.o.sizeBy;
    $('#o-ptR').textContent = st.o.ptR;
    $('#o-lbl').textContent = st.o.lbl;
    const w = [];
    for (const a of ['x', 'y']) {
      const A = st[a],
        mn = num(A.min),
        mx = num(A.max),
        md = num(A.mid),
        nm = a === 'x' ? 'Horizontal' : 'Vertical';
      if (mn == null || mx == null || !(mx > mn)) w.push(`${nm} max must be above min.`);
      else if (md == null || md < mn || md > mx) w.push(`${nm} split must sit between min and max.`);
    }
    const el = $('#warn');
    el.textContent = w.join(' ');
    el.hidden = !w.length;
  }
  function thumb(c, s) {
    const { W, H } = dims(s),
      cw = c.clientWidth || 180,
      k = (Math.min(2, window.devicePixelRatio || 1) * cw) / W;
    c.style.aspectRatio = `${W}/${H}`;
    c.width = Math.round(W * k);
    c.height = Math.round(H * k);
    const x = c.getContext('2d');
    x.setTransform(k, 0, 0, k, 0, 0);
    draw(x, scene(s, W, H).P);
  }
  function themeThumbs() {
    if ($('#p-design').hidden) return;
    $$('#themes canvas').forEach(c => thumb(c, { ...st, theme: c.dataset.t, ov: {} }));
  }
  function tplThumbs(force) {
    if ($('#p-tpl').hidden && !force) return;
    $$('#tpls canvas').forEach(c => thumb(c, tplState(TPL.find(t => t.id === c.dataset.t))));
    tplDone = true;
  }

  /* ---------- panel ---------- */
  function sync() {
    $$('[data-k]').forEach(el => {
      const k = el.dataset.k;
      if (k.startsWith('ov.')) return;
      const v = getP(st, k);
      if (el.type === 'checkbox') el.checked = !!v;
      else if (el.type === 'radio') el.checked = String(v) === el.value;
      else if (document.activeElement !== el) el.value = v ?? '';
    });
    syncColors();
    rows();
    marks();
  }
  function syncColors() {
    const T = theme(st),
      m = { bg: T.bg, ink: T.ink, pt: T.pt, q0: T.q[0], q1: T.q[1], q2: T.q[2], q3: T.q[3] };
    for (const k in m) {
      const el = $('#c-' + k);
      if (el) el.value = /^#[0-9a-f]{6}$/i.test(m[k]) ? m[k] : '#000000';
    }
    $('#f-font').value = st.ov.font || '';
  }
  function marks() {
    $$('#themes .card').forEach(c => c.setAttribute('aria-pressed', c.dataset.id === st.theme));
  }
  function rows() {
    const gs = [...new Set(st.pts.map(p => p.g.trim()).filter(Boolean))];
    $('#glist').innerHTML = gs.map(g => `<option value="${esc(g)}">`).join('');
    $('#cnt').textContent = st.pts.length + (st.pts.length === 1 ? ' point' : ' points');
    $('#rows').innerHTML = st.pts.length
      ? st.pts
          .map(
            (p, i) =>
              `<div class="pt${i === sel ? ' on' : ''}" data-i="${i}"><span class="num">${i + 1}</span><input id="p${i}n" data-f="n" value="${esc(p.n)}" placeholder="Name" aria-label="Name of point ${i + 1}"><button class="btn del" data-del="${i}" aria-label="Remove point ${i + 1}">✕</button><input id="p${i}x" data-f="x" type="number" step="any" inputmode="decimal" value="${esc(p.x)}" placeholder="X" aria-label="X of point ${i + 1}"><input id="p${i}y" data-f="y" type="number" step="any" inputmode="decimal" value="${esc(p.y)}" placeholder="Y" aria-label="Y of point ${i + 1}"><input id="p${i}s" data-f="s" type="number" step="any" inputmode="decimal" value="${esc(p.s)}" placeholder="Size" aria-label="Size of point ${i + 1}"><input id="p${i}g" data-f="g" list="glist" value="${esc(p.g)}" placeholder="Group" aria-label="Group of point ${i + 1}"></div>`,
          )
          .join('')
      : '<p class="empty">No points yet. Add one, paste rows from a spreadsheet, or double-click the chart.</p>';
  }
  function markRow(scroll) {
    $$('.pt').forEach(r => r.classList.toggle('on', +r.dataset.i === sel));
    if (scroll && sel >= 0 && !$('#p-data').hidden && matchMedia('(min-width:861px)').matches)
      $(`.pt[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  function updRow(i) {
    const p = st.pts[i];
    for (const f of ['x', 'y']) {
      const el = $(`#p${i}${f}`);
      if (el) el.value = p[f];
    }
  }
  function showTab(id) {
    $$('.tab').forEach(b => {
      const on = b.dataset.tab === id;
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
    });
    $$('.pane').forEach(p => (p.hidden = p.id !== 'p-' + id));
    store.set(KEY + ':tab', id);
    if (id === 'design') themeThumbs();
    if (id === 'tpl' && !tplDone) tplThumbs();
  }
  function addPt(x, y) {
    const ax = rng(st.x),
      ay = rng(st.y);
    st.pts.push({
      n: 'New item',
      x: x ?? rnd(ax.mid + (ax.max - ax.min) * 0.1, ax),
      y: y ?? rnd(ay.mid + (ay.max - ay.min) * 0.1, ay),
      s: '',
      g: '',
    });
    sel = st.pts.length - 1;
    showTab('data');
    rows();
    commit(1);
    const el = $(`#p${sel}n`);
    if (el) {
      el.focus({ preventScroll: !matchMedia('(min-width:861px)').matches });
      el.select();
    }
  }
  function delPt(i) {
    st.pts.splice(i, 1);
    sel = -1;
    rows();
    commit(1);
    toast('Point removed. Undo brings it back.');
  }
  function niceR(lo, hi) {
    const step = Math.pow(10, Math.floor(Math.log10(hi - lo || 1)) - 1);
    return [Math.floor(lo / step) * step, Math.ceil(hi / step) * step].map(v => +v.toPrecision(6));
  }
  function fit(quiet) {
    const P = st.pts.map(p => [num(p.x), num(p.y)]).filter(([a, b]) => a != null && b != null);
    if (!P.length) {
      if (!quiet) toast('Add some points first');
      return;
    }
    [
      ['x', 0],
      ['y', 1],
    ].forEach(([a, k]) => {
      const v = P.map(p => p[k]).sort((m, n) => m - n);
      let lo = v[0],
        hi = v[v.length - 1];
      const pd = (hi - lo || Math.abs(hi) || 1) * 0.08;
      [lo, hi] = niceR(lo - pd, hi + pd);
      st[a].min = lo;
      st[a].max = hi;
      const md = num(st[a].mid);
      if (md == null || md <= lo || md >= hi) st[a].mid = +v[Math.floor(v.length / 2)].toPrecision(6);
    });
    sync();
    commit(1);
    if (!quiet) toast('Axis ranges fitted to your points');
  }
  const outOfRange = () => {
    const ax = rng(st.x),
      ay = rng(st.y);
    return st.pts.some(p => {
      const x = num(p.x),
        y = num(p.y);
      return x != null && y != null && (x < ax.min || x > ax.max || y < ay.min || y > ay.max);
    });
  };
  function importPts(P, append) {
    if (!P.length) return toast('No rows found. Check the columns are name, x, y.');
    st.pts = append ? st.pts.concat(P) : P;
    sel = -1;
    rows();
    if (outOfRange()) {
      fit(1);
      toast(`Imported ${P.length} points and fitted the axes to them`);
    } else {
      commit(1);
      toast(`Imported ${P.length} points`);
    }
  }

  /* static lists */
  $('#f-font').innerHTML =
    '<option value="">Theme default</option>' +
    Object.entries(FP)
      .map(([k, v]) => `<option value="${k}">${esc(v.n)}</option>`)
      .join('');
  $('#themes').innerHTML = THEMES.map(
    t =>
      `<button class="card" data-id="${t.id}" aria-pressed="false"><canvas data-t="${t.id}"></canvas><b>${esc(t.name)}</b></button>`,
  ).join('');
  $('#tpls').innerHTML = TPL.map(
    t =>
      `<button class="card" data-tpl="${t.id}"><canvas data-t="${t.id}"></canvas><b>${esc(t.name)}</b><small>${esc(t.d)}</small></button>`,
  ).join('');
  $('#ver').textContent = 'Version ' + APP.version;

  /* ---------- panel events ---------- */
  document.addEventListener('input', e => {
    const el = e.target,
      k = el.dataset.k;
    if (!k) return;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'radio') {
      if (!el.checked) return;
      v = el.value;
    } else if (el.dataset.num != null || el.type === 'range') {
      v = el.value === '' ? '' : +el.value;
      if (Number.isNaN(v)) return;
    } else v = el.value;
    setP(st, k, v);
    if (k.startsWith('ov.q') || k === 'ov.ink' || k === 'ov.bg') syncColors();
    if (k === 'ov.font') thumbsSoon();
    commit(el.type === 'checkbox' || el.type === 'radio' || el.tagName === 'SELECT');
  });
  $$('.tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('.tabs').addEventListener('keydown', e => {
    const t = $$('.tab'),
      i = t.findIndex(b => b === document.activeElement);
    if (i < 0) return;
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = t[(i + d + t.length) % t.length];
    showTab(n.dataset.tab);
    n.focus();
  });
  $('#themes').addEventListener('click', e => {
    const c = e.target.closest('[data-id]');
    if (!c) return;
    st.theme = c.dataset.id;
    st.ov = {};
    syncColors();
    marks();
    commit(1);
  });
  $('#tpls').addEventListener('click', e => {
    const c = e.target.closest('[data-tpl]');
    if (!c) return;
    const t = TPL.find(x => x.id === c.dataset.tpl),
      ns = tplState(t);
    if ($('#keepTheme').checked) {
      ns.theme = st.theme;
      ns.ov = { ...st.ov };
    }
    loadDoc(ns, `Loaded ${t.name}. Undo to go back.`);
  });
  $('#resetC').addEventListener('click', () => {
    st.ov = {};
    syncColors();
    commit(1);
  });
  $('#undo').addEventListener('click', undo);
  $('#redo').addEventListener('click', redo);
  $('#fit').addEventListener('click', () => fit());
  $('#swap').addEventListener('click', () => {
    [st.xl, st.yl] = [st.yl, st.xl];
    [st.x, st.y] = [st.y, st.x];
    st.pts.forEach(p => {
      [p.x, p.y] = [p.y, p.x];
    });
    [st.q[0], st.q[3]] = [st.q[3], st.q[0]];
    sync();
    commit(1);
    toast('Axes swapped');
  });
  $('#add').addEventListener('click', () => addPt());
  $('#clr').addEventListener('click', () => {
    if (!st.pts.length) return;
    st.pts = [];
    sel = -1;
    rows();
    commit(1);
    toast('All points cleared. Undo brings them back.');
  });
  $('#pRep').addEventListener('click', () => importPts(parseTable($('#pasteBox').value), false));
  $('#pApp').addEventListener('click', () => importPts(parseTable($('#pasteBox').value), true));
  $('#imp').addEventListener('click', () => $('#file').click());
  const copyText = (t, m) => {
    try {
      navigator.clipboard.writeText(t).then(
        () => toast(m),
        () => toast('Your browser blocked copying'),
      );
    } catch (e) {
      toast('Your browser blocked copying');
    }
  };
  $('#copyCsv').addEventListener('click', () => copyText(toCSV(st.pts), 'Data copied as CSV'));
  $('#csv').addEventListener('click', () => dl(slug() + '.csv', toCSV(st.pts)));
  $('#rows').addEventListener('input', e => {
    const el = e.target,
      f = el.dataset.f;
    if (!f) return;
    const i = +el.closest('.pt').dataset.i;
    let v = el.value;
    if (f !== 'n' && f !== 'g') v = v === '' ? '' : Number.isFinite(+v) ? +v : v;
    st.pts[i][f] = v;
    commit();
  });
  $('#rows').addEventListener('focusin', e => {
    const r = e.target.closest('.pt');
    if (!r) return;
    const i = +r.dataset.i;
    if (sel !== i) {
      sel = i;
      markRow();
      paint();
    }
  });
  $('#rows').addEventListener('click', e => {
    const b = e.target.closest('[data-del]');
    if (b) delPt(+b.dataset.del);
  });
  async function openFile(f) {
    if (!f) return;
    const t = await f.text();
    if (/^\s*\{/.test(t)) {
      try {
        loadDoc(norm(JSON.parse(t)), 'Project opened. Undo to go back.');
      } catch (err) {
        toast('That file is not a Matrix Studio project');
      }
    } else importPts(parseTable(t), false);
  }
  $('#file').addEventListener('change', e => {
    const f = e.target.files[0];
    e.target.value = '';
    closeMenus();
    openFile(f);
  });
  /* drop a .json project or .csv onto the window */
  document.addEventListener('dragover', e => {
    if ([...(e.dataTransfer?.types || [])].includes('Files')) {
      e.preventDefault();
      document.body.classList.add('dropping');
    }
  });
  document.addEventListener('dragleave', e => {
    if (!e.relatedTarget) document.body.classList.remove('dropping');
  });
  document.addEventListener('drop', e => {
    document.body.classList.remove('dropping');
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    openFile(f);
  });

  /* ---------- canvas interaction ---------- */
  const toL = e => {
    const r = cv.getBoundingClientRect(),
      { W, H } = dims(st);
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const hitPt = p => {
    if (!S) return null;
    const tol = 12 * S.k;
    for (let k = S.hits.length - 1; k >= 0; k--) {
      const h = S.hits[k];
      if ((p.x - h.cx) ** 2 + (p.y - h.cy) ** 2 <= Math.max(h.r + 4 * S.k, tol) ** 2) return h;
    }
    return null;
  };
  const hitRef = p =>
    S?.refs.find(r => p.x >= r.x - 6 && p.x <= r.x + r.w + 6 && p.y >= r.y - 6 && p.y <= r.y + r.h + 6);
  const inPlot = p => S && p.x >= S.plot.L && p.x <= S.plot.R && p.y >= S.plot.Tp && p.y <= S.plot.Bt;
  const REF = {
    title: 'f-title',
    subtitle: 'f-sub',
    note: 'f-note',
    xl: 'f-xn',
    yl: 'f-yn',
    q0: 'f-q0',
    q1: 'f-q1',
    q2: 'f-q2',
    q3: 'f-q3',
  };
  function focusRef(r) {
    showTab('content');
    const el = $('#' + REF[r]);
    if (el) {
      el.focus();
      el.select?.();
    }
  }
  cv.addEventListener('pointerdown', e => {
    const p = toL(e),
      h = hitPt(p);
    if (h) {
      sel = h.i;
      markRow(true);
      if (!h.key) {
        drag = { i: h.i, moved: false };
        cv.setPointerCapture(e.pointerId);
        cv.style.cursor = 'grabbing';
      }
      paint();
      e.preventDefault();
      return;
    }
    const r = hitRef(p);
    if (r && e.pointerType === 'mouse') {
      focusRef(r.ref);
      return;
    }
    if (sel >= 0) {
      sel = -1;
      markRow();
      paint();
    }
  });
  cv.addEventListener('pointermove', e => {
    const p = toL(e);
    if (drag) {
      const pt = st.pts[drag.i];
      pt.x = rnd(S.inv.x(p.x), S.ax);
      pt.y = rnd(S.inv.y(p.y), S.ay);
      drag.moved = true;
      updRow(drag.i);
      paint();
      const ro = $('#ro'),
        sr = stage.getBoundingClientRect();
      ro.textContent = `x ${pt.x} · y ${pt.y}`;
      ro.style.display = 'block';
      ro.style.left = Math.min(sr.width - 110, e.clientX - sr.left + 14) + 'px';
      ro.style.top = e.clientY - sr.top - 34 + 'px';
      return;
    }
    cv.style.cursor = hitPt(p) ? 'grab' : hitRef(p) ? 'text' : inPlot(p) ? 'crosshair' : 'default';
  });
  const endDrag = () => {
    if (!drag) return;
    if (drag.moved) commit(1);
    drag = null;
    $('#ro').style.display = 'none';
    cv.style.cursor = 'grab';
  };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('dblclick', e => {
    const p = toL(e);
    if (hitPt(p) || !inPlot(p)) return;
    addPt(rnd(S.inv.x(p.x), S.ax), rnd(S.inv.y(p.y), S.ay));
  });

  /* ---------- keyboard ---------- */
  document.addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName),
      mod = e.metaKey || e.ctrlKey,
      key = e.key.toLowerCase();
    if (mod && key === 's') {
      e.preventDefault();
      saveProject();
      return;
    }
    if (mod && key === 'e') {
      e.preventDefault();
      exportPNG();
      return;
    }
    if (mod && key === 'z' && !typing) {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
      return;
    }
    if (mod && key === 'y' && !typing) {
      e.preventDefault();
      redo();
      return;
    }
    if (e.key === 'Escape') {
      closeMenus();
      if (!typing && sel >= 0) {
        sel = -1;
        markRow();
        paint();
      }
      return;
    }
    if (typing) return;
    if (e.key === '?') {
      e.preventDefault();
      openHelp();
      return;
    }
    if (sel < 0 || !st.pts[sel]) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      delPt(sel);
      return;
    }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const f = e.shiftKey ? 0.05 : 0.01,
      ax = rng(st.x),
      ay = rng(st.y),
      pt = st.pts[sel];
    pt.x = rnd(
      Math.min(
        ax.max,
        Math.max(ax.min, (num(pt.x) ?? ax.mid) + d[0] * (ax.rev ? -1 : 1) * (ax.max - ax.min) * f),
      ),
      ax,
    );
    pt.y = rnd(
      Math.min(
        ay.max,
        Math.max(ay.min, (num(pt.y) ?? ay.mid) + d[1] * (ay.rev ? -1 : 1) * (ay.max - ay.min) * f),
      ),
      ay,
    );
    updRow(sel);
    commit();
  });

  /* ---------- menus ---------- */
  const MENUS = [
    ['#expBtn', '#exp'],
    ['#moreBtn', '#more'],
  ];
  function closeMenus() {
    for (const [b, m] of MENUS) {
      $(m).hidden = true;
      $(b).setAttribute('aria-expanded', 'false');
    }
  }
  for (const [b, m] of MENUS)
    $(b).addEventListener('click', () => {
      const open = $(m).hidden;
      closeMenus();
      $(m).hidden = !open;
      $(b).setAttribute('aria-expanded', String(open));
      if (open) $(m).querySelector('button,select,input')?.focus({ preventScroll: true });
    });
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('.menu,#expBtn,#moreBtn')) closeMenus();
  });

  /* ---------- export ---------- */
  const fontsReady = (
    document.fonts
      ? Promise.all(
          Object.values(FP)
            .flatMap(f => [`${f.dw} 40px "${f.d}"`, `400 16px "${f.b}"`, `600 16px "${f.b}"`])
            .map(s => document.fonts.load(s).catch(() => {})),
        )
      : Promise.resolve()
  ).catch(() => {});
  async function exportCanvas() {
    await fontsReady;
    const w = +$('#e-w').value,
      { W, H } = dims(st),
      k = w / W,
      c = document.createElement('canvas');
    c.width = Math.round(W * k);
    c.height = Math.round(H * k);
    const x = c.getContext('2d');
    x.setTransform(k, 0, 0, k, 0, 0);
    draw(x, scene(st, W, H, { transparent: $('#e-tr').checked }).P);
    return c;
  }
  const blobOf = c =>
    new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('png'))), 'image/png'));
  const MIME = { png: 'image/png', svg: 'image/svg+xml', json: 'application/json', csv: 'text/csv' };
  function dl(name, data) {
    const ext = name.split('.').pop(),
      blob =
        data instanceof Blob
          ? data
          : new Blob([data], { type: (MIME[ext] || 'text/plain') + ';charset=utf-8' });
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Downloaded ' + name);
  }
  const svgNow = () => {
    const { W, H } = dims(st);
    return toSVG(scene(st, W, H, { transparent: $('#e-tr').checked }).P, W, H, FONT_URL);
  };
  async function exportPNG() {
    try {
      dl(slug() + '.png', await blobOf(await exportCanvas()));
    } catch (e) {
      toast('The image could not be created');
    }
  }
  function saveProject() {
    dl(
      slug() + '.matrix.json',
      JSON.stringify({ app: 'matrix-studio', version: APP.version, ...st }, null, 2),
    );
  }
  async function shareLink() {
    try {
      const code = await encodeShare(st),
        url = `${location.origin}${location.pathname}#m=${code}`;
      if (navigator.share && matchMedia('(pointer:coarse)').matches) {
        try {
          await navigator.share({ title: st.title || APP.name, url });
          return;
        } catch (e) {
          if (e.name === 'AbortError') return;
        }
      }
      copyText(
        url,
        url.length > 8000
          ? 'Link copied. It is long, so some apps may cut it off.'
          : 'Share link copied. Anyone with it sees this matrix.',
      );
    } catch (e) {
      toast('The share link could not be created');
    }
  }
  $('#exp').addEventListener('click', async e => {
    const b = e.target.closest('[data-x]');
    if (!b) return;
    const x = b.dataset.x;
    try {
      if (x === 'png') await exportPNG();
      else if (x === 'svg') {
        await fontsReady;
        dl(slug() + '.svg', svgNow());
      } else if (x === 'copy') {
        const p = exportCanvas().then(blobOf);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': p })]);
        toast('Image copied. Paste it into your slide or doc.');
      } else if (x === 'copysvg') copyText(svgNow(), 'SVG code copied');
      else if (x === 'share') await shareLink();
      else if (x === 'json') saveProject();
      else if (x === 'open') $('#file').click();
      if (x !== 'open') closeMenus();
    } catch (err) {
      toast(
        x === 'copy'
          ? 'Your browser blocked copying images. Download the PNG instead.'
          : 'Something went wrong with the export',
      );
    }
  });

  /* ---------- more menu: appearance, help, install, start over ---------- */
  const AKEY = KEY + ':appearance';
  function setAppearance(v) {
    if (v === 'light' || v === 'dark') document.documentElement.dataset.theme = v;
    else delete document.documentElement.dataset.theme;
    store.set(AKEY, v);
    $$('input[name=appear]').forEach(r => (r.checked = r.value === v));
  }
  $$('input[name=appear]').forEach(r => r.addEventListener('change', () => setAppearance(r.value)));
  setAppearance(store.get(AKEY) || 'auto');
  const help = $('#help');
  function openHelp() {
    closeMenus();
    if (help.showModal) help.showModal();
    else help.setAttribute('open', '');
  }
  $('#helpBtn').addEventListener('click', openHelp);
  $('#resetAll').addEventListener('click', () => {
    closeMenus();
    loadDoc(tplState(TPL.find(t => t.id === 'blank')), 'Started a blank matrix. Undo to go back.');
  });
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    installEvt = e;
    $('#installBtn').hidden = false;
  });
  $('#installBtn').addEventListener('click', async () => {
    closeMenus();
    if (!installEvt) return;
    installEvt.prompt();
    try {
      await installEvt.userChoice;
    } catch (e) {}
    installEvt = null;
    $('#installBtn').hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    $('#installBtn').hidden = true;
    toast('Matrix Studio is installed');
  });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol))
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

  /* ---------- start ---------- */
  pushH();
  sync();
  const tab = store.get(KEY + ':tab');
  showTab(['content', 'data', 'design', 'tpl'].includes(tab) ? tab : 'content');
  paint();
  const ro = new ResizeObserver(() => paint());
  ro.observe(stage);
  fontsReady.then(() => {
    paint();
    themeThumbs();
    tplThumbs(true);
  });
  /* open a shared matrix from the link, keeping the previous one one Undo away */
  async function openShared() {
    const m = location.hash.match(/^#m=([\w-]+)/);
    if (!m) return;
    try {
      const ns = await decodeShare(m[1]);
      history.replaceState(null, '', location.pathname + location.search);
      loadDoc(ns, 'Opened a shared matrix. Undo returns to yours.');
    } catch (e) {
      toast('That share link is incomplete or damaged');
    }
  }
  openShared();
  window.addEventListener('hashchange', openShared);
}
