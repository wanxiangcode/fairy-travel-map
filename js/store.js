// 点亮状态：存在浏览器 localStorage，变化时通知订阅者
const KEY = 'fairy-atlas-lit-v1';
const listeners = new Set();
let lit = new Set();
try { lit = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* 数据损坏就从空开始 */ }

export const isLit = (id) => lit.has(id);
export const litIds = () => [...lit];
export const litCount = () => lit.size;

export function toggleLit(id) {
  if (lit.has(id)) lit.delete(id); else lit.add(id);
  localStorage.setItem(KEY, JSON.stringify([...lit]));
  listeners.forEach((fn) => fn(id, lit.has(id)));
  return lit.has(id);
}

export const onLitChange = (fn) => listeners.add(fn);
