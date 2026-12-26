/**
 * ui/spotter.js — 辨机指南(P16,#/spotter 与 #/spotter/<组合 ID>)
 * 易混机型 3D 并排比对:同一场景里放两架真实模型,统一机位(侧视 / 前视 / 俯视 / 立体),
 * 点识别要点把镜头推到对应部位。识别要点在 data/spotter.json;
 * 尺寸与发动机型号不在那里重复,页面从 data/aircraft/*.json 读取,与机型查看页同源。
 * 看过的组合记入 cav3d.seenSpotter(成就「辨机学徒」)。调试口:window.__SP_DEBUG。
 * 坐标系与查看页一致:机鼻 +Z、Y 向上、米制;A 机放在 −X,B 机放在 +X。
 */
import * as THREE from 'three';
import { createSceneBase } from '../scene.js';
import { loadVariant } from '../engine/aircraft.js';
import { buildGltfAircraft } from '../engine/gltfModel.js';
import { storeGet, storeUpdate } from '../core/store.js';
import { checkAchievements } from './game.js';

/* 基本机位(按钮常驻)与部位机位(点识别要点时飞过去) */
const BASE_VIEWS = [['profile', '侧视'], ['front', '前视'], ['top', '俯视'], ['quarter', '立体']];

/* 头对头 / 尾对尾侧放时,较长那架的机头(机尾)离画面中轴线的水平距离 */
const tipX = (c) => Math.max(0, c.D / 2 - c.maxL / 2);

/* 部位机位。layout = 两机怎么摆:face 机头朝向镜头(正面看;镜头在中轴线上,每架约 30° 斜角)、
   back 从正后方偏低看(主起落架在发动机正后方,只有从后面看才不被短舱挡住;也用来从后面数尾吊发动机)、
   side 两机头对头侧放(镜头看侧面:A 露右侧、B 露左侧)、stern 两机尾对尾侧放。
   对准点 tz / ty(× 最大机长 / 最大机高)放在该部位所在的横截面上,画面宽度按这个截面算,
   离镜头更近的部位不会被挤出画面;w = 画面在这个截面上要容纳的宽度(米),h = 画面要容纳的高度(× 最大机高) */
const FOCUS = {
  nose:     { layout: 'side',  ty: 0.30, w: (c) => 2 * (tipX(c) + 4),   h: 0.55 },
  cockpit:  { layout: 'side',  ty: 0.32, w: (c) => 2 * (tipX(c) + 2.5), h: 0.38 },
  gear:     { layout: 'back',  tz: -0.04, ty: 0.17, w: (c) => c.D - 8,     h: 0.60 },
  engine:   { layout: 'face',  tz: 0.03, ty: 0.28, w: (c) => c.D - 4,   h: 0.90 },
  wingtip:  { layout: 'face',  tz: -0.03, ty: 0.30, w: (c) => c.D - c.maxS + 6, h: 0.70 },
  front:    { layout: 'face',  tz: 0.02, ty: 0.46, w: (c) => c.D + c.maxS, h: 1.10 },
  tail:     { layout: 'back',  tz: -0.46, ty: 0.55, w: (c) => c.D + 5,  h: 0.95 },
  tailcone: { layout: 'stern', ty: 0.55, w: (c) => 2 * (tipX(c) + 5),   h: 0.95 },
};

let pairsPromise = null;
function loadPairs() {
  if (!pairsPromise) {
    pairsPromise = fetch(new URL('../../data/spotter.json', import.meta.url))
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch((err) => { pairsPromise = null; throw err; });   // 失败允许重试
  }
  return pairsPromise;
}

export function render(container, params) {
  const wantId = (params?.segments?.[1] || '').trim();
  let disposed = false;
  let token = 0;
  let base = null;          // 场景基座(首次展示组合时才创建)
  let models = [];          // 当前两架 { ac, info }
  let cur = null;           // 当前组合 { pair, ia, ib, D, maxL, maxH, maxS }
  let tween = null;

  container.innerHTML = `
  <div class="container">
    <section class="page-head">
      <h2 class="section-title">辨机指南 <span class="sub">SPOTTER · 易混机型 3D 并排比对</span></h2>
    </section>
    <div class="sp-tabs" id="sp-tabs"><div class="v-loading" style="position:static;padding:26px 0"><div class="ring"></div>加载辨机组合…</div></div>
    <section class="sp-stage glass-card hud-frame" id="sp-stage" hidden>
      <div class="sp-3d" id="sp-3d"><div class="v-loading" id="sp-loading"><div class="ring"></div>正在把两架飞机拖到位…</div></div>
      <span class="sp-tag sp-tag-a" id="sp-tag-a"></span>
      <span class="sp-tag sp-tag-b" id="sp-tag-b"></span>
      <div class="sp-views" id="sp-views"></div>
    </section>
    <div id="sp-body"></div>
  </div>`;

  const tabsEl = container.querySelector('#sp-tabs');
  const stageEl = container.querySelector('#sp-stage');
  const bodyEl = container.querySelector('#sp-body');
  const viewsEl = container.querySelector('#sp-views');
  const loadingEl = container.querySelector('#sp-loading');

  /* ---------- 场景与机位 ---------- */
  function ensureScene() {
    if (base) return base;
    base = createSceneBase(container.querySelector('#sp-3d'), {
      cameraPos: [0, 24, 170], target: [0, 8, 0], minDistance: 8, maxDistance: 700,
    });
    base.addTick((dt) => {
      for (const m of models) m.ac.update(dt, 0);
      if (!tween) return;
      tween.t = Math.min(1, tween.t + dt / tween.d);
      const e = tween.t < 0.5 ? 4 * tween.t ** 3 : 1 - Math.pow(-2 * tween.t + 2, 3) / 2;
      base.camera.position.lerpVectors(tween.p0, tween.p1, e);
      base.controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (tween.t >= 1) tween = null;
    });
    base.controls.addEventListener('start', () => { tween = null; });
    /* 调试口(与查看页 window.__CH_DEBUG 同例):控制台里可直接读相机与当前组合;
       skip() 让进行中的镜头补间立即到位(标签页在后台不出帧时用来验证机位) */
    window.__SP_DEBUG = {
      base, state: () => cur, tween: () => tween,
      skip: () => {
        if (!tween) return;
        base.camera.position.copy(tween.p1);
        base.controls.target.copy(tween.t1);
        tween = null;
      },
    };
    return base;
  }

  /** 让宽 w、高 h(米)的内容装满画面所需的最小距离(按视场角与画幅比取较紧的一边) */
  function fit(w, h) {
    const b = ensureScene();
    const tanV = Math.tan(THREE.MathUtils.degToRad(b.camera.fov) / 2);
    /* 画幅比现读容器的实际尺寸:舞台刚显示时 ResizeObserver 还没回调,相机上的宽高比仍是初始的 1 */
    const el = container.querySelector('#sp-3d');
    const aspect = el.clientWidth > 1 && el.clientHeight > 1 ? el.clientWidth / el.clientHeight : (b.camera.aspect || 1.6);
    return Math.max(h / (2 * tanV), w / (2 * tanV * aspect)) * 1.1 + 4;
  }

  function fly(pos, tgt, dur = 0.9) {
    const b = ensureScene();
    tween = { t: 0, d: dur, p0: b.camera.position.clone(), p1: new THREE.Vector3(...pos), t0: b.controls.target.clone(), t1: new THREE.Vector3(...tgt) };
  }

  /**
   * 按机位摆放两架飞机。face / back:机头朝 +Z 不转,横向间距 D;
   * profile:两机机头都转向 +X(朝画面右),从 +Z 方向看就是并排的两幅侧影,且到镜头的距离相同、比例一致;
   * side / stern:头对头 / 尾对尾侧放,这时两机是沿机身方向排开的,间距要放大到两机首尾不相碰。
   * @returns 本机位下两机的横向间距
   */
  function place(layout) {
    const D2 = layout === 'face' || layout === 'back' ? cur.D : Math.max(cur.D, cur.maxL + 8);
    models.forEach((m, i) => {
      m.ac.root.position.x = (i ? 1 : -1) * D2 / 2;
      const turn = layout === 'profile' ? 1 : layout === 'side' ? (i ? -1 : 1) : layout === 'stern' ? (i ? 1 : -1) : 0;
      m.ac.root.rotation.y = turn * Math.PI / 2;
    });
    return D2;
  }

  function applyView(name) {
    if (!cur) return;
    const { D, maxL, maxH, maxS } = cur;
    const midY = maxH * 0.48;
    let pos; let tgt;
    if (name === 'profile') {
      place('profile');
      const d = fit(D + maxL, maxH + 2) + maxS / 2;
      pos = [0, midY, d]; tgt = [0, midY, 0];
    } else if (name === 'top') {
      place('face');
      const d = fit(D + maxS, maxL + 4) + maxH;
      pos = [0.01, d, 0.01]; tgt = [0, 0, 0];
    } else if (name === 'quarter') {
      /* 立体机位在中轴线上方,两架飞机到镜头等距,大小比例才一致 */
      place('face');
      const d = fit(D + maxS, maxH + 2) + maxL / 2;
      pos = [0, midY + d * 0.46, d * 0.74]; tgt = [0, maxH * 0.3, 0];
    } else {
      const f = FOCUS[name];
      if (!f) return;
      const D2 = place(f.layout);
      const ty = Math.max(1.6, maxH * f.ty);
      const tz = maxL * (f.tz || 0);
      const hgt = Math.max(6, maxH * f.h);
      const d = fit(f.w({ ...cur, D: D2 }), hgt);
      /* 镜头略高于对准点(俯仰角 86.6°),不超过轨道控制 87° 的下限,到位后不会被控制器顶起 */
      const cy = ty + d * 0.06;
      pos = f.layout === 'back' ? [0, cy, tz - d] : [0, cy, tz + d];
      tgt = [0, ty, tz];
    }
    fly(pos, tgt);
  }

  /* ---------- 页面内容 ---------- */
  function renderTabs(pairs) {
    const seen = new Set(storeGet('seenSpotter', []) || []);
    tabsEl.innerHTML = pairs.map((p) => `
      <a class="sp-tab${cur && cur.pair.id === p.id ? ' on' : ''}" href="#/spotter/${p.id}" data-pair="${p.id}">
        <img src="assets/thumbs/${p.a}.webp" alt="" decoding="async"><img src="assets/thumbs/${p.b}.webp" alt="" decoding="async">
        <span>${p.title}${seen.has(p.id) ? ' <i class="sp-seen">已看</i>' : ''}</span>
      </a>`).join('');
  }

  function renderBody() {
    const { pair, ia, ib } = cur;
    const rows = [
      ['机身长', (v) => `${v.length.toFixed(2)} m`],
      ['翼展', (v) => `${v.span.toFixed(2)} m`],
      ['机高', (v) => `${v.height.toFixed(2)} m`],
      ['发动机', (v) => `${v.engines} ×${v.engineCount}`],
      ['两级座位', (v) => v.seats],
      ['巡航', (v) => v.cruise],
      ['最大航程', (v) => `${v.range.toLocaleString()} km`],
    ];
    const na = ia.variant.cnName;
    const nb = ib.variant.cnName;
    bodyEl.innerHTML = `
    <section class="sp-tips glass-card anim-fade-up">
      <p class="sp-intro">${pair.intro}</p>
      <h3>识别要点 <span class="v-chip">点一条,镜头飞到对应部位</span></h3>
      <div class="sp-tip-list">
        ${pair.tips.map((t, i) => `
        <button class="sp-tip" type="button" data-focus="${t.focus}">
          <b class="sp-tip-name">${i + 1}. ${t.name}</b>
          <span class="sp-tip-row"><i>A</i>${t.a}</span>
          <span class="sp-tip-row"><i>B</i>${t.b}</span>
        </button>`).join('')}
      </div>
    </section>
    <section class="sp-specs glass-card anim-fade-up anim-delay-1">
      <h3>参数对照 <span class="v-chip">与机型查看页同源</span></h3>
      <table class="sp-table">
        <thead><tr><th></th><th><i>A</i>${na}</th><th><i>B</i>${nb}</th></tr></thead>
        <tbody>${rows.map(([k, fn]) => `<tr><td>${k}</td><td>${fn(ia.variant)}</td><td>${fn(ib.variant)}</td></tr>`).join('')}</tbody>
      </table>
      <p class="v-tip">两架飞机按真实比例并排摆放,尺寸差异可以直接比。</p>
    </section>`;
    bodyEl.querySelector('.sp-tip-list').addEventListener('click', (e) => {
      const btn = e.target.closest('.sp-tip');
      if (btn) applyView(btn.dataset.focus);
    });
  }

  async function showPair(pair) {
    const my = ++token;
    const [ia, ib] = await Promise.all([loadVariant(pair.a), loadVariant(pair.b)]);
    if (disposed || my !== token || !ia || !ib) return;
    const va = ia.variant; const vb = ib.variant;
    const maxL = Math.max(va.length, vb.length);
    const maxH = Math.max(va.height, vb.height);
    const maxS = Math.max(va.span, vb.span);
    cur = { pair, ia, ib, D: maxS + 12, maxL, maxH, maxS };
    renderBody();
    renderTabs((await loadPairs()).pairs);
    /* 看过即记录(成就「辨机学徒」:看完全部组合) */
    const before = (storeGet('seenSpotter', []) || []).length;
    storeUpdate('seenSpotter', (arr) => [...new Set([...(arr || []), pair.id])], []);
    if ((storeGet('seenSpotter', []) || []).length !== before) checkAchievements().catch(() => {});

    const b = ensureScene();
    stageEl.hidden = false;
    /* 字母与机型名各占一个文本节点:机型名才能按名称映射表翻译 */
    for (const [sel, letter, v] of [['#sp-tag-a', 'A', va], ['#sp-tag-b', 'B', vb]]) {
      const tagEl = container.querySelector(sel);
      tagEl.textContent = `${letter} · `;
      tagEl.appendChild(Object.assign(document.createElement('b'), { textContent: v.cnName }));
    }
    for (const m of models) { b.scene.remove(m.ac.root); m.ac.dispose(); }
    models = [];
    loadingEl.hidden = false;
    let built;
    try {
      built = await Promise.all([[pair.a, va], [pair.b, vb]].map(([id, v]) => buildGltfAircraft(id, b.renderer, { length: v.length, span: v.span, height: v.height })));
    } catch (err) {
      console.error('[spotter] 模型加载失败:', err);
      if (!disposed) loadingEl.innerHTML = '模型加载失败,请刷新重试。';
      return;
    }
    if (disposed || my !== token) { built.forEach((ac) => ac.dispose()); return; }
    built.forEach((ac, i) => {
      ac.root.position.x = (i ? 1 : -1) * cur.D / 2;
      b.scene.add(ac.root);
      models.push({ ac, info: i ? ib : ia });
    });
    loadingEl.hidden = true;
    applyView('quarter');
  }

  /* ---------- 启动 ---------- */
  loadPairs().then((data) => {
    if (disposed) return;
    const pair = data.pairs.find((p) => p.id === wantId) || data.pairs[0];
    viewsEl.innerHTML = BASE_VIEWS.map(([k, label]) => `<button class="btn btn-ghost btn-sm" type="button" data-view="${k}">${label}</button>`).join('');
    viewsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-view]');
      if (btn) applyView(btn.dataset.view);
    });
    /* 组合标签栏:单页应用内切换,不整页跳转 */
    tabsEl.addEventListener('click', (e) => {
      const a = e.target.closest('[data-pair]');
      if (!a) return;
      e.preventDefault();
      const p = data.pairs.find((x) => x.id === a.dataset.pair);
      if (p && (!cur || cur.pair.id !== p.id)) {
        history.replaceState(null, '', `#/spotter/${p.id}`);
        showPair(p);
      }
    });
    showPair(pair);
  }).catch((err) => {
    console.error('[spotter] 数据加载失败:', err);
    tabsEl.innerHTML = '<div class="viewer-error glass-card">辨机指南数据加载失败,请刷新重试。</div>';
  });

  return () => {
    disposed = true;
    token++;
    tween = null;
    if (base) {
      for (const m of models) m.ac.dispose();
      models = [];
      if (window.__SP_DEBUG && window.__SP_DEBUG.base === base) delete window.__SP_DEBUG;
      base.dispose();
      base = null;
    }
  };
}
