/**
 * ui/airports.js — 机场图鉴(P5;P17 扩到亚洲其他国家机场、吞吐量排名、世界地图、航程可达)
 * 三个视图:列表(卡片栅格 + 搜索 + 地区筛选)/ 排名(年旅客吞吐量)/ 地图(ui/worldMap.js 世界陆地轮廓打点);
 * 详情 #/airports/<iata>:数据表 + 程序化跑道布局 SVG + 枢纽航司 + 航程可达 + 冷知识
 * 数据:中国 287 座在 data/airports.json(含民航局公报吞吐量与名次),亚洲其他国家在 data/airports-asia.json
 * (飞行足迹 / 成就等只认国内机场的模块仍只读前者)。浏览打卡:cav3d.seenAirports(localStorage,经 core/store.js)
 */
import { storeGet, storeSet, storeUpdate } from '../core/store.js';
import { favChipHTML, bindFavChips } from '../core/favs.js';
import { mapHTML, mountWorldMap, updateWorldMap, mapFit, airportMatches } from './worldMap.js';
import { paxText, rankTableHTML, fillHubAirlines, reachPanelHTML, bindReach, fmt } from './airportExtra.js';

const seenAirports = () => storeGet('seenAirports', []) || [];
function markSeen(iata) {
  storeUpdate('seenAirports', (arr) => (Array.isArray(arr) && arr.includes(iata) ? arr : [...(arr || []), iata]), []);
}
/** 记住最近浏览的机场详情路由键,返回列表时自动定位到该卡片 */
function rememberLast(id) { if (id) storeSet('lastAirport', id); }

/* ---------- 数据加载(模块级缓存) ---------- */
let apPromise = null;
let livPromise = null;
/* 国内 287 座 + 亚洲其他国家;后者取不到时退化为只有国内(不拖垮页面) */
function loadAirports() {
  if (!apPromise) {
    apPromise = fetch('data/airports.json')
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(async (cn) => {
        const asia = await fetch('data/airports-asia.json')
          .then((r) => (r.ok ? r.json() : { airports: [] }))
          .catch((err) => { console.warn('[airports] 亚洲机场数据加载失败:', err); return { airports: [] }; });
        return { ...cn, airports: [...(cn.airports || []), ...(asia.airports || [])] };
      });
  }
  return apPromise;
}
function loadLiveries() {
  if (!livPromise) livPromise = fetch('data/liveries.json').then((r) => r.ok ? r.json() : { airlines: {} }).catch(() => ({ airlines: {} }));
  return livPromise;
}

/** 航司色:liveries 里取 P2 同款色;取不到按 id 哈希出通用色 */
function airlineColor(liv, id) {
  const a = liv && liv.airlines && liv.airlines[id];
  if (a && a.color) return a.color;
  let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h}, 45%, 42%)`;
}
function airlineLogo(liv, id) {
  const a = liv && liv.airlines && liv.airlines[id];
  return a && a.logo ? a.logo : null;
}

/* ---------- 入口 ---------- */

/* 分省视图的省级区域固定顺序(直辖市/省/自治区按习惯排序,港澳台殿后) */
export const PROV_ORDER = [
  '北京', '天津', '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江',
  '上海', '江苏', '浙江', '安徽', '福建', '江西', '山东', '河南',
  '湖北', '湖南', '广东', '广西', '海南', '重庆', '四川', '贵州',
  '云南', '西藏', '陕西', '甘肃', '青海', '宁夏', '新疆',
  '香港', '澳门', '台湾',
];

export function render(container, { segments = [] } = {}) {
  container.innerHTML = `<div class="container"><div class="placeholder-page glass-card hud-frame"><div class="ph-icon">✈</div><h2>机场图鉴</h2><p>跑道数据加载中…</p></div></div>`;
  Promise.all([loadAirports(), loadLiveries()])
    .then(([data, liv]) => {
      const list = data.airports || [];
      const sub = segments[1] ? decodeURIComponent(segments[1]).toUpperCase() : null;
      if (sub) renderDetail(container, list, liv, sub);
      else renderIndex(container, list, liv);
    })
    .catch((err) => {
      console.error('[airports] 数据加载失败:', err);
      container.innerHTML = `<div class="container"><div class="placeholder-page glass-card"><h2>机场数据加载失败</h2><p>${String(err && err.message || err)}</p><p><a class="pc-pill" href="#/airports">重试</a></p></div></div>`;
    });
  return null;
}

/* ============================================================
   视图一:列表 / 排名 + 地图(模式切换,状态仅存内存)
   ============================================================ */
let mode = 'list';   // 'list' | 'rank' | 'map'
let query = '';
let scope = '';      // '' = 全部;'中国' 或某个亚洲分区

/* 地区筛选:中国(含港澳台)按省份分组,亚洲其他国家按分区 → 国家 */
const SCOPES = [['', '全部'], ['中国', '中国'], ['东亚', '东亚'], ['东南亚', '东南亚'], ['北亚', '北亚'], ['中亚', '中亚'], ['西亚', '西亚'], ['南亚', '南亚']];
const SUBS = SCOPES.slice(2).map(([k]) => k);

function renderIndex(container, list, liv) {
  const cnCount = list.filter((a) => !a.subregion).length;
  const count = (k) => list.filter((a) => (k === '中国' ? !a.subregion : a.subregion === k)).length;
  const scopeChips = `<div class="en-filters ap-scopes" role="group" aria-label="按国家 / 地区筛选">
    ${SCOPES.map(([k, label]) => `<button type="button" class="v-chip btn-like${scope === k ? ' on' : ''}" data-scope="${k}" title="${k ? `${count(k)} 座机场` : '全部机场'}">${label}</button>`).join('')}
  </div>`;

  container.innerHTML = `
  <div class="container">
    <header class="ap-head">
      <div>
        <h1 class="section-title">机场图鉴<span class="sub">AIRPORT DIRECTORY · <span>${list.length} 座机场</span> · <span>中国</span> <span>${cnCount} 座机场</span> · <span>亚洲其他国家</span> <span>${list.length - cnCount} 座机场</span></span></h1>
        <p class="ap-sub">中国主要民用机场(4C 级及以上为主,含港澳台)与亚洲其他国家的较大机场:跑道、航站楼、年旅客吞吐量与冷知识档案。</p>
      </div>
      <div class="ap-mode" role="tablist">
        <button class="v-chip btn-like ${mode === 'list' ? 'on' : ''}" data-m="list">列表模式</button>
        <button class="v-chip btn-like ${mode === 'rank' ? 'on' : ''}" data-m="rank">吞吐量排名</button>
        <button class="v-chip btn-like ${mode === 'map' ? 'on' : ''}" data-m="map">地图模式</button>
        <a class="v-chip btn-like" href="#/footprint" title="在地图上打卡去过的机场">飞行足迹</a>
        <a class="v-chip btn-like" href="#/range" title="某机型从某机场出发能飞多远">航程圈</a>
      </div>
    </header>
  <div class="ap-toolbar">
    <div class="ap-search glass-card">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input type="search" placeholder="${mode === 'map' ? '在地图上高亮:代码 / 机场名 / 城市 / 国家,如 PEK、日本…' : '按 IATA 代码 / 机场名 / 城市 / 国家搜索,如 PEK、高崎、西藏、日本…'}" aria-label="搜索机场">
    </div>
    ${scopeChips}
  </div>
    ${mode === 'map' ? mapHTML() : '<div id="ap-list"></div>'}  </div>`;

  container.querySelectorAll('.ap-mode button').forEach((b) => {
    b.addEventListener('click', () => { mode = b.dataset.m; renderIndex(container, list, liv); });
  });

  /* 工具栏:搜索 + 地区筛选。列表 / 排名模式下过滤卡片;地图模式下让匹配之外的机场变暗 */
  const svg = container.querySelector('.ap-world');
  const box = container.querySelector('#ap-list');
  const redraw = () => {
    if (mode === 'map') { updateWorldMap(svg, { scope, query }); return; }
    box.innerHTML = mode === 'rank' ? rankTableHTML(filterAirports(list)) : provGroupsHTML(filterAirports(list));
  };
  const input = container.querySelector('.ap-search input');
  input.value = query;
  input.addEventListener('input', () => { query = input.value.trim(); redraw(); bindCards(container); });
  container.querySelector('.ap-scopes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-scope]');
    if (!b) return;
    scope = b.dataset.scope;
    container.querySelectorAll('[data-scope]').forEach((x) => x.classList.toggle('on', x === b));
    redraw();
    if (mode === 'map') mapFit(svg, scope ? filterAirports(list) : []);   // 地图模式:顺带把视图对准所选地区(取消筛选回到亚洲视图)
  });
  if (mode === 'map') { mountWorldMap(svg, list, { scope, query }); return; }
  redraw();
  bindCards(container);

  // 从详情页返回时,自动滚到上次浏览的机场卡片并高亮(列表模式且未在搜索 / 筛选态)
  const lastId = storeGet('lastAirport', null);
  if (mode === 'list' && lastId && !query && !scope) {
    const focusCard = (card) => {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('ap-focus');
      setTimeout(() => card.classList.remove('ap-focus'), 2000);
    };
    setTimeout(() => {
      const card = document.getElementById(`ap-${lastId}`);
      if (card) focusCard(card);
    }, 60);
    // 兜底:浏览器对 hash 导航的滚动恢复可能打断平滑滚动,稍后再校验一次
    setTimeout(() => {
      const card = document.getElementById(`ap-${lastId}`);
      if (!card) return;
      const rect = card.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > innerHeight) card.scrollIntoView({ block: 'center' });
    }, 450);
  }
}

function filterAirports(list) {
  const arr = list.filter((a) => airportMatches(a, { scope, query }));
  /* 国内按拼音;亚洲其他国家按年旅客吞吐量从高到低;国内在前 */
  const byPinyin = (x, y) => String(x.pinyin || x.cn).localeCompare(String(y.pinyin || y.cn), 'zh') || x.cn.localeCompare(y.cn, 'zh');
  return arr.sort((x, y) => {
    const fx = !!x.subregion, fy = !!y.subregion;
    if (fx !== fy) return fx ? 1 : -1;
    return fx ? (y.pax || 0) - (x.pax || 0) || x.cn.localeCompare(y.cn, 'zh') : byPinyin(x, y);
  });
}

/** 分组渲染:中国按省份,亚洲其他国家按分区 → 国家(国家按旅客量排序);空组隐藏。无 province 的国内机场兜底归入"其他" */
function provGroupsHTML(list) {
  if (!list.length) return `<div class="placeholder-page glass-card"><h2>未找到匹配机场</h2><p>换个关键词,或切换国家 / 地区。</p></div>`;
  /* sub 为 HTML:国内「N 座机场」,亚洲其他国家「分区 · N 座机场」(拆成独立文本节点便于整段翻译) */
  const sec = (title, sub, arr) => `
  <section class="ap-prov">
    <h2 class="ap-prov-title">${title}<span class="sub">${sub}</span></h2>
    <div class="ap-grid">${arr.map((a) => apCardHTML(a)).join('')}</div>
  </section>`;
  const out = [];
  const byProv = new Map();
  for (const a of list) {
    if (a.subregion) continue;
    const key = a.province || '其他';
    if (!byProv.has(key)) byProv.set(key, []);
    byProv.get(key).push(a);
  }
  out.push([...byProv.keys()].sort((p1, p2) => {
    const i1 = PROV_ORDER.indexOf(p1), i2 = PROV_ORDER.indexOf(p2);
    return (i1 < 0 ? 999 : i1) - (i2 < 0 ? 999 : i2);
  }).map((prov) => sec(prov, `${byProv.get(prov).length} 座机场`, byProv.get(prov))).join(''));
  const total = (arr) => arr.reduce((s, a) => s + (a.pax || 0), 0);
  for (const sub of SUBS) {
    const byCountry = new Map();
    for (const a of list) {
      if (a.subregion !== sub) continue;
      if (!byCountry.has(a.country)) byCountry.set(a.country, []);
      byCountry.get(a.country).push(a);
    }
    out.push([...byCountry.keys()].sort((c1, c2) => total(byCountry.get(c2)) - total(byCountry.get(c1)))
      .map((c) => sec(c, `<span>${sub}</span> · <span>${byCountry.get(c).length} 座机场</span>`, byCountry.get(c))).join(''));
  }
  return out.join('');
}

/** 详情路由键:优先 IATA;未获配三字码的机场(通航/在建)回退 ICAO 或中文名 */
export function apId(a) { return a.iata || a.icao || encodeURIComponent(a.cn); }

/** 「约 / 待核实」:国内数据的 approx 是布尔值(整体近似),国外的是字段名数组 */
function approxHas(ap, key) { return Array.isArray(ap.approx) ? ap.approx.includes(key) : !!ap.approx; }
/** 吞吐量的统计时间:「2025 年」或财年度原文「April 2025 – March 2026」;查不到返回空串 */
function whenOf(ap) { return ap.paxYearLabel || (ap.paxYear ? `${ap.paxYear} 年` : ''); }

function apCardHTML(a) {
  const isSeen = seenAirports().includes(apId(a));
  const pax = paxText(a);
  return `
    <a class="ap-card glass-card hud-frame ${isSeen ? 'seen' : ''}" id="ap-${apId(a)}" href="#/airports/${apId(a)}">
      <div class="ap-card-top">
        <span class="ap-iata">${a.iata || a.icao || '—'}</span>
        <span class="ap-rw-badge">${(a.runways || []).length} 跑道</span>
      </div>
      <h3>${a.cn}</h3>
      <p class="ap-city">${a.subregion ? `<span>${a.city}</span> · <span>${a.country}</span>` : `${a.city} · ${a.icao}`}</p>
      ${pax ? `<p class="ap-pax">${pax}${a.rank ? `<span> · 全国第 ${a.rank}</span>` : ''}</p>` : ''}
      <div class="ap-card-foot">
        <span>${a.opened ? `${a.opened} 通航` : '—'}</span>
        <span class="ap-seen">${isSeen ? '● 已浏览' : '○ 未浏览'}</span>
      </div>
    </a>`;
}

function bindCards(container) { /* 卡片为 <a> 纯跳转,无需额外绑定,占位便于扩展 */ }

/* ============================================================
   视图二:详情页
   ============================================================ */
function renderDetail(container, list, liv, iata) {
  const ap = list.find((x) => apId(x) === iata || x.cn === iata);
  markSeen(iata);
  rememberLast(iata);
  if (!ap) {
    container.innerHTML = `<div class="container"><div class="placeholder-page glass-card"><h2>未收录机场 ${iata}</h2><p>当前图鉴共收录 ${list.length} 座机场。</p><p><a class="pc-pill" href="#/airports">返回列表</a></p></div></div>`;
    return;
  }
  const seenNow = seenAirports().includes(apId(ap));
  container.innerHTML = `
  <div class="container">
    <a class="ap-back" href="#/airports">← 返回机场图鉴</a>
    <header class="ap-hero glass-card hud-frame">
      <div class="ap-hero-iata">${ap.iata || ap.icao || '✈'}</div>
      <div class="ap-hero-main">
        <h2>${ap.cn}</h2>
        <p class="ap-hero-en">${ap.en || ''} · ${ap.icao} · ${ap.city}</p>
        <div class="hero-chips">
          <span class="chip">${ap.subregion ? `<span>${ap.country}</span> · <span>${ap.city}</span>` : ap.province ? `<span>${ap.province}</span> · <span>${ap.city}</span>` : `<span>${ap.city}</span>`}</span>
          <span class="chip">${ap.opened ? `${ap.opened} 年通航` : '通航年份待核实'}</span>
          <span class="chip">海拔 ${ap.elevationM != null ? `${ap.elevationM} m` : '待核实'}${approxHas(ap, 'elevationM') ? ' <span>(约)</span>' : ''}</span>
          <span class="chip">${(ap.runways || []).length} 条跑道</span>
          ${ap.timezone ? `<span class="chip">${ap.timezone}</span>` : ''}
          ${paxText(ap) ? `<span class="chip">${paxText(ap)}${ap.rank ? `<span> · 全国第 ${ap.rank}</span>` : ''}</span>` : ''}
          ${seenNow ? '<span class="chip seen-chip">● 已浏览打卡</span>' : ''}
          ${favChipHTML('airport', apId(ap), ap.cn)}
        </div>
      </div>
    </header>

    <section class="glass-card ap-diagram-card">
      <h3 class="section-title">跑道布局示意图<span class="sub">TAXIWAY / RUNWAY LAYOUT</span></h3>
      ${buildRunwayDiagram(ap)}
    </section>

    <div class="ap-detail-grid">
      <section class="glass-card ap-panel">
        <h3 class="section-title">基础数据<span class="sub">FACT SHEET</span></h3>
        <table class="ap-table"><tbody>
          <tr><th>四字码 ICAO</th><td>${ap.icao}</td></tr>
          <tr><th>三字码 IATA</th><td>${ap.iata || '—(暂未获配)'}</td></tr>
          <tr><th>国家 / 地区</th><td>${ap.subregion ? `<span>${ap.country}</span>(<span>${ap.subregion}</span>)` : `<span>中国</span> · <span>${ap.province || ''}</span>`}</td></tr>
          <tr><th>通航年份</th><td>${ap.opened || '待核实'}</td></tr>
          <tr><th>海拔</th><td>${ap.elevationM != null ? `${ap.elevationM} m` : '待核实'}${approxHas(ap, 'elevationM') ? ' <span>(约)</span>' : ''}</td></tr>
          <tr><th>时区</th><td>${ap.timezone || 'UTC+8'}</td></tr>
          ${ap.pax ? `<tr><th>旅客吞吐量</th><td>${fmt(ap.pax)} 万人次${whenOf(ap) ? ` <span class="ap-dim">(${whenOf(ap)})</span>` : ''}${approxHas(ap, 'paxYear') ? ' <span class="ap-dim">(年份待核实)</span>' : ''}</td></tr>` : ap.subregion ? '<tr><th>旅客吞吐量</th><td class="ap-dim">待核实</td></tr>' : ''}
          ${ap.cargo != null ? `<tr><th>货邮吞吐量</th><td>${fmt(ap.cargo)} 万吨${whenOf(ap) ? ` <span class="ap-dim">(${whenOf(ap)})</span>` : ''}</td></tr>` : ap.subregion && ap.pax ? '<tr><th>货邮吞吐量</th><td class="ap-dim">待核实</td></tr>' : ''}
          ${ap.rank ? `<tr><th>全国排名</th><td>旅客吞吐量第 ${ap.rank} 位</td></tr>` : ''}
          ${(ap.terminals || []).length ? `<tr><th>航站楼</th><td>${ap.terminals.length} 座航站楼</td></tr>` : ''}
          ${longestRunway(ap) ? `<tr><th>最长跑道</th><td>${fmt(longestRunway(ap))} m</td></tr>` : ''}
          ${(ap.hubs || []).length ? `<tr><th>基地航司</th><td>${hubChips(liv, ap)}</td></tr>` : ''}
          ${ap.source ? `<tr><th>资料来源</th><td><a href="${ap.source}" target="_blank" rel="noopener">维基百科条目</a></td></tr>` : ''}
        </tbody></table>
      </section>

      ${(ap.terminals || []).length ? `<section class="glass-card ap-panel">
        <h3 class="section-title">航站楼<span class="sub">TERMINALS</span></h3>
        <ul class="ap-terminals">${ap.terminals.map((t) => `
          <li><b>${t.name}</b>
            <span>${t.role}${t.approx ? '(年份约)' : ''}${t.opened ? ` · ${t.opened} 年启用` : ''}${t.note ? ` — ${t.note}` : ''}</span>
          </li>`).join('')}</ul>
      </section>` : ''}

      <section class="glass-card ap-panel">
        <h3 class="section-title">以此为枢纽 / 基地的航司<span class="sub">HUB AIRLINES</span></h3>
        <div class="ap-hubs" id="ap-hub-airlines"><span class="v-tip">加载中…</span></div>
      </section>

      ${reachPanelHTML()}

      <section class="glass-card ap-panel">
        <h3 class="section-title">跑道数据<span class="sub">RUNWAYS</span></h3>
        <table class="ap-table"><thead><tr><th>编号</th><th>长度</th><th>宽度</th></tr></thead><tbody>
          ${(ap.runways || []).length ? ap.runways.map((r) => `<tr><td class="mono">${r.id}</td><td>${r.length ? `${fmt(r.length)} m` : '—'}${r.approx ? '(约)' : ''}</td><td>${r.width ? `${r.width} m` : '—'}${r.approx ? '(约)' : ''}</td></tr>`).join('') : '<tr><td colspan="3" class="ap-dim">暂无跑道数据</td></tr>'}
        </tbody></table>
      </section>

      <section class="glass-card ap-panel ap-facts">
        <h3 class="section-title">冷知识<span class="sub">TRIVIA</span></h3>
        ${(ap.facts || []).length ? ap.facts.map((f) => `<p class="pc-row"><b>★</b><span>${f}</span></p>`).join('') : '<p class="v-tip">暂无。</p>'}
      </section>
    </div>
    <p class="cmp-note">跑道编号与尺寸、通航年份等为公开资料整理的参考值,以官方 AIP 与机场官网为准。${ap.source ? '<span>国外机场资料取自维基百科条目。</span>' : ''}</p>
  </div>`;

  bindFavChips(container);
  fillHubAirlines(container.querySelector('#ap-hub-airlines'), ap);
  bindReach(container.querySelector('#ap-reach'), ap, list);
}

/** 最长跑道长度(m);没有跑道长度数据返回 0 */
function longestRunway(ap) {
  return Math.max(0, ...(ap.runways || []).map((r) => r.length || 0));
}

function hubChips(liv, ap) {
  if (!ap.hubs || !ap.hubs.length) return '<span class="ap-dim">—</span>';
  return ap.hubs.map((h) => {
    const color = airlineColor(liv, h.id);
    const logo = airlineLogo(liv, h.id);
    return `<span class="ap-hub" title="${h.cn}">${logo ? `<img src="${logo}" alt="">` : ''}<i style="background:${color}"></i>${h.cn}</span>`;
  }).join(' ');
}

/* ============================================================
   程序化跑道布局图(逼真化:道面/接地带/中线/平行滑行道/机坪/航站楼/比例尺)
   ============================================================ */
const DIA = { W: 900, H: 620, CX: 450, CY: 225 };

function runwayHeading(id) {
  const m = String(id).match(/^(\d{2})/);
  return m ? ((+m[1]) * 10) % 360 : 0;
}

/** 按“夹角 ≤30° 归簇”把跑道分为平行组 */
function clusterRunways(runways) {
  const items = runways.map((r) => ({ r, h: runwayHeading(r.id) })).sort((a, b) => a.h - b.h);
  const clusters = [];
  for (const it of items) {
    const last = clusters[clusters.length - 1];
    if (last) {
      const d = Math.abs(((it.h - last.heading + 540) % 360) - 180); // 0~180 环形差
      if (d <= 30) { last.runways.push(it.r); continue; }
    }
    clusters.push({ heading: it.h, runways: [it.r] });
  }
  return clusters;
}

function buildRunwayDiagram(ap) {
  const rws = (ap.runways || []).filter((r) => r.length > 0);   // 没有长度数据就画不了(部分国外机场只有编号)
  if (!rws.length) return '<p class="v-tip">暂无跑道长度数据,无法绘制布局示意图。</p>';
  const ppm = 280 / Math.max(...rws.map((r) => r.length)); // 最长跑道占 280px,为航站楼区留出下部空间
  const WEX = 2.4;                                                // 道面宽放大系数(仅示意可读)
  const s = [];
  s.push(`<svg class="ap-diagram" viewBox="0 0 ${DIA.W} ${DIA.H}" role="img" aria-label="${ap.cn} 跑道布局示意图">`);
  s.push(`<defs>
    <linearGradient id="apGrass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1c2c1c"/><stop offset="1" stop-color="#182417"/>
    </linearGradient>
    <linearGradient id="apAsphalt" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#262d36"/><stop offset=".5" stop-color="#2d3540"/><stop offset="1" stop-color="#242b33"/>
    </linearGradient>
    <linearGradient id="apApron" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a3340"/><stop offset="1" stop-color="#232c37"/>
    </linearGradient>
  </defs>`);

  // 场区草地 + 围界
  s.push(`<rect x="24" y="24" width="${DIA.W - 48}" height="${DIA.H - 48}" rx="18" fill="url(#apGrass)" stroke="rgba(234,243,252,.14)"/>`);
  s.push(`<rect x="36" y="36" width="${DIA.W - 72}" height="${DIA.H - 72}" rx="12" fill="none" stroke="rgba(234,243,252,.10)" stroke-dasharray="10 8"/>`);

  // 跑道(平行组排布:组间横向错开,组内平行线错开)
  const clusters = clusterRunways(rws);
  clusters.forEach((cl, i) => {
    const dx = (i - (clusters.length - 1) / 2) * 155;
    cl.runways.forEach((r, j) => {
      const lat = (j - (cl.runways.length - 1) / 2) * 52;
      const rad = (cl.heading * Math.PI) / 180;
      const cx = DIA.CX + dx + lat * Math.cos(rad);
      const cy = DIA.CY + lat * Math.sin(rad);
      s.push(drawRunway(r, cl.heading, cx, cy, ppm, WEX));
    });
  });

  // 航站楼 + 机坪(置于场区南侧)
  s.push(drawTerminalZone(ap));

  // 指北针
  s.push(`<g transform="translate(${DIA.W - 62},66)" stroke="#8fb4d8" fill="#8fb4d8">
    <circle r="22" fill="none" stroke-width="1.4" opacity=".7"/>
    <path d="M0,-16 L5,8 L0,3 L-5,8 Z" stroke="none"/>
    <text y="38" text-anchor="middle" font-size="13" stroke="none" font-family="var(--mono)">N</text>
  </g>`);

  // 比例尺(500 m)
  const barPx = 500 * ppm;
  s.push(`<g transform="translate(56,${DIA.H - 64})" font-family="var(--mono)">
    <line x1="0" y1="0" x2="${barPx}" y2="0" stroke="#cfe3f5" stroke-width="2"/>
    <line x1="0" y1="-5" x2="0" y2="5" stroke="#cfe3f5" stroke-width="2"/>
    <line x1="${barPx}" y1="-5" x2="${barPx}" y2="5" stroke="#cfe3f5" stroke-width="2"/>
    <text x="${barPx / 2}" y="-8" text-anchor="middle" font-size="11" fill="#cfe3f5">500 m</text>
  </g>`);

  s.push(`<text x="${DIA.W - 56}" y="${DIA.H - 28}" text-anchor="end" font-size="11.5" fill="var(--ink-faint)">布局示意,非精确比例(道面宽度已放大以便阅读)</text>`);
  s.push(`</svg>`);
  return s.join('');
}

/** 单条跑道:土面/道肩/道面/中线/边线/跑道号/接地带/平行滑行道 */
function drawRunway(r, heading, cx, cy, ppm, WEX) {
  const L = r.length * ppm;
  const W = Math.max(18, (r.width || 45) * ppm * WEX);   // 国外机场多数没有道面宽度,按 45 m 画
  const parts = [];
  const rot = (x, y) => `transform="rotate(${heading} ${x} ${y})"`;
  // 以“竖直跑道”为本地坐标系绘制,再整体按航向旋转(0°=朝北)
  parts.push(`<g ${rot(cx, cy)}>`);
  const x = cx, yTop = cy - L / 2;
  // 道肩
  parts.push(`<rect x="${x - W / 2 - 8}" y="${yTop - 10}" width="${W + 16}" height="${L + 20}" fill="#3a4149" opacity=".85"/>`);
  // 道面
  parts.push(`<rect x="${x - W / 2}" y="${yTop}" width="${W}" height="${L}" fill="url(#apAsphalt)"/>`);
  // 边线
  parts.push(`<line x1="${x - W / 2 + 2.5}" y1="${yTop + 4}" x2="${x - W / 2 + 2.5}" y2="${yTop + L - 4}" stroke="#e9eef4" stroke-width="1.4" opacity=".9"/>`);
  parts.push(`<line x1="${x + W / 2 - 2.5}" y1="${yTop + 4}" x2="${x + W / 2 - 2.5}" y2="${yTop + L - 4}" stroke="#e9eef4" stroke-width="1.4" opacity=".9"/>`);
  // 中线(虚线)
  parts.push(`<line x1="${x}" y1="${yTop + 26}" x2="${x}" y2="${yTop + L - 26}" stroke="#e9eef4" stroke-width="1.6" stroke-dasharray="16 12" opacity=".95"/>`);
  // 两端跑道号 + 跑道入口标线(琴键)
  const [d1, d2] = String(r.id).split('/');
  const fs = Math.min(11, Math.max(8, W * 0.62));
  // 跑道号在斜跑道上保持屏幕正立(组内反向旋转抵消航向)
  const up = (yy, d) => `<text x="${x}" y="${yy}" text-anchor="middle" font-size="${fs}" fill="#eef4fa" font-family="var(--mono)" font-weight="600" transform="rotate(${-heading} ${x} ${yy})">${d || ''}</text>`;
  parts.push(up(yTop + 18, d1));
  parts.push(up(yTop + L - 9, d2));
  [yTop, yTop + L].forEach((yEnd, k) => {
    const dir = k === 0 ? 1 : -1;
    // 琴键:入口横杠
    const bw = Math.max(1.2, (W - 14) / 15), bh = 4.5, bars = 8;
    for (let b = 0; b < bars; b++) {
      const bx = x - (bars * bw * 2 - bw) / 2 + b * bw * 2;
      parts.push(`<rect x="${bx}" y="${yEnd + dir * 26 - bh / 2}" width="${bw}" height="${bh}" fill="#e9eef4" opacity=".85"/>`);
    }
    if (W >= 24) {
      // 接地带标线(两组)+ 瞄准点(仅道面较宽的示意可读时绘制)
      [58, 84].forEach((off) => {
        parts.push(`<rect x="${x - W / 2 + 5}" y="${yEnd + dir * off - 2}" width="${W * 0.24}" height="3" fill="#e9eef4" opacity=".6"/>`);
        parts.push(`<rect x="${x + W / 2 - 5 - W * 0.24}" y="${yEnd + dir * off - 2}" width="${W * 0.24}" height="3" fill="#e9eef4" opacity=".6"/>`);
      });
      parts.push(`<rect x="${x - W / 2 + 7}" y="${yEnd + dir * 118 - 2.5}" width="${W * 0.28}" height="5" fill="#e9eef4" opacity=".8"/>`);
      parts.push(`<rect x="${x + W / 2 - 7 - W * 0.28}" y="${yEnd + dir * 118 - 2.5}" width="${W * 0.28}" height="5" fill="#e9eef4" opacity=".8"/>`);
    }
  });
  // 平行滑行道(黄色中心线)+ 联络道
  const tx = W / 2 + 18;
  [x - tx, x + tx].forEach((txx) => {
    parts.push(`<line x1="${txx}" y1="${yTop + 40}" x2="${txx}" y2="${yTop + L - 40}" stroke="#e6c34a" stroke-width="1.6" opacity=".85"/>`);
    [yTop + 40, yTop + L / 2, yTop + L - 40].forEach((yy) => {
      parts.push(`<line x1="${x + (txx < x ? -W / 2 : W / 2)}" y1="${yy}" x2="${txx}" y2="${yy}" stroke="#e6c34a" stroke-width="1.3" opacity=".55"/>`);
    });
  });
  parts.push(`</g>`);
  return parts.join('');
}

/** 航站楼区:机坪 + 廊桥齿 + 航站楼块 + 停机位小飞机剪影 + 联络滑行道 */
function drawTerminalZone(ap) {
  const parts = [];
  const zoneY = 470;
  const names = (ap.terminals || []).map((t) => (t.name.length > 8 ? t.name.slice(0, 8) : t.name));
  if (!names.length) names.push('航站楼');
  const n = Math.max(1, names.length);
  const bw = 128, bh = 34, gap = 26;
  const totalW = n * bw + (n - 1) * gap;
  const x0 = (DIA.W - totalW) / 2;
  // 联络滑行道(跑道区 → 机坪)
  parts.push(`<line x1="${DIA.CX - 150}" y1="${zoneY - 78}" x2="${DIA.CX - 150}" y2="${zoneY}" stroke="#e6c34a" stroke-width="1.6" opacity=".7"/>`);
  parts.push(`<line x1="${DIA.CX + 150}" y1="${zoneY - 78}" x2="${DIA.CX + 150}" y2="${zoneY}" stroke="#e6c34a" stroke-width="1.6" opacity=".7"/>`);
  // 机坪
  parts.push(`<rect x="${x0 - 60}" y="${zoneY - 26}" width="${totalW + 120}" height="${bh + 46}" rx="6" fill="url(#apApron)" stroke="rgba(234,243,252,.12)"/>`);
  // 廊桥齿(近机位)
  for (let px = x0 - 34; px < x0 + totalW + 34; px += 34) {
    parts.push(`<line x1="${px}" y1="${zoneY - 26}" x2="${px}" y2="${zoneY - 12}" stroke="#7f97ad" stroke-width="2.4" opacity=".8"/>`);
  }
  // 停放的飞机剪影
  [x0 - 30, x0 + totalW / 2, x0 + totalW + 30].forEach((ax) => {
    parts.push(`<g transform="translate(${ax},${zoneY - 1}) scale(.85)" fill="none" stroke="#cfe0f0" stroke-width="1.6" opacity=".9">
      <path d="M0,-9 L2.6,-2.6 L13,1.5 L13,3.4 L2.6,2.4 L1.6,8.5 L4.6,10.6 L4.6,12 L0,11 L-4.6,12 L-4.6,10.6 L-1.6,8.5 L-2.6,2.4 L-13,3.4 L-13,1.5 L-2.6,-2.6 Z"/>
    </g>`);
  });
  // 航站楼块
  names.forEach((nm, i) => {
    const bx = x0 + i * (bw + gap);
    parts.push(`<g>
      <rect x="${bx}" y="${zoneY + 14}" width="${bw}" height="${bh}" rx="7" fill="#0e1622" stroke="rgba(56,189,248,.45)"/>
      <rect x="${bx}" y="${zoneY + 14}" width="${bw}" height="5" rx="3" fill="rgba(56,189,248,.5)"/>
      <text x="${bx + bw / 2}" y="${zoneY + 36}" text-anchor="middle" font-size="14" fill="#eaf3fc" font-family="var(--font)">${nm}</text>
    </g>`);
  });
  return parts.join('');
}

/* ============================================================
   地图模式:世界陆地轮廓 + 机场打点,实现在 ui/worldMap.js
   ============================================================ */
/** 简化投影:等经纬 + 中纬度横向压缩 */
export { toXY, CHINA_MAIN, TAIWAN, HAINAN, U_LINE, SEA_POINTS, insetXY } from './chinaOutline.js';
