// 生成各地区地图数据 data/regions/<代码>.json：
//   从 Natural Earth 1:50m 国界（ne_50m_admin_0_countries.geojson）里挑出各地区的国家，
//   用 TopoJSON 共享边界地简化（相邻国家的边界不会出现缝），坐标保留 2 位小数。
// 用法：node tools/build-regions.mjs <ne_50m_admin_0_countries.geojson> [node_modules 目录]
//   需要 topojson-server / topojson-simplify / topojson-client（第二个参数指向装了它们的 node_modules）
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { REGIONS, COUNTRY_NAME } from '../js/regions.js';

const [src, mods] = process.argv.slice(2);
const require = createRequire(mods ? path.resolve(mods, 'x.js') : import.meta.url);
const { topology } = require('topojson-server');
const { presimplify, simplify, quantile } = require('topojson-simplify');
const { feature } = require('topojson-client');

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'data', 'regions');
fs.mkdirSync(OUT, { recursive: true });

const ne = JSON.parse(fs.readFileSync(src, 'utf8'));
const isoOf = (p) => {
  if (p.NAME === 'N. Cyprus') return 'CY';
  if (p.NAME === 'Somaliland') return 'SO';
  if (p.NAME === 'Kosovo') return 'XK';
  const a = p.ISO_A2_EH !== '-99' ? p.ISO_A2_EH : p.ISO_A2;
  return a === '-99' ? null : a;
};
// 同一个国家可能有好几块（北塞浦路斯并进塞浦路斯、索马里兰并进索马里），先按国家合并成 MultiPolygon
const byIso = {};
for (const f of ne.features) {
  const iso = isoOf(f.properties);
  if (!iso) continue;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  if (!byIso[iso]) byIso[iso] = { iso, name: COUNTRY_NAME[iso] || f.properties.NAME_ZH, polys: [] };
  byIso[iso].polys.push(...polys);
}
const r2 = (x) => Math.round(x * 100) / 100;
for (const [code, R] of Object.entries(REGIONS)) {
  // 只留在地图范围附近的部分（法国的海外领地、挪威的斯瓦尔巴等不画），经度按地图中心换算，跨 180° 也没问题
  const pts = R.fit.length === 2 ? [R.fit[0], R.fit[1]] : R.fit;
  const norm = (lng) => { let d = lng - R.center[0]; while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
  const xs = pts.map((p) => norm(p[0])); const ys = pts.map((p) => p[1]);
  const box = [Math.min(...xs) - 8, Math.min(...ys) - 6, Math.max(...xs) + 8, Math.max(...ys) + 6];
  const inBox = (poly) => {
    const ring = poly[0];
    let sx = 0; let sy = 0;
    for (const [x, y] of ring) { sx += norm(x); sy += y; }
    sx /= ring.length; sy /= ring.length;
    return sx > box[0] && sx < box[2] && sy > box[1] && sy < box[3];
  };
  const feats = R.members.map((iso) => byIso[iso]).filter(Boolean).map((c) => ({
    type: 'Feature', properties: { iso: c.iso, name: c.name }, geometry: { type: 'MultiPolygon', coordinates: c.polys.filter(inBox) },
  })).filter((f) => f.geometry.coordinates.length);
  const missing = R.members.filter((iso) => !byIso[iso]);
  let topo = topology({ c: { type: 'FeatureCollection', features: feats } }, 1e5);
  topo = presimplify(topo);
  topo = simplify(topo, quantile(topo, 0.3));
  const fc = feature(topo, topo.objects.c);
  const round = (g) => JSON.parse(JSON.stringify(g, (k, v) => (typeof v === 'number' ? r2(v) : v)));
  fc.features = fc.features.filter((f) => f.geometry).map((f) => ({ ...f, geometry: round(f.geometry) }));
  const file = path.join(OUT, code.toLowerCase() + '.json');
  fs.writeFileSync(file, JSON.stringify(fc));
  console.log(code, fc.features.length, 'features', Math.round(fs.statSync(file).size / 1024) + ' KB', missing.length ? 'missing ' + missing : '');
}
