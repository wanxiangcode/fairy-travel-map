import { TAGS, SUPER, GROUPS, COUNTRIES } from './data.js';
import { isLit, toggleLit, litIds, litCount, onLitChange } from './store.js';
import { search, recommend, spotById } from './search.js';
import { createGlobe, countryName, mapKey } from './globe.js';
import { REGIONS } from './regions.js';
import { createMap, spotColor } from './map.js';
import { CITIES, LINKS } from './cities.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const idle = (fn, timeout = 2000) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout }) : setTimeout(fn, 200));

// 启动时只取星球需要的数据；各国地图数据等进入（或空闲预取）时再加载
const [world, photos] = await Promise.all([
  fetch('data/world.json').then((r) => r.json()),
  fetch('data/photos.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
]);
const thumbUrl = (s) => {
  const p = photos[s.id];
  return p ? (p.optimized ? `photos/thumb/${s.id}.jpg` : 'photos/' + p.file) : null;
};
const thumbHtml = (s) => (thumbUrl(s) ? `<img loading="lazy" decoding="async" src="${thumbUrl(s)}" alt="">` : TAGS[s.tags[0]]);
const worldFeature = (iso) => world.features.find((f) => f.properties.iso === iso);

// ---------------- 星空 ----------------
const stars = (() => {
  const cv = $('#stars');
  const ctx = cv.getContext('2d');
  let list = [];
  let shoot = null;
  let on = true;
  let raf = 0;
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  const size = () => {
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    list = Array.from({ length: 220 }, () => ({
      x: Math.random() * cv.width, y: Math.random() * cv.height, r: (Math.random() * 1.4 + 0.3) * dpr,
      p: Math.random() * 6.28, s: 0.6 + Math.random() * 1.8, c: Math.random() < 0.15 ? '255,214,240' : Math.random() < 0.2 ? '255,236,170' : '255,255,255',
    }));
  };
  size();
  addEventListener('resize', size);
  let last = 0;
  const loop = (t) => {
    raf = 0;
    if (!on) return;
    raf = requestAnimationFrame(loop);
    if (t - last < 33) return; // 星星闪烁 30fps 就够了
    last = t;
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const s of list) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t / 1000 * s.s + s.p));
      ctx.fillStyle = `rgb(${s.c})`;
      ctx.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
    }
    ctx.globalAlpha = 1;
    if (!shoot && Math.random() < 0.008) shoot = { x: Math.random() * cv.width * 0.7, y: Math.random() * cv.height * 0.4, l: 0 };
    if (shoot) {
      shoot.l += 28 * dpr;
      const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x + shoot.l, shoot.y + shoot.l * 0.45);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,246,200,.9)');
      ctx.strokeStyle = g; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(shoot.x + shoot.l, shoot.y + shoot.l * 0.45); ctx.stroke();
      if (shoot.l > cv.width * 0.3) shoot = null;
    }
  };
  raf = requestAnimationFrame(loop);
  return { set: (v) => { on = v; if (on && !raf) raf = requestAnimationFrame(loop); } };
})();

// ---------------- 小提示 ----------------
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// ---------------- 转场 ----------------
const portal = $('#portal');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function portalSwap(fn) {
  portal.className = 'open';
  await sleep(760);
  await fn();
  await sleep(120);
  portal.className = 'close';
  await sleep(820);
  portal.className = '';
}

function hideSplash() {
  const s = $('#splash');
  if (!s || s.classList.contains('gone')) return;
  s.classList.add('gone');
  setTimeout(() => s.remove(), 700);
}

// ---------------- 地图 ----------------
const state = { keys: new Set(), text: '', panel: null, detail: null, country: null };
const map = createMap({
  canvasEl: $('#map'),
  markersEl: $('#markers'),
  photos,
  onSpot: (s) => openDetail(s),
  getInsets: () => ({
    left: $('#results').hidden ? 0 : 362,
    right: $('#detail').hidden ? 0 : 392,
    top: 80,
    bottom: $('#reco').hidden ? 20 : 180,
  }),
});

// 各国地图怎么画：投影、装饰、省/州名
const FIT_BOX = (W, H) => [[40, 90], [W - 40, H - 30]]; // 上面留给顶栏
const CHINA_FIT = { type: 'MultiPoint', coordinates: [[73.5, 18.5], [135, 18.5], [135, 53.5], [73.5, 53.5], [104, 53.5], [104, 18.5]] };
const MAPCFG = {
  CN: {
    graticule: true,
    deco: [['🐋', 126.5, 29], ['⛵', 118.5, 20.2], ['🐬', 112.5, 15.5], ['🐉', 131, 23], ['🦢', 128, 38.2]],
    prep: (gj) => gj.features.map((f) => { if (f.properties.adcode === '100000_JD') f.properties.decor = true; return f; }),
    makeProjection: (W, H) => d3.geoAzimuthalEqualArea().rotate([-104.5, -35.5]).fitExtent(FIT_BOX(W, H), CHINA_FIT),
    provOf: (f) => (f.properties.name || '').replace(/(维吾尔|壮族|回族)?自治区|特别行政区|省|市$/g, ''),
    placeholder: '搜景点、省份，或输入「雪山 西藏」',
  },
  US: {
    graticule: false,
    deco: [['🐋', -127, 35], ['🐙', -126.5, 44], ['⛵', -68.5, 37.5], ['🐬', -89, 26.8], ['🦭', -66, 42.5]],
    // 本土靠右，左边一列放阿拉斯加（上）和夏威夷（下）两个带框的小图
    makeProjection: (W, H, feats) => {
      const col = Math.max(150, Math.min(300, (W - 80) * 0.24));
      const lower48 = feats.filter((f) => !US_INSET[f.properties.en]);
      return d3.geoAlbers().fitExtent([[40 + col + 20, 90], [W - 40, H - 30]], { type: 'FeatureCollection', features: lower48 });
    },
    makeInsets: (W, H, feats, main) => {
      const col = Math.max(150, Math.min(300, (W - 80) * 0.24));
      const lower48 = { type: 'FeatureCollection', features: feats.filter((f) => !US_INSET[f.properties.en]) };
      const [[mx0, my0], [, my1]] = d3.geoPath(main).bounds(lower48);
      const x1 = mx0 - 16; const x0 = Math.max(24, x1 - col);
      const mh = my1 - my0;
      const boxes = { Alaska: [[x0, my0 + mh * 0.02], [x1, my0 + mh * 0.56]], Hawaii: [[x0, my0 + mh * 0.62], [x1, my1]] };
      return Object.entries(US_INSET).map(([en, d]) => {
        const box = boxes[en];
        const pad = [[box[0][0] + 10, box[0][1] + 10], [box[1][0] - 10, box[1][1] - 10]];
        const projection = d.make().fitExtent(pad, { type: 'MultiPoint', coordinates: d.fit }).clipExtent(box);
        return { box, projection, match: (f) => f.properties.en === en, has: d.has };
      });
    },
    provOf: (f) => f.properties.name,
    placeholder: '搜景点、州名或英文名，如「峡谷 犹他」',
  },
};
// 美国的两个小图：各自的投影、要装下的范围、哪些坐标属于它
const US_INSET = {
  Alaska: {
    make: () => d3.geoConicEqualArea().rotate([154, 0]).center([-2, 58.5]).parallels([55, 65]),
    fit: [[-168, 54], [-130, 55.5], [-141, 70.5], [-166, 68.8]],
    has: ([lng, lat]) => lat > 51 && (lng < -129 || lng > 170),
  },
  Hawaii: {
    make: () => d3.geoConicEqualArea().rotate([157, 0]).center([-3, 19.9]).parallels([8, 18]),
    fit: [[-160.4, 22.3], [-154.8, 18.9]],
    has: ([lng, lat]) => lat > 18 && lat < 23.5 && lng < -154 && lng > -161,
  },
};
// 其他地区：等积方位投影，中心对准地区中心；周边国家画成灰色背景
for (const [code, r] of Object.entries(REGIONS)) {
  const pts = r.fit.length === 2
    ? (() => { const [[w, s], [e, n]] = r.fit; const mx = (w + e) / 2; const my = (s + n) / 2; return [[w, s], [mx, s], [e, s], [e, my], [e, n], [mx, n], [w, n], [w, my]]; })()
    : r.fit;
  MAPCFG[code] = {
    graticule: true,
    deco: r.deco || [],
    makeProjection: (W, H) => d3.geoAzimuthalEqualArea().rotate([-r.center[0], -r.center[1]]).fitExtent(FIT_BOX(W, H), { type: 'MultiPoint', coordinates: pts }),
    provOf: (f) => f.properties.name,
    placeholder: `搜景点、国家或英文名，如「${r.hint || '城堡'}」`,
    members: new Set(r.members),
  };
}
const geoCache = {};
const cfgCache = {};
function cfgFor(iso, f) {
  if (cfgCache[iso]) return cfgCache[iso];
  const C = COUNTRIES[iso];
  if (C) {
    const M = MAPCFG[iso];
    cfgCache[iso] = (geoCache[iso] ||= fetch(C.geo).then((r) => r.json())).then((gj) => ({
      ...M, iso, spots: C.spots, features: M.prep ? M.prep(gj) : gj.features, cities: CITIES[iso] || [], links: LINKS[iso] || [],
      // 地区地图：不属于这个地区的国家当灰色背景（用星球的低精度国界就够了）
      context: M.members ? world.features.filter((w) => !M.members.has(w.properties.iso) && w.properties.iso !== 'AQ') : null,
    }));
  } else {
    const p = f.properties;
    cfgCache[iso] = Promise.resolve({
      iso, spots: [], features: [f], graticule: true, provOf: () => '',
      makeProjection: (W, H, feats) => d3.geoAzimuthalEqualArea().rotate([-p.lx, -p.ly]).fitExtent(FIT_BOX(W, H), { type: 'FeatureCollection', features: feats }),
    });
  }
  return cfgCache[iso];
}
// 星球转起来后，空闲时把有景点的国家地图提前算好、画进缓存，点进去就是秒开
function prewarm() {
  const isos = Object.keys(COUNTRIES);
  const next = () => {
    const iso = isos.shift();
    if (!iso) return;
    cfgFor(iso).then((cfg) => idle(() => { map.prepare(cfg); setTimeout(next, 600); }));
  };
  idle(next, 3000);
}

// ---------------- 星球 ----------------
const globe = createGlobe($('#globe'), world, {
  onPick: (f, key) => enterCountry(key || f.properties.iso, { f }),
  onReady: () => { hideSplash(); prewarm(); },
});
setTimeout(hideSplash, 6000); // 万一 WebGL 很慢，也别让加载页一直挡着

// key：地图代码（CN、US 或地区代码如 EU）；没有景点的国家（南极洲等）就用它自己的国家代码
async function enterCountry(key, { f = null, instant = false } = {}) {
  const iso = key;
  const C = COUNTRIES[iso];
  f ||= worldFeature(iso);
  const cfgP = cfgFor(iso, f);
  if (!instant) await globe.flyTo(iso, f);
  const go = async () => {
    const cfg = await cfgP;
    globe.pause();
    stars.set(false);
    $('#globe-view').classList.remove('active');
    $('#map-view').classList.add('active');
    closePanels();
    state.country = iso;
    state.keys.clear(); state.text = ''; $('#q').value = '';
    $('#country-name').textContent = C ? C.name : countryName(f);
    $('#country-name').parentElement.dataset.icon = C?.icon || '';
    $('#country-sub').textContent = C ? `已收录 ${C.spots.length} 处景点 · 滚轮放大发现更多` : '魔法地图绘制中';
    $('#q').placeholder = cfg.placeholder || '';
    $('#soon').hidden = !!C;
    document.body.classList.toggle('no-spots', !C);
    renderChips();
    map.show(cfg);
    history.replaceState(null, '', '#' + iso);
  };
  if (instant) await go(); else await portalSwap(go);
}

async function backToGlobe() {
  await portalSwap(() => {
    $('#map-view').classList.remove('active');
    $('#globe-view').classList.add('active');
    stars.set(true);
    globe.resume();
    globe.refreshLit();
    globe.reset();
    history.replaceState(null, '', location.pathname);
  });
}

// 打开任意国家的景点：不在当前国家就先切过去
async function goToSpot(s) {
  if (s.country !== state.country) await enterCountry(s.country, { instant: true });
  openDetail(s);
}

$('#back').onclick = backToGlobe;
$('#go-china').onclick = () => enterCountry('CN');
$('#go-usa').onclick = () => enterCountry('US');
$('#soon-china').onclick = () => enterCountry('CN', { instant: true });
$('#soon-usa').onclick = () => enterCountry('US', { instant: true });
$('#zoom-in').onclick = () => map.zoomBy(1.8);
$('#zoom-out').onclick = () => map.zoomBy(1 / 1.8);
$('#zoom-home').onclick = () => map.home();

// ---------------- 关键词 & 搜索 ----------------
// 只显示当前国家用得到的关键词，按出现次数排序。平时收成顶部的小标签，鼠标移近才展开
function countryTags() {
  const C = COUNTRIES[state.country];
  if (!C) return [];
  const n = {};
  for (const s of C.spots) for (const t of s.tags) n[t] = (n[t] || 0) + 1;
  return Object.keys(n).sort((a, b) => n[b] - n[a]);
}
function renderChips() {
  const big = Object.keys(SUPER).map((k) => `<button class="chip big ${state.keys.has(k) ? 'on' : ''}" data-k="${k}">${k === '自然' ? '🍃' : '🏮'} ${k}</button>`);
  const small = countryTags().map((k) => `<button class="chip ${state.keys.has(k) ? 'on' : ''}" data-k="${k}">${TAGS[k]} ${k}</button>`);
  const clear = state.keys.size ? '<button class="chip clear" data-clear="1">✕ 清除</button>' : '';
  $('#chips').innerHTML = big.join('') + '<span class="chip-sep"></span>' + small.join('') + clear;
  const on = [...state.keys];
  $('#kw-tab').innerHTML = on.length ? `🏷️ 关键词：<b>${on.map(esc).join(' · ')}</b>` : '🏷️ 按关键词找景点 ▾';
}
$('#chips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  if (b.dataset.clear) state.keys.clear();
  else { const k = b.dataset.k; if (state.keys.has(k)) state.keys.delete(k); else state.keys.add(k); }
  renderChips();
  runSearch(true);
});
// 触屏没有悬停：点标签展开，点地图收起
$('#kw-tab').addEventListener('click', () => $('#kw').classList.toggle('open'));
$('#map').addEventListener('pointerdown', () => $('#kw').classList.remove('open'));

let typing;
$('#q').addEventListener('input', () => {
  clearTimeout(typing);
  typing = setTimeout(() => { state.text = $('#q').value; runSearch(false); }, 250);
});
$('#q').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { clearTimeout(typing); state.text = $('#q').value; runSearch(true); }
});

function runSearch(fit) {
  if (!COUNTRIES[state.country]) return;
  const active = state.keys.size || state.text.trim();
  if (!active) {
    map.setMatches(null);
    if (state.panel === 'search') hideResults();
    return;
  }
  const res = search({ keys: [...state.keys], text: state.text, country: state.country });
  map.setMatches(new Set(res.map((r) => r.spot.id)));
  showResults('search', res);
  if (fit && res.length) map.fitSpots(res.slice(0, 40).map((r) => r.spot));
}

function hearts(score, max) {
  const r = score / max;
  return r > 0.8 ? '♥♥♥' : r > 0.55 ? '♥♥' : '♥';
}

function itemHtml(s, extra = '', hitTags = null) {
  return `<li data-id="${s.id}" class="${state.detail === s.id ? 'sel' : ''}">
    <div class="th" style="--c:${spotColor(s)}">${thumbHtml(s)}</div>
    <div class="meta">
      <div class="nm">${isLit(s.id) ? '🌟' : ''}${esc(s.name)}${extra}</div>
      <div class="sub">📍 ${s.prov}${s.group ? ' · ' + GROUPS[s.group].name : ''} · ${esc(s.desc)}</div>
      <div class="tg">${s.tags.map((t) => `<span class="${hitTags && hitTags.has(t) ? 'hit' : ''}">${TAGS[t]}${t}</span>`).join('')}</div>
    </div></li>`;
}

function showResults(mode, res) {
  state.panel = mode;
  const list = $('#res-list');
  if (mode === 'search') {
    const words = [...state.keys, ...state.text.trim().split(/\s+/).filter(Boolean)];
    const hit = new Set(words.flatMap((w) => SUPER[w] || (TAGS[w] ? [w] : [])));
    $('#res-title').textContent = `🔍 找到 ${res.length} 处`;
    $('#res-sub').textContent = words.length ? '关键词：' + words.join(' + ') : '';
    const max = res[0]?.score || 1;
    list.innerHTML = res.length
      ? res.map((r) => itemHtml(r.spot, `<span class="rel" title="相关度">${r.total > 1 && r.matched === r.total ? '全中 ' : ''}${hearts(r.score, max)}</span>`, hit)).join('')
      : '<li class="empty">🍃 没有找到呢，换个关键词试试？</li>';
  } else {
    // 我的足迹：当前国家排前面，按国家 → 省/州分组
    const spots = litIds().map(spotById).filter(Boolean);
    const countries = [...new Set(spots.map((s) => s.country))].sort((a, b) => (b === state.country) - (a === state.country));
    $('#res-title').textContent = '🌟 我的足迹';
    $('#res-sub').textContent = spots.length
      ? `点亮 ${spots.length} 处 · ${countries.map((c) => `${COUNTRIES[c].name} ${new Set(spots.filter((s) => s.country === c).map((s) => s.prov)).size} 个${COUNTRIES[c].unit}`).join('、')}` : '';
    list.innerHTML = spots.length
      ? countries.map((c) => {
        const cs = spots.filter((s) => s.country === c);
        const provs = [...new Set(cs.map((s) => s.prov))];
        return (countries.length > 1 ? `<li class="country-h">${COUNTRIES[c].icon} ${COUNTRIES[c].name}</li>` : '')
          + provs.map((p) => `<li class="prov-h">📍 ${p}</li>` + cs.filter((s) => s.prov === p).map((s) => itemHtml(s)).join('')).join('');
      }).join('')
      : '<li class="empty">✨ 还没有点亮的地方<br><br>打开任意景点卡片，<br>点「我去过」就能点亮它</li>';
  }
  $('#results').hidden = false;
}
function hideResults() { $('#results').hidden = true; state.panel = null; }
function closePanels() {
  hideResults();
  $('#detail').hidden = true; state.detail = null;
  $('#reco').hidden = true;
}

$('#res-list').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]');
  if (!li) return;
  goToSpot(spotById(li.dataset.id));
});
$('#res-close').onclick = () => {
  hideResults();
  if (state.keys.size || state.text) {
    state.keys.clear(); state.text = ''; $('#q').value = '';
    renderChips(); map.setMatches(null);
  }
};
$('#btn-lit').onclick = () => {
  if (state.panel === 'lit') hideResults(); else showResults('lit');
};

// ---------------- 景点卡片 ----------------
function openDetail(s, fly = true) {
  state.detail = s.id;
  const p = photos[s.id];
  const stars = ['', '★★★ 必去地标', '★★ 值得一去', '★ 小众宝藏'][s.tier];
  const sib = s.group ? COUNTRIES[s.country].spots.filter((x) => x.group === s.group && x.id !== s.id) : [];
  const lit = isLit(s.id);
  const lang = p?.lang || COUNTRIES[s.country].wikiLang;
  $('#detail-body').innerHTML = `
    <div class="photo" style="--c:${spotColor(s)}">
      ${p ? `<img src="photos/${p.file}" alt="${esc(s.name)}" decoding="async">` : TAGS[s.tags[0]]}
      <span class="stars">${stars}</span>
      ${p ? `<div class="credit">📷 <a href="${esc(p.source)}" target="_blank" rel="noopener">${esc(p.artist || '维基共享资源')}</a>${p.license ? ' · ' + esc(p.license) : ''}</div>` : ''}
    </div>
    <div class="d-body">
      <h2>${esc(s.name)}</h2>
      ${s.en ? `<div class="en">${esc(s.en)}</div>` : ''}
      <div class="where">📍 ${s.prov}${s.group ? ' · ' + GROUPS[s.group].name : ''}</div>
      <div class="d-tags">${s.tags.map((t) => `<button data-tag="${t}" title="找更多「${t}」">${TAGS[t]} ${t}</button>`).join('')}</div>
      <p>${esc(s.desc)}</p>
      ${sib.length ? `<div class="d-group"><b>🧩 同属「${GROUPS[s.group].name}」，顺路还能去：</b>${sib.map((x) => `<button data-sib="${x.id}">${isLit(x.id) ? '🌟' : TAGS[x.tags[0]]} ${x.name}</button>`).join('')}</div>` : ''}
      <button class="light-btn ${lit ? 'on' : ''}" id="light">${lit ? '🌟 已点亮 · 再点一下取消' : '✨ 我去过，点亮它！'}</button>
      ${p?.page ? `<a class="wiki-link" href="https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.page)}" target="_blank" rel="noopener">在维基百科了解更多 →</a>` : ''}
    </div>`;
  $('#detail').hidden = false;
  $('#detail').scrollTop = 0;
  map.setSelected(s.id);
  document.querySelectorAll('#res-list li').forEach((li) => li.classList.toggle('sel', li.dataset.id === s.id));
  if (fly) map.flyTo(s);
}
function closeDetail() { $('#detail').hidden = true; state.detail = null; map.setSelected(null); }
$('#detail-close').onclick = closeDetail;
$('#detail-body').addEventListener('click', (e) => {
  const tag = e.target.closest('[data-tag]');
  const sib = e.target.closest('[data-sib]');
  if (e.target.closest('#light')) {
    const s = spotById(state.detail);
    const on = toggleLit(s.id);
    toast(on ? `✨ 点亮了「${s.name}」！已点亮 ${litCount()} 处` : `熄灭了「${s.name}」`);
    openDetail(s, false);
  } else if (tag) {
    state.keys = new Set([tag.dataset.tag]); state.text = ''; $('#q').value = '';
    renderChips(); runSearch(true);
  } else if (sib) openDetail(spotById(sib.dataset.sib));
});

// ---------------- 猜你喜欢 ----------------
function renderReco() {
  const list = recommend(10, state.country);
  $('#reco-list').innerHTML = list.map(({ spot: s, reason }) => `
    <div class="rc" data-id="${s.id}">
      <div class="im" style="--c:${spotColor(s)}">${thumbHtml(s)}</div>
      <div class="t">${esc(s.name)} <small style="color:var(--ink2)">${s.prov}</small></div>
      <div class="r">${esc(reason)}</div>
    </div>`).join('');
}
$('#btn-reco').onclick = () => {
  if (!COUNTRIES[state.country]) return toast('先去有景点的地图看看吧');
  const r = $('#reco');
  if (r.hidden) { renderReco(); r.hidden = false; } else r.hidden = true;
};
$('#reco-close').onclick = () => { $('#reco').hidden = true; };
$('#reco-list').addEventListener('click', (e) => {
  const c = e.target.closest('.rc');
  if (c) openDetail(spotById(c.dataset.id));
});

// ---------------- 点亮联动 ----------------
function updateLitUi() {
  const n = litCount();
  $('#lit-count').textContent = n;
  $('#globe-lit').textContent = n ? `🌟 已点亮 ${n} 处 · 金色光点就是你的足迹` : '🌟 还没有点亮的足迹';
}
onLitChange(() => {
  updateLitUi();
  map.refreshLit();
  globe.refreshLit();
  if (state.panel === 'lit') showResults('lit');
  if (!$('#reco').hidden) renderReco();
});
updateLitUi();
globe.refreshLit();


addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#detail').hidden) closeDetail();
  else if (!$('#reco').hidden) $('#reco').hidden = true;
  else if (!$('#results').hidden) $('#res-close').click();
});

if (new URLSearchParams(location.search).has('debug')) window.__fairy = { map, globe }; // 调试用：?debug

// 直接打开 #CN、#US 等地址时跳过星球
const start = location.hash.slice(1);
const startKey = COUNTRIES[start] ? start : worldFeature(start) ? (mapKey(start) || start) : null;
if (startKey) {
  await enterCountry(startKey, { instant: true });
  hideSplash();
}

// 离线缓存：第二次打开时字体、星球引擎、照片都从本地读取（PWA）
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const reg = () => navigator.serviceWorker.register('sw.js').catch(() => {});
  if (document.readyState === 'complete') reg(); else addEventListener('load', reg);
}
