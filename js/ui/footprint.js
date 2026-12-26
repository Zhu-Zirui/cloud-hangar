/**
 * ui/footprint.js — 飞行足迹(#/footprint,P16)
 * 在机场图鉴同一张中国轮廓示意地图上给"去过的机场"打点:点击即打卡/取消,
 * 统计覆盖省份、七大地理分区、四个直辖市、四至机场与最远航段,并给出旅客等级。
 * 进度存 cav3d.visitedAirports(随个人中心的进度导出/导入一并带走)。
 * 不依赖 three;地图缩放平移沿用 airports.js 的 .ap-map 事件委托。
 */
import { storeGet, storeSet } from '../core/store.js';
import { t, pickName } from '../core/i18n.js';
import { checkAchievements } from './game.js';
import { apKey, airportExtremes, footprintStats, REGIONS, MUNICIPALITIES } from './geo.js';
import { mapShell } from './chinaMap.js';
import { toXY, PROV_ORDER } from './airports.js';

/* 旅客等级:按打卡机场数晋级 */
const LEVELS = [
  [0, '廊桥新客'],
  [5, '常旅客'],
  [15, '银卡旅客'],
  [30, '金卡旅客'],
  [60, '白金旅客'],
  [100, '荣誉机长'],
];

function levelOf(n) {
  let idx = 0;
  for (let k = 0; k < LEVELS.length; k++) if (n >= LEVELS[k][0]) idx = k;
  return { idx, name: LEVELS[idx][1], next: LEVELS[idx + 1] || null, base: LEVELS[idx][0] };
}

export function render(container) {
  let disposed = false;
  container.innerHTML = `
  <div class="container">
    <section class="page-head">
      <h1 class="section-title">飞行足迹 <span class="sub">FOOTPRINT · 在地图上点亮你去过的机场</span></h1>
      <p class="ap-sub">点击机场打点即可打卡,再点一次取消。足迹只保存在本机浏览器,可在个人中心导出备份。</p>
    </section>
    <div class="fp-stats" id="fp-stats"></div>
    <div class="fp-layout">
      <div id="fp-map" class="anim-fade-up"></div>
      <aside class="fp-side">
        <section class="glass-card fp-panel">
          <h3>旅客等级</h3>
          <div id="fp-level"></div>
        </section>
        <section class="glass-card fp-panel">
          <h3>打卡挑战</h3>
          <div id="fp-tasks"></div>
        </section>
        <section class="glass-card fp-panel">
          <h3>省份覆盖 <span class="v-chip" id="fp-prov-n"></span></h3>
          <div class="fp-prov" id="fp-prov"></div>
        </section>
        <section class="glass-card fp-panel">
          <h3>快速打卡</h3>
          <select class="lv-select" id="fp-quick" aria-label="选择机场打卡"></select>
        </section>
        <section class="glass-card fp-panel">
          <h3>我的足迹 <span class="v-chip" id="fp-list-n"></span></h3>
          <div class="fp-list" id="fp-list"></div>
          <button class="btn btn-ghost btn-sm" id="fp-clear" type="button">清空足迹</button>
        </section>
      </aside>
    </div>
  </div>`;

  const $ = (sel) => container.querySelector(sel);
  const statsEl = $('#fp-stats');
  const mapEl = $('#fp-map');
  const levelEl = $('#fp-level');
  const tasksEl = $('#fp-tasks');
  const provEl = $('#fp-prov');
  const provNEl = $('#fp-prov-n');
  const listEl = $('#fp-list');
  const listNEl = $('#fp-list-n');
  const quick = $('#fp-quick');

  let list = [];
  let byKey = new Map();
  let extremes = [];
  let dotPos = [];                       // 机场点在地图坐标系里的位置(就近命中用)
  const visited = new Set(storeGet('visitedAirports', []) || []);

  const provIndex = (p) => {
    const i = PROV_ORDER.indexOf(p);
    return i < 0 ? 999 : i;
  };

  function mapInner() {
    dotPos = [];
    return list.map((a) => {
      if (!Array.isArray(a.coord)) return '';
      const [x, y] = toXY(a.coord[0], a.coord[1]);
      const id = apKey(a);
      const code = a.iata || a.icao || '';
      dotPos.push({ id, x, y });
      return `<g class="fp-dot${visited.has(id) ? ' on' : ''}" data-id="${id}" tabindex="0" role="button"
                aria-pressed="${visited.has(id)}" aria-label="${a.cn}">
          <title>${a.cn}${code ? ` · ${code}` : ''}(点击打卡 / 取消)</title>
          <circle class="halo" cx="${x}" cy="${y}" r="9"/>
          <circle class="core" cx="${x}" cy="${y}" r="3.4"/>
          <text class="fp-lbl" x="${x + 9}" y="${y + 4}">${code}</text>
        </g>`;
    }).join('');
  }

  function save() {
    storeSet('visitedAirports', [...visited]);
  }

  function toggle(id) {
    const ap = byKey.get(id);
    if (!ap) return;
    if (visited.has(id)) visited.delete(id); else visited.add(id);
    save();
    const g = mapEl.querySelector(`.fp-dot[data-id="${CSS.escape(id)}"]`);
    if (g) { g.classList.toggle('on', visited.has(id)); g.setAttribute('aria-pressed', String(visited.has(id))); }
    drawPanels();
    checkAchievements().catch(() => {}); // 足迹类徽章在此补检并弹 toast
  }

  function drawPanels() {
    const st = footprintStats(list, [...visited]);
    const allProv = new Set(list.map((a) => a.province).filter(Boolean)).size;

    /* 概览 */
    /* 概览(前两项点击滚动到对应面板;不用页内锚点,hash 一变会触发路由跳走) */
    const tiles = [
      ['到访机场', `${st.seen.length}`, `/ ${list.length}`, '#fp-list'],
      ['覆盖省份', `${st.provs.size}`, `/ ${allProv}`, '#fp-prov'],
      ['走遍地区', `${st.regions.size}`, `/ ${REGIONS.length}`, '#fp-tasks'],
    ];
    statsEl.innerHTML = tiles.map(([k, v, sub, target]) => `
      <button type="button" class="fp-stat glass-card" data-goto="${target}">
        <span class="fp-stat-v">${v}<small>${sub}</small></span><span class="fp-stat-k">${k}</span>
      </button>`).join('') + `
      <div class="fp-stat glass-card">
        <span class="fp-stat-v">${st.far ? `${Math.round(st.far.km).toLocaleString()}<small> km</small>` : '—'}</span>
        <span class="fp-stat-k">最远航段<i>${st.far ? `<span title="${st.far.a.cn} ↔ ${st.far.b.cn}">${st.far.a.iata || st.far.a.icao} ↔ ${st.far.b.iata || st.far.b.icao}</span>` : ''}</i></span>
      </div>`;

    /* 等级 */
    const lv = levelOf(st.seen.length);
    const span = lv.next ? lv.next[0] - lv.base : 1;
    const pct = lv.next ? Math.min(100, ((st.seen.length - lv.base) / span) * 100) : 100;
    levelEl.innerHTML = `
      <div class="fp-level-name">${lv.name}</div>
      <div class="g-bar"><i style="width:${pct}%"></i></div>
      <p class="v-tip" style="margin-top:8px">${lv.next
        ? `已打卡 ${st.seen.length} 座,再打卡 ${lv.next[0] - st.seen.length} 座晋升「${lv.next[1]}」`
        : '已到最高等级,足迹遍布神州!'}</p>`;

    /* 挑战:四至 / 直辖市 / 七大地区 */
    const quadHit = extremes.filter((e) => visited.has(apKey(e.ap))).length;
    const regHit = REGIONS.filter((r) => st.regions.has(r)).length;
    tasksEl.innerHTML = `
      <div class="fp-task">
        <b>四至机场 <span class="v-chip">${quadHit} / 4</span></b>
        <div class="fp-task-items">${extremes.map((e) => `
          <button type="button" class="fp-task-item${visited.has(apKey(e.ap)) ? ' on' : ''}" data-id="${apKey(e.ap)}"
                  title="${e.ap.cn}(点击打卡 / 取消)"><i>${e.label}</i>${e.ap.iata || e.ap.icao}</button>`).join('')}
        </div>
      </div>
      <div class="fp-task">
        <b>四个直辖市 <span class="v-chip">${st.munis.length} / 4</span></b>
        <div class="fp-task-items">${MUNICIPALITIES.map((p) => `
          <span class="fp-task-item${st.munis.includes(p) ? ' on' : ''}"><i>${p}</i>${st.munis.includes(p) ? '✓' : '—'}</span>`).join('')}
        </div>
      </div>
      <div class="fp-task">
        <b>七大地理分区 <span class="v-chip">${regHit} / ${REGIONS.length}</span></b>
        <div class="fp-task-items">${REGIONS.map((r) => `
          <span class="fp-task-item${st.regions.has(r) ? ' on' : ''}"><i>${r}</i>${st.regions.has(r) ? '✓' : '—'}</span>`).join('')}
        </div>
      </div>
      <p class="v-tip">四至机场按图鉴收录机场的基准点坐标取最北 / 最南 / 最东 / 最西,坐标为近似值。</p>`;

    /* 省份覆盖 */
    const byProv = new Map();
    for (const a of list) {
      const p = a.province || '其他';
      if (!byProv.has(p)) byProv.set(p, { total: 0, hit: 0 });
      const rec = byProv.get(p);
      rec.total++;
      if (visited.has(apKey(a))) rec.hit++;
    }
    const provs = [...byProv.keys()].sort((p, q) => provIndex(p) - provIndex(q));
    provNEl.textContent = `${st.provs.size} / ${allProv}`;
    provEl.innerHTML = provs.map((p) => {
      const rec = byProv.get(p);
      return `<span class="fp-prov-chip${rec.hit ? ' on' : ''}${rec.hit === rec.total ? ' full' : ''}" title="${t(p)} ${rec.hit}/${rec.total}">${p}<i>${rec.hit}/${rec.total}</i></span>`;
    }).join('');

    /* 我的足迹 */
    const seen = st.seen.slice().sort((p, q) => provIndex(p.province) - provIndex(q.province) || String(p.pinyin || p.cn).localeCompare(String(q.pinyin || q.cn), 'zh'));
    listNEl.textContent = t(`${seen.length} 座机场`);   // 渲染后才赋值,走代码级翻译;写"座机场"以免套上座位数的"{} 座"
    listEl.innerHTML = seen.length ? seen.map((a) => `
      <span class="fp-chip"><a href="#/airports/${apKey(a)}" title="查看机场详情">${a.iata || a.icao || a.cn} ${pickName(a.cn)}</a>
        <button type="button" data-id="${apKey(a)}" aria-label="取消打卡" title="取消打卡">✕</button></span>`).join('')
      : '<p class="v-tip">还没有足迹。点击地图上的机场,或在上方"快速打卡"里选择去过的机场。</p>';

    /* 快速打卡下拉:已打卡项打勾 */
    for (const opt of quick.options) opt.textContent = opt.textContent.replace(/ ✓$/, '') + (opt.value && visited.has(opt.value) ? ' ✓' : '');
  }

  /* 交互:挑战项 / 列表移除 / 概览卡(事件委托) */
  const onClick = (e) => {
    if (e.target.closest('#fp-map')) return;       // 地图区域(含选择框)由 onMapClick 处理
    hidePicker();
    const go = e.target.closest('[data-goto]');
    if (go) { const el = container.querySelector(go.dataset.goto); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const rm = e.target.closest('#fp-list [data-id], #fp-tasks [data-id]');
    if (rm) { toggle(rm.dataset.id); }
  };
  container.addEventListener('click', onClick);

  /* 地图点击:就近命中。机场点只有几像素大,京津冀 / 长三角 / 珠三角的点彼此挨着,
     "最上层的那个"未必是想点的那个 —— 取点击处附近最近的机场;若几座距离相近则弹选择框。
     (拖拽平移后的点击由 airports.js 的捕获监听吞掉,不会走到这里) */
  function onMapClick(e) {
    const svg = mapEl.querySelector('.ap-map');
    if (!svg || e.target.closest('.fp-picker')) return;
    const r = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const sx = vb.x + ((e.clientX - r.left) / r.width) * vb.width;
    const sy = vb.y + ((e.clientY - r.top) / r.height) * vb.height;
    const tol = Math.min(14, Math.max(4, (12 * vb.width) / r.width)); // 命中半径约 12px,随缩放折算成地图坐标
    const near = dotPos
      .map((p) => ({ ...p, d: Math.hypot(p.x - sx, p.y - sy) }))
      .filter((p) => p.d <= tol)
      .sort((a, b) => a.d - b.d);
    hidePicker();
    if (!near.length) return;
    if (near.length === 1 || near[0].d + 5 < near[1].d) { toggle(near[0].id); return; }
    showPicker(near.slice(0, 6), e.clientX, e.clientY);
  }
  mapEl.addEventListener('click', onMapClick);

  /* 选择框:列出点击处附近的机场,点哪座打哪座 */
  let picker = null;
  function hidePicker() { if (picker) { picker.remove(); picker = null; } }
  function showPicker(items, cx, cy) {
    hidePicker();
    picker = document.createElement('div');
    picker.className = 'fp-picker glass-card';
    picker.innerHTML = `<div class="fp-picker-tip">这里有几座机场,选一座打卡:</div>${items.map((p) => {
      const a = byKey.get(p.id);
      const on = visited.has(p.id);
      return `<button type="button" data-id="${p.id}"><i class="${on ? 'on' : ''}"></i>${a.iata || a.icao || a.cn}<span>${a.cn}</span></button>`;
    }).join('')}`;
    const host = mapEl.querySelector('.ap-map-wrap').getBoundingClientRect();
    picker.style.left = `${Math.max(8, cx - host.left)}px`;
    picker.style.top = `${Math.max(8, cy - host.top)}px`;
    mapEl.querySelector('.ap-map-wrap').appendChild(picker);
    picker.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-id]');
      if (b) { toggle(b.dataset.id); hidePicker(); }
    });
  }
  document.addEventListener('pointerdown', onDocDown, true);
  function onDocDown(e) { if (picker && !e.target.closest('.fp-picker')) hidePicker(); }

  /* 键盘:聚焦到机场点后按回车 / 空格打卡 */
  const onKey = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const dot = e.target.closest('.fp-dot');
    if (dot && dot.dataset.id) { e.preventDefault(); toggle(dot.dataset.id); }
  };
  container.addEventListener('keydown', onKey);
  const onQuick = () => { if (quick.value && !visited.has(quick.value)) toggle(quick.value); };
  quick.addEventListener('change', onQuick);
  const onClear = () => {
    if (!visited.size) return;
    if (!confirm(t('确定清空全部飞行足迹?此操作不可撤销。'))) return;
    visited.clear();
    save();
    for (const g of mapEl.querySelectorAll('.fp-dot.on')) { g.classList.remove('on'); g.setAttribute('aria-pressed', 'false'); }
    drawPanels();
  };
  $('#fp-clear').addEventListener('click', onClear);

  /* 数据 */
  fetch(new URL('../../data/airports.json', import.meta.url))
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => {
      if (disposed) return;
      list = data.airports || [];
      byKey = new Map(list.map((a) => [apKey(a), a]));
      extremes = airportExtremes(list);
      mapEl.innerHTML = mapShell({ inner: mapInner() });
      quick.innerHTML = '<option value="">选择去过的机场…</option>' + PROV_ORDER.map((p) => {
        const items = list.filter((a) => a.province === p)
          .sort((x, y) => String(x.pinyin || x.cn).localeCompare(String(y.pinyin || y.cn), 'zh'));
        return items.length ? `<optgroup label="${p}">${items.map((a) => `<option value="${apKey(a)}">${pickName(a.cn)}${a.iata ? ` ${a.iata}` : ''}</option>`).join('')}</optgroup>` : '';
      }).join('');
      drawPanels();
    })
    .catch((err) => {
      console.error('[footprint] 机场数据加载失败:', err);
      mapEl.innerHTML = `<div class="viewer-error glass-card">机场数据加载失败,请刷新重试。</div>`;
    });

  return () => {
    disposed = true;
    hidePicker();
    container.removeEventListener('click', onClick);
    container.removeEventListener('keydown', onKey);
    mapEl.removeEventListener('click', onMapClick);
    document.removeEventListener('pointerdown', onDocDown, true);
    quick.removeEventListener('change', onQuick);
  };
}
