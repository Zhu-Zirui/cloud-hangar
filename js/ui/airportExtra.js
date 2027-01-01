/**
 * ui/airportExtra.js — 机场图鉴的 P17 增补:吞吐量排名表、以此为枢纽的航司、航程可达
 * 数据:机场自身的 pax / cargo / rank(data/airports.json、data/airports-asia.json)、
 * 航司枢纽(data/airlines.json 的 hubs)、机型航程(data/aircraft-catalog.json,经 engineMap.loadCatalog)。不依赖 three。
 */
import { loadCatalog } from './engineMap.js';
import { apKey, gcKm } from './geo.js';

/** 千分位数字(中国习惯);机场详情页的数据表也用 */
export const fmt = (v) => Number(v).toLocaleString('zh-CN');

/** 「2025 年旅客 7074.3 万人次」/ 财年度原文「April 2025 – March 2026 旅客 …」;没有数据返回空串。pax / cargo 单位是万人次 / 万吨 */
export function paxText(a, unit = '人次') {
  if (!a.pax) return '';
  const when = a.paxYearLabel ? `${a.paxYearLabel} ` : a.paxYear ? `${a.paxYear} 年` : '';
  return `${when}旅客 ${a.pax >= 10000 ? `${(a.pax / 10000).toFixed(2)} 亿` : `${fmt(a.pax)} 万`}${unit}`;
}

/* ---------- 吞吐量排名 ---------- */

export function rankTableHTML(list) {
  const rows = list.filter((a) => a.pax).sort((x, y) => y.pax - x.pax);
  if (!rows.length) return '<div class="placeholder-page glass-card"><h2>暂无吞吐量数据</h2><p>换个筛选条件试试。</p></div>';
  return `
  <div class="glass-card ap-rank-card">
    <h3 class="section-title">旅客吞吐量排名<span class="sub">PASSENGER THROUGHPUT · <span>${rows.length} 座机场</span></span></h3>
    <div class="ap-rank-scroll"><table class="ap-table ap-rank"><thead><tr>
      <th>名次</th><th>机场</th><th>IATA</th><th>国家 / 地区</th><th>年旅客(万人次)</th><th>年货邮(万吨)</th><th>统计年份</th>
    </tr></thead><tbody>${rows.map((a, i) => `<tr>
      <td class="mono">${i + 1}</td>
      <td><a href="#/airports/${apKey(a)}">${a.cn}</a></td>
      <td class="mono">${a.iata || '—'}</td>
      <td>${a.subregion ? `<span>${a.country}</span>` : `<span>中国</span> · <span>${a.province || ''}</span>`}</td>
      <td class="mono">${fmt(a.pax)}</td>
      <td class="mono">${a.cargo != null ? fmt(a.cargo) : '—'}</td>
      <td class="mono">${a.paxYearLabel || a.paxYear || '—'}</td>
    </tr>`).join('')}</tbody></table></div>
    <p class="v-tip">中国机场为中国民用航空局 2025 年公报数据(名次与公报一致);亚洲其他国家机场为维基百科所载最近年度数据,统计年份不尽相同,排名只作横向参考。</p>
  </div>`;
}

/* ---------- 以此为枢纽的航司 ---------- */

let alPromise = null;
function loadAirlines() {
  if (!alPromise) {
    alPromise = Promise.all([
      fetch(new URL('../../data/airlines.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch(new URL('../../data/liveries.json', import.meta.url)).then((r) => r.ok ? r.json() : { airlines: {} }).catch(() => ({ airlines: {} })),
    ]).then(([al, liv]) => (al.airlines || []).map((a) => ({ ...a, cn: (liv.airlines[a.id] || {}).cn || a.id.toUpperCase() })))
      .catch((err) => { alPromise = null; throw err; });
  }
  return alPromise;
}

/** 把「以此为枢纽 / 基地的航司」填进 box:航司图鉴里枢纽含本机场 IATA 的航司,叠加机场数据自带的基地航司 */
export function fillHubAirlines(box, ap) {
  loadAirlines().then((airlines) => {
    if (!box.isConnected) return;
    const own = new Set([ap.iata, ap.icao].filter(Boolean));
    const ids = [...(ap.hubs || []).map((h) => h.id)];
    for (const a of airlines) {
      if ((a.hubs || []).some(([c]) => own.has(c)) && !ids.includes(a.id)) ids.push(a.id);
    }
    const byId = new Map(airlines.map((a) => [a.id, a]));
    const items = ids.map((id) => byId.get(id) || { id, cn: ((ap.hubs || []).find((h) => h.id === id) || {}).cn || id.toUpperCase() });
    box.innerHTML = items.length
      ? items.map((a) => `<a class="pc-pill" href="#/airlines/${a.id}" title="查看航司详情">${a.cn}${a.flagCarrier ? ' <b class="al-cs-zh">载旗</b>' : ''}</a>`).join('')
      : '<span class="v-tip">航司图鉴里暂无以此机场为枢纽 / 主基地的航司。</span>';
  }).catch((err) => console.warn('[airports] 航司数据加载失败:', err));
}

/* ---------- 航程可达 ---------- */

export function reachPanelHTML() {
  return `
      <section class="glass-card ap-panel" id="ap-reach">
        <h3 class="section-title">航程可达<span class="sub">RANGE CHECK</span></h3>
        <label class="ap-reach-row">机型
          <select class="ap-reach-ac" aria-label="选择机型(按航程)"></select>
        </label>
        <p class="ap-reach-sum v-tip"></p>
        <div class="ap-reach-list"></div>
        <p class="v-tip">按两机场间的大圆距离计算,未扣航路与备降余量;范围为本图鉴收录的中国机场与亚洲其他国家机场。<a href="#/range">打开航程圈</a></p>
      </section>`;
}

/** 面板挂进文档后调用:机型下拉 + 从本机场出发、所选机型航程内能直飞的机场 */
export function bindReach(panel, ap, list) {
  const sel = panel.querySelector('.ap-reach-ac');
  const sum = panel.querySelector('.ap-reach-sum');
  const out = panel.querySelector('.ap-reach-list');
  if (!Array.isArray(ap.coord)) { panel.remove(); return; }
  const dist = list.filter((b) => b !== ap && Array.isArray(b.coord))
    .map((b) => ({ a: b, km: Math.round(gcKm(ap.coord, b.coord)) })).sort((x, y) => x.km - y.km);
  loadCatalog().then((catalog) => {
    if (!sel.isConnected) return;
    const planes = (catalog || []).filter((c) => c.range > 0).sort((x, y) => y.range - x.range);
    sel.innerHTML = planes.map((c) => `<option value="${c.id}">${c.cn} · ${fmt(c.range)} km</option>`).join('');
    sel.value = (planes.find((c) => c.id === 'a320') || planes[0] || {}).id;
    const draw = () => {
      const plane = planes.find((c) => c.id === sel.value);
      if (!plane) return;
      const ok = dist.filter((d) => d.km <= plane.range);
      const cn = ok.filter((d) => !d.a.subregion).length;
      sum.textContent = `${plane.cn} 航程 ${fmt(plane.range)} km:从${ap.cn}起飞可直飞本图鉴收录的 ${ok.length} 座机场(中国 ${cn} 座,亚洲其他国家 ${ok.length - cn} 座)。`;
      out.innerHTML = dist.filter((d) => d.km <= plane.range * 1.25).slice(0, 24).map((d) => {
        const reach = d.km <= plane.range;
        return `<a class="pc-pill${reach ? '' : ' far'}" href="#/airports/${apKey(d.a)}" title="${d.a.cn}${reach ? '' : '(超出航程)'}">${d.a.iata || d.a.icao} ${fmt(d.km)} km${reach ? '' : '(超出)'}</a>`;      }).join('');
    };
    sel.addEventListener('change', draw);
    draw();
  }).catch((err) => console.warn('[airports] 机型航程加载失败:', err));
}
