// 3D 小星球：糖果色的国家，点击进入国家地图
import { COUNTRIES } from './data.js';
import { litIds } from './store.js';
import { spotById } from './search.js';

const PALETTE = ['#ffc9de', '#ffe3a3', '#c3f0d8', '#cfe0ff', '#e3d2ff', '#ffd5c2', '#d6f5b8', '#b9ecf2'];
const regionName = new Intl.DisplayNames(['zh-CN'], { type: 'region' });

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
  const isCN = (f) => f.properties.iso === 'CN';
  const has = (f) => !!COUNTRIES[f.properties.iso];
  const same = (a, b) => a === b || (isCN(a) && isCN(b));
  const GOLD = { CN: '#ffcf6e', US: '#ffb3c7' };
  const color = (f) => GOLD[f.properties.iso] || PALETTE[hash(f.properties.iso + f.properties.en) % PALETTE.length];
  // 已收录景点的国家：光环 + 漂浮招牌的位置
  const SPOT = { CN: { lat: 35, lng: 104, blat: 37 }, US: { lat: 39, lng: -98, blat: 41 } };
  const marked = Object.keys(COUNTRIES).filter((iso) => SPOT[iso]);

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
        const n = has(f) ? COUNTRIES[f.properties.iso].spots.length : 0;
        tip.innerHTML = `${n ? '✨ ' : ''}${countryName(f)}<small>${n ? `已收录 ${n} 处景点 · 点击进入` : '魔法地图绘制中 · 点击看看'}</small>`;
        tip.classList.add('show');
      } else tip.classList.remove('show');
    })
    .onPolygonClick((f) => onPick(f))
    // 中国上空的光环
    .ringsData(marked.map((iso) => SPOT[iso]))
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
      d.textContent = `✨ ${COUNTRIES[m.iso].name} · ${COUNTRIES[m.iso].spots.length} 处景点`;
      d.onclick = () => onPick(features.find((f) => f.properties.iso === m.iso));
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
    flyTo(f, ms = 900) {
      controls.autoRotate = false;
      hover = null;
      tip.classList.remove('show');
      const p = f.properties;
      return new Promise((res) => {
        const at = SPOT[p.iso];
        globe.pointOfView({ lat: at ? at.lat : p.ly, lng: at ? at.lng : p.lx, altitude: 0.75 }, ms);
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
