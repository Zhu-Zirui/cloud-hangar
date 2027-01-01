/**
 * ui/airlines.js — 航司图鉴(#/airlines 列表,#/airlines/<id> 详情,P16;P17 扩到各大洲、亚洲细分六区)
 * 数据源 data/airlines.json(中国航司为公开资料整理;国外航司取自维基百科,见各条 source;approx 字段未经可靠来源核实);
 * 名称 / LOGO / 品牌色与 3D 涂装取自 data/liveries.json。机队只列与本图鉴 3D 机型重叠的主要机型;
 * 枢纽机场在本图鉴机场库中时可直接跳转详情。不依赖 three。
 */
import { getAllLiveries } from '../engine/livery.js';
import { loadCatalog } from './engineMap.js';
import { GLB_IDS } from '../engine/glbVariants.js';

const REAL = new Set(GLB_IDS);
/* 地区:中国的按大陆 / 港澳台分,其余按大洲;亚洲再按分区细分(选「亚洲」时出现分区筛选行) */
const REGIONS = [['', '全部地区'], ['中国大陆', '中国大陆'], ['港澳台', '港澳台'], ['亚洲', '亚洲'], ['欧洲', '欧洲'], ['北美', '北美'], ['拉美', '拉美'], ['非洲', '非洲'], ['大洋洲', '大洋洲']];
const SUBREGIONS = [['', '全亚洲'], ['东亚', '东亚'], ['东南亚', '东南亚'], ['北亚', '北亚'], ['中亚', '中亚'], ['西亚', '西亚'], ['南亚', '南亚']];
const ALLIANCES = [['', '全部联盟'], ['星空联盟', '星空联盟'], ['天合联盟', '天合联盟'], ['寰宇一家', '寰宇一家'], ['none', '非联盟']];
const REGION_EN = { '中国大陆': 'MAINLAND CHINA', '港澳台': 'HK · MACAO · TAIWAN', '亚洲': 'ASIA', '欧洲': 'EUROPE', '北美': 'NORTH AMERICA', '拉美': 'LATIN AMERICA', '非洲': 'AFRICA', '大洋洲': 'OCEANIA' };
const SUB_EN = { '东亚': 'EAST ASIA', '东南亚': 'SOUTHEAST ASIA', '北亚': 'NORTH ASIA', '中亚': 'CENTRAL ASIA', '西亚': 'WEST ASIA', '南亚': 'SOUTH ASIA' };

/* 列表筛选状态(从详情返回列表时保留) */
let region = '';
let subregion = '';
let alliance = '';
let flagOnly = false;
let query = '';

/* ---------- 数据 ---------- */

let alPromise = null;
let apPromise = null;

/** airlines.json 的条目数组(会话内缓存;失败允许重试) */
export function loadAirlines() {
  if (!alPromise) {
    alPromise = fetch(new URL('../../data/airlines.json', import.meta.url))
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => d.airlines || [])
      .catch((err) => { alPromise = null; throw err; });
  }
  return alPromise;
}

/** 机场库的 {IATA: 机场名}(用于判断枢纽能否跳转详情):国内 + 亚洲其他国家两份数据 */
function loadAirportIndex() {
  if (!apPromise) {
    apPromise = Promise.all(['airports.json', 'airports-asia.json'].map((f) => fetch(new URL('../../data/' + f, import.meta.url))
      .then((r) => (r.ok ? r.json() : { airports: [] }))))
      .then((ds) => new Map(ds.flatMap((d) => d.airports || []).filter((a) => a.iata).map((a) => [a.iata, a.cn])))
      .catch((err) => { apPromise = null; throw err; });
  }
  return apPromise;
}

/** 该航司在 3D 机库中的涂装(按涂装条目的 airline 字段) */
function liveriesOf(liv, id) {
  return (liv.liveries || []).filter((l) => l.airline === id);
}

/** LOGO:有图用图(.has-img 时垫字隐藏——LOGO 多为透明底 PNG,垫着中文字会透出来);
    无图或加载失败回落为品牌色 IATA 代码标 */
function logoHTML(liv, a, cls = 'al-logo') {
  const meta = liv.airlines[a.id] || {};
  const color = meta.color || '#38bdf8';
  return `<span class="${cls}${meta.logo ? ' has-img' : ''}" style="--al-c:${color}">${meta.logo
    ? `<img src="${meta.logo}" alt="" loading="lazy" decoding="async">`
    : ''}<i aria-hidden="true">${a.iata || (a.icao || a.id).toUpperCase()}</i></span>`;
}

/* ---------- 入口 ---------- */

export function render(container, { segments = [] } = {}) {
  let disposed = false;
  const id = (segments[1] || '').trim();

  Promise.all([loadAirlines(), getAllLiveries().catch(() => ({ airlines: {}, liveries: [] })), loadCatalog().catch(() => [])])
    .then(([raw, liv, catalog]) => {
      if (disposed) return;
      /* 中英文名称取自涂装库(liveries.json 的 airlines 表),与 LOGO / 品牌色同源 */
      const airlines = raw.map((a) => ({ ...a, cn: (liv.airlines[a.id] || {}).cn || a.id.toUpperCase(), en: (liv.airlines[a.id] || {}).en || '' }));
      const cur = airlines.find((a) => a.id === id);
      if (id && cur) renderDetail(container, cur, airlines, liv, catalog);
      else {
        if (id) console.warn(`[airlines] 未找到航司 ${id},已回到列表`);
        renderIndex(container, airlines, liv);
      }
    })
    .catch((err) => {
      console.error('[airlines] 数据加载失败:', err);
      container.innerHTML = `<div class="container"><div class="viewer-error glass-card">航司数据加载失败,请刷新重试。</div></div>`;
    });
  /* LOGO 加载失败:移除图片并露出品牌色代码标 */
  const onImgError = (e) => {
    const img = e.target.closest('.al-logo img');
    if (!img) return;
    img.remove();
    const box = e.target.closest('.al-logo');
    if (box) box.classList.remove('has-img');
  };
  container.addEventListener('error', onImgError, true);

  return () => {
    disposed = true;
    container.removeEventListener('error', onImgError, true);
  };
}

/* ============================================================ 列表 */

function renderIndex(container, airlines, liv) {
  const count = (fn) => airlines.filter(fn).length;
  /* 标题副行:地区名与数量拆成独立文本节点(非中文语言下整段查表翻译) */
  const sub = REGIONS.slice(1).map(([k, label]) => `<span>${label}</span> ${count((a) => a.region === k)}`).join(' · ');

  container.innerHTML = `
  <div class="container">
    <section class="page-head">
      <h1 class="section-title">航司图鉴 <span class="sub">AIRLINES · <span>${airlines.length} 家</span> · ${sub}</span></h1>
      <p class="ap-sub">按航司名称、IATA / ICAO 代码或基地搜索,查看成立年份、枢纽机场、机队中的本图鉴机型,以及 3D 机库里的航司涂装。</p>
    </section>
    <div class="al-toolbar glass-card">
      <div class="en-search">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" placeholder="按航司名、代码或基地搜索,如 国航、MU、海口…" aria-label="搜索航空公司">
      </div>
      <div class="en-filters" role="group" aria-label="按地区筛选">
        ${REGIONS.map(([k, label]) => `<button type="button" class="v-chip btn-like${region === k ? ' on' : ''}" data-region="${k}">${label}</button>`).join('')}
      </div>
      <div class="en-filters al-subfilters${region === '亚洲' ? '' : ' off'}" role="group" aria-label="按亚洲分区筛选">
        ${SUBREGIONS.map(([k, label]) => `<button type="button" class="v-chip btn-like${subregion === k ? ' on' : ''}" data-sub="${k}">${label}</button>`).join('')}
      </div>
      <div class="en-filters" role="group" aria-label="按联盟筛选">
        ${ALLIANCES.map(([k, label]) => `<button type="button" class="v-chip btn-like${alliance === k ? ' on' : ''}" data-alliance="${k}">${label}</button>`).join('')}
        <button type="button" class="v-chip btn-like${flagOnly ? ' on' : ''}" data-flag="1" title="只看各国的载旗航司">仅载旗航司</button>
      </div>
    </div>
    <p class="v-tip en-count" id="al-count"></p>
    <div id="al-list"></div>
    <p class="cmp-note">成立年份、代码与基地为公开资料整理的参考值,标「约 / 待核实」的字段未经可靠来源核实,以民航主管部门与航司官方信息为准;机队只列与本图鉴 3D 机型重叠的主要机型,实际机队随时间变化。</p>
  </div>`;

  const list = container.querySelector('#al-list');
  const input = container.querySelector('.al-toolbar input[type="search"]');
  input.value = query;

  function match(a) {
    if (region && a.region !== region) return false;
    if (subregion && a.subregion !== subregion) return false;
    if (flagOnly && !a.flagCarrier) return false;
    if (alliance === 'none') { if (a.alliance) return false; }
    else if (alliance && !a.alliance.includes(alliance)) return false;
    const q = query.trim().toLowerCase();
    return !q || `${a.cn} ${a.id} ${a.iata || ''} ${a.icao || ''} ${a.callsign || ''} ${a.callsignZh || ''} ${a.base} ${a.country || ''} ${a.en} ${a.subregion || ''}`.toLowerCase().includes(q);
  }

  /* 分组:各地区的顺序按 REGIONS;亚洲再按分区细分 */
  function draw() {
    const shown = airlines.filter(match);
    container.querySelector('#al-count').textContent = `${shown.length} / ${airlines.length}`;
    const groups = [];
    for (const [k, label] of REGIONS.slice(1)) {
      const arr = shown.filter((a) => a.region === k);
      if (!arr.length) continue;
      const parts = k === '亚洲' ? SUBREGIONS.slice(1).map(([sk, sl]) => [[label, sl], `${REGION_EN[k]} · ${SUB_EN[sk]}`, arr.filter((a) => a.subregion === sk)])
        : [[[label, ''], REGION_EN[k], arr]];
      groups.push(...parts.filter(([, , list]) => list.length));
    }
    list.innerHTML = shown.length ? groups.map(([[zh, subZh], en, arr], i) => `
      <section class="al-section" aria-labelledby="al-sec-${i}">
        <h2 class="al-section-title" id="al-sec-${i}"><span>${zh}</span>${subZh ? ` · <span>${subZh}</span>` : ''} <span class="sub">${en} · <span>${arr.length} 家</span></span></h2>
        <div class="al-grid">${arr.map((a) => cardHTML(a, liv)).join('')}</div>
      </section>`).join('')
      : '<div class="placeholder-page glass-card"><h2>未找到匹配航司</h2><p>换个关键词,或清除地区 / 联盟筛选。</p></div>';
  }

  const onInput = () => { query = input.value; draw(); };
  input.addEventListener('input', onInput);
  const onFilter = (e) => {
    const b = e.target.closest('[data-region],[data-alliance],[data-sub],[data-flag]');
    if (!b) return;
    if (b.dataset.region !== undefined) { region = b.dataset.region; subregion = ''; }
    else if (b.dataset.sub !== undefined) subregion = b.dataset.sub;
    else if (b.dataset.flag !== undefined) flagOnly = !flagOnly;
    else alliance = b.dataset.alliance;
    container.querySelectorAll('[data-region]').forEach((x) => x.classList.toggle('on', x.dataset.region === region));
    container.querySelectorAll('[data-sub]').forEach((x) => x.classList.toggle('on', x.dataset.sub === subregion));
    container.querySelectorAll('[data-alliance]').forEach((x) => x.classList.toggle('on', x.dataset.alliance === alliance));
    container.querySelector('[data-flag]').classList.toggle('on', flagOnly);
    container.querySelector('.al-subfilters').classList.toggle('off', region !== '亚洲');
    draw();
  };
  container.querySelector('.al-toolbar').addEventListener('click', onFilter);
  draw();
}

function cardHTML(a, liv) {
  const meta = liv.airlines[a.id] || {};
  const fleet = (a.fleet || []).filter((f) => REAL.has(f));
  const paint = liveriesOf(liv, a.id).length;
  return `
  <a class="al-card glass-card" href="#/airlines/${a.id}" style="--al-c:${meta.color || '#38bdf8'}">
    <div class="al-card-top">
      ${logoHTML(liv, a)}
      <div class="al-name"><h3>${a.cn}</h3><p>${a.en}</p></div>
    </div>
    <p class="al-codes"><span><i>IATA</i>${a.iata || '—'}</span><span><i>ICAO</i>${a.icao || '—'}</span>${a.callsign ? `<span class="al-cs"><i>呼号</i>${a.callsign}${a.callsignZh ? ` <b class="al-cs-zh">${a.callsignZh}</b>` : ''}</span>` : ''}</p>
    <ul class="al-meta">
      <li><span>成立</span><b>${a.founded ? `${(a.approx || []).includes('founded') ? '约 ' : ''}${a.founded}` : '—'}</b></li>
      <li><span>基地</span><b>${a.base}</b></li>
      <li><span>图鉴机型</span><b>${fleet.length ? `${fleet.length} 款机型` : '—'}</b></li>
    </ul>
    <div class="al-tags">
      ${a.flagCarrier ? '<span class="chip chip-flag">载旗航司</span>' : ''}
      ${a.alliance ? `<span class="chip">${a.alliance}</span>` : ''}
      ${paint ? `<span class="chip chip-paint">3D 涂装 × ${paint}</span>` : ''}
    </div>
  </a>`;
}

/* ============================================================ 详情 */

function renderDetail(container, a, airlines, liv, catalog) {
  const meta = liv.airlines[a.id] || {};
  const approx = a.approx || [];
  const fleet = (a.fleet || []).filter((f) => REAL.has(f));
  const paints = liveriesOf(liv, a.id);
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const name = (vid) => (byId.get(vid) || {}).cn || vid.toUpperCase();
  /* 同地区航司:亚洲按分区、其余按地区;载旗的排前面 */
  const regionPeers = airlines.filter((x) => x.id !== a.id && (a.subregion ? x.subregion === a.subregion : x.region === a.region && !x.subregion))
    .sort((x, y) => (y.flagCarrier ? 1 : 0) - (x.flagCarrier ? 1 : 0)).slice(0, 30);

  /* 代码格:值 + 「待核实」标记;空值直接写待核实。
     航司的 ICAO 代码是三个字母(如国航 CCA),"四字码"是机场 / 机型代码的说法,标签别写错 */
  const code = (label, v, key) => `<div class="al-code${v && approx.includes(key) ? ' approx' : ''}">
      <span>${label}</span><b>${v || '待核实'}</b>${v && approx.includes(key) ? '<i class="cmp-approx">待核实</i>' : ''}</div>`;

  loadAirportIndex()
    .then((apIndex) => {
      const hubBox = container.querySelector('#al-hubs');
      if (!hubBox) return;
      hubBox.innerHTML = a.hubs.length ? a.hubs.map(([code3, cn]) => (apIndex.has(code3)
        ? `<a class="pc-pill" href="#/airports/${code3}" title="查看机场详情">${code3} ${cn}</a>`
        : `<span class="pc-pill" title="该机场不在本图鉴机场库中">${code3} ${cn}</span>`)).join('')
        : '<span class="v-tip">—</span>';
    })
    .catch((err) => console.warn('[airlines] 枢纽机场信息加载失败:', err));

  container.innerHTML = `
  <div class="container">
    <a class="ap-back" href="#/airlines">← 返回航司图鉴</a>
    <header class="al-hero glass-card hud-frame" style="--al-c:${meta.color || '#38bdf8'}">
      ${logoHTML(liv, a, 'al-logo al-logo-lg')}
      <div class="al-hero-main">
        <p class="al-hero-en">${a.en} · <span>${a.country || a.region}</span>${a.subregion ? ` · <span>${a.subregion}</span>` : ''}</p>
        <h2>${a.cn}<span class="sub">${a.iata || a.icao || ''}</span></h2>
        <div class="hero-chips">
          ${a.flagCarrier ? '<span class="chip chip-flag">载旗航司</span>' : ''}
          ${a.alliance ? `<span class="chip">${a.alliance}</span>` : '<span class="chip">非联盟航司</span>'}
          <span class="chip">成立 ${a.founded ? `${approx.includes('founded') ? '约 ' : ''}${a.founded} 年` : '待核实'}</span>
          <span class="chip">基地 ${a.base}</span>
        </div>
      </div>
    </header>

    <section class="al-codes-strip glass-card" aria-label="航司代码">
      ${code('IATA 二字码', a.iata, 'iata')}
      ${code('ICAO 三字码', a.icao, 'icao')}
      ${code('无线电呼号', a.callsign, 'callsign')}
      ${a.callsignZh ? code('中文呼号', a.callsignZh, 'callsignZh') : ''}
    </section>

    <div class="al-detail">
      <div class="al-detail-main">
        <section class="glass-card en-panel">
          <p class="en-desc">${a.intro}</p>
          ${(a.facts || []).length ? `<div class="en-facts">${a.facts.map((f) => `<p class="pc-row"><b>★</b><span>${f}</span></p>`).join('')}</div>` : ''}
        </section>
        <section class="glass-card en-panel">
          <h3 class="section-title">枢纽 / 主基地<span class="sub">点击可跳转机场详情</span></h3>
          <div class="al-hubs" id="al-hubs"><span class="v-tip">加载中…</span></div>
          ${a.hubsNote ? `<p class="v-tip">${a.hubsNote}</p>` : ''}
        </section>
        <section class="glass-card en-panel">
          <h3 class="section-title">机队中的本图鉴机型<span class="sub">${fleet.length ? `${fleet.length} 款可进入 3D 机库` : '暂无对应机型'}</span></h3>
          ${fleet.length ? `<div class="al-fleet">${fleet.map((f) => `
            <a class="en-app glass-card" href="#/aircraft/${f}" title="进入 3D 查看页">
              <img src="assets/thumbs/${f}.webp" alt="" loading="lazy" decoding="async" width="640" height="400"><span>${name(f)}</span></a>`).join('')}</div>`
            : `<p class="v-tip">${a.fleetNote || '该航司机型与本图鉴 3D 机型暂无重叠。'}</p>`}
          <p class="v-tip" style="margin-top:12px">机队只列与本图鉴 3D 机型重叠的主要机型,实际机队随时间变化。</p>
        </section>
      </div>

      <aside class="al-detail-side">
        <section class="glass-card en-panel">
          <h3 class="section-title">3D 机库中的涂装</h3>
          ${paints.length ? `<div class="al-paints">${paints.map((l) => `
            <a class="al-paint" href="#/aircraft/${l.variant}" style="--al-c:${meta.color || '#38bdf8'}" title="进入 3D 查看页">
              <span class="al-paint-thumb"><img src="assets/thumbs/${l.variant}.webp" alt="" loading="lazy" decoding="async" width="640" height="400"></span>
              <span class="al-paint-main"><b>${name(l.variant)}</b><span>${l.name}涂装</span></span>
              <span class="al-paint-go">3D →</span></a>`).join('')}</div>
            <p class="v-tip">缩略图为该机型的原厂涂装示意图;进入查看页后,在「涂装」面板中选择该航司涂装。</p>`
            : `<p class="v-tip">本图鉴暂无该航司涂装。进入上方任一机型的 3D 查看页可看到原厂涂装。</p>`}
          <div class="al-swatch"><i style="background:${meta.color || '#38bdf8'}"></i><span>品牌色 <code>${(meta.color || '').toUpperCase() || '—'}</code></span></div>
        </section>
        ${regionPeers.length ? `<section class="glass-card en-panel">
          <h3 class="section-title">同地区航司<span class="sub">${a.subregion || a.region}</span></h3>
          <div class="al-related">${regionPeers.map((x) => `<a class="pc-pill" href="#/airlines/${x.id}">${x.cn}</a>`).join('')}</div>
        </section>` : ''}
      </aside>
    </div>
    <p class="cmp-note">${a.source ? `<a href="${a.source}" target="_blank" rel="noopener">资料来源:维基百科</a> · ` : ''}成立年份、代码与基地为公开资料整理的参考值,标「约 / 待核实」的字段未经可靠来源核实,以民航主管部门与航司官方信息为准;机队只列与本图鉴 3D 机型重叠的主要机型,实际机队随时间变化。</p>
  </div>`;
}
