// 抓取每个景点的真实照片（维基百科词条主图，来自维基共享资源），下载到 photos/，署名写入 data/photos.json
// 用法：node tools/fetch-photos.mjs          只补缺失的
//       node tools/fetch-photos.mjs --force  全部重抓
//       node tools/fetch-photos.mjs --coords 只核对所有景点的坐标（和维基百科词条坐标比较），不下载
// 中国景点查中文维基，其他地方查英文维基（见 data.js 里的 wikiLang）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { SPOTS, COUNTRIES } = await import(pathToFileURL(path.join(ROOT, 'js/data.js')).href);
const apiFor = (lang) => `https://${lang}.wikipedia.org/w/api.php`;
const langOf = (s) => COUNTRIES[s.country].wikiLang;
const coordsOnly = process.argv.includes('--coords');
const UA = 'fairy-travel-map/0.1 (local build script)';
const OUT = path.join(ROOT, 'data/photos.json');
const force = process.argv.includes('--force');
// --only id1,id2：只重抓这几个（用于替换不满意的照片）
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
// 词条主图不合适时，直接用这些词去维基共享资源搜照片；写 null 表示不要照片（显示图标）
const OVERRIDE = {
  daocheng: 'Yading Chenresig',
  alishan: 'Alishan forest sea of clouds',
  mogui: 'File:中国新疆克拉玛依市魔鬼城 China Xinjiang, Karamay Ghost City China - panoramio.jpg',
  enshi: 'Enshi Grand Canyon',
  kanas: 'File:喀纳斯景区月亮湾.jpg',
  menyuan: 'File:Fields of Gold (3772391915).jpg',
  riyuetan: 'Sun Moon Lake Lalu',
  sailimu: 'Sayram Lake',
  taipei101: 'Taipei 101 night',
  weizhoudao: 'Weizhou Island beach',
  zhujiajiao: 'Zhujiajiao Fangsheng Bridge',
  changbaishan: 'File:Tianchi Lake of Changbai 20130714.jpeg',
  wudalianchi: 'File:Hornito in Wudalianchi 1, Aug 2019.jpg',
  jiufen: 'File:Jiufen at night lantern glow.jpg',
  zhangyedanxia: 'Zhangye Danxia',
  ejina: 'Populus euphratica forest Inner Mongolia',
  xiapu: 'Xiapu mudflat',
  arxan: 'Arxan National Forest Park',
  shenyanggugong: 'Mukden Palace Dazheng Hall',
  xitang: 'Xitang canal',
  waibamiao: 'Putuo Zongcheng Temple',
  zhagana: 'File:202609 Zhagana Scenic Area 34.jpg',
  qinghaihu: 'Qinghai Lake rapeseed',
  xiangshawan: 'Xiangshawan desert',
  qingmingshanghe: 'Qingming Riverside Landscape Garden',
  duku: 'Duku Highway',
  yubeng: 'Yubeng',
  nuodeng: 'Nuodeng village',
  moshi: 'Bamei Daofu stone forest',
  guangwushan: 'Guangwu Mountain',
  feicuihu: null, // 照片是手动从 Openverse / 共享资源挑的（见 data/photos.json），脚本不要覆盖
  guanegou: 'Guanegou Dangchang',
  kalajun: 'Kalajun grassland',
  jiabang: null, // 照片是手动从 Openverse / 共享资源挑的（见 data/photos.json），脚本不要覆盖
  dulongjiang: null, // 照片是手动从 Openverse / 共享资源挑的（见 data/photos.json），脚本不要覆盖
  heshun: 'Heshun Tengchong',
  lianbaoyeze: 'Lianbao Yeze',
  lizhuang: 'Lizhuang Yibin',
  baihaba: null, // 照片是手动从 Openverse 挑的（见 data/photos.json），脚本不要覆盖
  qikou: 'Qikou town Yellow River',
  zhangbi: null, // 照片是手动从 Openverse 挑的（见 data/photos.json），脚本不要覆盖
  chengkan: null, // 照片是手动从 Openverse / 共享资源挑的（见 data/photos.json），脚本不要覆盖
  dongjidao: 'Dongji Island Zhoushan',
  peitian: null, // 照片是手动从 Openverse / 共享资源挑的（见 data/photos.json），脚本不要覆盖
  harvard: 'Harvard Yard Widener Library',
  whitemountains: 'Mount Washington New Hampshire autumn',
  kennedyspace: 'Kennedy Space Center rocket garden',
  amish: 'Amish buggy Lancaster',
  outerbanks: 'Bodie Island Lighthouse',
  freedomtrail: 'Old State House Boston',
  wynwood: 'Wynwood Walls mural',
  charleston: 'Rainbow Row Charleston',
  blueridge: 'Linn Cove Viaduct',
  rocketcenter: 'Saturn V Huntsville',
  cloudgate: 'File:Cloud Gate plaza - Flickr - darrellr (1).jpg',
  artinstitute: 'Art Institute of Chicago lion',
  mackinac: 'Mackinac Island Grand Hotel',
  apostle: 'Apostle Islands sea caves',
  crazyhorse: 'Crazy Horse Memorial mountain',
  milliondollar: 'Red Mountain Pass Colorado',
  lakepowell: 'Lake Powell Glen Canyon',
  whitesands: 'White Sands National Monument dunes',
  mariposa: 'Grizzly Giant Mariposa',
  napa: 'Napa Valley vineyard',
  canyondechelly: 'Spider Rock Canyon de Chelly',
  getty: 'Getty Center architecture',
  sanjuan: 'Lime Kiln Point lighthouse',
  fairbanks: 'Aurora borealis Fairbanks',
  roadtohana: 'Hana Highway waterfall',
  route66: 'Seligman Route 66',
  namsan: 'N Seoul Tower Namsan',
  lotteworld: 'Lotte World Magic Island',
  dordenma: 'Buddha Dordenma Thimphu',
  burjalarab: 'Burj Al Arab Dubai',
  louvreabudhabi: 'Louvre Abu Dhabi dome',
  mia: 'Museum of Islamic Art Doha',
  qaboosmosque: 'Sultan Qaboos Grand Mosque Muscat',
  flametowers: 'Flame Towers Baku',
  hassan2: 'Hassan II Mosque Casablanca',
  sanmarco: 'Piazza San Marco Venice basilica',
  hegra: 'Qasr al-Farid Hegra',
  maligne: 'Spirit Island Maligne Lake',
  marblecaves: 'Marble Caves General Carrera Lake',
  kumano: 'Nachi Falls Seiganto-ji pagoda',
  nagasaki: 'Glover Garden Nagasaki',
  churaumi: 'Churaumi Aquarium whale shark',
  jsa: 'Joint Security Area blue buildings',
  petronas: 'Petronas Twin Towers night',
  gili: 'Gili Trawangan beach',
  yakushima: 'Yakushima Shiratani Unsuikyo forest',
  shiretoko: 'Shiretoko Five Lakes',
  siargao: 'Siargao Cloud 9 boardwalk',
  maldives: 'Maldives water villas',
  sheikhzayed: 'Sheikh Zayed Mosque courtyard',
  musandam: 'Musandam fjord dhow',
  pamirhwy: 'Pamir Highway Murghab landscape',
  disneyparis: null, // 法国没有全景自由，共享资源里几乎没有乐园照片，显示图标
  montstmichel: 'Le Mont-Saint-Michel 2018',
  valenciacac: 'Ciutat de les Arts i les Ciencies Hemisferic',
  mallorca: 'Cala Mallorca beach',
  skye: 'Old Man of Storr',
  bluelagoon: 'Blue Lagoon Iceland bathers',
  palmjumeirah: 'Atlantis The Palm Dubai',
  warsaw: 'Warsaw Old Town Market Place',
  mykonos: 'Mykonos windmills Little Venice',
  knossos: 'Knossos palace north entrance',
  gem: 'Grand Egyptian Museum building',
  tassili: "Tassili n'Ajjer rock formations",
  gardenroute: 'Knysna Heads',
  nosybe: 'Nosy Be beach',
  phillipisland: 'Phillip Island Nobbies',
  kokoda: 'Kokoda Track trail',
  whistler: 'Whistler Village',
  cntower: 'CN Tower Toronto skyline',
  thousandislands: 'Boldt Castle Thousand Islands',
  ometepe: 'Ometepe Concepcion volcano',
  panamacanal: 'Miraflores Locks ship',
  havana: 'Old Havana street classic car',
  exuma: 'Exuma swimming pigs',
  lapaz: 'Mi Teleferico La Paz cable car',
  falklands: 'King penguins Volunteer Point',
  rottnest: 'Rottnest Island Basin beach',
  sharkbay: 'Shell Beach Shark Bay',
};
const meta = fs.existsSync(OUT) && !force ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(params, base = apiFor('zh')) {
  const url = base + '?' + new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params });
  let status = 0;
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    status = r.status;
    if (r.ok) { await sleep(300); return r.json(); }
    const wait = Number(r.headers.get('retry-after')) * 1000 || 3000 * (i + 1);
    await sleep(wait);
  }
  throw new Error(`API failed (HTTP ${status}): ${url}`);
}

const strip = (html) => (html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

// 1) 词条 → 主图文件名
async function pageImages(titles, lang) {
  const res = {};
  for (let i = 0; i < titles.length; i += 40) {
    const chunk = titles.slice(i, i + 40);
    const j = await api({ action: 'query', titles: chunk.join('|'), prop: 'pageimages|coordinates', piprop: 'name', colimit: 'max', redirects: '1', converttitles: '1' }, apiFor(lang));
    const back = {};
    for (const n of j.query.normalized || []) back[n.to] = n.from;
    for (const n of j.query.converted || []) back[n.to] = back[n.from] || n.from;
    for (const n of j.query.redirects || []) back[n.to] = back[n.from] || n.from;
    for (const p of j.query.pages) {
      let t = p.title;
      while (back[t] && back[t] !== t) t = back[t];
      const co = p.coordinates?.[0];
      res[t] = { page: p.missing ? null : p.title, image: p.missing ? null : p.pageimage || null, coord: co ? [co.lon, co.lat] : null };
    }
  }
  return res;
}

// 词条没有主图时：直接在维基共享资源里搜这个景点的照片
async function searchImage(q) {
  if (q.startsWith('File:')) return { page: null, image: q.slice(5) }; // 直接指定文件名
  const j = await api({ action: 'query', list: 'search', srsearch: q + ' filetype:bitmap', srnamespace: '6', srlimit: '5' },
    'https://commons.wikimedia.org/w/api.php');
  const hit = (j.query?.search || []).find((p) => /\.(jpe?g|png|webp)$/i.test(p.title));
  return hit ? { page: null, image: hit.title.replace(/^File:/, '') } : null;
}

// 2) 文件名 → 缩略图地址 + 作者/许可证
async function imageInfo(files) {
  const res = {};
  for (let i = 0; i < files.length; i += 40) {
    const chunk = files.slice(i, i + 40);
    const j = await api({ action: 'query', titles: chunk.map((f) => 'File:' + f).join('|'), prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: '960' });
    const back = {};
    for (const n of j.query.normalized || []) back[n.to] = n.from;
    for (const p of j.query.pages) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const key = (back[p.title] || p.title).replace(/^File:/, '');
      const m = ii.extmetadata || {};
      // 原图比 960 还窄时，API 给的是原图地址，维基会对原图地址限流；
      // 改用比原图小的标准缩略图尺寸（/thumb/ 路径）
      let thumb = (ii.thumburl || ii.url).split('?')[0];
      if (!thumb.includes('/thumb/') && ii.width) {
        const w = [500, 330, 250].find((x) => x < ii.width);
        const mm = thumb.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/[^/]+\/)(.+\/)([^/]+)$/);
        if (w && mm) thumb = `${mm[1]}thumb/${mm[2]}${mm[3]}/${w}px-${mm[3]}`;
      }
      res[key] = {
        thumb,
        source: ii.descriptionurl,
        artist: strip(m.Artist?.value).slice(0, 80),
        license: strip(m.LicenseShortName?.value),
      };
    }
  }
  return res;
}

const km = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

const todo = SPOTS.filter((s) => (coordsOnly ? true : only.length ? only.includes(s.id)
  : force || !meta[s.id] || !fs.existsSync(path.join(ROOT, 'photos', meta[s.id].file))));
console.log(`需要${coordsOnly ? '核对' : '抓取'} ${todo.length} / ${SPOTS.length}`);
const found = {};
for (const lang of new Set(todo.map(langOf))) {
  Object.assign(found, Object.fromEntries(Object.entries(await pageImages([...new Set(todo.filter((s) => langOf(s) === lang).map((s) => s.wiki))], lang))
    .map(([k, v]) => [lang + ':' + k, v])));
}
// 坐标核对：和维基词条坐标相差太远的列出来（大范围的山脉、公园差几十公里是正常的）
const far = [];
for (const s of todo) {
  const f = found[langOf(s) + ':' + s.wiki];
  if (!f?.page) far.push(`  ? ${s.id} ${s.name}：维基上没有词条「${s.wiki}」`);
  else if (f.coord) {
    const d = km([s.lng, s.lat], f.coord);
    if (d > 25) far.push(`  ! ${s.id} ${s.name}：相差 ${Math.round(d)} km，维基坐标 ${f.coord.map((x) => x.toFixed(3)).join(', ')}`);
  }
}
if (far.length) console.log('坐标/词条核对：\n' + far.join('\n'));
if (coordsOnly) process.exit(0);

const pick = {};
for (const s of todo) {
  let f = found[langOf(s) + ':' + s.wiki];
  if (OVERRIDE[s.id] === null) { console.log(`  ${s.name}：设置为不用照片`); continue; }
  if (OVERRIDE[s.id]) {
    const o = await searchImage(OVERRIDE[s.id]);
    if (o) { o.page = f?.page || null; f = o; console.log(`  ${s.name} 使用指定照片「${o.image}」`); }
  }
  if (!f || !f.image) {
    const page = f?.page;
    f = await searchImage(s.en || s.name);
    if (f) { f.page = page || null; console.log(`  词条「${s.wiki}」无图，改用共享资源照片「${f.image}」`); }
  }
  if (f && f.image) pick[s.id] = f;
  else console.log(`  ✗ ${s.name}：没找到图片`);
}
const infos = await imageInfo([...new Set(Object.values(pick).map((p) => p.image))]);

fs.mkdirSync(path.join(ROOT, 'photos'), { recursive: true });
let ok = 0;
for (const s of todo) {
  const p = pick[s.id];
  const info = p && infos[p.image];
  if (!info) continue;
  const ext = (info.thumb.match(/\.(jpe?g|png|webp|gif)(\?|$)/i)?.[1] || 'jpg').toLowerCase().replace('jpeg', 'jpg');
  const file = `${s.id}.${ext}`;
  try {
    let r;
    for (let i = 0; i < 4; i++) {
      r = await fetch(info.thumb, { headers: { 'User-Agent': UA } });
      if (r.ok) break;
      await sleep(2000 * (i + 1));
    }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    fs.writeFileSync(path.join(ROOT, 'photos', file), Buffer.from(await r.arrayBuffer()));
    meta[s.id] = { file, page: p.page, lang: langOf(s), source: info.source, artist: info.artist, license: info.license };
    ok++;
  } catch (e) {
    console.log(`  ✗ ${s.name}：下载失败 ${e.message}`);
  }
  await sleep(1200);
}
fs.writeFileSync(OUT, JSON.stringify(meta, null, 1));
console.log(`完成：新下载 ${ok} 张，共有 ${Object.keys(meta).length} / ${SPOTS.length} 个景点有照片`);
