/**
 * ui/geo.js — 地理与统计小工具(P16:飞行足迹 / 航程圈 / 成就判定共用;不依赖 three)
 * 坐标一律 [经度, 纬度](与 data/airports.json 的 coord 字段同构),距离单位 km。
 */

export const EARTH_KM = 6371;
const RAD = Math.PI / 180;

/** 大圆距离(km) */
export function gcKm(a, b) {
  const dLat = (b[1] - a[1]) * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h = s1 * s1 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * s2 * s2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 从 center 沿方位角 bearing(度,北=0 顺时针)前进 distKm 的落点 [经度, 纬度] */
export function gcPoint(center, bearing, distKm) {
  const d = distKm / EARTH_KM;
  const br = bearing * RAD;
  const p1 = center[1] * RAD;
  const l1 = center[0] * RAD;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(br));
  const l2 = l1 + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [((l2 / RAD + 540) % 360) - 180, p2 / RAD];
}

/** 航程圈折线(球面等距圈):返回 N+1 个 [经度, 纬度],首尾闭合 */
export function ringPoints(center, radiusKm, steps = 120) {
  const pts = [];
  for (let i = 0; i <= steps; i++) pts.push(gcPoint(center, (i / steps) * 360, radiusKm));
  return pts;
}

/** 两点间大圆航线折线(球面线性插值),用于在地图上画航线 */
export function pathPoints(a, b, steps = 48) {
  const la1 = a[1] * RAD, lo1 = a[0] * RAD;
  const la2 = b[1] * RAD, lo2 = b[0] * RAD;
  const sLat = Math.sin((la2 - la1) / 2);
  const sLon = Math.sin((lo2 - lo1) / 2);
  const d = 2 * Math.asin(Math.min(1, Math.sqrt(sLat * sLat + Math.cos(la1) * Math.cos(la2) * sLon * sLon)));
  if (d < 1e-9) return [a.slice(), b.slice()];
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2);
    const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2);
    const z = A * Math.sin(la1) + B * Math.sin(la2);
    out.push([Math.atan2(y, x) / RAD, Math.atan2(z, Math.sqrt(x * x + y * y)) / RAD]);
  }
  return out;
}

/** 巡航速度 → km/h;"M0.85" 按巡航高度 ISA 声速 ≈ 1062 km/h 换算,"556 km/h" 直接取值 */
export function cruiseKmh(cruise) {
  const s = String(cruise || '');
  const m = s.match(/M\s*([0-9.]+)/i);
  if (m) return Math.round(parseFloat(m[1]) * 1062);
  const k = s.match(/([0-9]+)\s*km\/h/i);
  return k ? parseInt(k[1], 10) : 0;
}

/* ---------- 省级区域分组(通行七大地理分区;港澳台单列,不参与七区统计) ---------- */

const REGION_PROVS = {
  华北: ['北京', '天津', '河北', '山西', '内蒙古'],
  东北: ['辽宁', '吉林', '黑龙江'],
  华东: ['上海', '江苏', '浙江', '安徽', '福建', '江西', '山东'],
  华中: ['河南', '湖北', '湖南'],
  华南: ['广东', '广西', '海南'],
  西南: ['重庆', '四川', '贵州', '云南', '西藏'],
  西北: ['陕西', '甘肃', '青海', '宁夏', '新疆'],
};
export const REGIONS = Object.keys(REGION_PROVS);
export const PROV_REGION = Object.fromEntries(
  Object.entries(REGION_PROVS).flatMap(([r, ps]) => ps.map((p) => [p, r])),
);
export const MUNICIPALITIES = ['北京', '上海', '天津', '重庆'];

/** 机场记录的存储键(与 airports.js 的 apId 同式:优先 IATA) */
export function apKey(a) {
  return a.iata || a.icao || encodeURIComponent(a.cn);
}

/**
 * "四至"机场:图鉴收录机场里基准点最北/最南/最东/最西的四座
 * (坐标为机场基准点近似值,仅作打卡挑战用)。
 */
export function airportExtremes(list) {
  const has = list.filter((a) => Array.isArray(a.coord) && a.coord.length === 2);
  if (!has.length) return [];
  const by = (idx, sign) => has.reduce((best, a) => (sign * (a.coord[idx] - best.coord[idx]) > 0 ? a : best), has[0]);
  return [
    { key: 'north', label: '最北', ap: by(1, 1) },
    { key: 'south', label: '最南', ap: by(1, -1) },
    { key: 'east', label: '最东', ap: by(0, 1) },
    { key: 'west', label: '最西', ap: by(0, -1) },
  ];
}

/**
 * 足迹统计:返回到访机场、覆盖省份、七大地区、直辖市与最远航段
 * @param {Array} list    airports.json 的 airports
 * @param {Array} visited 已打卡的机场键(IATA 等)
 */
export function footprintStats(list, visited) {
  const set = new Set(visited || []);
  const seen = list.filter((a) => set.has(apKey(a)));
  const provs = new Set(seen.map((a) => a.province).filter(Boolean));
  const regions = new Set(seen.map((a) => PROV_REGION[a.province]).filter(Boolean));
  const munis = MUNICIPALITIES.filter((p) => seen.some((a) => a.province === p));
  let far = null;
  for (let i = 0; i < seen.length; i++) {
    for (let j = i + 1; j < seen.length; j++) {
      if (!seen[i].coord || !seen[j].coord) continue;
      const d = gcKm(seen[i].coord, seen[j].coord);
      if (!far || d > far.km) far = { km: d, a: seen[i], b: seen[j] };
    }
  }
  return { seen, provs, regions, munis, far };
}
