// 关键词检索打分 + “猜你喜欢”推荐
import { SPOTS, SUPER, TAGS, GROUPS, COUNTRIES } from './data.js';
import { isLit, litIds } from './store.js';

const byId = Object.fromEntries(SPOTS.map((s) => [s.id, s]));
export const spotById = (id) => byId[id];

// 一个关键词 → 它覆盖的细分标签
const expand = (k) => SUPER[k] || (TAGS[k] ? [k] : null);

/**
 * 关键词之间是“或”，命中的关键词越多排得越前；文字搜索的每个词都必须命中。
 * 返回 [{spot, score, matched, total}]，按相关度从高到低。
 */
export function search({ keys = [], text = '', country = 'CN' }) {
  const words = text.trim().split(/[\s,，、]+/).filter(Boolean);
  const chipKeys = [...keys];
  const plain = [];
  for (const w of words) (expand(w) && !chipKeys.includes(w) ? chipKeys : plain).push(w);
  if (!chipKeys.length && !plain.length) return [];

  const out = [];
  for (const s of COUNTRIES[country].spots) {
    let score = 0;
    let matched = 0;
    for (const k of chipKeys) {
      const set = expand(k);
      const hits = s.tags.filter((t) => set.includes(t));
      if (!hits.length) continue;
      matched++;
      score += 4 + Math.min(hits.length - 1, 2) + (set.includes(s.tags[0]) ? 1.5 : 0);
    }
    if (chipKeys.length && !matched) continue;

    let textOk = true;
    for (const w of plain) {
      const g = s.group ? GROUPS[s.group].name : '';
      let t = 0;
      const lw = w.toLowerCase();
      if (s.name.includes(w)) t = s.name === w ? 14 : 10;
      else if (s.en && s.en.toLowerCase().includes(lw)) t = s.en.toLowerCase() === lw ? 14 : 9;
      else if (g.includes(w)) t = 7;
      else if (s.prov.includes(w) || w.includes(s.prov)) t = 6;
      else if (s.tags.some((x) => x.includes(w))) t = 5;
      else if (s.desc.includes(w)) t = 2;
      if (!t) { textOk = false; break; }
      score += t;
    }
    if (!textOk) continue;

    score += (4 - s.tier) * 0.6;
    out.push({ spot: s, score, matched, total: chipKeys.length });
  }
  return out.sort((a, b) => b.matched - a.matched || b.score - a.score);
}

/**
 * 猜你喜欢：把点亮景点（所有国家）的标签累加成“口味画像”，给当前国家没去过的景点打分。
 * 在中国喜欢雪山，到了美国也会推荐雪山。同一省/州最多推荐 2 个，保证多样性；附带推荐理由。
 */
export function recommend(limit = 8, country = 'CN') {
  const ids = litIds();
  const pool = COUNTRIES[country].spots;
  if (!ids.length) {
    return pool.filter((s) => s.tier === 1).sort(() => Math.random() - 0.5).slice(0, limit)
      .map((s) => ({ spot: s, reason: '人气必去 · 先从这里开始吧' }));
  }
  const profile = {};
  const litProv = new Set();
  for (const id of ids) {
    const s = byId[id];
    if (!s) continue;
    litProv.add(s.prov);
    s.tags.forEach((t, i) => { profile[t] = (profile[t] || 0) + (i === 0 ? 1.5 : 1); });
  }
  const scored = [];
  for (const s of pool) {
    if (isLit(s.id)) continue;
    let sc = 0;
    const contrib = [];
    for (const t of s.tags) if (profile[t]) { sc += profile[t]; contrib.push(t); }
    if (!sc) continue;
    sc = sc / Math.sqrt(s.tags.length) + (4 - s.tier) * 0.5 + (litProv.has(s.prov) ? 0 : 0.4);
    // 同组景点（比如西湖旁的灵隐寺）顺路可去，稍微加分
    if (s.group && ids.some((id) => byId[id]?.group === s.group)) sc += 1.2;
    scored.push({ spot: s, sc, contrib });
  }
  scored.sort((a, b) => b.sc - a.sc);

  const perProv = {};
  const out = [];
  for (const r of scored) {
    if ((perProv[r.spot.prov] || 0) >= 2) continue;
    perProv[r.spot.prov] = (perProv[r.spot.prov] || 0) + 1;
    const top = r.contrib.sort((a, b) => profile[b] - profile[a]).slice(0, 2);
    // 举例时挑共同标签最多的足迹，同一个国家的优先
    const overlap = (x) => x.tags.filter((t) => r.spot.tags.includes(t)).length * 2 + (x.country === country ? 1 : 0);
    const like = ids.map((id) => byId[id]).filter((x) => x && x.tags.some((t) => top.includes(t)))
      .sort((a, b) => overlap(b) - overlap(a))[0];
    const sameGroup = r.spot.group && ids.map((id) => byId[id]).find((x) => x?.group === r.spot.group);
    const reason = sameGroup
      ? `和你去过的「${sameGroup.name}」同在${GROUPS[r.spot.group].name}`
      : `你喜欢${top.map((t) => TAGS[t] + t).join('、')}${like ? `，像「${like.name}」` : ''}`;
    out.push({ spot: r.spot, reason });
    if (out.length >= limit) break;
  }
  return out;
}
