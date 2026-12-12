// 景点数据总入口：关键词表 + 各国景点（每个国家一个文件，见 js/countries/）
// 关键词只用 TAGS 里的词；"自然""文化"两个大类在 SUPER 里展开。
import * as CN from './countries/cn.js';
import * as US from './countries/us.js';

export const TAGS = {
  山岳: '⛰️', 雪山: '🏔️', 湖泊: '💧', 江河: '🌊', 峡谷: '🏞️', 瀑布: '💦', 草原: '🌾', 沙漠: '🏜️',
  森林: '🌲', 海岛: '🏝️', 海滩: '🏖️', 火山: '🌋', 冰雪: '❄️', 花海: '🌸', 奇观: '🌀', 公路: '🛣️',
  古镇: '🏘️', 小镇: '🏡', 寺观: '🛕', 古建: '🏯', 遗迹: '🏺', 石窟: '🗿', 园林: '🎋', 民族: '🎎',
  都市: '🌃', 博物馆: '🖼️', 乐园: '🎡', 遗产: '👑', 秘境: '🔮', 动物: '🐼',
};

export const SUPER = {
  自然: ['山岳', '雪山', '湖泊', '江河', '峡谷', '瀑布', '草原', '沙漠', '森林', '海岛', '海滩', '火山', '冰雪', '花海', '奇观', '公路', '动物'],
  文化: ['古镇', '小镇', '寺观', '古建', '遗迹', '石窟', '园林', '民族', '遗产', '都市', '博物馆', '乐园'],
};

// 各国地图的基本设置（投影等跟画图有关的放在 main.js）
export const COUNTRIES = {
  CN: { iso: 'CN', name: '中国', unit: '省区', wikiLang: 'zh', geo: 'data/china.json', mod: CN },
  US: { iso: 'US', name: '美国', unit: '州', wikiLang: 'en', geo: 'data/usa.json', mod: US },
};

export const GROUPS = {};
export const SPOTS = [];
for (const c of Object.values(COUNTRIES)) {
  Object.assign(GROUPS, c.mod.GROUPS);
  c.spots = c.mod.RAW.map(([id, name, prov, lng, lat, tier, tags, desc, wiki, group]) => ({
    id, name, prov, lng, lat, tier, tags: tags.split(' '), desc, wiki, group: group || null, country: c.iso,
    // 英文名（美国景点用维基词条名，去掉括号里的消歧义）
    en: c.wikiLang === 'en' ? wiki.replace(/\s*\(.*\)$/, '').replace(/,.*$/, '') : '',
  }));
  delete c.mod;
  SPOTS.push(...c.spots);
}
