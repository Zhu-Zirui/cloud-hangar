/**
 * ui/guess.js — 看图猜机(P16,#/guess)
 * 给一张飞友实拍照片,四选一猜机型:每局 10 题,机型组不重复;干扰项取同一类别
 * (窄体 / 宽体 / 涡桨支线)的其他机型组,靠外形就能分辨。
 * 题库在 data/guess.json:照片取自维基共享资源(开放授权),出题时署名作者与授权。
 * 进度存 cav3d.guess { rounds, correct, perfect, best };答对一题即累计,整局打完才计局数。
 * 本模块不 import three,保持纯 DOM 轻量。
 */
import { storeGet, storeUpdate } from '../core/store.js';
import { checkAchievements } from './game.js';

const ROUND_SIZE = 10;
const CLS_CN = { narrow: '窄体客机', wide: '宽体客机', prop: '涡桨支线', other: '其他机型' };

let dataPromise = null;
/** 题库 + 机型目录(机型中文名与参数):只保留目录里有、且有题的机型组 */
function loadData() {
  if (!dataPromise) {
    dataPromise = Promise.all([
      fetch(new URL('../../data/guess.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch(new URL('../../data/aircraft-catalog.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    ]).then(([g, cat]) => {
      const byId = new Map((cat.aircraft || []).map((a) => [a.id, a]));
      const photos = (g.photos || []).filter((p) => byId.has(p.id) && g.groups && g.groups[p.group]);
      const used = new Set(photos.map((p) => p.group));
      const groups = {};
      for (const k of used) groups[k] = g.groups[k];
      return { groups, photos, byId };
    }).catch((err) => { dataPromise = null; throw err; }); // 失败允许重试
  }
  return dataPromise;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 抽一局:先每题一个不同的机型组;机型组不够时再从剩下的照片里补 */
function pickRound(photos, n) {
  const pool = shuffle(photos);
  const used = new Set();
  const out = [];
  for (const p of pool) {
    if (used.has(p.group)) continue;
    used.add(p.group);
    out.push(p);
  }
  const rest = pool.filter((p) => !out.includes(p));
  return out.concat(rest).slice(0, n);
}

/** 正确项 + 3 个干扰项:先取外形布局不同的(靠外形就能分辨),同类别优先;打乱后返回 */
function buildOptions(photo, groups) {
  const g = groups[photo.group];
  const keys = shuffle(Object.keys(groups).filter((k) => k !== photo.group));
  const far = keys.filter((k) => groups[k].look !== g.look);
  const near = keys.filter((k) => groups[k].look === g.look);
  const sameCls = (list) => list.filter((k) => groups[k].cls === g.cls);
  const otherCls = (list) => list.filter((k) => groups[k].cls !== g.cls);
  return shuffle([photo.group, ...sameCls(far), ...otherCls(far), ...sameCls(near), ...near].slice(0, 4));
}

export function render(container) {
  let disposed = false;
  let round = null;        // { queue, idx, correct }
  let data = null;
  let photoEl = null;
  let optsEl = null;
  let explainEl = null;

  container.innerHTML = `
  <div class="container">
    <section class="page-head">
      <h2 class="section-title">看图猜机 <span class="sub">GUESS · 看照片猜机型</span></h2>
    </section>
    <div class="v-loading" style="position:static;padding:40px 0"><div class="ring"></div>加载题库…</div>
  </div>`;

  const host = container.querySelector('.container');

  /* ---------- 开局卡片(玩法 / 题库规模 / 累计成绩) ---------- */
  function renderIntro() {
    round = null;
    const st = storeGet('guess', {}) || {};
    const groupN = Object.keys(data.groups).length;
    host.innerHTML = `
    <section class="page-head">
      <h2 class="section-title">看图猜机 <span class="sub">GUESS · 看照片猜机型</span></h2>
    </section>
    <section class="gz-intro glass-card hud-frame anim-fade-up">
      <div class="g-quiz-top">
        <span class="v-chip">题库 ${data.photos.length} 张</span>
        <span class="v-chip">机型 ${groupN} 组</span>
        <span class="spacer"></span>
        <a class="btn btn-ghost btn-sm" href="#/spotter">去辨机指南</a>
      </div>
      <h3 class="g-q">看一张飞友实拍照片,从四个机型里选出图中这款。</h3>
      <p>每局 ${ROUND_SIZE} 题,题与题的机型各不相同。四个选项优先配外形布局不同的机型(同类别的先挑),靠外形就能分辨;拿不准时去辨机指南看并排对比。照片取自维基共享资源的开放授权作品,每题作答后署名。</p>
      <p class="gz-record">累计 ${st.rounds || 0} 局 · 答对 ${st.correct || 0} 题 · 全对 ${st.perfect || 0} 局${st.best ? ` · 单局最佳 ${st.best} 题` : ''}</p>
      <div class="g-cat-row">
        <button class="btn btn-primary" id="gz-start" type="button">开始猜机</button>
        <a class="btn btn-ghost" href="#/game">返回成就中心</a>
      </div>
    </section>`;
    host.querySelector('#gz-start').addEventListener('click', startRound);
    if (!data.photos.length) {
      host.querySelector('#gz-start').disabled = true;
      host.querySelector('.g-q').textContent = '题库还是空的,请稍后再来。';
    }
  }

  /* ---------- 一局 ---------- */
  function startRound() {
    round = { queue: pickRound(data.photos, ROUND_SIZE), idx: 0, correct: 0 };
    host.innerHTML = `
    <section class="page-head">
      <h2 class="section-title">看图猜机 <span class="sub">GUESS · 看照片猜机型</span></h2>
    </section>
    <section class="g-quiz gz-quiz glass-card hud-frame anim-fade-up">
      <div class="g-quiz-top">
        <span class="v-chip" id="gz-step"></span>
        <span class="v-chip" id="gz-score"></span>
        <span class="spacer"></span>
        <span class="v-chip" title="键盘 1–4 或 A–D 选择,回车下一题">1–4 选择 · 回车继续</span>
        <button class="btn btn-ghost btn-sm" id="gz-quit" type="button">退出本局</button>
      </div>
      <div class="g-qbar"><i id="gz-bar"></i></div>
      <div class="gz-main">
        <div class="gz-photo" id="gz-photo">
          <img id="gz-img" alt="待猜的机型照片" decoding="async">
          <div class="v-loading" id="gz-loading"><div class="ring"></div>正在加载照片…</div>
        </div>
        <div class="gz-side">
          <h3 class="g-q">这是哪款机型?</h3>
          <div class="g-opts" id="gz-opts"></div>
        </div>
      </div>
      <div class="g-explain" id="gz-explain" hidden>
        <div class="g-explain-verdict" id="gz-verdict"></div>
        <p id="gz-facts"></p>
        <p class="gz-credit" id="gz-credit"></p>
        <div class="g-detail-foot">
          <a class="btn btn-ghost btn-sm" id="gz-view" href="#" hidden>进入机库查看 3D →</a>
          <button class="btn btn-primary" id="gz-next" type="button">下一题 →</button>
        </div>
      </div>
    </section>`;
    photoEl = host.querySelector('#gz-photo');
    optsEl = host.querySelector('#gz-opts');
    explainEl = host.querySelector('#gz-explain');
    /* 选项整局共用一个挂载点(只换 innerHTML),点击在这里代理;答题后锁定,不再响应 */
    optsEl.addEventListener('click', (e) => {
      const b = e.target.closest('.g-opt');
      if (b && !optsEl.dataset.locked) answer(b.dataset.group);
    });
    host.querySelector('#gz-quit').addEventListener('click', renderIntro);
    host.querySelector('#gz-next').addEventListener('click', () => {
      round.idx++;
      if (round.idx >= round.queue.length) renderResult(); else renderQuestion();
    });
    renderQuestion();
  }

  function renderQuestion() {
    const p = round.queue[round.idx];
    const last = round.idx + 1 >= round.queue.length;
    host.querySelector('#gz-step').textContent = `第 ${round.idx + 1} / ${round.queue.length} 题`;
    host.querySelector('#gz-score').textContent = `答对 ${round.correct}`;
    host.querySelector('#gz-bar').style.width = `${(round.idx / round.queue.length) * 100}%`;
    host.querySelector('#gz-next').textContent = last ? '查看成绩 →' : '下一题 →';
    explainEl.hidden = true;
    /* 选项字母与机型名各占一个文本节点:机型名才能按名称映射表翻译 */
    optsEl.innerHTML = buildOptions(p, data.groups).map((g, i) => `
      <button class="g-opt" type="button" data-group="${esc(g)}"><span class="gz-letter">${String.fromCharCode(65 + i)}.</span> ${esc(data.groups[g].cn)}</button>`).join('');
    delete optsEl.dataset.locked;

    /* 照片:加载完成才露出;顺手预取下一题的照片 */
    const img = host.querySelector('#gz-img');
    const loading = host.querySelector('#gz-loading');
    loading.hidden = false;
    loading.innerHTML = '<div class="ring"></div>正在加载照片…';
    photoEl.classList.remove('noimg');
    img.removeAttribute('src');
    img.onload = () => { loading.hidden = true; };
    img.onerror = () => {
      loading.hidden = false;
      loading.innerHTML = '<span class="gz-noimg">照片加载失败,请检查网络后重试</span>';
      photoEl.classList.add('noimg');
    };
    img.src = p.file;
    const next = round.queue[round.idx + 1];
    if (next) { const pre = new Image(); pre.src = next.file; }
  }

  function answer(pick) {
    if (optsEl.dataset.locked) return;
    optsEl.dataset.locked = '1';
    const p = round.queue[round.idx];
    const ok = pick === p.group;
    const groups = data.groups;
    if (ok) {
      round.correct++;
      storeUpdate('guess', (g) => ({ ...(g || {}), correct: ((g && g.correct) || 0) + 1 }), {});
    }
    host.querySelector('#gz-score').textContent = `答对 ${round.correct}`;
    optsEl.querySelectorAll('.g-opt').forEach((b) => {
      if (b.dataset.group === p.group) b.classList.add('right');
      else if (b.dataset.group === pick) b.classList.add('wrong');
      b.disabled = true;
    });
    const verdict = host.querySelector('#gz-verdict');
    verdict.textContent = ok ? '✓ 答对了' : '✗ 答错了,正确答案:';
    if (!ok) verdict.appendChild(Object.assign(document.createElement('b'), { textContent: groups[p.group].cn }));
    verdict.classList.add(ok ? 'ok' : 'no');

    const a = data.byId.get(p.id);
    const spec = (k, v) => `<span class="gz-k">${k}</span><b>${v}</b>`;
    host.querySelector('#gz-facts').innerHTML = `
      <p class="gz-line"><span class="gz-k">图中机型</span><b>${esc(a.cn)}</b>${p.an ? `<span class="gz-livery">航司:${esc(p.an)}</span>` : ''}${p.livery ? `<span class="gz-livery">彩绘:${esc(p.livery)}</span>` : ''}<span class="v-chip">${CLS_CN[groups[p.group].cls] || ''}</span></p>
      <p class="gz-specs">${spec('机身长', `${a.length.toFixed(1)} m`)}${spec('翼展', `${a.span.toFixed(1)} m`)}${spec('发动机', `${a.engineCount} × ${esc(a.engines)}`)}</p>`;
    host.querySelector('#gz-credit').innerHTML = p.page
      ? `<span>摄影:${esc(p.author) || '见文件页'} · ${esc(p.license)}</span> · <a href="${esc(p.page)}" target="_blank" rel="noopener">维基共享资源原始文件页</a>`
      : '';
    const view = host.querySelector('#gz-view');
    view.href = `#/aircraft/${p.id}`;
    view.hidden = false;
    explainEl.hidden = false;
    host.querySelector('#gz-next').focus();
  }

  function renderResult() {
    const n = round.queue.length;
    const c = round.correct;
    storeUpdate('guess', (g) => {
      const b = g || {};
      return { ...b, rounds: (b.rounds || 0) + 1, perfect: (b.perfect || 0) + (c === n ? 1 : 0), best: Math.max(b.best || 0, c) };
    }, {});
    checkAchievements().catch(() => {}); // 初试身手 / 火眼金睛
    const best = (storeGet('guess', {}) || {}).best || c;
    round = null;
    const verdict = c === n ? '全对,一题未失,漂亮!' : c >= n * 0.7 ? '手感不错,再练一局就全对了。' : '分不清的机型去辨机指南看看并排对比,进步最快。';
    host.innerHTML = `
    <section class="page-head">
      <h2 class="section-title">看图猜机 <span class="sub">GUESS · 看照片猜机型</span></h2>
    </section>
    <section class="g-quiz glass-card hud-frame anim-fade-up">
      <div class="g-score ${c === n ? 'pass' : ''}">
        <div class="g-score-n">${c}<span> / ${n}</span></div>
        <div class="g-score-verdict">${verdict}</div>
        <div class="g-score-verdict">单局最佳 ${best} 题</div>
      </div>
      <div class="g-detail-foot">
        <button class="btn btn-primary" id="gz-again" type="button">再来一局</button>
        <a class="btn btn-ghost" href="#/spotter">去辨机指南</a>
        <a class="btn btn-ghost" href="#/game">返回成就中心</a>
      </div>
    </section>`;
    host.querySelector('#gz-again').addEventListener('click', startRound);
    window.scrollTo({ top: 0, behavior: 'smooth' }); // 答完最后一题时页面多半停在下半截,成绩卡要回到顶部才看得到
  }

  /* ---------- 键盘:1–4 / A–D 选择,回车下一题(搜索面板打开时让位) ---------- */
  function onKey(e) {
    if (!round || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('.cmdk-overlay:not([hidden])')) return;
    if (optsEl.dataset.locked) {
      /* 焦点落在按钮 / 链接上时回车由它自己响应,这里只管焦点不在按钮上的情况 */
      if (e.key === 'Enter' && !e.target.closest('button, a')) host.querySelector('#gz-next').click();
      return;
    }
    const i = '1234'.indexOf(e.key) >= 0 ? Number(e.key) - 1 : 'abcd'.indexOf(e.key.toLowerCase());
    if (i < 0) return;
    const btn = optsEl.querySelectorAll('.g-opt')[i];
    if (btn) { e.preventDefault(); btn.click(); }
  }
  document.addEventListener('keydown', onKey);

  loadData().then((d) => {
    if (disposed) return;
    data = d;
    renderIntro();
  }).catch((err) => {
    console.error('[guess] 题库加载失败:', err);
    host.innerHTML = '<div class="viewer-error glass-card">看图猜机题库加载失败,请刷新重试。</div>';
  });

  return () => {
    disposed = true;
    document.removeEventListener('keydown', onKey);
  };
}
