// 2D 童话风国家地图（Canvas 版）
// 性能要点（实测每帧约 4ms，旧的 SVG 版每帧要重排整棵 SVG 并重算噪声滤镜）：
//  1. 投影和每个省份的 Path2D 路径只算一次，星球页空闲时就提前为有景点的国家算好（prepare）。
//  2. 手绘抖动边界在建图时一次性算进路径，不再用每帧都要重算的 SVG 噪声滤镜。
//  3. 每帧只用 GPU 画路径，跳过屏幕外的省份；纸纹是一张小贴图平铺。
//  （试过把整张地图预渲染成大位图再贴图，反而更慢：大位图每帧都要重新上传到显卡。）
import { GROUPS, SUPER } from './data.js';
import { isLit } from './store.js';

const LAND = ['#ffd9e6', '#ffeab0', '#cdeed9', '#d4e4ff', '#e6d9ff', '#ffdcc8', '#dff3c0'];
const NATURE = new Set(SUPER.自然);
const tierVisible = (tier, k) => tier === 1 || (tier === 2 && k >= 2) || (tier === 3 && k >= 4);
const needK = (s) => Math.max(s.group ? GROUPS[s.group].split + 0.6 : 0, s.tier === 1 ? 3.2 : s.tier === 2 ? 4.2 : 6);
export const spotColor = (s) => (NATURE.has(s.tags[0]) ? '#bfe6ff' : '#ffd6b5');
const DPR = () => Math.min(devicePixelRatio || 1, 2);

// ---------- 手绘抖动：按坐标算的平滑噪声，相邻省份共用的边抖得一样，不会出现裂缝 ----------
function hash(i, j) {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const i = Math.floor(x); const j = Math.floor(y);
  const fx = x - i; const fy = y - j;
  const u = fx * fx * (3 - 2 * fx); const v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j); const b = hash(i + 1, j); const c = hash(i, j + 1); const d = hash(i + 1, j + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
function roughContext(p2d, amp = 1.4, freq = 1 / 16) {
  const jx = (x, y) => x + amp * (vnoise(x * freq, y * freq) + 0.45 * vnoise(x * freq * 2.7 + 40, y * freq * 2.7));
  const jy = (x, y) => y + amp * (vnoise(x * freq + 91, y * freq + 17) + 0.45 * vnoise(x * freq * 2.7 + 7, y * freq * 2.7 + 63));
  return {
    moveTo(x, y) { p2d.moveTo(jx(x, y), jy(x, y)); },
    lineTo(x, y) { p2d.lineTo(jx(x, y), jy(x, y)); },
    closePath() { p2d.closePath(); },
    arc() {},
  };
}

// 纸张颗粒纹理（只生成一次）
let grain;
function grainCanvas() {
  if (grain) return grain;
  grain = document.createElement('canvas');
  grain.width = grain.height = 192;
  const c = grain.getContext('2d');
  const img = c.createImageData(192, 192);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = Math.random() * 20;
  }
  c.putImageData(img, 0, 0);
  return grain;
}

export function createMap({ canvasEl, markersEl, photos, onSpot, getInsets }) {
  const ctx = canvasEl.getContext('2d');
  const hitCtx = document.createElement('canvas').getContext('2d');
  const sel = d3.select(canvasEl);
  let W = innerWidth;
  let H = innerHeight;
  let dpr = DPR();
  let sc = null; // 当前国家的“场景”：投影、路径、缓存
  const scenes = new Map();
  let transform = d3.zoomIdentity;
  let matches = null; // Set<id> | null
  let selected = null;
  let spots = [];
  let groups = [];
  let hover = null;
  const els = new Map();
  let raf = 0;
  let needMap = true;
  const pattern = ctx.createPattern(grainCanvas(), 'repeat');

  function resizeCanvas() {
    W = innerWidth; H = innerHeight; dpr = DPR();
    canvasEl.width = Math.round(W * dpr);
    canvasEl.height = Math.round(H * dpr);
  }
  resizeCanvas();

  const zoom = d3.zoom()
    .scaleExtent([0.7, 160])
    .on('zoom', (e) => {
      transform = e.transform;
      schedule(true);
    });
  sel.call(zoom).on('dblclick.zoom', null);

  function schedule(mapToo = true) {
    if (mapToo) needMap = true;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (needMap) { needMap = false; drawMap(); }
      renderMarkers();
    });
  }

  // ---------- 场景：投影 + 路径（可以提前在后台准备好） ----------
  function prepare(cfg) {
    const key = `${cfg.iso}|${W}x${H}`;
    if (scenes.has(key)) return scenes.get(key);
    const t0 = performance.now();
    const feats = cfg.features.map(rewind);
    const projection = cfg.makeProjection(W, H, feats);
    // 小图（美国的阿拉斯加、夏威夷）：各自的投影，画在本土旁边的框里
    const insets = cfg.makeInsets ? cfg.makeInsets(W, H, feats, projection) : [];
    const base = cfg.pointFallback ? cfg.pointFallback(projection) : projection;
    const point = insets.length ? (ll) => { const i = insets.find((n) => n.has(ll)); return i ? i.projection(ll) : base(ll); } : base;
    const path = d3.geoPath(projection);
    const insetPaths = insets.map((n) => d3.geoPath(n.projection));
    const pathFor = (f) => { const i = insets.findIndex((n) => n.match(f)); return i < 0 ? path : insetPaths[i]; };
    const projFor = (f) => { const i = insets.find((n) => n.match(f)); return i ? i.projection : projection; };
    const provs = feats.filter((f) => !f.properties.decor);
    const decorFeats = feats.filter((f) => f.properties.decor);
    const colors = colorize(provs);
    const landAll = new Path2D();
    const items = provs.map((f, i) => {
      const p2d = new Path2D();
      const fp = pathFor(f);
      fp.context(roughContext(p2d))(f);
      fp.context(null);
      landAll.addPath(p2d);
      const b = fp.bounds(f);
      const prov = cfg.provOf(f);
      let xy = null;
      if (f.properties.centroid) xy = projFor(f)(f.properties.centroid);
      if (!xy) xy = largestCentroid(f, fp);
      return { f, p2d, color: colors[i], bbox: [b[0][0] - 4, b[0][1] - 4, b[1][0] + 4, b[1][1] + 4], prov, label: prov, xy, area: fp.area(f), lit: false };
    }).filter((it) => Number.isFinite(it.bbox[0]));
    // 周边不属于这张地图的国家：画成淡淡的灰紫色陆地，只当背景
    let context = null;
    if (cfg.context?.length) {
      context = new Path2D();
      for (const f of cfg.context) path.context(context)(f);
      path.context(null);
    }
    const frames = insets.map((n) => n.box);
    const decor = new Path2D();
    for (const f of decorFeats) path.context(decor)(f);
    path.context(null);
    let grat = null;
    if (cfg.graticule) { grat = new Path2D(); path.context(grat)(d3.geoGraticule().step([5, 5])()); path.context(null); }
    const x0 = d3.min(items, (d) => d.bbox[0]); const y0 = d3.min(items, (d) => d.bbox[1]);
    const x1 = d3.max(items, (d) => d.bbox[2]); const y1 = d3.max(items, (d) => d.bbox[3]);
    // 主要城市，以及城市之间的干线（每段画成一条轻微弯曲的弧线，像手绘的铁路）
    const cities = (cfg.cities || []).map(([name, lng, lat, rank]) => ({ name, rank, xy: point([lng, lat]) })).filter((c) => c.xy);
    const at = Object.fromEntries(cities.map((c) => [c.name, c.xy]));
    let links = null;
    if (cfg.links?.length) {
      links = new Path2D();
      const done = new Set();
      for (const chain of cfg.links) {
        for (let i = 1; i < chain.length; i++) {
          const a = at[chain[i - 1]]; const b = at[chain[i]];
          const id = [chain[i - 1], chain[i]].sort().join('-');
          if (!a || !b || done.has(id)) continue;
          done.add(id);
          const dx = b[0] - a[0]; const dy = b[1] - a[1];
          links.moveTo(a[0], a[1]);
          links.quadraticCurveTo((a[0] + b[0]) / 2 - dy * 0.08, (a[1] + b[1]) / 2 + dx * 0.08, b[0], b[1]);
        }
      }
    }
    const deco = (cfg.deco || []).map(([e, lng, lat]) => ({ e, xy: point([lng, lat]) })).filter((d) => d.xy);
    const scene = { key, cfg, projection, point, items, landAll, decor, grat, links, cities, context, frames, bounds: [x0, y0, x1 + 12, y1 + 16], deco, litKey: null };
    scenes.set(key, scene);
    updateLit(scene);
    scene.ms = Math.round(performance.now() - t0);
    return scene;
  }

  // 画陆地（k = 当前缩放，用来把线宽换算成屏幕像素；view = 可见范围，用来跳过屏幕外的省份）
  function paintLand(c, scene, k, view) {
    const px = (n) => n / k;
    const vis = view ? scene.items.filter((it) => it.bbox[0] < view[2] && it.bbox[2] > view[0] && it.bbox[1] < view[3] && it.bbox[3] > view[1]) : scene.items;
    let land = scene.landAll;
    if (view && vis.length < scene.items.length) { land = new Path2D(); for (const it of vis) land.addPath(it.p2d); }
    // 阴影
    c.save();
    c.translate(7, 11);
    c.fillStyle = 'rgba(155,138,214,.35)';
    c.fill(land);
    c.restore();
    // 海岸白边
    c.lineJoin = 'round';
    c.strokeStyle = '#fffdf6';
    c.lineWidth = px(9);
    c.stroke(land);
    // 省份
    for (const it of vis) { c.fillStyle = it.color; c.fill(it.p2d); }
    c.lineWidth = px(1.4);
    c.stroke(land);
    const lit = vis.filter((it) => it.lit);
    if (lit.length) {
      c.strokeStyle = '#ffb84d';
      c.lineWidth = px(2.6);
      for (const it of lit) c.stroke(it.p2d);
    }
    // 九段线等装饰线
    c.fillStyle = '#9b8ad6';
    c.strokeStyle = '#9b8ad6';
    c.lineWidth = px(1);
    c.fill(scene.decor);
    c.stroke(scene.decor);
  }

  function drawMap() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    if (!sc) return;
    if (sc.litKey !== litKeyOf(sc)) updateLit(sc);
    const { x, y, k } = transform;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
    // 经纬网
    if (sc.grat) {
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 1 / k;
      ctx.setLineDash([3 / k, 6 / k]);
      ctx.stroke(sc.grat);
      ctx.setLineDash([]);
    }
    // 周边国家（背景）
    if (sc.context) {
      ctx.fillStyle = 'rgba(232,226,244,.85)';
      ctx.fill(sc.context);
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 1.2 / k;
      ctx.stroke(sc.context);
    }
    // 小图的框（阿拉斯加、夏威夷）
    for (const [[bx0, by0], [bx1, by1]] of sc.frames) {
      ctx.beginPath();
      ctx.roundRect(bx0, by0, bx1 - bx0, by1 - by0, 14);
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fill();
      ctx.setLineDash([7 / k, 5 / k]);
      ctx.strokeStyle = 'rgba(155,138,214,.6)';
      ctx.lineWidth = 1.6 / k;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    {
      const inv = (px, py) => [(px - x) / k, (py - y) / k];
      const [vx0, vy0] = inv(-20, -20); const [vx1, vy1] = inv(W + 20, H + 20);
      paintLand(ctx, sc, k, [vx0, vy0, vx1, vy1]);
      // 干线：淡紫色底线 + 白色虚线，经典的“铁路”画法，颜色压得很浅
      if (sc.links) {
        const w = Math.min(1.3, 0.8 + k * 0.1);
        ctx.lineCap = 'butt';
        ctx.strokeStyle = 'rgba(140,110,190,.32)';
        ctx.lineWidth = (3.2 * w) / k;
        ctx.stroke(sc.links);
        ctx.strokeStyle = 'rgba(255,255,255,.85)';
        ctx.lineWidth = (1.4 * w) / k;
        ctx.setLineDash([5 / k, 5 / k]);
        ctx.stroke(sc.links);
        ctx.setLineDash([]);
      }
      // 纸纹：贴在屏幕空间，跟着平移
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-atop';
      pattern.setTransform(new DOMMatrix([1, 0, 0, 1, (dpr * x) % 192, (dpr * y) % 192]));
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);
      ctx.globalCompositeOperation = 'source-over';
    }
    // 鼠标悬停的省份提亮
    if (hover) {
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fill(hover.p2d);
    }
    // 海里的小动物、省份名：屏幕空间
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 0.8;
    ctx.font = `${Math.round(22 * Math.min(2.2, Math.sqrt(k)))}px sans-serif`;
    for (const d of sc.deco) {
      const sx = x + d.xy[0] * k; const sy = y + d.xy[1] * k;
      if (sx > -40 && sy > -40 && sx < W + 40 && sy < H + 40) ctx.fillText(d.e, sx, sy);
    }
    // 主要城市：小圆点 + 浅色小字
    ctx.globalAlpha = 1;
    ctx.font = '12px system-ui, "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    for (const c of sc.cities) {
      const sx = x + c.xy[0] * k; const sy = y + c.xy[1] * k;
      if (sx < -30 || sy < -20 || sx > W + 30 || sy > H + 20) continue;
      const label = c.rank === 1 || k >= 2.2; // 小城市缩小时只画点（干线的站点），放大才写名字
      ctx.beginPath();
      ctx.arc(sx, sy, 3, 0, 6.2832);
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy, 1.8, 0, 6.2832);
      ctx.fillStyle = 'rgba(120,100,160,.6)';
      ctx.fill();
      if (!label) continue;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,.7)';
      ctx.strokeText(c.name, sx + 5, sy);
      ctx.fillStyle = 'rgba(95,80,130,.62)';
      ctx.fillText(c.name, sx + 5, sy);
    }
    ctx.textAlign = 'center';
    ctx.globalAlpha = k > 8 ? 0.3 : 0.55;
    const fs = Math.min(30, 15 * Math.pow(k, 0.35));
    ctx.font = `${fs}px "Ma Shan Zheng", serif`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(fs * 0.15).toFixed(1)}px`;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.fillStyle = '#6b5a92';
    for (const it of sc.items) {
      if (!it.xy || it.area * k * k < 900) continue;
      const sx = x + it.xy[0] * k; const sy = y + it.xy[1] * k;
      if (sx < -60 || sy < -30 || sx > W + 60 || sy > H + 30) continue;
      ctx.strokeText(it.label, sx, sy);
      ctx.fillText(it.label, sx, sy);
    }
    ctx.globalAlpha = 1;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  // ---------- 进入国家 ----------
  function show(cfg) {
    if (canvasEl.width !== Math.round(innerWidth * DPR())) resizeCanvas();
    sc = prepare(cfg);
    const pt = sc.point;
    spots = cfg.spots.map((s) => ({ s, xy: pt([s.lng, s.lat]) })).filter((it) => it.xy);
    const gm = {};
    for (const it of spots) if (it.s.group) (gm[it.s.group] ||= []).push(it);
    groups = Object.entries(gm).filter(([, m]) => m.length > 1).map(([id, members]) => ({
      id, g: GROUPS[id], members,
      lead: members.slice().sort((a, b) => a.s.tier - b.s.tier)[0],
      tier: Math.min(...members.map((m) => m.s.tier)),
      xy: [d3.mean(members, (m) => m.xy[0]), d3.mean(members, (m) => m.xy[1])],
    }));
    const single = new Set(Object.entries(gm).filter(([, m]) => m.length === 1).map(([id]) => id));
    spots.forEach((it) => { it.grouped = it.s.group && !single.has(it.s.group); });

    els.forEach((el) => el.remove());
    els.clear();
    selected = null;
    matches = null;
    hover = null;
    sel.call(zoom.transform, d3.zoomIdentity);
    schedule(true);
  }

  // 贪心着色：相邻省份不同色
  function colorize(feats) {
    const owner = new Map();
    const adj = feats.map(() => new Set());
    feats.forEach((f, i) => {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const poly of polys) for (const ring of poly) for (const p of ring) {
        const key = p[0].toFixed(2) + ',' + p[1].toFixed(2);
        const o = owner.get(key);
        if (o === undefined) owner.set(key, i);
        else if (o !== i) { adj[i].add(o); adj[o].add(i); }
      }
    });
    const order = feats.map((_, i) => i).sort((a, b) => adj[b].size - adj[a].size);
    const col = [];
    for (const i of order) {
      const used = new Set([...adj[i]].map((j) => col[j]));
      let c = (i * 3) % LAND.length;
      for (let n = 0; n < LAND.length && used.has(c); n++) c = (c + 1) % LAND.length;
      col[i] = c;
    }
    return col.map((c) => LAND[c]);
  }

  function updateLit(scene) {
    scene.litKey = litKeyOf(scene);
    const litProv = new Set(scene.cfg.spots.filter((s) => isLit(s.id)).map((s) => s.prov));
    for (const it of scene.items) it.lit = litProv.has(it.prov);
  }
  const litKeyOf = (scene) => scene.cfg.spots.filter((s) => isLit(s.id)).map((s) => s.prov).sort().join(',');

  // ---------- 省份悬停 / 点击 ----------
  function provAt(ex, ey) {
    if (!sc) return null;
    const [bx, by] = transform.invert([ex, ey]);
    for (const it of sc.items) {
      const b = it.bbox;
      if (bx < b[0] || bx > b[2] || by < b[1] || by > b[3]) continue;
      if (hitCtx.isPointInPath(it.p2d, bx, by)) return it;
    }
    return null;
  }
  let hoverRaf = 0;
  canvasEl.addEventListener('pointermove', (e) => {
    if (e.buttons || hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      const it = provAt(e.offsetX, e.offsetY);
      canvasEl.style.cursor = it && transform.k <= 3 ? 'pointer' : '';
      if (it !== hover) { hover = it; schedule(true); }
    });
  });
  canvasEl.addEventListener('pointerleave', () => { if (hover) { hover = null; schedule(true); } });
  canvasEl.addEventListener('click', (e) => {
    const it = provAt(e.offsetX, e.offsetY);
    if (it) zoomToItem(it);
  });

  // ---------- 景点标记 ----------
  function makeEl(key, item, isGroup) {
    const s = isGroup ? item.lead.s : item.s;
    const el = document.createElement('div');
    el.className = 'mk' + (isGroup ? ' grp' : ' t' + s.tier);
    el.style.setProperty('--c', spotColor(s));
    el.innerHTML = '<div class="anchor"><div class="pin"></div>'
      + (isGroup ? `<div class="count">${item.members.length}</div>` : '')
      + `<div class="lbl">${isGroup ? item.g.name : s.name}</div></div>`;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isGroup) zoomToGroup(item); else onSpot(s);
    });
    el.addEventListener('pointerenter', () => { if (!isGroup && photos[s.id]) preloadPhoto(photos[s.id].file); }, { once: true });
    const p = photos[s.id];
    el._photo = p ? (p.optimized ? `photos/thumb/${s.id}.jpg` : 'photos/' + p.file) : null;
    el._anchor = el.firstChild;
    el._state = '';
    markersEl.appendChild(el);
    els.set(key, el);
    return el;
  }

  function renderMarkers() {
    if (!sc) return;
    const k = transform.k;
    const cand = [];
    const expanded = (gid) => k >= GROUPS[gid].split;
    for (const g of groups) {
      if (expanded(g.id)) continue;
      const hasMatch = matches && g.members.some((m) => matches.has(m.s.id));
      const hasSel = g.members.some((m) => m.s.id === selected);
      const lit = g.members.some((m) => isLit(m.s.id));
      if (!tierVisible(g.tier, k) && !hasMatch && !hasSel) continue;
      const pr = (hasSel ? 100 : 0) + (hasMatch ? 50 : 0) + (lit ? 30 : 0) + (4 - g.tier) * 10 + 5;
      cand.push({ key: 'g:' + g.id, item: g, isGroup: true, xy: g.xy, pr, r: 26, name: g.g.name, hasMatch, lit, hasSel });
    }
    for (const it of spots) {
      if (it.grouped && !expanded(it.s.group)) continue;
      const id = it.s.id;
      const m = matches && matches.has(id);
      const isSel = id === selected;
      const lit = isLit(id);
      if (!tierVisible(it.s.tier, k) && !m && !isSel) continue;
      const pr = (isSel ? 100 : 0) + (m ? 50 : 0) + (lit ? 30 : 0) + (4 - it.s.tier) * 10;
      cand.push({ key: id, item: it, isGroup: false, xy: it.xy, pr, r: it.s.tier === 1 ? 24 : it.s.tier === 2 ? 19 : 16, name: it.s.name, hasMatch: m, lit, hasSel: isSel });
    }
    cand.sort((a, b) => b.pr - a.pr);

    // 第一遍：放图钉（高优先级先放，互相避让）
    const placed = [];
    for (const c of cand) {
      const x = transform.x + c.xy[0] * k;
      const y = transform.y + c.xy[1] * k;
      if (x < -80 || y < -80 || x > W + 80 || y > H + 80) continue;
      // 选中的景点无视防重叠；放大到 80 倍以上已经是一个景区的范围，全部显示
      const force = c.pr >= 100 || k >= 80;
      if (!force && placed.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < ((p.c.r + c.r) * 0.85) ** 2)) continue;
      placed.push({ c, x, y });
    }
    // 第二遍：放文字。默认在图钉正下方；挤的时候依次试试往下挪一点、右边、左边、上面，都不行才藏起来（悬停仍可见）
    const overlap = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const pinBoxes = placed.map((p) => [p.x - p.c.r, p.y - p.c.r, p.x + p.c.r, p.y + p.c.r]);
    const labels = [];
    for (let i = 0; i < placed.length; i++) {
      const { c, x, y } = placed[i];
      const lw = c.name.length * 14 + 18;
      const r = c.r;
      const tries = [[0, 0], [0, 9], [r + lw / 2 + 2, -r - 11], [-(r + lw / 2 + 2), -r - 11], [0, -(2 * r + 24)], [0, 18]];
      let off = null;
      for (const [dx, dy] of tries) {
        const box = [x - lw / 2 + dx, y + r + 2 + dy, x + lw / 2 + dx, y + r + 21 + dy];
        if (labels.some((b) => overlap(b, box))) continue;
        if (pinBoxes.some((pb, j) => j !== i && overlap(pb, box))) continue;
        labels.push(box);
        off = [dx, dy];
        break;
      }
      placed[i].off = off;
    }

    const shown = new Set();
    for (const { c, x, y, off } of placed) {
      let el = els.get(c.key);
      if (!el) el = makeEl(c.key, c.item, c.isGroup);
      if (el._hidden !== false) {
        el._hidden = false;
        el.style.display = '';
        if (el._photo && !el._loaded) {
          el._loaded = true;
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => el.querySelector('.pin').prepend(img);
          img.src = el._photo;
        }
        // Web Animations 不需要强制重排，比切换 class 便宜
        el._anchor.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'ease-out' });
      }
      el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      const noLabel = !off && !c.hasSel;
      const lo = off ? `${off[0]}|${off[1]}` : '0|0';
      // 只有状态真的变了才改 class / z-index / 文字位置，避免每帧触发样式重算
      const state = `${c.pr}|${noLabel ? 1 : 0}${c.hasMatch ? 1 : 0}${matches && !c.hasMatch && !c.hasSel ? 1 : 0}${c.lit ? 1 : 0}${c.hasSel ? 1 : 0}|${lo}`;
      if (state !== el._state) {
        el._state = state;
        el.style.zIndex = String(c.pr);
        el.classList.toggle('nolabel', noLabel);
        el.classList.toggle('match', !!c.hasMatch);
        el.classList.toggle('dim', !!matches && !c.hasMatch && !c.hasSel);
        el.classList.toggle('lit', !!c.lit);
        el.classList.toggle('sel', !!c.hasSel);
        el.style.setProperty('--lx', (off ? off[0] : 0) + 'px');
        el.style.setProperty('--ly', (off ? off[1] : 0) + 'px');
      }
      shown.add(c.key);
    }
    els.forEach((el, key) => {
      if (!shown.has(key) && el._hidden === false) { el._hidden = true; el.style.display = 'none'; }
    });
  }

  // ---------- 镜头 ----------
  function centerTo(xy, k, ms = 1300) {
    const ins = getInsets();
    const cx = (ins.left + (W - ins.right)) / 2;
    const cy = (ins.top + (H - ins.bottom)) / 2;
    const t = d3.zoomIdentity.translate(cx, cy).scale(k).translate(-xy[0], -xy[1]);
    return sel.transition().duration(ms).ease(d3.easeCubicInOut).call(zoom.transform, t).end().catch(() => {});
  }

  function flyTo(s) {
    const it = spots.find((x) => x.s.id === s.id);
    if (!it) return;
    centerTo(it.xy, Math.min(160, Math.max(transform.k, needK(s))));
  }

  function zoomToBox(x0, y0, x1, y1, minK, maxK = 160) {
    const ins = getInsets();
    const k = Math.min(maxK, Math.max(minK, 0.8 * Math.min((W - ins.left - ins.right) / (x1 - x0 || 1), (H - ins.top - ins.bottom) / (y1 - y0 || 1))));
    centerTo([(x0 + x1) / 2, (y0 + y1) / 2], k, 1000);
  }

  function zoomToGroup(g) {
    const xs = g.members.map((m) => m.xy[0]);
    const ys = g.members.map((m) => m.xy[1]);
    // 放大到成员之间至少隔开 56px，散开后每个都看得见
    let minD = Infinity;
    for (let i = 0; i < g.members.length; i++) for (let j = i + 1; j < g.members.length; j++) {
      minD = Math.min(minD, Math.hypot(g.members[i].xy[0] - g.members[j].xy[0], g.members[i].xy[1] - g.members[j].xy[1]));
    }
    const kSep = Math.min(160, Math.max(g.g.split + 0.6, 56 / (minD || 1)));
    zoomToBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), kSep, Math.max(kSep, g.g.split + 6));
  }

  function zoomToItem(it) {
    if (transform.k > 3) return; // 放大后点省份不再跳镜头，方便拖动
    const b = it.bbox;
    zoomToBox(b[0], b[1], b[2], b[3], 1, 7);
  }

  addEventListener('resize', () => {
    resizeCanvas();
    if (sc) {
      // 窗口尺寸变了要重新投影：保留缩放倍率，重新进入当前国家
      const cfg = sc.cfg;
      const keep = { matches, selected };
      scenes.clear();
      show(cfg);
      matches = keep.matches; selected = keep.selected;
    }
    schedule(true);
  });
  document.fonts?.ready.then(() => schedule(true));

  return {
    prepare,
    show,
    flyTo,
    refreshLit() { schedule(true); },
    setMatches(set) { matches = set; schedule(false); },
    setSelected(id) { selected = id; schedule(false); },
    zoomBy(f) { sel.transition().duration(400).call(zoom.scaleBy, f); },
    home() { sel.transition().duration(900).call(zoom.transform, d3.zoomIdentity); },
    fitSpots(list) {
      const pts = list.map((s) => sc.point([s.lng, s.lat])).filter(Boolean);
      if (!pts.length) return;
      const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
      zoomToBox(Math.min(...xs) - 30, Math.min(...ys) - 30, Math.max(...xs) + 30, Math.max(...ys) + 30, 0.9, 6);
    },
    stats: () => sc && { prepareMs: sc.ms, prepared: [...scenes.keys()] },
    scene: () => sc, // 调试用
    // 调试：按缩放倍率 k 连画 n 帧地图，读回一个像素逼 GPU 画完，返回每帧毫秒数
    bench(k = 1, n = 30) {
      const keep = transform;
      transform = d3.zoomIdentity.translate(W / 2 * (1 - k), H / 2 * (1 - k)).scale(k);
      ctx.getImageData(0, 0, 1, 1);
      const t0 = performance.now();
      for (let i = 0; i < n; i++) drawMap();
      ctx.getImageData(0, 0, 1, 1);
      const ms = (performance.now() - t0) / n;
      transform = keep;
      drawMap();
      return +ms.toFixed(2);
    },
    benchMarkers(n = 20) { const t0 = performance.now(); for (let i = 0; i < n; i++) renderMarkers(); return +((performance.now() - t0) / n).toFixed(2); },
  };
}

const preloaded = new Set();
function preloadPhoto(file) {
  if (preloaded.has(file)) return;
  preloaded.add(file);
  const img = new Image();
  img.src = 'photos/' + file;
}

function largestCentroid(f, path) {
  const g = f.geometry;
  if (g.type !== 'MultiPolygon') return path.centroid(f);
  let best = null; let bestA = -1;
  for (const c of g.coordinates) {
    const poly = { type: 'Polygon', coordinates: c };
    const a = path.area(poly);
    if (a > bestA) { bestA = a; best = poly; }
  }
  const xy = path.centroid(best);
  return Number.isFinite(xy[0]) ? xy : null;
}

// d3-geo 按球面绕向理解多边形：绕反了会变成“整个地球减去这块”。逐个多边形检查，面积超过半球就翻转。
function rewind(f) {
  if (f._rewound) return f;
  const fix = (poly) => (d3.geoArea({ type: 'Polygon', coordinates: poly }) > 2 * Math.PI ? poly.map((r) => r.slice().reverse()) : poly);
  const g = f.geometry;
  if (g.type === 'Polygon') g.coordinates = fix(g.coordinates);
  else if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map(fix);
  f._rewound = true;
  return f;
}
