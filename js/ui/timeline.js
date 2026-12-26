/**
 * ui/timeline.js — 客机进化时间线(#/timeline,P16)
 * 数据源 data/aircraft-catalog.json(78 款 × 12 厂商),按首飞年份排成"厂商泳道"时间线:
 * 每个厂商一行,点 = 机型(按首飞年份定位),有真实 3D 模型的机型高亮;
 * 下方"参数演化"散点图展示座位数 / 航程等指标随年份的变化与历史上限包络。
 * 点击机型出详情卡,可跳 3D 机库 / 发动机图鉴 / 机型对比。不依赖 three。
 */
import { loadCatalog, loadEngines, matchEngines } from './engineMap.js';
import { GLB_IDS } from '../engine/glbVariants.js';
import { t } from '../core/i18n.js';

const REAL = new Set(GLB_IDS);
const PX_YEAR = 22;          // 每年的横向像素
const LANE_H = 56;           // 泳道高度:上标签带 / 圆点带 / 下标签带
const LANE_MID = 28;         // 圆点带中心的纵向位置(独占中间带,标签永远压不到圆点)
const ROW_Y = [2, 36];       // 上 / 下两条标签带的纵向位置
const CHART_H = 180;         // 参数演化图高度

/* 厂商配色(与机型目录的 oem 字段一一对应;键为简中源文案) */
const OEM_COLOR = {
  波音: '#38bdf8', 空客: '#fbbf24', 巴航工业: '#34d399', ATR: '#f472b6',
  德哈维兰加拿大: '#a78bfa', 中国商飞: '#f87171', 麦道: '#fb923c', 图波列夫: '#4ade80',
  安东诺夫: '#22d3ee', 伊柳申: '#e879f9', 苏霍伊: '#facc15', 其他经典: '#94a3b8',
};

const METRICS = [
  { key: 'seats', label: '两级座位', unit: '座' },
  { key: 'range', label: '最大航程', unit: 'km' },
  { key: 'span', label: '翼展', unit: 'm' },
  { key: 'mtow', label: 'MTOW', unit: 't' },
];

/* 无 3D 模型机型的占位剪影(自绘内联 SVG,客机俯视) */
const SILHOUETTE = `<svg viewBox="0 0 96 72" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
  <path d="M48 3 C49.6 3 50.8 6.5 51 12 L51 38 L51.6 58 L49.6 67 L48 69 L46.4 67 L44.4 58 L45 38 L45 12 C45.2 6.5 46.4 3 48 3 Z"/>
  <path d="M45.6 31 L9 45 L9 49 L45.6 39 Z"/><path d="M50.4 31 L87 45 L87 49 L50.4 39 Z"/>
  <path d="M46.4 57 L34 64 L34 66.5 L46.4 62.5 Z"/><path d="M49.6 57 L62 64 L62 66.5 L49.6 62.5 Z"/>
</svg>`;

let oemFilter = '';
let onlyReal = false;
let metric = 'seats';

export function render(container) {
  let disposed = false;
  let list = [];
  let engines = [];
  let X = (y) => y;

  container.innerHTML = `
  <div class="container">
    <section class="page-head">
      <h1 class="section-title">客机进化时间线 <span class="sub" id="tl-sub">TIMELINE · …</span></h1>
      <p class="ap-sub">每一行是一家厂商,每一个点是一款机型,横轴是首飞年份。亮色点可以直接进入 3D 机库,点击任意机型查看详情。</p>
    </section>
    <div class="tl-toolbar glass-card">
      <div class="en-filters" id="tl-oems" role="group" aria-label="按厂商筛选"></div>
      <label class="switch"><input type="checkbox" id="tl-real"><span class="slider"></span>只看有 3D 模型的机型</label>
      <label class="tl-metric-pick"><span>参数演化</span><select class="lv-select" id="tl-metric" aria-label="选择演化指标"></select></label>
    </div>
    <div class="tl-scroll glass-card anim-fade-up" id="tl-scroll"></div>
    <p class="v-tip tl-hint">横向滚动查看全部年份;悬停机型点显示全称与首飞年份。</p>
    <section id="tl-detail" class="anim-fade-up"></section>
    <p class="cmp-note">首飞年份与参数为公开资料整理的参考值(标「约」者含未核实数值),以厂商官方资料为准。</p>
  </div>`;

  const scroll = container.querySelector('#tl-scroll');
  const detail = container.querySelector('#tl-detail');
  const selMetric = container.querySelector('#tl-metric');
  selMetric.innerHTML = METRICS.map((m) => `<option value="${m.key}">${m.label}(${m.unit})</option>`).join('');
  selMetric.value = metric;

  Promise.all([loadCatalog(), loadEngines().catch(() => [])])
    .then(([catalog, eng]) => {
      if (disposed) return;
      list = catalog.slice().sort((a, b) => a.first - b.first || a.cn.localeCompare(b.cn, 'zh'));
      engines = eng;
      const oems = [...new Set(list.map((a) => a.oem))];
      const years = list.map((a) => a.first);
      const y0 = Math.floor(Math.min(...years) / 10) * 10;         // 从最早首飞年份所在的整十年起(不留空白年代)
      const y1 = Math.ceil(Math.max(...years) / 10) * 10;          // 补齐到整十年
      X = (y) => (y - y0) * PX_YEAR;
      const tw = X(y1);
      const decades = [];
      for (let d = y0 + 10; d <= y1; d += 10) decades.push(d);

      /* 渲染后才赋值的文本不经过整页翻译,走代码级 t() */
      container.querySelector('#tl-sub').textContent = t(`TIMELINE · ${list.length} 款机型 · ${oems.length} 家厂商 · ${Math.min(...years)}—${Math.max(...years)}`);

      /* 厂商筛选 */
      const oemBox = container.querySelector('#tl-oems');
      oemBox.innerHTML = `<button type="button" class="v-chip btn-like" data-oem="">全部厂商</button>${oems.map((o) => `
        <button type="button" class="v-chip btn-like" data-oem="${o}"><i style="background:${OEM_COLOR[o] || '#94a3b8'}"></i>${o}</button>`).join('')}`;

      /* 泳道 + 标签排布:先用估算宽度排一版,量到真实宽度后若有出入再重排一次(字体不同也不压字) */
      const lanesHTML = (widths) => `
        <div class="tl-grid" id="tl-grid" style="--tw:${tw}px;--dx:${X(decades[0])}px;--dw:${PX_YEAR * 10}px">
          <div class="tl-corner"><span>厂商</span><i>首飞年份 →</i></div>
          <div class="tl-axis">${decades.map((d) => `<span class="tl-tick" style="left:${X(d)}px"><i></i>${d}</span>`).join('')}</div>
          ${oems.map((o) => {
            const lane = layoutLane(list.filter((a) => a.oem === o), X, widths);
            const color = OEM_COLOR[o] || '#94a3b8';
            return `
          <div class="tl-lane-name" data-oem="${o}"><i style="background:${color}"></i><span>${o}</span><b>${lane.length}</b></div>
          <div class="tl-lane" data-oem="${o}">${lane.map((it) => itemHTML(it, color)).join('')}</div>`;
          }).join('')}
          <div class="tl-lane-name tl-lane-chart"><span>参数演化</span><b id="tl-max"></b></div>
          <div class="tl-metric" id="tl-metric-chart"></div>
        </div>`;
      scroll.innerHTML = lanesHTML();
      const widths = new Map([...scroll.querySelectorAll('.tl-item')].map((el) => [el.dataset.id, el.offsetWidth]));
      if ([...widths].some(([id, w]) => Math.abs(w - estWidth(list.find((a) => a.id === id))) > 1)) {
        scroll.innerHTML = lanesHTML(widths);
      }
      drawChart();
      applyFilter();
      showDetail(list.find((a) => a.id === 'conc') || list[0]);   // 默认展示一个有代表性的机型
    })
    .catch((err) => {
      console.error('[timeline] 数据加载失败:', err);
      scroll.innerHTML = `<div class="viewer-error glass-card">机型目录加载失败,请刷新重试。</div>`;
    });

  /** 标签宽度估算(大写字母 / 数字 / 小写 / 连字符),仅用于首版排布,随后以实测宽度为准 */
  function estWidth(a) {
    const chars = [...a.model];
    return chars.reduce((w, ch) => w + (/[A-Z0-9]/.test(ch) ? 8.2 : /[a-z]/.test(ch) ? 6.6 : 4.6), 0) + 12 + (a.approx ? 9 : 0);
  }

  /** 泳道内标签排布:上 / 下两条标签带交错,放不下则右移并用引线连回圆点,保证同带标签前后不互相压字 */
  function layoutLane(items, X, widths = null) {
    const pts = items.map((a) => ({ a, x: X(a.first), dy: 0 }));
    /* 首飞年份相同(横向不到一个点宽)的机型:圆点在点带内上下错开,避免完全叠在一起 */
    for (let i = 0; i < pts.length;) {
      let j = i + 1;                               // 相邻点距不足一个点宽的归为一簇 [i, j)
      while (j < pts.length && pts[j].x - pts[j - 1].x < 9) j++;
      const n = j - i;
      if (n > 1) for (let k = i; k < j; k++) pts[k].dy = (k - i - (n - 1) / 2) * 8;   // 点宽 8px:同簇恰好上下相接
      i = j;
    }
    const lastR = [-Infinity, -Infinity];
    return pts.map(({ a, x, dy }) => {
      const w = widths ? widths.get(a.id) : estWidth(a);
      let row = lastR[0] <= lastR[1] ? 0 : 1;
      if (lastR[row] > x + 10) row = 1 - row;
      const lx = Math.max(x + 10, lastR[row] + 6);
      lastR[row] = lx + w;
      return { a, x, y: ROW_Y[row], lead: lx - (x + 10), dy };
    });
  }

  /**
   * 圆点落在首飞年份上(泳道中线);标签在上 / 下两条带里,右移的标签用「横线 + 竖线」连回圆点。
   * 圆点 / 引线是不可点的装饰,按钮只包住标签本身(不会被邻项的盒子挡住)。
   */
  function itemHTML({ a, x, y, lead, dy }, color) {
    const real = REAL.has(a.id);
    const mid = y + 9;                                   // 标签中线
    const cy = LANE_MID + (dy || 0);                     // 圆点中心(同簇内上下错开)
    const up = mid < cy;                                 // 上带:竖线向上连;下带:向下连
    const vTop = up ? mid : cy + 4;                      // 竖线:从标签中线一侧连到圆点边缘
    return `<span class="tl-mark${real ? ' real' : ''}" style="left:${x}px;top:${cy - 4}px;background:${color}"></span>
      ${lead > 2 ? `<i class="lead" style="left:${x + 5}px;top:${mid}px;width:${lead}px"></i>
      <i class="lead v" style="left:${x + 3.5}px;top:${vTop}px;height:${Math.abs((up ? cy - 4 : mid) - vTop)}px"></i>` : ''}
      <button type="button" class="tl-item${real ? ' real' : ''}" data-id="${a.id}" style="left:${x + 10 + lead}px;top:${y}px" title="${a.cn} · 首飞 ${a.first} 年${real ? ' · 可进入 3D 机库' : ''}">
        <span class="lbl">${a.model}${a.approx ? '<sup>约</sup>' : ''}</span>
      </button>`;
  }

  /** 参数演化:散点 + 历史上限包络(同一横轴) */
  function drawChart() {
    const m = METRICS.find((x) => x.key === metric);
    const box = container.querySelector('#tl-metric-chart');
    if (!box) return;
    const tw = container.querySelector('#tl-grid').style.getPropertyValue('--tw').replace('px', '');
    const vals = list.map((a) => Number(a[m.key]) || 0);
    const max = Math.max(...vals);
    const y = (v) => CHART_H - 16 - (v / max) * (CHART_H - 36);
    let run = 0;
    const env = list.map((a) => { run = Math.max(run, Number(a[m.key]) || 0); return `${X(a.first)},${y(run)}`; }).join(' ');
    box.innerHTML = `
      <svg viewBox="0 0 ${tw} ${CHART_H}" width="${tw}" height="${CHART_H}" role="img" aria-label="${m.label}随首飞年份的变化">
        <polyline class="tl-env" points="${env}"/>
        ${list.map((a, i) => `<circle class="tl-dot${REAL.has(a.id) ? ' real' : ''}" data-id="${a.id}" cx="${X(a.first)}" cy="${y(vals[i])}" r="${REAL.has(a.id) ? 4.5 : 3}" fill="${OEM_COLOR[a.oem] || '#94a3b8'}"><title>${a.cn} · 首飞 ${a.first} 年 · ${m.label} ${Number(a[m.key]).toLocaleString()} ${m.unit}</title></circle>`).join('')}
      </svg>`;
    const maxEl = container.querySelector('#tl-max');
    if (maxEl) maxEl.textContent = t(`上限 ${max.toLocaleString()} ${m.unit}`);
  }

  function applyFilter() {
    const grid = container.querySelector('#tl-grid');
    if (!grid) return;
    grid.classList.toggle('only-real', onlyReal);
    for (const el of grid.querySelectorAll('[data-oem]')) el.classList.toggle('off', !!oemFilter && el.dataset.oem !== oemFilter);
    container.querySelectorAll('#tl-oems [data-oem]').forEach((b) => b.classList.toggle('on', b.dataset.oem === oemFilter));
  }

  /** 详情卡:缩略图 / 剪影 + 关键参数 + 跳转 */
  function showDetail(a) {
    if (!a) return;
    const real = REAL.has(a.id);
    const mm = matchEngines(engines, a);
    const spec = (k, v) => `<li><span>${k}</span><b>${v}</b></li>`;
    const enginesHtml = mm.length
      ? mm.map((e) => `<a class="pc-pill" href="#/engines/${e.id}" title="查看发动机详情">${e.name}</a>`).join(' ')
      : '<span class="v-tip">—</span>';
    detail.innerHTML = `
    <article class="tl-detail glass-card hud-frame">
      <div class="tl-detail-art${real ? '' : ' no-model'}">${real
        ? `<a href="#/aircraft/${a.id}" title="进入 3D 查看页"><img src="assets/thumbs/${a.id}.webp" alt="" decoding="async" width="640" height="400"></a>`
        : SILHOUETTE}</div>
      <div class="tl-detail-main">
        <p class="tl-detail-en">${a.oem} · ${a.status}</p>
        <h3>${a.cn}<span class="sub">#${a.model}</span>${a.approx ? ' <i class="cmp-approx">约</i>' : ''}</h3>
        <p class="tl-detail-year">首飞于 <b>${a.first}</b> 年</p>
        <ul class="da-specs">
          ${spec('机身长', `${a.length.toFixed(2)} m`)}
          ${spec('翼展', `${a.span.toFixed(2)} m`)}
          ${spec('两级座位', a.seats)}
          ${spec('最大航程', `${a.range.toLocaleString()} km`)}
          ${spec('巡航', a.cruise)}
        </ul>
        <p class="tl-detail-eng"><span>发动机</span> ×${a.engineCount} ${enginesHtml}</p>
        <div class="da-actions">
          ${real ? `<a class="btn btn-primary btn-sm" href="#/aircraft/${a.id}">进入 3D 机库 →</a>` : '<span class="v-chip">暂无 3D 模型</span>'}
          <a class="btn btn-ghost btn-sm" href="#/compare">机型对比</a>
        </div>
      </div>
    </article>`;
  }

  /* 交互 */
  const onClick = (e) => {
    const om = e.target.closest('#tl-oems [data-oem]');
    if (om) { oemFilter = om.dataset.oem; applyFilter(); return; }
    const it = e.target.closest('.tl-item, .tl-dot');
    if (it && it.dataset.id) {
      showDetail(list.find((a) => a.id === it.dataset.id));
      if (it.classList.contains('tl-dot')) detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };
  container.addEventListener('click', onClick);
  const onReal = (e) => { onlyReal = !!e.target.checked; applyFilter(); };
  container.querySelector('#tl-real').addEventListener('change', onReal);
  const onMetric = () => { metric = selMetric.value; drawChart(); };
  selMetric.addEventListener('change', onMetric);

  return () => {
    disposed = true;
    container.removeEventListener('click', onClick);
  };
}
