/**
 * ui/range.js — 航程圈(#/range,P16)
 * 选机型 + 出发机场,在机场图鉴同一张示意地图上画出"航程圈"(球面等距圈);
 * 可再选一款机型对比圈的大小。选了到达机场即做"航线检查":大圆距离 vs 航程给出
 * 能否直飞、余量与按巡航速度估算的飞行时间,并列出目录里能完成这条航线的机型。
 * 航程取 data/aircraft-catalog.json 的典型满客航程(公开资料参考值),仅作示意。
 * 不依赖 three;地图缩放平移沿用 airports.js 的 .ap-map 事件委托。
 */
import { GLB_IDS } from '../engine/glbVariants.js';
import { gcKm, ringPoints, pathPoints, cruiseKmh, apKey } from './geo.js';
import { mapShell, linePoints } from './chinaMap.js';
import { toXY, PROV_ORDER } from './airports.js';
import { pickName, t } from '../core/i18n.js';

const REAL = new Set(GLB_IDS);
const DEFAULT_VIEW = '0 0 560 570';

/** 折线跨越 ±180° 经线时切段,避免横穿整张地图(大航程圈从较高纬度出发时会绕过反经线) */
function splitWrap(pts) {
  const segs = [];
  let cur = [];
  for (const p of pts) {
    if (cur.length && Math.abs(p[0] - cur[cur.length - 1][0]) > 180) { segs.push(cur); cur = []; }
    cur.push(p);
  }
  if (cur.length > 1) segs.push(cur);
  return segs;
}

/** 航程圈:完全落在地图内用可填充的多边形,跨反经线则退化为不填充的折线段 */
function ringSVG(center, radiusKm, cls) {
  const pts = ringPoints(center, radiusKm, 140);
  const wrapped = pts.some((p, i) => i && Math.abs(p[0] - pts[i - 1][0]) > 180);
  if (!wrapped) return `<polygon class="rg-ring ${cls}" points="${linePoints(pts)}"/>`;
  return splitWrap(pts).map((s) => `<polyline class="rg-ring ${cls} wrap" points="${linePoints(s)}"/>`).join('');
}

const byPinyin = (x, y) => String(x.pinyin || x.cn).localeCompare(String(y.pinyin || y.cn), 'zh');

export function render(container) {
  let disposed = false;
  container.innerHTML = `
  <div class="container">
    <section class="page-head">
      <h1 class="section-title">航程圈 <span class="sub">RANGE MAP · 一架飞机从某座机场出发能飞多远</span></h1>
      <p class="ap-sub">选好机型与出发机场,地图上的圈就是它的典型航程范围;再选一架机型可以对比,选了到达机场则做航线检查。</p>
    </section>
    <div class="rg-controls glass-card">
      <label><span>机型</span><select class="lv-select" id="rg-a" aria-label="机型"></select></label>
      <label><span>出发机场</span><select class="lv-select" id="rg-dep" aria-label="出发机场"></select></label>
      <label><span>对比机型(可选)</span><select class="lv-select" id="rg-b" aria-label="对比机型"></select></label>
      <label><span>到达机场(可选)</span><select class="lv-select" id="rg-arr" aria-label="到达机场"></select></label>
    </div>
    <div class="rg-layout">
      <div id="rg-map" class="anim-fade-up"></div>
      <aside class="rg-side anim-fade-up anim-delay-1" id="rg-side"></aside>
    </div>
  </div>`;

  const mapEl = container.querySelector('#rg-map');
  const sideEl = container.querySelector('#rg-side');
  const selA = container.querySelector('#rg-a');
  const selB = container.querySelector('#rg-b');
  const selDep = container.querySelector('#rg-dep');
  const selArr = container.querySelector('#rg-arr');

  let catalog = [];
  let airports = [];
  let byKey = new Map();
  let aId = 'b788';
  let bId = '';
  let dep = 'PEK';
  let arr = '';

  const ac = (id) => catalog.find((x) => x.id === id) || null;
  const ap = (id) => byKey.get(id) || null;

  function draw() {
    const A = ac(aId);
    const B = ac(bId);
    const D = ap(dep);
    const R = ap(arr);
    if (!A || !D) return;

    /* ---- 地图 ---- */
    let inner = '';
    for (const a of airports) {                       // 其余机场:按机型 A 能否直飞着色
      if (!Array.isArray(a.coord)) continue;
      const key = apKey(a);
      if (key === dep || key === arr) continue;
      const [x, y] = toXY(a.coord[0], a.coord[1]);
      const ok = gcKm(D.coord, a.coord) <= A.range;
      inner += `<circle class="rg-ap${ok ? ' in' : ''}" cx="${x}" cy="${y}" r="2.2" data-id="${key}">
        <title>${a.cn}${a.iata ? ` · ${a.iata}` : ''} · ${ok ? '航程之内' : '超出航程'}(点击设为到达机场)</title></circle>`;
    }
    if (B) inner += ringSVG(D.coord, B.range, 'b');
    inner += ringSVG(D.coord, A.range, 'a');
    if (R) {
      inner += `<polyline class="rg-path" points="${linePoints(pathPoints(D.coord, R.coord, 64))}"/>`;
      const [rx, ry] = toXY(R.coord[0], R.coord[1]);
      inner += `<g class="rg-node arr"><circle cx="${rx}" cy="${ry}" r="4.5"/><text x="${rx + 9}" y="${ry + 4}">${R.iata || R.icao}</text></g>`;
    }
    const [dx, dy] = toXY(D.coord[0], D.coord[1]);
    inner += `<g class="rg-node dep"><circle cx="${dx}" cy="${dy}" r="5.5"/><text x="${dx + 10}" y="${dy + 4}">${D.iata || D.icao}</text></g>`;

    /* 重绘前记下当前 viewBox,重绘后还原,下拉换机型不丢失已缩放的视野 */
    const old = mapEl.querySelector('.ap-map');
    const vb = old ? old.getAttribute('viewBox') : null;
    mapEl.innerHTML = mapShell({ inner });
    if (vb && vb !== DEFAULT_VIEW) {
      const svg = mapEl.querySelector('.ap-map');
      if (svg) svg.setAttribute('viewBox', vb);
    }

    /* ---- 侧栏 ---- */
    const card = (X, cls) => `
      <article class="rg-craft ${cls}">
        ${REAL.has(X.id) ? `<a class="rg-thumb" href="#/aircraft/${X.id}" title="进入 3D 查看页"><img src="assets/thumbs/${X.id}.webp" alt="" loading="lazy" decoding="async" width="640" height="400"></a>` : ''}
        <div class="rg-craft-main">
          <b>${X.cn}${X.approx ? ' <i class="cmp-approx">约</i>' : ''}</b>
          <span>航程 <em>${X.range.toLocaleString()} km</em></span>
          <span>巡航 <em>${X.cruise}</em></span>
          <span>两级座位 <em>${X.seats}</em></span>
        </div>
      </article>`;

    const dKm = R ? Math.round(gcKm(D.coord, R.coord)) : 0;
    const verdict = (X) => {
      const margin = X.range - dKm;
      const v = cruiseKmh(X.cruise);
      return `<div class="rg-verdict ${margin >= 0 ? 'ok' : 'no'}">
        <b>${margin >= 0 ? '✓ 可直飞' : '✗ 超出航程'}</b>
        <span>${margin >= 0 ? `余量约 ${margin.toLocaleString()} km` : `还差约 ${(-margin).toLocaleString()} km`}</span>
        ${v ? `<span>按巡航速度估算约 ${(dKm / v).toFixed(1)} 小时</span>` : ''}
      </div>`;
    };

    let side = card(A, 'a') + (B ? card(B, 'b') : '');
    if (R) {
      const can = catalog.filter((x) => x.range >= dKm);
      side += `
      <section class="rg-panel glass-card hud-frame">
        <h3>航线检查</h3>
        <p class="rg-route">${D.iata || D.icao} ${pickName(D.cn)} <i>→</i> ${R.iata || R.icao} ${pickName(R.cn)}</p>
        <p class="rg-dist">大圆距离 <b>${dKm.toLocaleString()}</b> km</p>
        ${verdict(A)}${B ? verdict(B) : ''}
        <details class="rg-capable">
          <summary>目录中可完成这条航线的机型 <span class="v-chip">${can.length} / ${catalog.length}</span></summary>
          <div class="rg-chips">${can.map((x) => (REAL.has(x.id)
            ? `<a class="rg-chip" href="#/aircraft/${x.id}">${x.cn}</a>`
            : `<span class="rg-chip dim">${x.cn}</span>`)).join('')}</div>
        </details>
      </section>`;
    } else {
      const n = airports.filter((a) => Array.isArray(a.coord) && gcKm(D.coord, a.coord) <= A.range).length;
      side += `
      <section class="rg-panel glass-card hud-frame">
        <h3>直飞覆盖</h3>
        <p class="rg-cover">从 ${D.cn} 出发,<b>${A.cn}</b> 可直飞图鉴收录的 <b>${n}</b> / ${airports.length} 座机场。</p>
        <div class="g-bar"><i style="width:${(n / airports.length) * 100}%"></i></div>
        <p class="v-tip" style="margin-top:10px">在地图上点击任意机场,即可把它设为到达机场做航线检查。</p>
      </section>`;
    }
    side += `<section class="rg-legend glass-card">
      <span><i class="ring a"></i>${A.cn}${B ? ` · ${A.range.toLocaleString()} km` : ''}</span>
      ${B ? `<span><i class="ring b"></i>${B.cn} · ${B.range.toLocaleString()} km</span>` : ''}
      <span><i class="dot in"></i>航程之内</span><span><i class="dot"></i>超出航程</span>
    </section>
    <p class="cmp-note rg-note">航程为目录收录的典型满客航程,距离为机场基准点间的大圆距离;实际航线受载重、风、备降场与航路限制,本图仅作示意。</p>`;
    sideEl.innerHTML = side;
  }

  /* 交互:点地图上的机场 → 设为到达机场(再点同一个则取消) */
  const onMapClick = (e) => {
    const c = e.target.closest('.rg-ap');
    if (!c || !c.dataset.id) return;
    arr = arr === c.dataset.id ? '' : c.dataset.id;
    selArr.value = arr;
    draw();
  };
  mapEl.addEventListener('click', onMapClick);
  const onChange = () => {
    aId = selA.value; bId = selB.value; dep = selDep.value; arr = selArr.value;
    draw();
  };
  for (const s of [selA, selB, selDep, selArr]) s.addEventListener('change', onChange);

  /* 数据 */
  Promise.all([
    fetch(new URL('../../data/aircraft-catalog.json', import.meta.url)).then((r) => r.json()),
    /* 机场:国内 + 亚洲其他国家两份数据(P17),后者在下拉里单独成组 */
    Promise.all(['airports.json', 'airports-asia.json'].map((f) => fetch(new URL('../../data/' + f, import.meta.url))
      .then((r) => (r.ok ? r.json() : { airports: [] })))),
  ]).then(([cat, apList]) => {
    if (disposed) return;
    catalog = cat.aircraft || [];
    airports = apList.flatMap((d) => d.airports || []);
    byKey = new Map(airports.map((a) => [apKey(a), a]));

    /* 机型下拉:按厂商分组 */
    const groups = [];
    for (const a of catalog) {
      let g = groups.find((x) => x.oem === a.oem);
      if (!g) { g = { oem: a.oem, items: [] }; groups.push(g); }
      g.items.push(a);
    }
    const groupsHtml = groups.map((g) => `<optgroup label="${g.oem}">${g.items.map((a) => `<option value="${a.id}">${a.cn}${a.approx ? '(约)' : ''}</option>`).join('')}</optgroup>`).join('');
    selA.innerHTML = groupsHtml;
    selB.innerHTML = '<option value="">不对比</option>' + groupsHtml;
    selA.value = aId;
    selB.value = bId;

    /* 机场下拉:按省份分组,其后是亚洲其他国家(按分区 → 国家;下拉分组名是属性,拼串时用 t() 逐段翻译) */
    const opt = (a) => `<option value="${apKey(a)}">${pickName(a.cn)}${a.iata ? ` ${a.iata}` : ''}</option>`;
    const group = (label, items) => (items.length ? `<optgroup label="${label}">${items.map(opt).join('')}</optgroup>` : '');
    const foreign = airports.filter((a) => a.subregion && Array.isArray(a.coord));
    const fk = (a) => `${t(a.subregion)} · ${t(a.country)}`;
    const airportHtml = PROV_ORDER.map((p) => group(p, airports.filter((a) => a.province === p && Array.isArray(a.coord)).sort(byPinyin))).join('')
      + [...new Set(foreign.map(fk))].map((k) => group(k, foreign.filter((a) => fk(a) === k).sort(byPinyin))).join('');
    selDep.innerHTML = airportHtml;
    selArr.innerHTML = '<option value="">不做航线检查</option>' + airportHtml;
    selDep.value = byKey.has(dep) ? dep : (airports[0] && apKey(airports[0]));
    dep = selDep.value;
    draw();
  }).catch((err) => {
    console.error('[range] 数据加载失败:', err);
    mapEl.innerHTML = `<div class="viewer-error glass-card">机型或机场数据加载失败,请刷新重试。</div>`;
  });

  return () => {
    disposed = true;
    mapEl.removeEventListener('click', onMapClick);
    for (const s of [selA, selB, selDep, selArr]) s.removeEventListener('change', onChange);
  };
}
