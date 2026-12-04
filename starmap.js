(function () {
  'use strict';

  const D = window.HAIRLAB_STARMAP;
  const NS = 'http://www.w3.org/2000/svg';
  const KEY = 'hairlab-starmap-2:';
  const $ = (sel, root) => (root || document).querySelector(sel);
  const svg = $('#map'), world = $('#world'), defs = $('#defs'), sky = $('#sky'), card = $('#card');

  const FONT = '"Segoe UI Variable Text","Segoe UI","PingFang SC","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif';
  const DARK = '#080c18';
  const VERDICT = {
    better: ['#7df0b0', '优于参照'],
    noise: ['#b9c4e2', '与参照持平'],
    worse: ['#d79090', '不及参照'],
    mixed: ['#ffd27a', '有升有降'],
    open: ['#8f9ab8', '尚无可比分数'],
    ref: ['#ffffff', '当前参照'],
  };
  const GROUP_VERDICT = {
    gain: ['#7df0b0', '有明确效果'],
    noise: ['#b9c4e2', '差别在噪声内'],
    mixed: ['#ffd27a', '部分有效'],
    ref: ['#f2c46d', '对照基线'],
    open: ['#8f9ab8', '训练中'],
  };
  const CONTEXT_SHORT = {PRED100: '预测骨链', PRED384: '预测骨链', GT384: 'GT 骨链'};
  const UNIT = {v: {t: 190, s: 255}, h: {t: 292, s: 178}};

  const SVG_CSS = `
text{font-family:${FONT};fill:#e9edf7}
.edge{fill:none;stroke-linecap:round;transition:opacity .18s}
.edge.glow{stroke-width:10;opacity:.1}
.edge.spine{stroke-width:2.2;opacity:.92}
.edge.member{stroke-width:1.5;opacity:.8}
.edge.cross{stroke-width:1.3;opacity:.65}
.edge.via{stroke-dasharray:2 6}
.edge.also{stroke-width:1.3;stroke-dasharray:5 5;opacity:.65}
.edge.tether{stroke-width:1.1;stroke-dasharray:1 6;opacity:.6}
.edge.minor{display:none}
.focus .edge.minor.on{display:inline}
.edge.uses{stroke-width:1;stroke-dasharray:1 5;opacity:.45}
.edge.compare{stroke-width:1.4;stroke-dasharray:7 6;opacity:.75}
.hit{fill:none;stroke:transparent;stroke-width:18;pointer-events:stroke;cursor:pointer}
.halo{paint-order:stroke;stroke:${DARK};stroke-width:4.5px;stroke-linejoin:round}
.elabel{font-size:calc(11px * var(--ls));fill:#c5cde6;text-anchor:middle;transition:opacity .18s}
.elabel.link{cursor:pointer}
.node{cursor:pointer;transition:opacity .18s}
.title{font-size:calc(14px * var(--ls));font-weight:600}
.sub{font-size:calc(10.5px * var(--ls));fill:#8f9ab8;font-weight:400}
.tag{font-size:calc(10.5px * var(--ls));font-weight:500}
.component .title{font-size:calc(11.5px * var(--ls));font-weight:500;fill:#c5cde6}
.group .title{font-size:calc(12.5px * var(--ls));font-weight:600}
.member .title{font-size:12.5px;font-weight:500}
.member .sub{font-size:10.5px}
.region{cursor:default}
.region-title{font-size:16px;font-weight:650}
.region-meta{font-size:11.5px;font-weight:400}
.region-q{font-size:12.5px;fill:#e9edf7}
.region-f{font-size:12.5px;fill:#a3aecb}
.region-close{font-size:12px;fill:#8f9ab8;cursor:pointer}
.region-close:hover{fill:#e9edf7}
.focus .node:not(.on),.focus .edge:not(.on),.focus .elabel:not(.on){opacity:.14}
.far .elabel,.far .milestone .sub,.far .group .sub,.far .component .title{display:none}
.brief{display:none}
.short .full,.short .tag{display:none}
.short .brief{display:inline}
.enter{animation:enter .36s ease}
@keyframes enter{from{opacity:0}}
`;

  // ---------- small helpers ----------

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const cd = v => v == null ? '—' : v.toFixed(6).replace(/^0/, '');
  const iou = v => v == null ? '—' : v.toFixed(4).replace(/^0/, '');
  const kstep = s => (s % 1000 ? (s / 1000).toFixed(1) : s / 1000) + 'k';
  const signed = (v, digits, unit) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(digits) + unit;

  function load(name, fallback) {
    try { const raw = localStorage.getItem(KEY + name); return raw === null ? fallback : JSON.parse(raw); } catch (e) { return fallback; }
  }
  function save(name, value) {
    try { localStorage.setItem(KEY + name, JSON.stringify(value)); } catch (e) { /* storage is optional */ }
  }
  function el(tag, attrs, parent, text) {
    const node = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] != null) node.setAttribute(k, attrs[k]);
    if (text != null) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  function wrap(text, max, maxLines) {
    // CJK characters break anywhere; runs of Latin letters, digits and their signs (CD, .005142, #13, 2k–4k) stay whole.
    const lines = [], size = s => [...s].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x2e7f ? 1 : 0.56), 0);
    let cur = '', width = 0;
    for (const piece of text.match(/[A-Za-z0-9.#%°–\-]+|[\s\S]/g) || []) {
      const w = size(piece);
      if (width + w > max && cur && !'，。？：；、）」％'.includes(piece)) { lines.push(cur); cur = ''; width = 0; }
      if (!cur && piece === ' ') continue;
      cur += piece; width += w;
    }
    if (cur) lines.push(cur);
    if (maxLines && lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…'; }
    return lines;
  }
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`;
  }

  // ---------- data indices ----------

  const nodeById = new Map(D.nodes.map(n => [n.id, n]));
  const groupById = new Map(D.groups.map(g => [g.id, g]));
  const routeById = new Map(D.routes.map(r => [r.id, r]));
  const groupOf = new Map();
  D.groups.forEach(g => g.members.forEach(id => groupOf.set(id, g)));
  const kidsOf = new Map();
  D.nodes.forEach(n => { if (n.parent) { if (!kidsOf.has(n.parent)) kidsOf.set(n.parent, []); kidsOf.get(n.parent).push(n.id); } });

  const routeOf = x => x.route || nodeById.get(x.anchor).route;
  const color = x => routeById.get(routeOf(x)).color;
  const runOrder = id => { const n = nodeById.get(id); return n.runs ? n.runs[0] + (n.readout_only ? .5 : 0) : 0; };
  const training = n => (n.status || []).some(s => s.phase !== 'complete');
  function statusText(n) {
    const st = n.status || [];
    if (!st.length) return '';
    const live = st.filter(s => s.phase !== 'complete');
    if (live.length) return '训练中 ' + live.map(s => `${kstep(s.step || 0)}/${kstep(s.total || 8000)}`).join('、');
    return '已训完 ' + kstep(st[0].total || st[0].step || 0);
  }
  function subline(n, member) {
    const run = n.runs ? '#' + n.runs.join('、#') + ' · ' : '';
    if (n.best) return member ? `${run}${kstep(n.best.step)} · ${cd(n.best.cd)}` : `${run}GT 骨链 · ${kstep(n.best.step)} · CD ${cd(n.best.cd)}`;
    if (n.runs) return run + (training(n) ? statusText(n) : '没有网格分数');
    if (n.metrics && n.metrics[0]) return `${CONTEXT_SHORT[n.metrics[0].context]} · CD ${cd(n.metrics[0].cd)}`;
    return n.sub || '';
  }

  // ---------- state ----------

  const S = {
    orient: load('orient', 'v') === 'h' ? 'h' : 'v',
    moved: Object.assign({v: {}, h: {}}, load('moved', {})),
    open: null,
    pin: null,
    hover: null,
    back: null,
    cam: {x: 0, y: 0, k: 1},
    caseIndex: 0,
    viewIndex: 0,
  };
  let L = null;
  let E = {nodes: new Map(), edges: []};
  let drag = null;
  let entering = '', drawnOpen = null;

  // ---------- layout ----------

  function point(id, p) {
    const m = S.moved[S.orient][id];
    if (m) return {x: m[0], y: m[1]};
    const u = UNIT[S.orient];
    return S.orient === 'v' ? {x: p[1] * u.s, y: p[0] * u.t} : {x: p[0] * u.t, y: p[1] * u.s};
  }

  function layoutRegion(g, pos, items) {
    // Members grow sideways, away from the main line: depth runs across it, siblings run along it.
    const v = S.orient === 'v', inside = new Set(g.members);
    const byRun = (a, b) => runOrder(a) - runOrder(b);
    const kids = id => (kidsOf.get(id) || []).filter(k => inside.has(k)).sort(byRun);
    const roots = g.members.filter(id => !inside.has(nodeById.get(id).parent)).sort(byRun);
    const loc = new Map();
    let slots = 0, deep = 0;
    const walk = (id, d) => {
      deep = Math.max(deep, d);
      const ks = kids(id).map(k => walk(k, d + 1));
      const s = ks.length ? (ks[0] + ks[ks.length - 1]) / 2 : slots++;
      loc.set(id, {s, d});
      return s;
    };
    roots.forEach(r => walk(r, 0));
    const pad = 28, c = pos.get(g.id), side = g.pos[1] < 0 ? -1 : 1;
    const stepS = v ? 64 : 168, stepD = v ? 264 : 98;
    const span = (slots - 1) * stepS, depth = deep * stepD;
    let W, H, x, y, q, f, place;
    if (v) {
      const innerW = Math.max(depth + 220, 540), perLine = Math.floor(innerW / 13.1);
      q = wrap(g.question, perLine); f = wrap(g.finding, perLine);
      const headH = 36 + (q.length + f.length) * 20 + 26;
      W = innerW + pad * 2; H = pad * 2 + headH + span + 58;
      x = side > 0 ? c.x - 64 : c.x + 64 - W; y = c.y - 44;
      const first = side > 0 ? x + pad + 12 : x + W - pad - 12, top = y + pad + headH + 10;
      place = l => ({x: first + side * l.d * stepD, y: top + l.s * stepS});
    } else {
      const textW = 318, perLine = Math.floor(textW / 13.1);
      q = wrap(g.question, perLine); f = wrap(g.finding, perLine);
      const textH = 36 + (q.length + f.length) * 20, treeW = span + 176, treeH = depth + 60;
      W = pad * 2 + textW + 40 + treeW; H = pad * 2 + Math.max(textH, treeH);
      x = c.x - 64; y = side > 0 ? c.y - 44 : c.y + 44 - H;
      const left = x + pad + textW + 40 + 12, first = side > 0 ? y + pad + 26 : y + H - pad - 34;
      place = l => ({x: left + l.s * stepS, y: first + side * l.d * stepD});
    }
    for (const id of g.members) { pos.set(id, place(loc.get(id))); items.push({id, type: 'member', data: nodeById.get(id)}); }
    return {g, x, y, w: W, h: H, pad, q, f, side};
  }

  function makeRoom(R, pos, items) {
    // Groups and components an open group would cover step past its far end, in order; anything clear of them stays put.
    const v = S.orient === 'v', m = 46, gap = v ? 96 : 200, shift = new Map();
    const along = p => v ? p.y : p.x, across = p => v ? p.x : p.y;
    const lo = (v ? R.x : R.y) - m, hi = (v ? R.x + R.w : R.y + R.h) + m, from = (v ? R.y : R.x) - m;
    let edge = (v ? R.y + R.h : R.x + R.w) + m + 30;
    const band = items.filter(i => (i.type === 'group' || i.type === 'component') && across(pos.get(i.id)) > lo && across(pos.get(i.id)) < hi)
      .sort((p, q) => along(pos.get(p.id)) - along(pos.get(q.id)));
    for (const item of band) {
      const q = pos.get(item.id), d = edge - along(q);
      if (along(q) <= from) continue;
      if (d <= 0) break;
      shift.set(item.id, v ? {x: 0, y: d} : {x: d, y: 0});
      pos.set(item.id, v ? {x: q.x, y: q.y + d} : {x: q.x + d, y: q.y});
      edge += gap;
    }
    return shift;
  }

  function computeLayout() {
    const pos = new Map(), items = [];
    for (const n of D.nodes) if (n.pos) { pos.set(n.id, point(n.id, n.pos)); items.push({id: n.id, type: n.kind, data: n}); }
    for (const g of D.groups) { pos.set(g.id, point(g.id, g.pos)); if (g.id !== S.open) items.push({id: g.id, type: 'group', data: g}); }
    const region = S.open ? layoutRegion(groupById.get(S.open), pos, items) : null;
    const shift = region ? makeRoom(region, pos, items) : new Map();
    const shown = new Map(items.map(i => [i.id, i]));
    const rep = id => shown.has(id) ? id : groupOf.has(id) && shown.has(groupOf.get(id).id) ? groupOf.get(id).id : null;
    const edges = [], isGroup = id => shown.get(id).type === 'group';
    for (const item of items) {
      const n = item.data;
      if (item.type === 'group') continue;
      const from = n.parent && rep(n.parent);
      if (from) {
        const kind = item.type === 'milestone' ? 'spine' : from === n.parent && groupOf.get(n.parent) === groupOf.get(n.id) ? 'member' : 'cross';
        edges.push({from, to: n.id, kind, via: from !== n.parent, label: kind === 'spine' ? n.change : null, color: color(n), fromColor: color(shown.get(from).data)});
      }
      // A second design this one also builds on.
      for (const id of n.also || []) if (shown.has(id)) edges.push({from: id, to: n.id, kind: 'also', color: color(n)});
    }
    // A collapsed group is tied only to nodes its members were really derived from, or that build on one of its members.
    // The nearest such node on the map is always drawn; the other ties appear while either end is highlighted.
    const ties = new Map();
    for (const n of D.nodes) for (const src of [n.parent].concat(n.also || [])) {
      const a = src && rep(src), b = rep(n.id);
      if (!a || !b || a === b || !isGroup(a) && !isGroup(b)) continue;
      if (!isGroup(b) && src === n.parent) continue;
      const key = a < b ? a + '|' + b : b + '|' + a;
      if (!ties.has(key)) ties.set(key, isGroup(b) ? {from: a, to: b} : {from: b, to: a});
    }
    const along = id => S.orient === 'v' ? pos.get(id).y : pos.get(id).x;
    for (const item of items) {
      if (item.type !== 'group') continue;
      let main = null, best = Infinity;
      ties.forEach(tie => {
        const other = tie.to === item.id ? tie.from : tie.from === item.id ? tie.to : null;
        if (!other || !shown.get(other).data.pos || isGroup(other)) return;
        const gap = Math.abs(along(other) - along(item.id));
        if (gap < best) { best = gap; main = tie; }
      });
      if (main) main.main = true;
    }
    ties.forEach(tie => edges.push({from: tie.from, to: tie.to, kind: 'tether', minor: !tie.main, color: color(shown.get(tie.to).data)}));
    D.links.forEach((l, i) => edges.push({from: l.from, to: l.to, kind: l.kind, label: l.label, id: l.note ? 'link:' + i : null,
      color: l.kind === 'compare' ? '#cfd6ee' : color(nodeById.get(l.to))}));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const item of items) { const p = pos.get(item.id); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const box = {x: x0 - 200, y: y0 - 110, w: x1 - x0 + 520, h: y1 - y0 + 260};
    if (region) { x0 = Math.min(x0, region.x); y0 = Math.min(y0, region.y); x1 = Math.max(x1, region.x + region.w); y1 = Math.max(y1, region.y + region.h); }
    const reach = {x0, y0, x1, y1};
    if (region) {
      const bx = Math.min(box.x, region.x - 40), by = Math.min(box.y, region.y - 40);
      box.w = Math.max(box.x + box.w, region.x + region.w + 40) - bx; box.h = Math.max(box.y + box.h, region.y + region.h + 40) - by;
      box.x = bx; box.y = by;
    }
    return {pos, items, shown, rep, region, edges, box, shift, reach};
  }

  function radius(id) {
    const item = L.shown.get(id);
    if (!item) return 0;
    if (item.type === 'group') return 15 + 3.6 * Math.sqrt(item.data.members.length);
    return item.type === 'milestone' ? 9 : 7;
  }

  // ---------- drawing ----------

  function flow(a, b, ra, rb) {
    // Main line: leaves and arrives along the development direction.
    if (S.orient === 'v') {
      const sgn = b.y >= a.y ? 1 : -1, y1 = a.y + sgn * ra, y2 = b.y - sgn * rb, m = (y2 - y1) / 2;
      return {d: `M${a.x},${y1}C${a.x},${y1 + m} ${b.x},${y2 - m} ${b.x},${y2}`, mid: {x: (a.x + b.x) / 2, y: (y1 + y2) / 2}};
    }
    const sgn = b.x >= a.x ? 1 : -1, x1 = a.x + sgn * ra, x2 = b.x - sgn * rb, m = (x2 - x1) / 2;
    return {d: `M${x1},${a.y}C${x1 + m},${a.y} ${x2 - m},${b.y} ${x2},${b.y}`, mid: {x: (x1 + x2) / 2, y: (a.y + b.y) / 2}};
  }
  function peel(a, b, ra) {
    // Into an open group from outside: runs along the main line first, then turns sideways into the member.
    if (S.orient === 'v') {
      const sgn = b.y >= a.y ? 1 : -1, y1 = a.y + sgn * Math.min(ra, Math.abs(b.y - a.y));
      return {d: `M${a.x},${y1}C${a.x},${b.y} ${(a.x + b.x) / 2},${b.y} ${b.x},${b.y}`};
    }
    const sgn = b.x >= a.x ? 1 : -1, x1 = a.x + sgn * Math.min(ra, Math.abs(b.x - a.x));
    return {d: `M${x1},${a.y}C${b.x},${a.y} ${b.x},${(a.y + b.y) / 2} ${b.x},${b.y}`};
  }
  function elbow(a, b) {
    // Inside an open group: straight out from the parent, turning just before the child so labels stay clear.
    if (S.orient === 'v') {
      const sgn = b.x >= a.x ? 1 : -1, turn = Math.min(84, Math.abs(b.x - a.x)), xa = b.x - sgn * turn, xm = xa + sgn * turn / 2;
      return {d: `M${a.x},${a.y}L${xa},${a.y}C${xm},${a.y} ${xm},${b.y} ${b.x},${b.y}`};
    }
    const sgn = b.y >= a.y ? 1 : -1, turn = Math.min(48, Math.abs(b.y - a.y)), ya = b.y - sgn * turn, ym = ya + sgn * turn / 2;
    return {d: `M${a.x},${a.y}L${a.x},${ya}C${a.x},${ym} ${b.x},${ym} ${b.x},${b.y}`};
  }
  function arc(a, b, bend) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, cx = mx - (b.y - a.y) * bend, cy = my + (b.x - a.x) * bend;
    return {d: `M${a.x},${a.y}Q${cx},${cy} ${b.x},${b.y}`, mid: {x: (mx + cx) / 2, y: (my + cy) / 2}};
  }

  function drawEdge(layers, e, index) {
    const a = L.pos.get(e.from), b = L.pos.get(e.to);
    const sign = S.orient === 'v' ? 1 : -1;
    const member = id => L.shown.get(id).type === 'member';
    const geo = e.kind === 'spine' ? flow(a, b, radius(e.from), radius(e.to)) : e.kind === 'member' ? elbow(a, b) : e.kind === 'cross' ? peel(a, b, radius(e.from))
      : e.kind === 'also' && member(e.to) !== member(e.from) ? (member(e.to) ? peel(a, b, radius(e.from)) : peel(b, a, radius(e.to)))
      : arc(a, b, sign * (e.kind === 'compare' ? .24 : .1));
    const inside = member(e.to) || e.kind === 'also' && member(e.from);
    const layer = inside ? layers.edges2 : layers.edges;
    let stroke = e.color;
    if (e.kind === 'spine' && e.fromColor !== e.color) {
      const grad = el('linearGradient', {id: 'eg' + index, gradientUnits: 'userSpaceOnUse', x1: a.x, y1: a.y, x2: b.x, y2: b.y}, defs);
      el('stop', {offset: 0, 'stop-color': e.fromColor}, grad);
      el('stop', {offset: 1, 'stop-color': e.color}, grad);
      stroke = `url(#eg${index})`;
    }
    const els = [];
    if (e.kind === 'spine') els.push(el('path', {class: 'edge glow', d: geo.d, stroke}, layer));
    els.push(el('path', {class: `edge ${e.kind}${e.via ? ' via' : ''}${e.minor ? ' minor' : ''}${inside ? entering : ''}`, d: geo.d, stroke}, layer));
    if (e.label) {
      els.push(el('text', {class: 'elabel halo' + (e.id ? ' link' : ''), x: geo.mid.x, y: geo.mid.y, dy: '.35em', 'data-id': e.id}, layers.labels, e.label));
    }
    if (e.id) { el('path', {class: 'hit', d: geo.d, 'data-id': e.id}, layer); e.mid = geo.mid; }
    E.edges.push({e, els});
  }

  function labelText(parent, attrs, lines) {
    const t = el('text', Object.assign({class: 'halo'}, attrs), parent);
    lines.forEach(line => {
      if (!line || !line.text) return;
      el('tspan', {class: line.cls, x: line.inline ? null : attrs.x, dx: line.inline ? line.dx || '.7em' : null, dy: line.dy, fill: line.fill}, t, line.text);
    });
    return t;
  }

  function drawMilestone(layer, n, p) {
    const c = color(n), v = S.orient === 'v';
    const g = el('g', {class: 'node milestone', 'data-id': n.id, transform: `translate(${p.x},${p.y})`}, layer);
    el('circle', {r: 36, fill: `url(#halo-${n.route})`}, g);
    const isRef = n.id === D.reference_node, isCand = n.id === D.candidate_node;
    if (isRef) el('circle', {r: 14.5, fill: 'none', stroke: '#fff', 'stroke-width': 1.3, opacity: .9}, g);
    if (isCand) el('circle', {r: 14.5, fill: 'none', stroke: c, 'stroke-width': 1.3, 'stroke-dasharray': '2 4'}, g);
    el('path', {d: 'M-24,0H24M0,-24V24', stroke: `url(#flare-${n.route})`, 'stroke-width': 1, fill: 'none'}, g);
    el('circle', {r: 8, fill: c, stroke: DARK, 'stroke-width': 1.5}, g);
    el('circle', {r: 3, fill: '#fff', opacity: .92}, g);
    const tag = isRef ? '当前参照' : isCand ? '当前候选' : !n.parent ? '起点' : '';
    labelText(g, v ? {x: 24, y: 0} : {x: 0, y: 17, 'text-anchor': 'middle'}, [
      {text: n.title, cls: 'title full', dy: v ? '-.2em' : '1.1em'},
      {text: n.short || n.title, cls: 'title brief', dy: v ? '-.2em' : '1.1em'},
      {text: tag, cls: 'tag', inline: true, fill: isRef ? '#fff' : c},
      {text: subline(n), cls: 'sub', dy: '1.6em'},
    ]);
    return g;
  }

  function drawComponent(layer, n, p) {
    const c = color(n), v = S.orient === 'v';
    const g = el('g', {class: 'node component', 'data-id': n.id, transform: `translate(${p.x},${p.y})`}, layer);
    el('circle', {r: 15, fill: 'transparent'}, g);
    el('circle', {r: 5.5, fill: DARK, stroke: c, 'stroke-width': 1.6}, g);
    el('circle', {r: 1.6, fill: c}, g);
    const left = v && n.pos[1] < 0;
    labelText(g, v ? {x: left ? -13 : 13, y: 0, 'text-anchor': left ? 'end' : 'start'} : {x: 0, y: 10, 'text-anchor': 'middle'},
      [{text: n.short || n.title, cls: 'title', dy: v ? '.35em' : '1.1em'}]);
    return g;
  }

  function drawGroup(layer, g, p) {
    const c = color(g), count = g.members.length, R = 15 + 3.6 * Math.sqrt(count), v = S.orient === 'v';
    const gv = GROUP_VERDICT[g.verdict];
    const node = el('g', {class: 'node group', 'data-id': g.id, transform: `translate(${p.x},${p.y})`}, layer);
    el('circle', {r: R * 2.2, fill: `url(#halo-${routeOf(g)})`, opacity: .75}, node);
    el('circle', {r: R, fill: 'rgba(8,12,24,.6)', stroke: c, 'stroke-opacity': .55, 'stroke-width': 1, 'stroke-dasharray': '1 4'}, node);
    g.members.forEach((id, i) => {
      const m = nodeById.get(id), vd = VERDICT[m.verdict], dot = vd ? vd[0] : c;
      const rr = R * .74 * Math.sqrt((i + .5) / count), a = i * 2.39996 + count;
      const hollow = m.verdict === 'open';
      el('circle', {cx: (rr * Math.cos(a)).toFixed(2), cy: (rr * Math.sin(a)).toFixed(2), r: hollow ? 2.1 : 2.6,
        fill: hollow ? 'none' : dot, stroke: hollow ? dot : null, 'stroke-width': hollow ? 1 : null}, node);
    });
    const side = g.pos[1] < 0 ? -1 : 1;
    labelText(node, v ? {x: side * (R + 11), y: 0, 'text-anchor': side < 0 ? 'end' : 'start'} : {x: 0, y: R + 5, 'text-anchor': 'middle'}, [
      {text: g.title, cls: 'title', dy: v ? '-.2em' : '1.1em'},
      {text: `${count} 项 ·`, cls: 'sub', dy: '1.6em'},
      {text: gv[1], cls: 'sub', inline: true, dx: '.4em', fill: gv[0]},
    ]);
    return node;
  }

  function drawMember(layer, n, p) {
    const vd = VERDICT[n.verdict], c = vd ? vd[0] : color(n), v = S.orient === 'v', hollow = n.verdict === 'open';
    const g = el('g', {class: 'node member' + entering, 'data-id': n.id, transform: `translate(${p.x},${p.y})`}, layer);
    el('circle', {r: 17, fill: 'transparent'}, g);
    if (training(n)) el('circle', {r: 10.5, fill: 'none', stroke: c, 'stroke-width': 1, 'stroke-dasharray': '2 3.4', opacity: .85}, g);
    el('circle', {r: 6, fill: hollow ? DARK : c, stroke: hollow ? c : DARK, 'stroke-width': 1.5}, g);
    const sub = subline(n, true), side = L.region ? L.region.side : 1;
    if (v) {
      const lines = wrap(n.title, 13, 2).map((text, i) => ({text, cls: 'title', dy: i ? '1.3em' : '1em'}));
      labelText(g, {x: side > 0 ? -7 : 7, y: 10, 'text-anchor': side > 0 ? 'start' : 'end'}, lines.concat([{text: sub, cls: 'sub', dy: '1.55em'}]));
    } else {
      const titles = wrap(n.title, 9.6, 2);
      const lines = titles.map((text, i) => ({text, cls: 'title', dy: i ? '1.3em' : titles.length > 1 ? '-.75em' : '-.15em'}));
      labelText(g, {x: 13, y: 0}, lines.concat([{text: sub, cls: 'sub', dy: '1.55em'}]));
    }
    return g;
  }

  function drawRegion(layer, R) {
    const g = R.g, c = color(g), gv = GROUP_VERDICT[g.verdict];
    const node = el('g', {class: 'node region' + entering, 'data-id': 'region'}, layer);
    el('rect', {x: R.x, y: R.y, width: R.w, height: R.h, rx: 24, fill: 'rgba(8,12,24,.94)', stroke: c, 'stroke-opacity': .34}, node);
    const tx = R.x + R.pad;
    let ty = R.y + R.pad + 16;
    const title = el('text', {x: tx, y: ty, class: 'region-title'}, node, g.title);
    el('tspan', {class: 'region-meta', dx: 12, fill: gv[0]}, title, `${g.members.length} 项 · ${gv[1]}`);
    el('text', {x: R.x + R.w - R.pad, y: ty, 'text-anchor': 'end', class: 'region-close', 'data-id': 'close'}, node, '收起 ✕');
    ty += 12;
    R.q.forEach(line => { ty += 20; el('text', {x: tx, y: ty, class: 'region-q'}, node, line); });
    ty += 4;
    R.f.forEach(line => { ty += 20; el('text', {x: tx, y: ty, class: 'region-f'}, node, line); });
    return node;
  }

  function render() {
    L = computeLayout();
    entering = S.open && S.open !== drawnOpen ? ' enter' : '';
    drawnOpen = S.open;
    E = {nodes: new Map(), edges: []};
    world.textContent = '';
    defs.textContent = '';
    el('style', {}, defs, SVG_CSS);
    for (const r of D.routes) {
      const grad = el('radialGradient', {id: 'halo-' + r.id}, defs);
      el('stop', {offset: 0, 'stop-color': r.color, 'stop-opacity': .5}, grad);
      el('stop', {offset: .32, 'stop-color': r.color, 'stop-opacity': .16}, grad);
      el('stop', {offset: 1, 'stop-color': r.color, 'stop-opacity': 0}, grad);
      const flare = el('radialGradient', {id: 'flare-' + r.id, gradientUnits: 'userSpaceOnUse', cx: 0, cy: 0, r: 24}, defs);
      el('stop', {offset: 0, 'stop-color': '#fff', 'stop-opacity': .7}, flare);
      el('stop', {offset: 1, 'stop-color': r.color, 'stop-opacity': 0}, flare);
    }
    const layers = {};
    for (const name of ['edges', 'labels', 'nodes', 'region', 'edges2', 'nodes2']) layers[name] = el('g', {class: 'layer-' + name}, world);
    if (L.region) E.nodes.set('region', drawRegion(layers.region, L.region));
    L.edges.forEach((e, i) => drawEdge(layers, e, i));
    for (const item of L.items) {
      const p = L.pos.get(item.id);
      const node = item.type === 'milestone' ? drawMilestone(layers.nodes, item.data, p)
        : item.type === 'component' ? drawComponent(layers.nodes, item.data, p)
        : item.type === 'group' ? drawGroup(layers.nodes, item.data, p)
        : drawMember(layers.nodes2, item.data, p);
      E.nodes.set(item.id, node);
    }
    L.blobs = [];
    const rand = rng(11);
    for (const item of L.items) {
      if (item.type === 'component' || item.type === 'member') continue;
      const p = L.pos.get(item.id), big = item.type === 'milestone';
      L.blobs.push({x: p.x + (rand() - .5) * 150, y: p.y + (rand() - .5) * 150, r: (big ? 300 : 210) + rand() * 110, color: color(item.data), a: big ? .1 : .06});
    }
    document.body.classList.toggle('open', !!S.open);
    applyFocus();
    refreshCard();
    paintSoon();
  }

  // ---------- focus ----------

  function focusSet() {
    const pinned = S.pin && (S.pin.startsWith('link:') || L.shown.has(S.pin)) ? S.pin : null;
    const h = S.hover && S.hover !== 'region' && S.hover !== 'close' ? S.hover : pinned;
    if (h && h.startsWith('link:')) {
      const l = D.links[+h.slice(5)];
      return new Set([l.from, l.to, h].concat(S.open ? ['region'] : []));
    }
    if (h && L.shown.has(h)) {
      const set = new Set([h]);
      if (!groupById.has(h)) {
        let cur = nodeById.get(h);
        while (cur && cur.parent) { const r = L.rep(cur.parent); if (r) set.add(r); cur = nodeById.get(cur.parent); }
        (kidsOf.get(h) || []).forEach(k => { const r = L.rep(k); if (r) set.add(r); });
      }
      L.edges.forEach(e => { if (e.kind !== 'compare' && e.kind !== 'spine' && (e.from === h || e.to === h)) { set.add(e.from); set.add(e.to); } });
      if (S.open) set.add('region');
      return set;
    }
    if (S.open) {
      const set = new Set(['region']);
      for (const item of L.items) if (item.type === 'member') { set.add(item.id); const r = L.rep(item.data.parent); if (r) set.add(r); (item.data.also || []).forEach(id => L.shown.has(id) && set.add(id)); }
      L.edges.forEach(e => { if (e.kind === 'also' && L.shown.get(e.from).type === 'member') set.add(e.to); });
      set.passive = true;
      return set;
    }
    return null;
  }

  function applyFocus() {
    const set = focusSet();
    svg.classList.toggle('focus', !!set);
    if (!set) return;
    E.nodes.forEach((node, id) => node.classList.toggle('on', set.has(id)));
    E.edges.forEach(x => {
      const on = x.e.id && set.has(x.e.id) || set.has(x.e.from) && set.has(x.e.to) && !(x.e.minor && set.passive);
      x.els.forEach(node => node.classList.toggle('on', !!on));
    });
  }

  // ---------- card ----------

  function gallery(n) {
    const pattern = n.best && n.best.image || n.image;
    if (!pattern || !D.gallery) return '';
    const cs = D.gallery.cases[S.caseIndex], view = D.gallery.views[S.viewIndex];
    const src = p => esc(p.replace('{case}', cs).replace('{view}', view[0]));
    const ref = D.reference;
    const figs = [['GT', D.gallery.gt]];
    if (n.id !== ref.node && ref.image) figs.push([`参照 ${ref.node} · ${kstep(ref.step)}`, ref.image]);
    figs.push([n.best ? `本节点 · ${kstep(n.best.step)}` : '本节点 · 8k', pattern]);
    return `<div class="c-imgs">${figs.map(f => `<figure><img src="${src(f[1])}" alt="" onerror="this.parentNode.style.display='none'"><figcaption>${esc(f[0])}</figcaption></figure>`).join('')}</div>`
      + `<div class="c-views"><span>验证发型 ${cs.slice(3)} · ${view[1]}</span>${D.gallery.views.map((x, i) => `<button type="button" data-view="${i}"${i === S.viewIndex ? ' class="on"' : ''}>${x[1]}</button>`).join('')}</div>`;
  }

  function scoreTable(n) {
    if (!n.runs) return '';
    if (!n.scores || !n.scores.length) return '<p class="c-hint">还没有网格分数。</p>';
    const ref = D.reference, several = new Set(n.scores.map(s => s.run)).size > 1;
    const rows = n.scores.map(s => {
      const d = (s.cd / ref.cd - 1) * 100, self = n.id === ref.node && s.name === ref.name;
      const cls = d < -D.noise.cd_pct ? 'up' : d > D.noise.cd_pct ? 'down' : 'flat';
      return `<tr${n.best && s.name === n.best.name ? ' class="best"' : ''}><td>${kstep(s.step)}${several ? ' #' + s.run : ''}</td><td>${cd(s.cd)}</td><td>${iou(s.iou)}</td>`
        + `<td class="${self ? 'flat' : cls}">${self ? '参照' : signed(d, 1, '%')}</td></tr>`;
    }).join('');
    return `<table class="c-table"><caption>GT 骨链 · 384 款验证${n.readout_only ? ' · 同一份权重换读出' : ''}</caption>`
      + `<thead><tr><th>检查点</th><th>CD</th><th>IoU</th><th>CD 对参照</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function spark(n) {
    const pts = (n.val || []).filter(p => p.loss != null);
    if (pts.length < 2) return '';
    const w = 132, h = 40, s0 = pts[0].step, s1 = pts[pts.length - 1].step;
    const lo = Math.min(...pts.map(p => p.loss)), hi = Math.max(...pts.map(p => p.loss));
    const X = s => 5 + (s - s0) / (s1 - s0 || 1) * (w - 10), Y = v => h - 6 - (v - lo) / (hi - lo || 1) * (h - 12);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + X(p.step).toFixed(1) + ',' + Y(p.loss).toFixed(1)).join('');
    const best = pts.reduce((a, b) => b.loss < a.loss ? b : a), last = pts[pts.length - 1];
    let text = `<b>验证损失</b>最低在 ${kstep(best.step)}`;
    if (last !== best && last.loss > best.loss * 1.1) text += `，${kstep(last.step)} 时是它的 ${(last.loss / best.loss).toFixed(1)} 倍`;
    const at = n.best && pts.find(p => p.step === n.best.step) || best, extra = [];
    if (at.angle != null) extra.push(`方向误差 ${at.angle.toFixed(1)}°`);
    if (at.width != null) extra.push(`宽度误差 ${at.width.toFixed(4).replace(/^0/, '')}`);
    if (extra.length) text += `<br>${kstep(at.step)}：${extra.join(' · ')}`;
    return `<div class="c-spark"><svg viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="${color(n)}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>`
      + `<circle cx="${X(best.step).toFixed(1)}" cy="${Y(best.loss).toFixed(1)}" r="3" fill="#ffd27a"/></svg><div>${text}</div></div>`;
  }

  function metricTables(n) {
    if (!n.metrics) return '';
    const byContext = new Map();
    n.metrics.forEach(m => { if (!byContext.has(m.context)) byContext.set(m.context, []); byContext.get(m.context).push(m); });
    let html = '';
    byContext.forEach((rows, context) => {
      html += `<table class="c-table"><caption>${esc(D.contexts[context].title)}</caption><thead><tr><th></th><th>CD</th><th>HD</th><th>IoU</th></tr></thead><tbody>`
        + rows.map(m => `<tr><td>${esc(m.label)}</td><td>${cd(m.cd)}</td><td>${m.hd == null ? '—' : m.hd.toFixed(4).replace(/^0/, '')}</td><td>${iou(m.iou)}</td></tr>`).join('')
        + '</tbody></table>';
    });
    return html;
  }

  function nodeCard(n) {
    const parent = n.parent && nodeById.get(n.parent), vd = VERDICT[n.verdict];
    const kind = n.runs ? (n.readout_only ? `训练 #${n.runs[0]} 的另一种读出` : '训练 ' + n.runs.map(r => '#' + r).join('、'))
      : n.kind === 'component' ? '组件' : n.kind === 'milestone' ? '主线节点' : '对照';
    const chips = [];
    if (vd) {
      let text = vd[1];
      if (n.delta) text += ` · CD ${signed(n.delta.cd_pct, 1, '%')} · IoU ${signed(n.delta.iou_pt, 2, ' 点')}`;
      chips.push(`<span class="chip" style="color:${vd[0]}"><i class="dot${n.verdict === 'open' ? ' hollow' : ''}"></i>${text}</span>`);
    }
    if (n.status && !n.readout_only) chips.push(`<span class="chip">${statusText(n)}</span>`);
    return `<div class="c-head"><span class="c-id">${n.id}<i>${kind}</i></span><button type="button" class="c-close" title="关闭">✕</button></div>`
      + `<h3>${esc(n.title)}</h3>`
      + (chips.length ? `<div class="chips">${chips.join('')}</div>` : '')
      + (parent ? `<p class="c-change"><b>改动</b>相对「${esc(parent.short || parent.title)}」：${esc(n.change)}</p>` : '')
      + (n.also || []).map(id => `<p class="c-change"><b>同时沿用</b>「${esc(nodeById.get(id).short || nodeById.get(id).title)}」</p>`).join('')
      + gallery(n) + scoreTable(n) + (n.readout_only ? '' : spark(n)) + metricTables(n)
      + (n.stats ? `<dl class="c-stats">${n.stats.map(s => `<dt>${esc(s[0])}</dt><dd>${esc(s[1])}</dd>`).join('')}</dl>` : '')
      + (n.note ? `<p class="c-note">${esc(n.note)}</p>` : '')
      + (n.href ? `<p><a class="c-link" href="${esc(n.href)}">打开结果对照页 →</a></p>` : '');
  }

  function groupCard(g) {
    const gv = GROUP_VERDICT[g.verdict], counts = {};
    g.members.forEach(id => { const v = nodeById.get(id).verdict; if (v) counts[v] = (counts[v] || 0) + 1; });
    const parts = ['better', 'noise', 'mixed', 'worse', 'open'].filter(v => counts[v])
      .map(v => `<span style="color:${VERDICT[v][0]}"><i class="dot${v === 'open' ? ' hollow' : ''}"></i>${counts[v]} ${VERDICT[v][1]}</span>`);
    return `<div class="c-head"><span class="c-id">对照组<i>${g.members.length} 项</i></span></div><h3>${esc(g.title)}</h3>`
      + `<div class="chips"><span class="chip" style="color:${gv[0]}"><i class="dot"></i>${gv[1]}</span></div>`
      + `<p class="c-q"><b>问题</b>${esc(g.question)}</p><p class="c-note">${esc(g.finding)}</p>`
      + (parts.length ? `<p class="c-counts">${parts.join('')}</p>` : '')
      + '<p class="c-hint">点击展开，看组内每一项</p>';
  }

  function cardHtml(id) {
    if (id.startsWith('link:')) {
      const l = D.links[+id.slice(5)];
      return `<div class="c-head"><span class="c-id">对比<i>${esc(nodeById.get(l.from).short)} ↔ ${esc(nodeById.get(l.to).short)}</i></span><button type="button" class="c-close" title="关闭">✕</button></div>`
        + `<h3>${esc(l.label)}</h3><p class="c-note">${esc(l.note)}</p>`;
    }
    if (groupById.has(id)) return L.shown.has(id) ? groupCard(groupById.get(id)) : '';
    return nodeById.has(id) && L.shown.has(id) ? nodeCard(nodeById.get(id)) : '';
  }

  function refreshCard() {
    const id = S.pin || S.hover;
    const html = id && !(drag && drag.moved) && id !== 'region' && id !== 'close' ? cardHtml(id) : '';
    if (!html) { card.hidden = true; return; }
    card.innerHTML = html;
    card.hidden = false;
    card.dataset.id = id;
    card.classList.toggle('pinned', S.pin === id);
    const subject = nodeById.get(id) || groupById.get(id);
    card.style.setProperty('--route', subject ? color(subject) : '#cfd6ee');
    card.scrollTop = 0;
    placeCard();
  }

  function placeCard() {
    if (card.hidden) return;
    const id = card.dataset.id, W = innerWidth, H = innerHeight, w = card.offsetWidth, h = card.offsetHeight, k = S.cam.k;
    let box;
    if (id.startsWith('link:')) {
      const edge = L.edges.find(e => e.id === id), x = edge.mid.x * k + S.cam.x, y = edge.mid.y * k + S.cam.y;
      box = {left: x - 80, right: x + 80, top: y - 12, bottom: y + 12};
    } else {
      const node = E.nodes.get(id), p = L.pos.get(id);
      if (!node || !p) { card.hidden = true; return; }
      const r = (radius(id) + 8) * k, cx = p.x * k + S.cam.x, cy = p.y * k + S.cam.y, text = node.querySelector('text').getBoundingClientRect();
      box = {left: Math.min(cx - r, text.left), right: Math.max(cx + r, text.right), top: Math.min(cy - r, text.top), bottom: Math.max(cy + r, text.bottom)};
    }
    const top = 66, mid = clamp((box.top + box.bottom) / 2 - 64, top, Math.max(top, H - h - 12)), across = clamp(box.left - 8, 12, Math.max(12, W - w - 12));
    let x, y;
    if (box.right + 14 + w <= W - 12) { x = box.right + 14; y = mid; }
    else if (box.bottom + 12 + h <= H - 12) { x = across; y = box.bottom + 12; }
    else if (box.left - 14 - w >= 12) { x = box.left - 14 - w; y = mid; }
    else if (box.top - 12 - h >= top) { x = across; y = box.top - 12 - h; }
    else { x = across; y = Math.max(top, H - h - 12); }
    card.style.left = x + 'px';
    card.style.top = y + 'px';
  }

  // ---------- camera ----------

  function setCam(c) {
    S.cam = c;
    world.setAttribute('transform', `translate(${c.x.toFixed(2)},${c.y.toFixed(2)}) scale(${c.k.toFixed(4)})`);
    const h = S.orient === 'h', far = c.k < (h ? .72 : .58);
    svg.style.setProperty('--ls', (c.k >= 1 ? Math.pow(c.k, -.45) : Math.min(Math.pow(c.k, -.85), far || !h ? 1.9 : 1.3)).toFixed(3));
    svg.classList.toggle('far', far);
    svg.classList.toggle('short', far && h);
    paintSoon();
    placeCard();
  }
  function bound(c) {
    const r = L.reach, m = 150;
    c.x = clamp(c.x, m - r.x1 * c.k, innerWidth - m - r.x0 * c.k);
    c.y = clamp(c.y, m - r.y1 * c.k, innerHeight - m - r.y0 * c.k);
    return c;
  }
  let anim = 0;
  function move(to, animate) {
    cancelAnimationFrame(anim);
    if (!animate) { setCam(to); return; }
    const W = innerWidth, H = innerHeight, from = S.cam, t0 = performance.now();
    const c0 = {x: (W / 2 - from.x) / from.k, y: (H / 2 - from.y) / from.k}, c1 = {x: (W / 2 - to.x) / to.k, y: (H / 2 - to.y) / to.k};
    const step = now => {
      const u = clamp((now - t0) / 480, 0, 1), e = 1 - Math.pow(1 - u, 3);
      const k = from.k * Math.pow(to.k / from.k, e), cx = c0.x + (c1.x - c0.x) * e, cy = c0.y + (c1.y - c0.y) * e;
      setCam({k, x: W / 2 - cx * k, y: H / 2 - cy * k});
      if (u < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  function camFit(box, maxK) {
    const W = innerWidth, H = innerHeight, top = 78, bottom = 40, side = 40;
    const k = clamp(Math.min((W - side * 2) / box.w, (H - top - bottom) / box.h), .22, maxK || 1.1);
    return {k, x: W / 2 - (box.x + box.w / 2) * k, y: top + (H - top - bottom) / 2 - (box.y + box.h / 2) * k};
  }
  function camStart() {
    const p = L.pos.get(D.nodes[0].id), W = innerWidth, H = innerHeight;
    return S.orient === 'v' ? {k: 1, x: W / 2 - p.x, y: 150 - p.y} : {k: 1, x: Math.min(260, W * .22) - p.x, y: H / 2 + 20 - p.y};
  }
  function camOn(id, k) {
    const p = L.pos.get(id), W = innerWidth, H = innerHeight;
    return {k, x: W * .4 - p.x * k, y: H * .46 - p.y * k};
  }
  function zoomAt(px, py, factor) {
    const c = S.cam, k = clamp(c.k * factor, .22, 2.6);
    setCam(bound({k, x: px - (px - c.x) * k / c.k, y: py - (py - c.y) * k / c.k}));
  }

  // ---------- sky ----------

  const stars = (function () {
    const rand = rng(7), list = [];
    for (let i = 0; i < 300; i++) list.push({x: rand(), y: rand(), z: [.03, .07, .13][i % 3], r: rand() < .08 ? 1.5 : rand() * .7 + .4, a: rand() * .55 + .15});
    return list;
  })();
  let skyQueued = 0;
  function paintSoon() { if (!skyQueued) skyQueued = requestAnimationFrame(paintSky); }
  function paintSky() {
    skyQueued = 0;
    const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2), ctx = sky.getContext('2d');
    if (sky.width !== Math.round(W * dpr) || sky.height !== Math.round(H * dpr)) { sky.width = Math.round(W * dpr); sky.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#070b18'); bg.addColorStop(1, '#0a0e1f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const c = S.cam;
    ctx.globalCompositeOperation = 'lighter';
    for (const b of (L ? L.blobs : [])) {
      const x = b.x * c.k + c.x, y = b.y * c.k + c.y, r = b.r * c.k;
      if (x + r < 0 || y + r < 0 || x - r > W || y - r > H) continue;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, rgba(b.color, b.a)); grad.addColorStop(1, rgba(b.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    const TW = 1500, TH = 1100;
    for (const s of stars) {
      const sx = ((s.x * TW + c.x * s.z) % TW + TW) % TW, sy = ((s.y * TH + c.y * s.z) % TH + TH) % TH;
      ctx.fillStyle = `rgba(214,224,255,${s.a})`;
      for (let x = sx; x < W; x += TW) for (let y = sy; y < H; y += TH) { ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.2832); ctx.fill(); }
    }
  }

  // ---------- actions ----------

  function syncHash() {
    const id = S.pin && !S.pin.startsWith('link:') ? S.pin : S.open;
    try { history.replaceState(null, '', id ? '#' + id : location.pathname + location.search); } catch (e) { /* file:// may refuse */ }
  }
  function openGroup(id, animate) {
    if (!S.open) S.back = Object.assign({}, S.cam);
    S.open = id; S.pin = null; S.hover = null;
    render();
    fitOpen(animate);
    syncHash();
  }
  function fitOpen(animate) {
    const R = L.region;
    let x0 = R.x - 30, y0 = R.y - 30, x1 = R.x + R.w + 30, y1 = R.y + R.h + 30;
    const near = [];
    L.items.forEach(item => {
      if (item.type !== 'member') return;
      const r = L.rep(item.data.parent), p = r && L.shown.get(r).type !== 'member' ? L.pos.get(r) : null;
      if (p && p.x > x0 - 400 && p.x < x1 + 400 && p.y > y0 - 220 && p.y < y1 + 220) near.push(p);
    });
    near.forEach(p => { x0 = Math.min(x0, p.x - 70); y0 = Math.min(y0, p.y - 50); x1 = Math.max(x1, p.x + 70); y1 = Math.max(y1, p.y + 50); });
    const cam = camFit({x: x0, y: y0, w: x1 - x0, h: y1 - y0}, 1.05);
    if (cam.k < .84) {
      // Too large to read when fitted: keep the text legible and start at the side nearest the main line.
      const k = .84, W = innerWidth, H = innerHeight, v = S.orient === 'v';
      const fitX = (x1 - x0) * k <= W - 60, fitY = (y1 - y0) * k <= H - 110;
      cam.k = k;
      cam.x = fitX ? W / 2 - (x0 + x1) / 2 * k : v && R.side < 0 ? W - 30 - x1 * k : 30 - x0 * k;
      cam.y = fitY ? 78 + (H - 118) / 2 - (y0 + y1) / 2 * k : !v && R.side < 0 ? H - 40 - y1 * k : 84 - y0 * k;
    }
    const target = S.pin && L.pos.get(S.pin);
    if (target) {
      const W = innerWidth, H = innerHeight, sx = target.x * cam.k + cam.x, sy = target.y * cam.k + cam.y;
      cam.x += clamp(sx, 120, Math.max(120, W - 440)) - sx;
      cam.y += clamp(sy, 130, Math.max(130, H - 170)) - sy;
    }
    move(cam, animate);
  }
  function closeGroup() {
    const back = S.back;
    S.open = null; S.pin = null; S.hover = null; S.back = null;
    render();
    if (back) move(bound(back), true);
    syncHash();
  }
  function pin(id) {
    S.pin = S.pin === id ? null : id;
    applyFocus();
    refreshCard();
    syncHash();
  }
  function goTo(id, animate) {
    if (groupById.has(id)) { openGroup(id, animate); return; }
    if (!nodeById.has(id)) return;
    const owner = groupOf.get(id);
    if (owner && S.open !== owner.id) { if (!S.open) S.back = Object.assign({}, S.cam); S.open = owner.id; }
    if (!owner && S.open) { S.open = null; S.back = null; }
    S.pin = id; S.hover = null;
    render();
    if (owner) fitOpen(animate); else move(camOn(id, clamp(S.cam.k, .85, 1.15)), animate);
    syncHash();
  }
  function setOrient(o) {
    if (o === S.orient) return;
    let near = D.nodes[0].id, best = Infinity;
    const cx = (innerWidth / 2 - S.cam.x) / S.cam.k, cy = (innerHeight / 2 - S.cam.y) / S.cam.k;
    for (const item of L.items) if (item.type === 'milestone') { const p = L.pos.get(item.id), d = Math.hypot(p.x - cx, p.y - cy); if (d < best) { best = d; near = item.id; } }
    S.orient = o; S.back = null;
    save('orient', o);
    markOrient();
    render();
    if (S.open) { fitOpen(false); return; }
    const p = L.pos.get(near), k = S.cam.k;
    move(bound({k, x: innerWidth / 2 - p.x * k, y: innerHeight / 2 - p.y * k}), false);
  }
  function markOrient() {
    document.querySelectorAll('#orient button').forEach(b => b.classList.toggle('on', b.dataset.orient === S.orient));
  }

  function exportSvg() {
    const b = L.box, out = svg.cloneNode(true);
    ['id', 'class', 'style'].forEach(a => out.removeAttribute(a));
    out.setAttribute('viewBox', `${b.x} ${b.y} ${b.w} ${b.h}`);
    out.setAttribute('width', Math.round(b.w));
    out.setAttribute('height', Math.round(b.h));
    const w = out.querySelector('#world');
    w.removeAttribute('transform');
    out.querySelectorAll('.hit,.minor,.region-close,[fill="transparent"]').forEach(x => x.remove());
    out.querySelectorAll('.enter').forEach(x => x.classList.remove('enter'));
    out.querySelector('style').textContent = SVG_CSS.replace(/calc\(([\d.]+)px \* var\(--ls\)\)/g, '$1px');
    const back = el('g', {});
    el('rect', {x: b.x, y: b.y, width: b.w, height: b.h, fill: '#080c19'}, back);
    L.blobs.forEach(blob => el('circle', {cx: blob.x.toFixed(0), cy: blob.y.toFixed(0), r: blob.r.toFixed(0), fill: `url(#halo-${routeIdOfColor(blob.color)})`, opacity: .35}, back));
    out.insertBefore(back, w);
    const blobData = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(out)], {type: 'image/svg+xml'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blobData);
    a.download = `hairlab-starmap-${D.updated_at}-${S.orient === 'v' ? 'vertical' : 'horizontal'}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function routeIdOfColor(c) { return (D.routes.find(r => r.color === c) || D.routes[0]).id; }

  // ---------- chrome ----------

  function buildChrome() {
    const a = D.audit, when = (a.observed_at || '').slice(5, 16).replace('T', ' ');
    $('#stamp').textContent = `数据截至 ${when} · ${a.runs} 个训练，${a.training} 个还在训 · ${a.scored} 次网格评测`;

    const max = Math.max(...D.ruler.flatMap(t => t.points.map(p => p.cd))) * 1.03;
    $('#ruler').innerHTML = '<h3 class="panel-title">CD 标尺<small>越短越好 · 点一行定位</small></h3><div class="panel-body">'
      + D.ruler.map(t => `<div class="track"><h4>${esc(t.title)}</h4>`
        + t.points.map(p => `<div class="bar" data-node="${p.node || ''}" style="color:${p.node ? color(nodeById.get(p.node)) : '#dfe5f7'}"><span style="color:var(--soft)">${esc(p.label)}</span><i><b style="width:${(p.cd / max * 100).toFixed(1)}%"></b></i><em>${cd(p.cd)}</em></div>`).join('')
        + (t.missing ? `<div class="bar none"><span>${esc(t.missing.label)}</span><i></i></div><div class="bar none" style="height:auto"><span></span><span>${esc(t.missing.text)}</span></div>` : '')
        + '</div>').join('') + '</div>';
    $('#ruler').classList.toggle('folded', load('ruler', innerWidth >= 1500) === false);

    const n = D.noise;
    $('#legend').innerHTML = '<h3 class="panel-title">图例<small>点击收起</small></h3><div class="panel-body">'
      + `<div class="legend-row">${D.routes.map(r => `<span style="color:${r.color}"><i class="dot star"></i><span style="color:var(--soft)">${esc(r.title)}</span></span>`).join('')}</div>`
      + '<div class="legend-row"><span><i class="dot star" style="color:#dfe5f7"></i>主线节点</span><span><i class="dot cluster" style="color:#dfe5f7"></i>对照组，点击展开</span><span><i class="dot hollow" style="color:#dfe5f7"></i>组件</span></div>'
      + '<div class="legend-row"><span><svg class="ln" viewBox="0 0 26 8"><path d="M1,4H25"/></svg>改了什么</span><span><svg class="ln" viewBox="0 0 26 8"><path d="M1,4H25" stroke-dasharray="5 4"/></svg>同时沿用</span><span><svg class="ln" viewBox="0 0 26 8"><path d="M1,4H25" stroke-width="1.4" stroke-dasharray="7 5"/></svg>同条件对比</span><span><svg class="ln" viewBox="0 0 26 8"><path d="M1,4H25" stroke-dasharray="1 4"/></svg>组件、星团来源</span></div>'
      + `<div class="legend-row">${['noise', 'worse', 'better', 'open'].map(v => `<span style="color:${VERDICT[v][0]}"><i class="dot${v === 'open' ? ' hollow' : ''}"></i><span style="color:var(--soft)">${VERDICT[v][1]}</span></span>`).join('')}</div>`
      + ((n.gaps || []).length
        ? `<p class="legend-note">同一设计训练两次（#${n.runs.join('、#')}）：${n.gaps.map(g => `${kstep(g.step)} 时 CD 差 ${g.cd_pct}%、IoU 差 ${g.iou_pt} 点`).join('，')}。取较大的一组（${n.cd_pct}%、${n.iou_pt} 点），小于它记作持平。</p></div>`
        : `<p class="legend-note">还没有同一设计的重复训练可比，暂按 CD ${n.cd_pct}%、IoU ${n.iou_pt} 点记作持平。</p></div>`);
    $('#legend').classList.toggle('folded', load('legend', false) === false);

    ['ruler', 'legend'].forEach(name => {
      $('#' + name + ' .panel-title').addEventListener('click', () => { if (S.open) return; const folded = $('#' + name).classList.toggle('folded'); save(name, !folded); });
    });
    $('#ruler').addEventListener('click', e => { const bar = e.target.closest('.bar'); if (bar && bar.dataset.node) goTo(bar.dataset.node, true); });
    markOrient();
  }

  // ---------- search ----------

  const index = [];
  D.nodes.forEach(n => index.push({id: n.id, title: n.title, meta: n.id + (n.runs ? ' · #' + n.runs.join(' #') : ''), sub: n.change || '', runs: n.runs || [],
    hay: [n.id, n.title, n.short, n.change, n.note].join(' ').toLowerCase()}));
  D.groups.forEach(g => index.push({id: g.id, title: g.title, meta: `对照组 · ${g.members.length} 项`, sub: g.question, runs: [],
    hay: [g.title, g.question, g.finding].join(' ').toLowerCase()}));
  let hits = [], hitAt = 0;
  function search(text) {
    const s = text.trim().toLowerCase();
    if (!s) return [];
    const num = /^#?(\d+)$/.exec(s);
    if (num) { const byRun = index.filter(x => x.runs.includes(+num[1])); if (byRun.length) return byRun; }
    const terms = s.split(/\s+/);
    return index.filter(x => terms.every(t => x.hay.includes(t))).slice(0, 8);
  }
  function showHits() {
    const list = $('#hits'), text = $('#q').value;
    list.hidden = !text.trim();
    list.innerHTML = hits.length ? hits.map((h, i) => `<li data-id="${h.id}"${i === hitAt ? ' class="on"' : ''}><b>${esc(h.title)}</b><i>${esc(h.meta)}</i>${h.sub ? `<span>${esc(h.sub)}</span>` : ''}</li>`).join('')
      : '<li class="none">没有匹配的节点</li>';
  }
  function chooseHit(id) {
    $('#q').value = ''; hits = []; $('#hits').hidden = true; $('#q').blur();
    goTo(id, true);
  }

  // ---------- events ----------

  function hideHint() { $('#hint').classList.add('gone'); }
  let renderQueued = 0, lastTap = {id: null, at: 0};

  svg.addEventListener('pointerdown', e => {
    if (e.button) return;
    cancelAnimationFrame(anim);
    const hit = e.target.closest('[data-id]'), id = hit ? hit.dataset.id : null, item = id && L.shown.get(id);
    drag = {id, movable: item && item.type !== 'member' ? id : null, sx: e.clientX, sy: e.clientY, cam: Object.assign({}, S.cam), start: item ? {x: L.pos.get(id).x - (L.shift.get(id) || {x: 0}).x, y: L.pos.get(id).y - (L.shift.get(id) || {y: 0}).y} : null, moved: false};
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) { drag.moved = true; hideHint(); card.hidden = !S.pin; svg.classList.add('panning'); }
    if (drag.movable) {
      S.moved[S.orient][drag.movable] = [Math.round(drag.start.x + dx / S.cam.k), Math.round(drag.start.y + dy / S.cam.k)];
      if (!renderQueued) renderQueued = requestAnimationFrame(() => { renderQueued = 0; render(); });
    } else {
      setCam(bound({k: drag.cam.k, x: drag.cam.x + dx, y: drag.cam.y + dy}));
    }
  });
  function endDrag(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    svg.classList.remove('panning');
    if (d.moved) { if (d.movable) save('moved', S.moved); refreshCard(); return; }
    if (e.type !== 'pointerup') return;
    if (d.id === 'close') closeGroup();
    else if (d.id === 'region') { if (S.pin) pin(S.pin); }
    else if (d.id && groupById.has(d.id)) openGroup(d.id, true);
    else if (d.id) {
      const twice = lastTap.id === d.id && e.timeStamp - lastTap.at < 350 && nodeById.has(d.id);
      lastTap = {id: d.id, at: e.timeStamp};
      if (twice) { S.pin = null; pin(d.id); move(camOn(d.id, Math.max(S.cam.k, 1.25)), true); } else pin(d.id);
    }
    else if (S.pin) pin(S.pin);
    else if (S.open) closeGroup();
  }
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);

  svg.addEventListener('pointerover', e => {
    if (drag) return;
    const hit = e.target.closest('[data-id]'), id = hit ? hit.dataset.id : null;
    if (id === S.hover) return;
    S.hover = id;
    applyFocus();
    if (!S.pin) refreshCard();
  });
  svg.addEventListener('pointerleave', () => {
    if (drag || !S.hover) return;
    S.hover = null;
    applyFocus();
    if (!S.pin) refreshCard();
  });
  svg.addEventListener('wheel', e => {
    e.preventDefault();
    cancelAnimationFrame(anim);
    hideHint();
    const unit = e.deltaMode === 1 ? 32 : 1, dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.ctrlKey || e.metaKey) { zoomAt(e.clientX, e.clientY, Math.exp(-dy * .0024)); return; }
    const c = Object.assign({}, S.cam);
    if (S.orient === 'v') { if (e.shiftKey) c.x -= dy || dx; else { c.x -= dx; c.y -= dy; } }
    else if (e.shiftKey) c.y -= dy || dx;
    else c.x -= dx + dy;
    setCam(bound(c));
  }, {passive: false});

  card.addEventListener('click', e => {
    if (e.target.closest('.c-close')) { pin(S.pin); return; }
    const view = e.target.closest('[data-view]');
    if (view) { S.viewIndex = +view.dataset.view; refreshCard(); return; }
    if (e.target.closest('.c-imgs')) { S.caseIndex = (S.caseIndex + 1) % D.gallery.cases.length; refreshCard(); }
  });

  $('#orient').addEventListener('click', e => { const b = e.target.closest('[data-orient]'); if (b) setOrient(b.dataset.orient); });
  $('#to-start').addEventListener('click', () => move(camStart(), true));
  $('#to-fit').addEventListener('click', () => move(camFit(L.box), true));
  $('#relayout').addEventListener('click', () => { S.moved[S.orient] = {}; save('moved', S.moved); render(); move(camFit(L.box), true); });
  $('#export').addEventListener('click', exportSvg);

  $('#q').addEventListener('input', () => { hits = search($('#q').value); hitAt = 0; showHits(); });
  $('#q').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) { hitAt = (hitAt + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; showHits(); } }
    else if (e.key === 'Enter' && hits[hitAt]) chooseHit(hits[hitAt].id);
    else if (e.key === 'Escape') { $('#q').value = ''; hits = []; $('#hits').hidden = true; $('#q').blur(); }
    e.stopPropagation();
  });
  $('#q').addEventListener('blur', () => setTimeout(() => { $('#hits').hidden = true; }, 160));
  $('#q').addEventListener('focus', () => { if ($('#q').value.trim()) showHits(); });
  $('#hits').addEventListener('pointerdown', e => { const li = e.target.closest('li[data-id]'); if (li) { e.preventDefault(); chooseHit(li.dataset.id); } });

  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
    const c = Object.assign({}, S.cam);
    if (e.key === 'Escape') { if (S.pin) pin(S.pin); else if (S.open) closeGroup(); }
    else if (e.key === '/') { e.preventDefault(); $('#q').focus(); }
    else if (e.key === '0') move(camFit(L.box), true);
    else if (e.key === 'Home') move(camStart(), true);
    else if (e.key === '+' || e.key === '=') zoomAt(innerWidth / 2, innerHeight / 2, 1.2);
    else if (e.key === '-') zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.2);
    else if (e.key.startsWith('Arrow')) {
      const step = 90;
      if (e.key === 'ArrowUp') c.y += step; else if (e.key === 'ArrowDown') c.y -= step; else if (e.key === 'ArrowLeft') c.x += step; else c.x -= step;
      setCam(bound(c));
    }
  });
  addEventListener('resize', () => { paintSoon(); placeCard(); });

  // ---------- start ----------

  buildChrome();
  render();
  setCam(camStart());
  function fromHash(animate) {
    let id = '';
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* not a node id */ }
    if (id && id !== (S.pin || S.open) && (nodeById.has(id) || groupById.has(id))) goTo(id, animate);
  }
  fromHash(false);
  addEventListener('hashchange', () => fromHash(true));
  setTimeout(hideHint, 9000);
})();
