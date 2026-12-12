/**
 * ui/chinaMap.js — 中国轮廓示意地图(P16 公共底图:飞行足迹 / 航程圈)
 * 轮廓、投影与南海诸岛 inset 沿用 ui/airports.js(P5 地图模式)的同一套常量,
 * 保证与机场图鉴的点位完全重合。缩放/平移/复位沿用 airports.js 挂在 document 上的
 * .ap-map 事件委托——本模块 import 该文件,委托即在页面内生效,无需重复实现。
 * 地图须"完整含台湾岛及南海诸岛示意点"并注明"示意图"(总纲 §5)。
 */
import { toXY, CHINA_MAIN, TAIWAN, HAINAN, U_LINE, SEA_POINTS, insetXY } from './airports.js';

export const MAP_VIEW = { w: 560, h: 570 };

const poly = (pts) => pts.map((p) => toXY(p[0], p[1]).join(',')).join(' ');

/**
 * 生成地图外壳(含缩放控件);inner 为叠加在轮廓之上的 SVG 片段(机场点、航程圈等)。
 * 每页只放一张地图(径向渐变 id 页内唯一)。
 */
export function mapShell({ inner = '', label = '中国机场分布示意图(可滚轮缩放、拖拽平移)', wrapCls = '' } = {}) {
  const dash = U_LINE.reduce((out, p, i) => {
    if (i % 2) return out;
    const a = insetXY(p[0], p[1]);
    const b = insetXY(U_LINE[i + 1][0], U_LINE[i + 1][1]);
    return out + `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke-dasharray="8 6"/>`;
  }, '');
  const tw = toXY(121.0, 24.0);
  const hn = toXY(109.9, 19.1);
  return `
  <div class="ap-map-wrap ${wrapCls}">
    <div class="ap-map-ctrl" role="group" aria-label="地图缩放">
      <button type="button" data-zoom="in" title="放大(也可用滚轮)">＋</button>
      <button type="button" data-zoom="out" title="缩小">－</button>
      <button type="button" data-zoom="reset" title="复位视图">复位</button>
    </div>
    <svg class="ap-map" viewBox="0 0 ${MAP_VIEW.w} ${MAP_VIEW.h}" role="img" aria-label="${label}">
      <defs>
        <radialGradient id="cmLand" cx=".5" cy=".4" r=".8">
          <stop offset="0" stop-color="rgba(56,189,248,.10)"/><stop offset="1" stop-color="rgba(56,189,248,.03)"/>
        </radialGradient>
      </defs>
      <polygon points="${poly(CHINA_MAIN)}" fill="url(#cmLand)" stroke="#3a6a94" stroke-width="1.6" stroke-linejoin="round"/>
      <polygon points="${poly(HAINAN)}" fill="url(#cmLand)" stroke="#3a6a94" stroke-width="1.4"/>
      <polygon points="${poly(TAIWAN)}" fill="url(#cmLand)" stroke="#3a6a94" stroke-width="1.4"/>
      <text x="${tw[0] + 12}" y="${tw[1] + 4}" font-size="12" fill="#7fd4ff">台湾岛</text>
      <text x="${hn[0] - 22}" y="${hn[1] + 18}" font-size="12" fill="#7fd4ff">海南岛</text>
      <g>
        <rect x="392" y="392" width="152" height="164" rx="8" fill="rgba(15,30,53,.55)" stroke="#3a6a94" stroke-width="1.2"/>
        <g stroke="#5f8db8" stroke-width="2" opacity=".85">${dash}</g>
        ${SEA_POINTS.map((p) => { const [x, y] = insetXY(p[0], p[1]); return `<circle cx="${x}" cy="${y}" r="2.6" fill="#38bdf8" opacity=".9"/>`; }).join('')}
        <text x="468" y="412" text-anchor="middle" font-size="12.5" fill="#9fc4e8">南海诸岛</text>
        <text x="468" y="548" text-anchor="middle" font-size="10" fill="#6b7f99">(示意)</text>
      </g>
      ${inner}
      <text x="20" y="566" font-size="11" fill="#6b7f99">示意图,仅作分布参考(海岸线与境界线为简化折线,不含全部岛屿)</text>
    </svg>
  </div>`;
}

/** 经纬度折线 → SVG points 串 */
export function linePoints(pts) {
  return pts.map((p) => toXY(p[0], p[1]).join(',')).join(' ');
}
