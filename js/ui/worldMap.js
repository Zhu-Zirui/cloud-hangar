/**
 * ui/worldMap.js — 机场分布地图(P17;世界陆地轮廓 + 中国高亮)
 * 等距圆柱投影:经度 −180…180 → x 0…720,纬度 90…−112.5 → y 0…405;缩放 / 平移直接操作 SVG viewBox
 * (滚轮以光标为锚缩放、拖拽平移、按钮切换亚洲 / 中国 / 世界视图)。
 * 陆地轮廓取 Natural Earth 110m land(data/geo/land-110m.json,公有领域,进入地图模式才加载),
 * 只画海岸线、不画国界;中国沿用站内原有的轮廓画法(含南海诸岛示意框)叠在陆地上高亮。
 * 机场圆点与标签按当前缩放重算:圆点半径、标签字号在屏幕上恒定,标签只在可见范围内按规模贪心避让,
 * 放大后自然显示更多小机场;地区筛选 / 搜索不匹配的机场变暗。点击 / 回车进详情(交互与 P5 的中国地图一致)。
 */
import { CHINA_MAIN, TAIWAN, HAINAN, U_LINE, SEA_POINTS, insetXY } from './chinaOutline.js';

export const MAP_W = 720, MAP_H = 405;
export const MAP_VIEWS = {
  asia: { x: 390, y: 16, w: 320, h: 180 },     // 经度 15…175,纬度 82…−8
  china: { x: 500, y: 70, w: 140, h: 78.75 },  // 经度 70…140,纬度 55…15.6
  world: { x: 0, y: 0, w: MAP_W, h: MAP_H },
};
const ZOOM_MAX = 30;
const CN = '#38bdf8', FOREIGN = '#fb923c';
const FONT = 10.5, CHAR_W = 6.5;   // 标签字号与等宽字符宽度(屏幕像素,不随缩放变)

/** 经纬度 → SVG 用户坐标 */
export function mapXY(lng, lat) { return [(lng + 180) * 2, (90 - lat) * 2]; }

const vbStr = (v) => `${v.x} ${v.y} ${v.w} ${v.h}`;
const isCN = (a) => !a.subregion;
const f2 = (v) => +v.toFixed(2);
/** 圆点半径(屏幕像素):随年旅客吞吐量增大,2.6…7.6 */
const radPx = (a) => 2.6 + Math.min(5, Math.sqrt((a.pax || 0) / 90));

/** 机场是否落在所选地区 / 搜索词内(机场图鉴的列表、排名、地图共用同一套匹配) */
export function airportMatches(a, { scope = '', query = '' } = {}) {
  if (scope && (scope === '中国' ? !!a.subregion : a.subregion !== scope)) return false;
  const q = String(query).trim().toLowerCase();
  return !q || [a.iata, a.cn, a.city, a.pinyin, a.province || '', a.country || '', a.en || ''].join(' ').toLowerCase().includes(q);
}

let landPromise = null;
function loadLand() {
  if (!landPromise) {
    landPromise = fetch(new URL('../../data/geo/land-110m.json', import.meta.url))
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch((err) => { landPromise = null; throw err; });
  }
  return landPromise;
}

/* ---------- 渲染 ---------- */

export function mapHTML() {
  return `
  <div class="ap-map-wrap glass-card">
    <div class="ap-map-ctrl" role="group" aria-label="地图缩放">
      <button type="button" data-zoom="in" title="放大(也可用滚轮)">＋</button>
      <button type="button" data-zoom="out" title="缩小">－</button>
      <button type="button" data-view="asia" title="回到亚洲">亚洲</button>
      <button type="button" data-view="china" title="看中国">中国</button>
      <button type="button" data-view="world" title="看全世界">世界</button>
    </div>
    <svg class="ap-map ap-world" data-w="${MAP_W}" data-h="${MAP_H}" viewBox="${vbStr(MAP_VIEWS.asia)}" role="img" aria-label="世界机场分布示意图(可滚轮缩放、拖拽平移)"><g class="wm-dots"></g></svg>
    <p class="ap-map-legend"><i style="background:${CN}"></i>中国机场 <i style="background:${FOREIGN}"></i>亚洲其他国家机场 <span>圆点大小 = 年旅客吞吐量;滚轮缩放、拖拽平移;悬停显示代码,点击进详情</span></p>
    ${insetHTML()}
  </div>`;
}

/** 地图挂进文档后调用:打点,并异步取陆地轮廓插到圆点图层之下;容器尺寸变化时重算 */
export function mountWorldMap(svg, list, filt = {}) {
  svg._list = list;
  svg._filt = filt;
  redraw(svg);
  loadLand().then((land) => {
    if (!svg.isConnected) return;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'wm-land');
    const paths = land.polys.map((ring, i) => {
      const d = ringPath(ring) + (land.holes[i] || []).map(ringPath).join('');
      return `<path d="${d}" fill-rule="evenodd"/>`;
    }).join('');
    g.innerHTML = `<g fill="rgba(125, 160, 195, .17)" stroke="#3a6a94" stroke-width=".9" stroke-linejoin="round">${paths}</g>${chinaSVG()}`;
    svg.insertBefore(g, svg.querySelector('.wm-dots'));
  }).catch((err) => console.warn('[airports] 陆地轮廓加载失败:', err));
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => { if (!svg.isConnected) { ro.disconnect(); return; } scheduleRedraw(svg, 60); });
    ro.observe(svg);
  }
}

/** 筛选 / 搜索变化后重绘打点 */
export function updateWorldMap(svg, filt) {
  svg._filt = filt || {};
  redraw(svg);
}

/** 把视图对准一组机场(按经纬度外接框留边、锁定 16:9);没有坐标则回到亚洲视图 */
export function mapFit(svg, aplist) {
  const pts = (aplist || []).filter((a) => Array.isArray(a.coord)).map((a) => mapXY(a.coord[0], a.coord[1]));
  if (!pts.length) { mapSetVb(svg, MAP_VIEWS.asia); redraw(svg); return; }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  let w = Math.max(24, Math.max(...xs) - Math.min(...xs)) * 1.3, h = Math.max(13.5, Math.max(...ys) - Math.min(...ys)) * 1.3;
  if (w / h < MAP_W / MAP_H) w = h * MAP_W / MAP_H; else h = w * MAP_H / MAP_W;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  mapSetVb(svg, { x: cx - w / 2, y: cy - h / 2, w, h });
  redraw(svg);
}

/** 延迟重绘打点(合并滚轮 / 拖拽中的连续触发;地图已离开文档则不动) */
function scheduleRedraw(svg, delay = 0) {
  clearTimeout(svg._t);
  svg._t = setTimeout(() => { if (svg.isConnected) redraw(svg); }, delay);
}

function redraw(svg) {
  const g = svg.querySelector('.wm-dots');
  if (!g) return;
  g.innerHTML = dotsSVG(svg._list || [], svg);
  const vb = mapGetVb(svg);
  svg.style.setProperty('--wm-u', (1 / ((svg.clientWidth || vb.w) / vb.w)).toFixed(4));   // 标签描边按缩放反比取值
  svg.classList.add('wm-ready');
}

/** 0.1° 整数格的一圈坐标 → path 片段 */
function ringPath(ring) {
  let d = '';
  for (let i = 0; i < ring.length; i += 2) {
    d += (i ? 'L' : 'M') + (ring[i] / 10 + 180) * 2 + ' ' + (90 - ring[i + 1] / 10) * 2;
  }
  return d + 'Z';
}

/** 中国高亮:沿用原轮廓折线(台湾岛、海南岛单独一笔),叠在陆地之上 */
function chinaSVG() {
  const pts = (arr) => arr.map((p) => mapXY(p[0], p[1]).map((v) => v.toFixed(1)).join(',')).join(' ');
  return `<g fill="rgba(56,189,248,.16)" stroke="#5fb6ee" stroke-width="1.6" stroke-linejoin="round">
    <polygon points="${pts(CHINA_MAIN)}"/><polygon points="${pts(TAIWAN)}" stroke-width="1.4"/><polygon points="${pts(HAINAN)}" stroke-width="1.4"/>
  </g>`;
}

/** 南海诸岛示意框(独立小图,固定在地图右下角,不随缩放平移) */
function insetHTML() {
  const lines = U_LINE.reduce((out, p, i) => {
    if (i % 2) return out;
    const a = insetXY(p[0], p[1]), b = insetXY(U_LINE[i + 1][0], U_LINE[i + 1][1]);
    return out + `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke-dasharray="8 6"/>`;
  }, '');
  const dots = SEA_POINTS.map((p) => { const [x, y] = insetXY(p[0], p[1]); return `<circle cx="${x}" cy="${y}" r="2.6" fill="${CN}" opacity=".9"/>`; }).join('');
  return `<svg class="ap-map-inset" viewBox="384 384 168 176" role="img" aria-label="南海诸岛示意">
    <rect x="392" y="392" width="152" height="164" rx="8" fill="rgba(15,30,53,.82)" stroke="#3a6a94" stroke-width="1.2"/>
    <g stroke="#5f8db8" stroke-width="2" opacity=".85">${lines}</g>${dots}
    <text x="468" y="412" text-anchor="middle" font-size="12.5" fill="#9fc4e8">南海诸岛</text>
    <text x="468" y="548" text-anchor="middle" font-size="10" fill="#6b7f99">(示意)</text>
  </svg>`;
}

/** 当前视图内机场的打点(用户坐标 + 按缩放折算的尺寸),标签在屏幕像素上避让:规模大的先占位,放不下则隐藏、悬停显示 */
function dotsSVG(list, svg) {
  const vb = mapGetVb(svg);
  const k = (svg.clientWidth || vb.w) / vb.w;            // 屏幕像素 / 用户单位
  const vw = vb.w * k, vh = vb.h * k;                     // 视图的像素尺寸
  const filt = svg._filt || {};
  const q = String(filt.query || '').trim().toLowerCase();
  const dim = (a) => (filt.scope && !airportMatches(a, { scope: filt.scope })) || (q && !airportMatches(a, { query: q }));
  const weight = (a) => (dim(a) ? -1 : 1) * ((a.pax || 0) + (a.terminals?.length || 0) * 60 + (a.runways?.length || 0) * 10);
  const vis = [];
  const pos = new Map();
  for (const a of list) {
    if (!Array.isArray(a.coord)) continue;
    const [x, y] = mapXY(a.coord[0], a.coord[1]);
    const sx = (x - vb.x) * k, sy = (y - vb.y) * k;
    if (sx < -40 || sy < -40 || sx > vw + 40 || sy > vh + 40) continue;
    vis.push(a);
    pos.set(a, { x, y, sx, sy });
  }
  const boxes = [];
  const hit = (b) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
  for (const a of [...vis].sort((p, r) => weight(r) - weight(p))) {
    const p = pos.get(a);
    const code = a.iata || a.icao || '';
    const w = code.length * CHAR_W + 4, h = 12, gap = radPx(a) + 3;
    /* 四向候选:右 / 左 / 上 / 下,第一个不出视图、不碰撞的获胜;全碰撞则本点不显示常驻标签 */
    const cands = [
      { lx: p.sx + gap + 2, ly: p.sy + 4, anchor: 'start', bx: p.sx + gap, by: p.sy - h + 4 },
      { lx: p.sx - gap - 2, ly: p.sy + 4, anchor: 'end', bx: p.sx - gap - w, by: p.sy - h + 4 },
      { lx: p.sx, ly: p.sy - gap - 3, anchor: 'middle', bx: p.sx - w / 2, by: p.sy - gap - 3 - h },
      { lx: p.sx, ly: p.sy + gap + 10, anchor: 'middle', bx: p.sx - w / 2, by: p.sy + gap + 1 },
    ];
    const free = cands.find((c) => c.bx >= 0 && c.by >= 0 && c.bx + w <= vw && c.by + h <= vh && !hit({ x: c.bx, y: c.by, w, h }));
    if (free) boxes.push({ x: free.bx, y: free.by, w, h });
    Object.assign(p, free || cands[0], { code, show: !!free });
  }
  const fs = f2(FONT / k);
  return vis.map((a) => {
    const p = pos.get(a);
    const key = encodeURIComponent(a.iata || a.icao || a.cn);
    const color = isCN(a) ? CN : FOREIGN;
    return `<g class="ap-dot${dim(a) ? ' dim' : ''}" tabindex="${dim(a) ? -1 : 0}" data-iata="${key}" role="link" aria-label="${a.cn}">
      <title>${a.cn} · ${p.code}(点击查看详情)</title>
      <circle cx="${f2(p.x)}" cy="${f2(p.y)}" r="${f2((radPx(a) + 3.5) / k)}" fill="${color}" opacity=".16"/>
      <circle class="ap-dot-core" cx="${f2(p.x)}" cy="${f2(p.y)}" r="${f2(radPx(a) / k)}" fill="${color}" stroke="#0b1526" stroke-width="${f2(1.3 / k)}"/>
      <text class="ap-lbl ${p.show ? '' : 'off'}" x="${f2(vb.x + p.lx / k)}" y="${f2(vb.y + p.ly / k)}" text-anchor="${p.anchor}" font-size="${fs}" fill="#cfe3f5" font-family="var(--mono)">${p.code}</text>
    </g>`;
  }).join('');
}

/* ---------- 交互(事件委托挂 document;地图重渲染后依然生效) ---------- */

function mapSize(svg) { return [+svg.dataset.w || MAP_W, +svg.dataset.h || MAP_H]; }

function mapGetVb(svg) {
  const b = svg.viewBox.baseVal;
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

function mapSetVb(svg, vb) {
  const [W, H] = mapSize(svg);
  const w = Math.min(W, Math.max(W / ZOOM_MAX, vb.w));
  const h = w * (H / W); // 等比,锁定宽高比
  const x = Math.min(W - w, Math.max(0, vb.x));
  const y = Math.min(H - h, Math.max(0, vb.y));
  svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
}

/** 客户端坐标 → SVG 用户坐标(按当前 viewBox) */
function mapToSvg(svg, clientX, clientY) {
  const r = svg.getBoundingClientRect();
  const vb = mapGetVb(svg);
  return [vb.x + ((clientX - r.left) / r.width) * vb.w, vb.y + ((clientY - r.top) / r.height) * vb.h];
}

/** 缩放 factor 倍,锚点 (sx, sy) 指向的地图点缩放前后不动 */
function mapZoomAt(svg, factor, sx, sy) {
  const vb = mapGetVb(svg);
  const w = vb.w * factor, h = vb.h * factor;
  mapSetVb(svg, { x: sx - ((sx - vb.x) * w) / vb.w, y: sy - ((sy - vb.y) * h) / vb.h, w, h });
}

document.addEventListener('click', (e) => {
  const dot = e.target.closest && e.target.closest('.ap-dot');
  if (dot && dot.dataset.iata) location.hash = `#/airports/${dot.dataset.iata}`;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const dot = e.target.closest && e.target.closest('.ap-dot');
  if (dot && dot.dataset.iata) location.hash = `#/airports/${dot.dataset.iata}`;
});

/* 滚轮缩放(必须非 passive 才能 preventDefault;以光标为锚) */
document.addEventListener('wheel', (e) => {
  const svg = e.target.closest && e.target.closest('.ap-world');
  if (!svg) return;
  e.preventDefault();
  const [sx, sy] = mapToSvg(svg, e.clientX, e.clientY);
  mapZoomAt(svg, e.deltaY > 0 ? 1.18 : 1 / 1.18, sx, sy);
  scheduleRedraw(svg);
}, { passive: false });

/* 拖拽平移:按下记录起点,移动改 viewBox;拖拽中每 120ms 重排一次标签,松手后立刻重排;移动过的拖拽吞掉落点 click 防误跳详情 */
let mapDrag = null;   // { svg, startX, startY, vb, moved }
document.addEventListener('pointerdown', (e) => {
  const svg = e.target.closest && e.target.closest('.ap-world');
  if (!svg || !e.isPrimary) return;
  mapDrag = { svg, startX: e.clientX, startY: e.clientY, vb: mapGetVb(svg), moved: false };
});
document.addEventListener('pointermove', (e) => {
  if (!mapDrag) return;
  const r = mapDrag.svg.getBoundingClientRect();
  const dx = ((e.clientX - mapDrag.startX) / r.width) * mapDrag.vb.w;
  const dy = ((e.clientY - mapDrag.startY) / r.height) * mapDrag.vb.h;
  if (Math.abs(e.clientX - mapDrag.startX) + Math.abs(e.clientY - mapDrag.startY) > 4) mapDrag.moved = true;
  if (mapDrag.moved) {
    mapSetVb(mapDrag.svg, { x: mapDrag.vb.x - dx, y: mapDrag.vb.y - dy, w: mapDrag.vb.w, h: mapDrag.vb.h });
    scheduleRedraw(mapDrag.svg, 120);
  }
});
let suppressNextDotClick = false;
document.addEventListener('pointerup', () => {
  if (!mapDrag) return;
  mapSetVb(mapDrag.svg, mapGetVb(mapDrag.svg));
  suppressNextDotClick = mapDrag.moved;
  scheduleRedraw(mapDrag.svg);
  mapDrag = null;
});
document.addEventListener('click', (e) => {
  if (!suppressNextDotClick) return;
  if (e.target.closest && e.target.closest('.ap-world')) { e.stopPropagation(); e.preventDefault(); }
  suppressNextDotClick = false;
}, true); // 捕获阶段先于详情跳转委托执行

/* 缩放与视图按钮(缩放以当前视图中心为锚) */
document.addEventListener('click', (e) => {
  const btn = e.target.closest && e.target.closest('.ap-map-ctrl [data-zoom], .ap-map-ctrl [data-view]');
  if (!btn) return;
  const svg = btn.closest('.ap-map-wrap').querySelector('.ap-world');
  if (!svg) return;
  const vb = mapGetVb(svg);
  if (btn.dataset.view) mapSetVb(svg, MAP_VIEWS[btn.dataset.view]);
  else mapZoomAt(svg, btn.dataset.zoom === 'in' ? 1 / 1.6 : 1.6, vb.x + vb.w / 2, vb.y + vb.h / 2);
  scheduleRedraw(svg);
});
