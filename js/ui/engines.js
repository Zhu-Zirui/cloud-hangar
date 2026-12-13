/**
 * ui/engines.js — 发动机图鉴(#/engines 列表,#/engines/<id> 详情,P16)
 * 数据源 data/engines.json(51 型,数值为公开资料整理的典型值);"装备机型"由
 * engineMap.matchEngines 按机型目录的 engines 字段反查得到,与机型对比 / 时间线同源。
 * 有真实 3D 模型的机型带缩略图并可跳转查看页。不依赖 three。
 */
import { loadEngines, loadCatalog, matchEngines } from './engineMap.js';
import { GLB_IDS } from '../engine/glbVariants.js';

const REAL = new Set(GLB_IDS);
const TYPE_LABEL = { turbofan: '涡轮风扇发动机', turboprop: '涡轮螺旋桨发动机' };

/* 列表筛选状态(从详情返回列表时保留) */
let query = '';
let type = '';
let maker = '';

/** 类型示意小图(自绘内联 SVG:涡扇 = 短舱 + 风扇 + 核心;涡桨 = 短舱 + 桨盘) */
function typeIcon(t) {
  return t === 'turboprop'
    ? `<svg viewBox="0 0 64 36" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <ellipse cx="18" cy="18" rx="4" ry="16" opacity=".55"/>
        <path d="M22 8 C40 6 52 10 58 18 C52 26 40 30 22 28 Z"/>
        <circle cx="36" cy="18" r="5"/></svg>`
    : `<svg viewBox="0 0 64 36" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <path d="M6 8 H46 C54 10 58 14 60 18 C58 22 54 26 46 28 H6 C2 24 2 12 6 8 Z"/>
        <path d="M12 8 V28"/><path d="M22 12 C28 14 30 22 22 24" opacity=".7"/>
        <circle cx="38" cy="18" r="4"/><path d="M46 14 H56 M46 22 H56"/></svg>`;
}

export function render(container, { segments = [] } = {}) {
  let disposed = false;
  const id = (segments[1] || '').trim();

  Promise.all([loadEngines(), loadCatalog()])
    .then(([engines, catalog]) => {
      if (disposed) return;
      /* 机型 → 发动机 反查表 */
      const appsOf = new Map(engines.map((e) => [e.id, []]));
      for (const ac of catalog) for (const e of matchEngines(engines, ac)) appsOf.get(e.id).push(ac);
      const cur = engines.find((e) => e.id === id);
      if (id && cur) renderDetail(container, cur, appsOf.get(cur.id));
      else renderIndex(container, engines, catalog, appsOf);
    })
    .catch((err) => {
      console.error('[engines] 数据加载失败:', err);
      container.innerHTML = `<div class="container"><div class="viewer-error glass-card">发动机数据加载失败,请刷新重试。</div></div>`;
    });
  return () => { disposed = true; };
}

/* ============================================================ 列表 */

function renderIndex(container, engines, catalog, appsOf) {
  const makers = [...new Set(engines.map((e) => e.maker))]
    .sort((a, b) => engines.filter((e) => e.maker === b).length - engines.filter((e) => e.maker === a).length || a.localeCompare(b, 'zh'));

  container.innerHTML = `
  <div class="container">
    <section class="page-head">
      <h1 class="section-title">发动机图鉴 <span class="sub">ENGINES · ${engines.length} 型 · 覆盖机型目录 ${catalog.length} 款</span></h1>
      <p class="ap-sub">从 1960 年代的低涵道比涡扇到今天的齿轮传动风扇,按厂商与类型浏览客机动力的参数、来历与装备机型。</p>
    </section>
    <div class="en-toolbar glass-card">
      <div class="en-search">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" placeholder="按型号或厂商搜索,如 CFM56、遄达、普惠…" aria-label="搜索发动机">
      </div>
      <div class="en-filters" role="group" aria-label="按类型筛选">
        <button type="button" class="v-chip btn-like${type === '' ? ' on' : ''}" data-type="">全部</button>
        ${Object.entries(TYPE_LABEL).map(([k, label]) => `<button type="button" class="v-chip btn-like${type === k ? ' on' : ''}" data-type="${k}">${label}</button>`).join('')}
      </div>
      <div class="en-filters" role="group" aria-label="按厂商筛选">
        <button type="button" class="v-chip btn-like${maker === '' ? ' on' : ''}" data-maker="">全部厂商</button>
        ${makers.map((m) => `<button type="button" class="v-chip btn-like${maker === m ? ' on' : ''}" data-maker="${m}">${m}</button>`).join('')}
      </div>
    </div>
    <p class="v-tip en-count" id="en-count"></p>
    <div class="en-grid" id="en-grid"></div>
    <p class="cmp-note">推力 / 功率 / 涵道比 / 风扇直径为公开资料整理的典型值(取各改型范围),投用年份为近似值,仅供学习参考,以厂商官方数据为准。</p>
  </div>`;

  const grid = container.querySelector('#en-grid');
  const input = container.querySelector('.en-search input');
  input.value = query;

  function draw() {
    const q = query.trim().toLowerCase();
    const shown = engines.filter((e) => (!type || e.type === type) && (!maker || e.maker === maker)
      && (!q || `${e.name} ${e.maker} ${(e.keys || []).join(' ')} ${TYPE_LABEL[e.type]}`.toLowerCase().includes(q)));
    container.querySelector('#en-count').textContent = `${shown.length} / ${engines.length}`;
    grid.innerHTML = shown.length ? shown.map((e, i) => {
      const isFan = e.type === 'turbofan';
      return `
      <a class="en-card glass-card anim-fade-up anim-delay-${(i % 3) + 1}" href="#/engines/${e.id}">
        <div class="en-card-top">
          <span class="en-icon">${typeIcon(e.type)}</span>
          <div><h3>${e.name}${e.approx ? ' <i class="cmp-approx">约</i>' : ''}</h3><p>${e.maker}</p></div>
        </div>
        <dl class="en-stats">
          <div><dt>${isFan ? '起飞推力' : '起飞功率'}</dt><dd>${e.thrust || e.power ? `${e.thrust || e.power} ${isFan ? 'kN' : 'kW'}` : '—'}</dd></div>
          <div><dt>涵道比</dt><dd>${e.bpr || '—'}</dd></div>
          <div><dt>${isFan ? '风扇直径' : '螺旋桨'}</dt><dd>${isFan ? (e.fan ? `${e.fan} m` : '—') : (e.prop || '—')}</dd></div>
          <div><dt>投用</dt><dd>${e.year ? `${e.year} 年` : '—'}</dd></div>
        </dl>
        <p class="en-apps"><span>装备</span><b>${(appsOf.get(e.id) || []).length}</b><span>款目录机型</span><span class="en-status">${e.status}</span></p>
      </a>`;
    }).join('') : '<div class="placeholder-page glass-card" style="grid-column:1/-1"><h2>未找到匹配发动机</h2><p>换个关键词,或清除类型 / 厂商筛选。</p></div>';
  }

  const onInput = () => { query = input.value; draw(); };
  input.addEventListener('input', onInput);
  const onFilter = (e) => {
    const b = e.target.closest('[data-type],[data-maker]');
    if (!b) return;
    if (b.dataset.type !== undefined) type = b.dataset.type; else maker = b.dataset.maker;
    container.querySelectorAll('[data-type]').forEach((x) => x.classList.toggle('on', x.dataset.type === type));
    container.querySelectorAll('[data-maker]').forEach((x) => x.classList.toggle('on', x.dataset.maker === maker));
    draw();
  };
  container.querySelector('.en-toolbar').addEventListener('click', onFilter);
  draw();
}

/* ============================================================ 详情 */

function renderDetail(container, e, apps) {
  const isFan = e.type === 'turbofan';
  const realApps = apps.filter((a) => REAL.has(a.id));
  const dimApps = apps.filter((a) => !REAL.has(a.id));
  const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  container.innerHTML = `
  <div class="container">
    <a class="ap-back" href="#/engines">← 返回发动机图鉴</a>
    <header class="en-hero glass-card hud-frame">
      <span class="en-hero-icon">${typeIcon(e.type)}</span>
      <div class="en-hero-main">
        <p class="en-hero-en">${e.makerEn || ''} · ${TYPE_LABEL[e.type]}</p>
        <h2>${e.name}${e.approx ? ' <i class="cmp-approx">约</i>' : ''}</h2>
        <div class="hero-chips">
          <span class="chip">${e.maker}</span>
          <span class="chip">${e.status}</span>
          ${e.year ? `<span class="chip">约 ${e.year} 年投用</span>` : ''}
          <span class="chip"><span>装备</span> ${apps.length} <span>款机型</span></span>
        </div>
      </div>
    </header>
    <div class="en-detail">
      <div class="en-detail-main">
        <section class="glass-card en-panel">
          <p class="en-desc">${e.desc}</p>
          ${(e.facts || []).length ? `<div class="en-facts">${e.facts.map((f) => `<p class="pc-row"><b>★</b><span>${f}</span></p>`).join('')}</div>` : ''}
        </section>
        <section class="glass-card en-panel">
          <h3 class="section-title">主要参数<span class="sub">规格为公开资料典型值</span></h3>
          <table class="param-table en-table">
            ${row(isFan ? '起飞推力' : '起飞功率', e.thrust || e.power ? `${e.thrust || e.power} ${isFan ? 'kN' : 'kW'}` : '—(研制中)')}
            ${isFan ? row('涵道比', e.bpr || '—') : ''}
            ${isFan ? row('风扇直径', e.fan ? `${e.fan} m` : '—') : row('螺旋桨', e.prop || '—')}
            ${row('投用年份', e.year ? `约 ${e.year} 年` : '—')}
            ${row('状态', e.status)}
          </table>
        </section>
      </div>
      <aside class="en-detail-side">
        <section class="glass-card en-panel">
          <h3 class="section-title">装备机型<span class="sub">来自机型目录</span></h3>
          ${apps.length ? `
          ${realApps.length ? `<div class="en-apps-list">${realApps.map((a) => `
            <a class="en-app glass-card" href="#/aircraft/${a.id}" title="进入 3D 查看页"><img src="assets/thumbs/${a.id}.webp" alt="" loading="lazy" decoding="async" width="640" height="400"><span>${a.cn}</span></a>`).join('')}</div>` : ''}
          ${dimApps.length ? `<p class="en-apps-dim"><span>暂无 3D 模型</span>${dimApps.map((a) => `<span class="en-app dim" title="该机型暂无 3D 模型">${a.cn}</span>`).join('')}</p>` : ''}`
            : '<p class="v-tip">机型目录中暂无装备该发动机的机型。</p>'}
          <p class="v-tip en-more">${realApps.length ? `<span>其中 ${realApps.length} 款可进入 3D 机库查看。</span>` : ''}<a class="pc-pill" href="#/timeline">在时间线上查看这些机型 →</a></p>
        </section>
      </aside>
    </div>
  </div>`;
}
