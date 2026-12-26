/**
 * ui/game.js — 成就中心(#/game 中心页,#/game/<slug> 按分类直接开局)
 * 答题闯关:随机抽 15 题成一局,即时判分 + 解析展开,答对 ≥12 晋级一级;
 * 等级链:见习学员→飞行学员→副驾驶→机长→五星机长(存 cav3d.pilotRank)。
 * 收集仪表盘:涂装/部件/机场/词条四条进度条;徽章墙 10 枚,新成就右上角 toast 3 秒。
 * 徽章引擎集中本模块:BADGES 数组 + checkAchievements()(导出,供 viewer/wiki/hangar 补检)。
 * 本模块不 import three,保持纯 DOM 轻量。
 */
import { storeGet, storeSet, storeUpdate } from '../core/store.js';
import { apKey, airportExtremes, PROV_REGION, REGIONS } from './geo.js';
import { GLB_IDS } from '../engine/glbVariants.js';
import { renderDailyAircraft } from './daily.js';

/* ---------- 常量 ---------- */

export const RANKS = ['见习学员', '飞行学员', '副驾驶', '机长', '五星机长'];

/* 答题分类 slug → quiz.json 的 category(null = 综合全库) */
const SLUG_CAT = {
  principle: '原理',
  systems: '系统与结构',
  'ops-nav': '运行与导航',
  safety: '安全',
  'history-airport': '历史与机场',
  all: null,
};

const ROUND_SIZE = 15;   // 每局题数
const PASS_N = 12;       // 晋级线
const RANK_MAX = 4;      // 五星机长

/* 难度自适应抽题权重:等级越高,1 星题越少、3 星题越多(等级 0 → 5:3:1,等级 4 → 1:3:5) */
const diffWeight = (d, rank) => (d <= 1 ? 5 - rank : d === 2 ? 3 : 1 + rank);

/* 部件总数为 30(parts.json,P3 验收);不 import parts.js 以免引入 three 依赖 */
const PARTS_TOTAL = 30;

/* ---------- 数据加载(模块级缓存) ---------- */

function loadJson(path) {
  return fetch(new URL(path, import.meta.url)).then((r) => r.json());
}
let quizCache = null;
const loadQuiz = () => (quizCache ??= loadJson('../../data/quiz.json'));

let totalsP = null;
/** 收集统计基数:变体/涂装数从 liveries.json 计算,机场/词条从各自数据文件,部件为常量 */
function getTotals() {
  if (!totalsP) {
    totalsP = Promise.all([
      loadJson('../../data/liveries.json'),
      loadJson('../../data/airports.json'),
      loadJson('../../data/wiki.json'),
      loadQuiz(),
      // P16 辨机指南组合数(徽章「辨机学徒」判定用)
      loadJson('../../data/spotter.json'),
    ]).then(([lv, ap, wk, qz, sp]) => ({
      variants: [...new Set(lv.liveries.map((l) => l.variant))].length,
      glbVariants: GLB_IDS.length,     // P16:真实 3D 机型总数(机型鉴赏进度条)
      liveries: lv.liveries.length,
      airports: ap.airports.length,
      airportList: ap.airports,        // P16:足迹覆盖与"四至"机场判定要用完整机场表
      extKeys: airportExtremes(ap.airports).map((e) => apKey(e.ap)),
      spotterPairs: (sp.pairs || []).length,
      wiki: wk.length,
      quiz: qz.length,
      parts: PARTS_TOTAL,
    }));
  }
  return totalsP;
}

/* ---------- 徽章引擎(集中定义,判定统一走 store) ---------- */

const BADGE_ICONS = {
  'first-flight': '<path d="M3 12 L21 4 L14 21 L11 13 Z"/><path d="M11 13 L21 4"/>',
  'all-variants': '<path d="M2 12 C6 6 18 6 22 12 C18 18 6 18 2 12 Z"/><circle cx="12" cy="12" r="3"/>',
  'livery-collector': '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="9" r="1.4" class="f"/><circle cx="15" cy="9" r="1.4" class="f"/><circle cx="8.5" cy="14" r="1.4" class="f"/>',
  'parts-engineer': '<circle cx="12" cy="12" r="4"/><path d="M12 3 V7 M12 17 V21 M3 12 H7 M17 12 H21 M6 6 L9 9 M15 15 L18 18 M18 6 L15 9 M9 15 L6 18"/>',
  'airport-pro': '<path d="M7 21 L7 8 L17 8 L17 21"/><path d="M5 8 L12 3 L19 8"/><path d="M10 21 L10 16 L14 16 L14 21"/>',
  'wiki-master': '<path d="M4 6 C4 4 6 4 8 4 L20 4 L20 18 L8 18 C6 18 4 18 4 20 Z"/><path d="M8 8 L16 8 M8 12 L14 12"/>',
  'first-promo': '<path d="M12 3 L19 10 L15 10 L15 21 L9 21 L9 10 L5 10 Z"/>',
  'five-star': '<path d="M12 3 L14.5 9 L21 9.5 L16 13.5 L17.8 20 L12 16.4 L6.2 20 L8 13.5 L3 9.5 L9.5 9 Z"/>',
  'night-owl': '<path d="M20 13 A8 8 0 1 1 11 4 A6.5 6.5 0 0 0 20 13 Z"/>',
  'em-demo': '<path d="M9 4 H15 V9 H20 V15 H15 V20 H9 V15 H4 V9 H9 Z"/>',
  /* P16:足迹 / 猜机 / 每日一机 / 导览 / 辨机 */
  'fp-first': '<path d="M12 21 C12 21 5 14.5 5 9.5 A7 7 0 0 1 19 9.5 C19 14.5 12 21 12 21 Z"/><circle cx="12" cy="9.5" r="2.4"/>',
  'fp-50': '<path d="M12 21 C12 21 5 14.5 5 9.5 A7 7 0 0 1 19 9.5 C19 14.5 12 21 12 21 Z"/><path d="M9 9.5 L11.2 11.7 L15 7.5"/>',
  'fp-prov10': '<circle cx="12" cy="12" r="9"/><path d="M3.6 9 H20.4 M3.6 15 H20.4 M12 3 V21"/>',
  'fp-prov25': '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5 L13.5 13.5 L8.5 15.5 L10.5 10.5 Z"/>',
  'fp-quad': '<path d="M12 3 V8 M12 16 V21 M3 12 H8 M16 12 H21"/><path d="M10 5 L12 3 L14 5 M10 19 L12 21 L14 19 M5 10 L3 12 L5 14 M19 10 L21 12 L19 14"/>',
  'fp-region': '<circle cx="7" cy="7" r="1.7" class="f"/><circle cx="12" cy="6" r="1.7" class="f"/><circle cx="17" cy="8" r="1.7" class="f"/><circle cx="6" cy="12.5" r="1.7" class="f"/><circle cx="12" cy="11.5" r="1.7" class="f"/><circle cx="18" cy="13.5" r="1.7" class="f"/><circle cx="12" cy="17.5" r="1.7" class="f"/>',
  'guess-first': '<path d="M2 12 C5 6.5 19 6.5 22 12 C19 17.5 5 17.5 2 12 Z"/><circle cx="12" cy="12" r="3"/>',
  'guess-perfect': '<path d="M2 12 C5 6.5 19 6.5 22 12 C19 17.5 5 17.5 2 12 Z"/><path d="M12 9.4 L12.9 11.2 L14.9 11.4 L13.4 12.8 L13.8 14.8 L12 13.8 L10.2 14.8 L10.6 12.8 L9.1 11.4 L11.1 11.2 Z"/>',
  'guess-100': '<circle cx="8" cy="12" r="4"/><circle cx="16" cy="12" r="4"/><path d="M12 10.5 V13.5"/>',
  'daily-first': '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10 H20.5 M8 3 V7 M16 3 V7"/><path d="M8 15.8 L16 13.6 L13 16.8 Z"/>',
  'daily-7': '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10 H20.5 M8 3 V7 M16 3 V7"/><path d="M10 13.6 H14.6 L11.6 18"/>',
  'tour': '<circle cx="5.5" cy="18.5" r="2.2"/><circle cx="18.5" cy="5.5" r="2.2"/><path d="M7.5 17 C12 15 11 9 16.5 7" stroke-dasharray="2.5 2.5"/>',
  'spotter': '<circle cx="8" cy="12" r="5.5"/><circle cx="16" cy="12" r="5.5"/>',
};

const BADGES = [
  { id: 'first-flight',     name: '首航',         desc: '首次进入任一机型页',   test: (t, s) => s.seenVariants.length >= 1 },
  { id: 'all-variants',     name: '全机型鉴赏家', desc: '',                     test: (t, s) => s.seenVariants.length >= t.variants, dyn: (t) => `${t.variants} 机型全看过` },
  { id: 'livery-collector', name: '涂装收藏家',   desc: '',                     test: (t, s) => s.seenLiveries.length >= t.liveries, dyn: (t) => `点亮 ${t.liveries} 款涂装` },
  { id: 'parts-engineer',   name: '部件工程师',   desc: '',                     test: (t, s) => s.exploredParts.length >= t.parts,   dyn: (t) => `部件探索 ${t.parts}/${t.parts}` },
  { id: 'airport-pro',      name: '机场通',       desc: '',                     test: (t, s) => s.seenAirports.length >= t.airports, dyn: (t) => `机场图鉴 ${t.airports}/${t.airports}` },
  { id: 'wiki-master',      name: '百科全书',     desc: '',                     test: (t, s) => s.readWiki.length >= Math.min(30, t.wiki), dyn: (t) => `词条阅读 ${Math.min(30, t.wiki)}+` },
  { id: 'first-promo',      name: '初出茅庐',     desc: '通过第 1 次晋级考试',  test: (t, s) => s.pilotRank >= 1 },
  { id: 'five-star',        name: '五星机长',     desc: '答题等级满级',         test: (t, s) => s.pilotRank >= RANK_MAX },
  { id: 'night-owl',        name: '夜航体验',     desc: '触发任一夜航模式',     test: (t, s) => !!s.nightUsed },
  { id: 'em-demo',          name: '云端乘客',     desc: '进入任一机型客舱漫游', test: (t, s) => !!s.emDemo },
  /* P16:足迹 / 看图猜机 / 每日一机 / 自动导览 / 辨机指南 */
  { id: 'fp-first',         name: '首次足迹',     desc: '打卡第 1 座到访机场',   test: (t, s) => s.visitedAirports.length >= 1 },
  { id: 'fp-50',            name: '机场猎人',     desc: '', dyn: () => '打卡 50 座机场',               test: (t, s) => s.visitedAirports.length >= 50 },
  { id: 'fp-prov10',        name: '跨省飞人',     desc: '', dyn: () => '足迹覆盖 10 个省级区域',      test: (t, s) => s.fpProvs >= 10 },
  { id: 'fp-prov25',        name: '纵横华夏',     desc: '', dyn: () => '足迹覆盖 25 个省级区域',      test: (t, s) => s.fpProvs >= 25 },
  { id: 'fp-quad',          name: '四至打卡',     desc: '', dyn: () => '最北 / 最南 / 最东 / 最西机场各打卡一次', test: (t, s) => t.extKeys.length === 4 && t.extKeys.every((k) => s.visitedAirports.includes(k)) },
  { id: 'fp-region',        name: '七区走遍',     desc: '', dyn: () => '七大地理分区各有足迹',        test: (t, s) => s.fpRegions >= REGIONS.length },
  { id: 'guess-first',      name: '初试身手',     desc: '完成 1 局看图猜机',     test: (t, s) => s.guess.rounds >= 1 },
  { id: 'guess-perfect',    name: '火眼金睛',     desc: '看图猜机单局全对',     test: (t, s) => s.guess.perfect >= 1 },
  { id: 'guess-100',        name: '猜机达人',     desc: '', dyn: () => '看图猜机累计答对 100 题',    test: (t, s) => s.guess.correct >= 100 },
  { id: 'daily-first',      name: '今日一机',     desc: '每日一机首次打卡',     test: (t, s) => s.daily.days >= 1 },
  { id: 'daily-7',          name: '七日不断',     desc: '', dyn: () => '每日一机连续打卡 7 天',      test: (t, s) => s.daily.best >= 7 },
  { id: 'tour',             name: '随队讲解',     desc: '看完一次自动导览',     test: (t, s) => !!s.tourDone },
  { id: 'spotter',          name: '辨机学徒',     desc: '', dyn: (t) => `看完 ${t.spotterPairs} 组辨机指南`, test: (t, s) => t.spotterPairs > 0 && s.seenSpotter.length >= t.spotterPairs },
];

/** soon = 对应玩法尚未上线:带该标记的徽章暂不参与判定、计数与展示(P16 各玩法均已上线,现为预留开关) */
const LIVE_BADGES = BADGES.filter((b) => !b.soon);

/** 进度快照;t 传入时附带机场数据,用于算足迹覆盖的省份 / 地区数 */
function collectState(t) {
  const visited = storeGet('visitedAirports', []) || [];
  const guess = storeGet('guess', {}) || {};
  const daily = storeGet('dailyAircraft', {}) || {};
  let fpProvs = 0, fpRegions = 0;
  if (t && t.airportList) {
    const set = new Set(visited);
    const seen = t.airportList.filter((a) => set.has(apKey(a)));
    fpProvs = new Set(seen.map((a) => a.province).filter(Boolean)).size;
    fpRegions = new Set(seen.map((a) => PROV_REGION[a.province]).filter(Boolean)).size;
  }
  return {
    seenVariants: storeGet('seenVariants', []) || [],
    seenLiveries: storeGet('seenLiveries', []) || [],
    exploredParts: storeGet('exploredParts', []) || [],
    seenAirports: storeGet('seenAirports', []) || [],
    readWiki: storeGet('readWiki', []) || [],
    pilotRank: storeGet('pilotRank', 0) || 0,
    nightUsed: !!storeGet('nightUsed', false),
    emDemo: !!storeGet('emDemo', false),
    visitedAirports: visited,
    fpProvs, fpRegions,
    guess: { rounds: guess.rounds || 0, correct: guess.correct || 0, perfect: guess.perfect || 0 },
    daily: { days: daily.days || 0, best: daily.best || 0 },
    tourDone: !!storeGet('tourDone', false),
    seenSpotter: storeGet('seenSpotter', []) || [],
  };
}

/** 成就 toast(右上角 3 秒) */
function showToast(msg) {
  let wrap = document.querySelector('.toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'toast-wrap';
    document.body.appendChild(wrap);
  }
  const el = document.createElement('div');
  el.className = 'toast achieve';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 320); }, 3000);
}

/**
 * 全量补检成就:达成即写入 cav3d.badges 并逐枚 toast。
 * 导出供 viewer(进机型页/夜航/换装)、wiki(读词条)、hangar(加载补检)调用。
 * @returns {Promise<string[]>} 本次新达成的徽章 id
 */
export async function checkAchievements() {
  const totals = await getTotals();
  const st = collectState(totals);
  const earned = new Set(storeGet('badges', []) || []);
  const fresh = [];
  for (const b of LIVE_BADGES) {
    if (earned.has(b.id)) continue;
    try { if (b.test(totals, st)) fresh.push(b.id); } catch { /* 单枚判定异常不阻断其余 */ }
  }
  if (fresh.length) {
    storeUpdate('badges', (arr) => [...new Set([...(arr || []), ...fresh])], []);
    for (const id of fresh) showToast(`成就达成:${LIVE_BADGES.find((b) => b.id === id).name}`);
  }
  return fresh;
}

/* ---------- 页面 ---------- */

export function render(container, params) {
  const slug = (params?.segments?.[1] || '').trim();
  const autoSlug = Object.prototype.hasOwnProperty.call(SLUG_CAT, slug) ? slug : null;

  container.innerHTML = `
  <div class="container">
    <section class="page-head">
      <h2 class="section-title">成就中心
        <span class="sub">GAME · 答题闯关 / 收集仪表盘 / 徽章墙</span>
      </h2>
    </section>
    <div id="g-hub"></div>
    <div id="g-quiz"></div>
  </div>`;

  const hubEl = container.querySelector('#g-hub');
  const quizEl = container.querySelector('#g-quiz');
  let disposed = false;

  /* ---- 中心页(仪表盘 + 等级 + 徽章墙 + 开局入口) ---- */
  Promise.all([getTotals(), loadQuiz()]).then(([totals, quiz]) => {
    if (disposed) return;
    renderHub(hubEl, totals, quiz);
    /* 从百科"去答题(本分类)"等入口带 slug 进入:直接开局 */
    if (autoSlug) startRound(autoSlug);
    /* 全量补检(部件/机场等在别处打卡、页内刷新不掉的徽章在此触发 toast) */
    checkAchievements().catch(() => {});
  }).catch((err) => {
    console.error('[game] 数据加载失败:', err);
    hubEl.innerHTML = `<div class="viewer-error glass-card">成就中心数据加载失败,请刷新重试。</div>`;
  });

  /* ---- 答题闯关 ---- */
  let round = null; // { pool, idx, correct, wrong[], cat, redo }

  function startRound(slugKey) {
    loadQuiz().then((quiz) => {
      let cat = SLUG_CAT[slugKey] ?? null;
      let cand;
      if (slugKey === 'redo') {
        /* 错题重做:题池 = 错题本里仍记录的题(按下标回查) */
        const book = storeGet('wrongBook', []) || [];
        cand = quiz.map((q, i) => { q.__i = i; return q; }).filter((q) => book.includes(q.__i));
        cat = null;
        if (!cand.length) { showToast('错题本是空的,先去闯关吧', 'warn'); return; }
      } else {
        cand = quiz.map((q, i) => { q.__i = i; return q; }).filter((q) => !cat || q.category === cat);
      }
      /* 按当前等级加权抽题:等级越高难题占比越大(不放回加权抽样) */
      const rank = Math.min(RANK_MAX, storeGet('pilotRank', 0) || 0);
      const items = cand.map((q) => ({ q, w: diffWeight(q.difficulty || 1, rank) }));
      const pool = [];
      for (let k = 0; k < Math.min(ROUND_SIZE, items.length); k++) {
        const total = items.reduce((s, it) => s + it.w, 0);
        let r = Math.random() * total, i = 0;
        for (; i < items.length - 1; i++) { r -= items[i].w; if (r <= 0) break; }
        pool.push(items[i].q);
        items.splice(i, 1);
      }
      if (!pool.length) { showToast('该分类暂无题目', 'warn'); return; }
      round = { pool, idx: 0, correct: 0, wrong: [], cat, redo: slugKey === 'redo' };
      renderQuestion();
      quizEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch((err) => console.error('[game] 题库加载失败:', err));
  }

  function renderQuestion() {
    const q = round.pool[round.idx];
    quizEl.innerHTML = `
    <section class="g-quiz glass-card hud-frame anim-fade-up">
      <div class="g-quiz-top">
        <span class="v-chip">${round.cat ? `分类闯关 · ${round.cat}` : '综合闯关'}</span>
        <span class="v-chip">第 ${round.idx + 1} / ${round.pool.length} 题</span>
        <span class="v-chip" title="难度随你的机长等级自适应">难度 ${'★'.repeat(Math.min(3, q.difficulty || 1))}</span>
        <span class="v-chip">答对 ${round.correct}</span>
        <span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" id="g-quit">退出本局</button>
      </div>
      <div class="g-qbar"><i style="width:${(round.idx / round.pool.length) * 100}%"></i></div>
      <h3 class="g-q">${q.q}</h3>
      <div class="g-opts" id="g-opts">
        ${q.options.map((o, i) => `<button class="g-opt" type="button" data-i="${i}">${String.fromCharCode(65 + i)}. ${o}</button>`).join('')}
      </div>
      <div class="g-explain" id="g-explain" hidden>
        <div class="g-explain-verdict" id="g-verdict"></div>
        <p>${q.explain}</p>
        <button class="btn btn-primary" id="g-next">${round.idx + 1 >= round.pool.length ? '查看成绩 →' : '下一题 →'}</button>
      </div>
    </section>`;

    quizEl.querySelector('#g-quit').addEventListener('click', () => { round = null; quizEl.innerHTML = ''; });
    const optsEl = quizEl.querySelector('#g-opts');
    const explainEl = quizEl.querySelector('#g-explain');
    const verdictEl = quizEl.querySelector('#g-verdict');

    optsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.g-opt');
      if (!btn || optsEl.dataset.locked) return;
      optsEl.dataset.locked = '1';
      const pick = Number(btn.dataset.i);
      const ok = pick === q.answer;
      if (ok) round.correct++; else round.wrong.push(q);
      /* 错题本联动:普通局答错入本,错题重做答对销账 */
      if (q.__i != null) {
        if (!ok && !round.redo) storeUpdate('wrongBook', (arr) => [...new Set([...(arr || []), q.__i])], []);
        if (ok && round.redo) storeUpdate('wrongBook', (arr) => (arr || []).filter((i) => i !== q.__i), []);
      }
      optsEl.querySelectorAll('.g-opt').forEach((b) => {
        const i = Number(b.dataset.i);
        if (i === q.answer) b.classList.add('right');
        else if (i === pick) b.classList.add('wrong');
        b.disabled = true;
      });
      verdictEl.textContent = ok ? `✓ 答对了` : `✗ 答错了,正确答案:${String.fromCharCode(65 + q.answer)}`;
      verdictEl.classList.add(ok ? 'ok' : 'no');
      explainEl.hidden = false;
    });
    quizEl.querySelector('#g-next').addEventListener('click', () => {
      round.idx++;
      if (round.idx >= round.pool.length) renderResult();
      else renderQuestion();
    });
  }

  function renderResult() {
    const n = round.pool.length;
    const passed = round.correct >= PASS_N;
    const prevRank = storeGet('pilotRank', 0) || 0;
    let promoted = null;
    if (passed && prevRank < RANK_MAX) {
      storeSet('pilotRank', prevRank + 1);
      promoted = prevRank + 1;
    }
    checkAchievements().catch(() => {}); // 初出茅庐 / 五星机长

    const wrongHtml = round.wrong.length ? `
      <h4>错题回顾(${round.wrong.length})</h4>
      ${round.wrong.map((q) => `
        <div class="g-wrong">
          <p class="g-wrong-q">${q.q}</p>
          <p class="g-wrong-a">正确答案:${String.fromCharCode(65 + q.answer)}. ${q.options[q.answer]}</p>
          <p class="g-wrong-e">${q.explain}</p>
        </div>`).join('')}`
      : '<h4>全对,一题未失,漂亮!</h4>';

    quizEl.innerHTML = `
    <section class="g-quiz glass-card hud-frame anim-fade-up">
      <div class="g-score ${passed ? 'pass' : 'fail'}">
        <div class="g-score-n">${round.correct}<span> / ${n}</span></div>
        <div class="g-score-verdict">${passed ? '考核通过' : '未达晋级线'} · ${passed && promoted !== null ? `晋升「${RANKS[promoted]}」` : passed ? `保持「${RANKS[prevRank]}」` : '答对 ≥12 题即可晋级,再战一局'}</div>
        ${promoted !== null ? `<div class="g-promote">等级提升:${RANKS[prevRank]} → ${RANKS[promoted]}</div>` : ''}
      </div>
      <div class="g-review">${wrongHtml}</div>
      <div class="g-detail-foot">
        <button class="btn btn-ghost btn-sm" id="g-again">再来一局</button>
        <button class="btn btn-primary" id="g-back">返回成就中心</button>
      </div>
    </section>`;

    quizEl.querySelector('#g-again').addEventListener('click', () => startRound(round.cat ? Object.keys(SLUG_CAT).find((k) => SLUG_CAT[k] === round.cat) : 'all'));
    quizEl.querySelector('#g-back').addEventListener('click', () => {
      round = null; quizEl.innerHTML = '';
      Promise.all([getTotals(), loadQuiz()]).then(([t, q]) => { if (!disposed) renderHub(hubEl, t, q); });
    });
  }

  /* ---- 中心页(等级卡 / 仪表盘 / 每日一题 / 徽章墙 / 开局入口) ---- */
  function renderHub(hub, totals, quiz) {
    const st = collectState(totals);
    const rank = st.pilotRank;
    const stars = rank === RANK_MAX ? 5 : rank;
    const wrongN = (storeGet('wrongBook', []) || []).length;

    /* 收集进度(总数按真实数据文件计算;P16 增"机型鉴赏"与"飞行足迹"两条) */
    const bars = [
      { label: '涂装图鉴', v: st.seenLiveries.length, max: totals.liveries, href: '#/hangar' },
      { label: '机型鉴赏', v: st.seenVariants.length, max: totals.glbVariants, href: '#/hangar' },
      { label: '部件探索', v: st.exploredParts.length, max: totals.parts, href: '#/hangar' },
      { label: '机场图鉴', v: st.seenAirports.length, max: totals.airports, href: '#/airports' },
      { label: '飞行足迹', v: st.visitedAirports.length, max: totals.airports, href: '#/footprint' },
      { label: '词条阅读', v: st.readWiki.length, max: totals.wiki, href: '#/wiki' },
    ];

    const earned = new Set(storeGet('badges', []) || []);
    const badgeTiles = LIVE_BADGES.map((b) => {
      const on = earned.has(b.id);
      const desc = b.dyn ? b.dyn(totals) : b.desc;
      return `
      <div class="g-badge ${on ? 'on' : ''}" title="${desc}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BADGE_ICONS[b.id]}</svg>
        <b>${b.name}</b>
        <span>${desc}</span>
        ${on ? '<i class="g-badge-flag">已达成</i>' : '<i class="g-badge-flag dim">未达成</i>'}
      </div>`;
    }).join('');

    hub.innerHTML = `
    <div class="g-top">
      <div class="g-rank glass-card hud-frame anim-fade-up">
        <div class="g-rank-label">当前等级</div>
        <div class="g-rank-name">${RANKS[rank]}</div>
        <div class="g-rank-stars">${'★'.repeat(stars) || '—'}${'<i>★</i>'.repeat(5 - stars)}</div>
        <p class="g-rank-tip">${rank < RANK_MAX
          ? `任意一局答对 ≥${PASS_N} 题,即晋升「${RANKS[rank + 1]}」`
          : '已达最高等级,传奇机长!'}</p>
      </div>
      <div class="g-dash glass-card anim-fade-up anim-delay-1">
        <h3>收集仪表盘</h3>
        ${bars.map((b) => `
          <a class="g-bar-row" href="${b.href}">
            <span class="g-bar-label">${b.label}</span>
            <span class="g-bar"><i style="width:${Math.min(100, (b.v / b.max) * 100)}%"></i></span>
            <span class="g-bar-n">${b.v}/${b.max}</span>
          </a>`).join('')}
      </div>
    </div>

    <section class="g-start glass-card anim-fade-up">
      <h3>答题闯关 <span class="v-chip">每局 ${ROUND_SIZE} 题 · 答对 ≥${PASS_N} 晋级</span><span class="v-chip">题库 ${totals.quiz || ''} 题 · 难度随机长等级自适应</span></h3>
      <div class="g-cat-row">
        <button class="btn btn-primary" data-slug="all">综合闯关</button>
        ${Object.entries(SLUG_CAT).filter(([k]) => k !== 'all').map(([k, c]) => `
          <button class="btn btn-ghost" data-slug="${k}">${c}</button>`).join('')}
        <button class="btn btn-ghost g-redo-btn" data-slug="redo" title="重做错题本里的题,答对即销账">错题重做${wrongN ? `(${wrongN})` : ''}</button>
      </div>
    </section>

    <section class="g-start glass-card anim-fade-up">
      <h3>更多玩法 <span class="v-chip">足迹 · 航程 · 图鉴 · 猜机</span></h3>
      <div class="g-cat-row">
        <a class="btn btn-primary" href="#/guess">看图猜机</a>
        <a class="btn btn-ghost" href="#/spotter">辨机指南</a>
        <a class="btn btn-ghost" href="#/footprint">飞行足迹</a>
        <a class="btn btn-ghost" href="#/range">航程圈</a>
        <a class="btn btn-ghost" href="#/timeline">客机时间线</a>
        <a class="btn btn-ghost" href="#/engines">发动机图鉴</a>
        <a class="btn btn-ghost" href="#/airlines">航司图鉴</a>
      </div>
    </section>

    <section class="g-daily-sec anim-fade-up">
      <h2 class="section-title">每日一题 <span class="sub">DAILY · 每天一题,答完明天再来</span></h2>
      <div id="g-daily"></div>
    </section>

    <section class="g-daily-sec anim-fade-up">
      <h2 class="section-title">每日一机 <span class="sub">DAILY AIRCRAFT · 每天认识一款机型</span></h2>
      <div id="g-daily-ac"></div>
    </section>

    <section class="g-badges anim-fade-up">
      <h2 class="section-title">徽章墙 <span class="sub">BADGES · ${earned.size} / ${LIVE_BADGES.length} 已点亮</span></h2>
      <div class="g-badge-wall">${badgeTiles}</div>
    </section>`;

    hub.querySelectorAll('[data-slug]').forEach((btn) => {
      btn.addEventListener('click', () => startRound(btn.dataset.slug));
    });

    /* 每日一题(按本地日期出题,答过当天锁定) */
    if (quiz) renderDaily(hub.querySelector('#g-daily'), quiz);

    /* P16 每日一机(与每日一题同日切换;打卡后补检成就) */
    const dailyAc = hub.querySelector('#g-daily-ac');
    if (dailyAc) renderDailyAircraft(dailyAc, { onCheckin: () => checkAchievements().catch(() => {}) });
  }

  /* ---- 每日一题 ---- */

  /** 本地日期串(避免 toISOString 的 UTC 偏移导致晚上提前换题) */
  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** 日期种子 → 题目下标(同一天所有人同一题,稳定可复现) */
  function dailyIndex(quiz, dateStr) {
    let h = 0;
    for (const ch of dateStr) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h % quiz.length;
  }

  function renderDaily(el, quiz) {
    if (!el) return;
    const t = todayStr();
    const idx = dailyIndex(quiz, t);
    const q = quiz[idx];
    if (!q) return;
    const rec = storeGet('daily', null);
    const answered = rec && rec.date === t && rec.idx === idx;
    const letters = (i) => String.fromCharCode(65 + i);

    el.innerHTML = `
    <div class="g-daily glass-card hud-frame">
      <div class="g-quiz-top">
        <span class="v-chip">${t}</span>
        <span class="v-chip">难度 ${'★'.repeat(Math.min(3, q.difficulty || 1))}</span>
        <span class="v-chip">${q.category || '综合'}</span>
        ${answered ? `<span class="v-chip ${rec.correct ? 'ok' : 'no'}">${rec.correct ? '✓ 今日已答对' : '✗ 今日已答错'}</span>` : '<span class="v-chip">尚未作答</span>'}
      </div>
      <h3 class="g-q">${q.q}</h3>
      <div class="g-opts">
        ${q.options.map((o, i) => `
          <button class="g-opt ${answered && i === q.answer ? 'right' : ''} ${answered && rec.pick === i && i !== q.answer ? 'wrong' : ''}"
                  type="button" data-i="${i}" ${answered ? 'disabled' : ''}>${letters(i)}. ${o}</button>`).join('')}
      </div>
      ${answered ? `<div class="g-explain"><div class="g-explain-verdict ${rec.correct ? 'ok' : 'no'}">${rec.correct ? '✓ 答对了' : `✗ 答错了,正确答案:${letters(q.answer)}`}</div><p>${q.explain}</p></div>` : ''}
    </div>`;

    if (answered) return;
    el.querySelector('.g-opts').addEventListener('click', (e) => {
      const btn = e.target.closest('.g-opt');
      if (!btn) return;
      const pick = Number(btn.dataset.i);
      const ok = pick === q.answer;
      storeSet('daily', { date: t, idx, pick, correct: ok });
      showToast(ok ? '每日一题 ✓ 答对啦' : '每日一题 ✗ 答错了,明天再来');
      renderDaily(el, quiz);
    });
  }

  return () => { disposed = true; };
}
