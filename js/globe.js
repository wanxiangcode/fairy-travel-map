// 3D 小星球：糖果色的国家，点击进入国家地图
import { COUNTRIES } from './data.js';
import { REGIONS, REGION_OF } from './regions.js';
import { litIds } from './store.js';
import { spotById } from './search.js';

const PALETTE = ['#ffc9de', '#ffe3a3', '#c3f0d8', '#cfe0ff', '#e3d2ff', '#ffd5c2', '#d6f5b8', '#b9ecf2'];
const regionName = new Intl.DisplayNames(['zh-CN'], { type: 'region' });

// 国家代码 → 地图代码：中国、美国各一张，其余按地区（regions.js）
export function mapKey(iso) {
  if (iso === 'CN' || iso === 'TW' || iso === 'US') return iso === 'TW' ? 'CN' : iso;
  return REGION_OF[iso] || null;
}

export function countryName(f) {
  const iso = f.properties.iso;
  if (iso && iso !== '-99') { try { return regionName.of(iso); } catch { /* 无效代码就用数据里的名字 */ } }
  return f.properties.zh || f.properties.en;
}

function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

export function createGlobe(el, world, { onPick, onReady }) {
  // 台湾属于中国：在星球上与中国一起高亮、一起点击
  for (const f of world.features) if (f.properties.iso === 'TW') f.properties.iso = 'CN';
  const features = world.features.filter((f) => f.properties.iso !== 'AQ');
  const keyOf = (f) => mapKey(f.properties.iso);
  const has = (f) => !!COUNTRIES[keyOf(f)];
  // 同一张地图的国家一起高亮（整个欧洲、整个非洲……）
  const same = (a, b) => a === b || (has(a) && keyOf(a) === keyOf(b));
  const GOLD = { CN: '#ffcf6e', US: '#ffb3c7' };
  const color = (f) => GOLD[f.properties.iso] || REGIONS[keyOf(f)]?.color || PALETTE[hash(f.properties.iso + f.properties.en) % PALETTE.length];
  // 每张地图在星球上的光环 + 漂浮招牌的位置
  const SPOT = { CN: { lat: 35, lng: 104, blat: 37 }, US: { lat: 39, lng: -98, blat: 41 } };
  for (const [code, r] of Object.entries(REGIONS)) SPOT[code] = { lat: r.badge[0], lng: r.badge[1], blat: r.badge[0] + 2 };
  const marked = Object.keys(COUNTRIES).filter((k) => SPOT[k]);
  const ringed = ['CN', 'US'];

  let hover = null;
  const tip = document.getElementById('globe-tip');

  const globe = Globe({ animateIn: true, rendererConfig: { antialias: true, powerPreference: 'high-performance' } })(el)
    .onGlobeReady(() => onReady && onReady())
    .backgroundColor('rgba(0,0,0,0)')
    .showAtmosphere(true)
    .atmosphereColor('#ffb8e6')
    .atmosphereAltitude(0.22)
    .polygonsData(features)
    .polygonCapColor((f) => (hover && same(f, hover) ? '#fff6d6' : color(f)))
    .polygonSideColor(() => 'rgba(255,255,255,0.35)')
    .polygonStrokeColor(() => 'rgba(255,255,255,0.9)')
    .polygonAltitude((f) => (hover && same(f, hover) ? 0.045 : has(f) ? 0.022 : 0.008))
    .polygonsTransitionDuration(250)
    .onPolygonHover((f) => {
      hover = f;
      globe.polygonCapColor(globe.polygonCapColor()).polygonAltitude(globe.polygonAltitude());
      el.style.cursor = f ? 'pointer' : 'grab';
      if (f) {
        const C = COUNTRIES[keyOf(f)];
        const name = countryName(f);
        const own = C?.region ? C.spots.filter((s) => s.iso === f.properties.iso).length : 0;
        tip.innerHTML = !C ? `${name}<small>魔法地图绘制中 · 点击看看</small>`
          : C.region ? `✨ ${name}<small>${own ? `收录 ${own} 处 · ` : ''}属于「${C.name}」地图（共 ${C.spots.length} 处）· 点击进入</small>`
            : `✨ ${name}<small>已收录 ${C.spots.length} 处景点 · 点击进入</small>`;
        tip.classList.add('show');
      } else tip.classList.remove('show');
    })
    .onPolygonClick((f) => onPick(f, keyOf(f)))
    // 中国上空的光环
    .ringsData(ringed.map((k) => SPOT[k]))
    .ringColor(() => (t) => `rgba(255,214,107,${1 - t})`)
    .ringMaxRadius(9)
    .ringPropagationSpeed(3)
    .ringRepeatPeriod(1400)
    .ringAltitude(0.03)
    // 漂浮的小招牌
    .htmlElementsData(marked.map((iso) => ({ iso, lat: SPOT[iso].blat, lng: SPOT[iso].lng, alt: 0.06 })))
    .htmlAltitude('alt')
    .htmlElement((m) => {
      // 外层交给 globe.gl 定位，内层做浮动动画
      const wrap = document.createElement('div');
      const d = document.createElement('div');
      d.className = 'globe-badge';
      const C = COUNTRIES[m.iso];
      d.textContent = `${C.region ? C.icon : '✨'} ${C.name} · ${C.spots.length}`;
      if (C.region) d.classList.add('small');
      d.onclick = () => onPick(null, m.iso);
      wrap.appendChild(d);
      return wrap;
    })
    // 点亮过的景点在星球上闪金光
    .pointsData([])
    .pointColor(() => '#ffd66b')
    .pointAltitude(0.06)
    .pointRadius(0.75)
    .pointsMerge(false);

  // 高分屏上按 1.5 倍渲染就足够清晰，省下一半以上的 GPU 填充量
  globe.renderer().setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));

  const mat = globe.globeMaterial();
  mat.color.set('#7fc3ee');
  mat.emissive.set('#3a3fa8');
  mat.emissiveIntensity = 0.35;
  mat.shininess = 12;

  const controls = globe.controls();
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.45;
  controls.enableDamping = true;
  controls.minDistance = 160;
  controls.maxDistance = 600;
  el.addEventListener('pointerdown', () => { controls.autoRotate = false; });

  globe.pointOfView({ lat: 28, lng: 104, altitude: 2.4 }, 0);

  // 提示框跟着鼠标
  el.addEventListener('pointermove', (e) => { tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; });

  const fit = () => globe.width(innerWidth).height(innerHeight);
  addEventListener('resize', fit);
  fit();

  return {
    globe,
    refreshLit() {
      globe.pointsData(litIds().map(spotById).filter(Boolean).map((s) => ({ lat: s.lat, lng: s.lng })));
    },
    flyTo(key, f, ms = 900) {
      controls.autoRotate = false;
      hover = null;
      tip.classList.remove('show');
      return new Promise((res) => {
        const at = SPOT[key];
        const p = f?.properties || {};
        globe.pointOfView({ lat: at ? at.lat : p.ly, lng: at ? at.lng : p.lx, altitude: COUNTRIES[key]?.region ? 1.3 : 0.75 }, ms);
        setTimeout(res, ms);
      });
    },
    reset() {
      globe.pointOfView({ lat: 28, lng: 104, altitude: 2.2 }, 1200);
      setTimeout(() => { controls.autoRotate = true; }, 1400);
    },
    pause() { globe.pauseAnimation(); },
    resume() { globe.resumeAnimation(); },
  };
}
