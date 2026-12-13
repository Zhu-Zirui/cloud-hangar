/**
 * ui/engineMap.js — 发动机数据与"机型 ↔ 发动机"匹配
 * (P16 共用:发动机图鉴 / 客机时间线 / 全站搜索;不依赖 three)
 */
let enginesPromise = null;
let catalogPromise = null;

/** engines.json 的条目数组(会话内缓存;失败允许重试) */
export function loadEngines() {
  if (!enginesPromise) {
    enginesPromise = fetch(new URL('../../data/engines.json', import.meta.url))
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => d.engines || [])
      .catch((err) => { enginesPromise = null; throw err; });
  }
  return enginesPromise;
}

/** aircraft-catalog.json 的机型数组(会话内缓存) */
export function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = fetch(new URL('../../data/aircraft-catalog.json', import.meta.url))
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => d.aircraft || [])
      .catch((err) => { catalogPromise = null; throw err; });
  }
  return catalogPromise;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[\s·]/g, '');

/**
 * 目录机型的 engines 字符串 → 命中的发动机条目。
 * 按各条目的 keys 做子串匹配;同一厂商里 key 互为前缀的只保留更具体的那个
 * (如「遄达 XWB」与「遄达 XWB-97」、「D-30」与「D-30KU」、「遄达 700」与「遄达 7000」)。
 */
export function matchEngines(engines, ac) {
  const hay = norm(ac.engines);
  if (!hay) return [];
  const hit = engines.filter((e) => (e.keys || []).some((k) => norm(k) && hay.includes(norm(k))));
  return hit.filter((e) => !hit.some((o) => {
    if (o === e || o.maker !== e.maker) return false;
    return (o.keys || []).some((ok) => (e.keys || []).some((ek) => {
      const a = norm(ok);
      const b = norm(ek);
      return a !== b && a.includes(b);
    }));
  }));
}
