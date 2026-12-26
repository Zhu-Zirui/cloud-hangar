/**
 * ui/daily.js — 每日一机(P16)
 * 按本地日期哈希在 43 款真实机型里固定推荐一款(同一天所有人看到同一款),
 * 打卡计入连续天数;进度存 cav3d.dailyAircraft { last, streak, best, days }。
 * 机库首页与成就中心共用本模块。不依赖 three:机型清单取 engine/glbVariants.js,
 * 名称与参数取 data/aircraft-catalog.json(与机型对比页同源)。
 */
import { storeGet, storeSet } from '../core/store.js';
import { GLB_IDS } from '../engine/glbVariants.js';

let catalogPromise = null;
function loadList() {
  if (!catalogPromise) {
    catalogPromise = fetch(new URL('../../data/aircraft-catalog.json', import.meta.url))
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((cat) => {
        const byId = new Map((cat.aircraft || []).map((a) => [a.id, a]));
        return GLB_IDS.map((id) => byId.get(id)).filter(Boolean);
      })
      .catch((err) => { catalogPromise = null; throw err; }); // 失败允许重试
  }
  return catalogPromise;
}

/* 本地日期串(避免 toISOString 的 UTC 偏移导致晚上提前换机型) */
function dateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const todayStr = () => dateStr(new Date());

/** 日期种子 → 机型下标(稳定可复现) */
function dailyIndex(dateStr_, n) {
  let h = 5381;
  for (const ch of dateStr_) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h % n;
}

/** 打卡:今天已打过则原样返回;昨天打过则连续 +1,否则从 1 重新计数 */
function checkin(rec, today) {
  const base = rec || {};
  if (base.last === today) return base;
  const yesterday = dateStr(new Date(Date.now() - 86400000));
  const streak = base.last === yesterday ? (base.streak || 0) + 1 : 1;
  return { last: today, streak, best: Math.max(base.best || 0, streak), days: (base.days || 0) + 1 };
}

/**
 * 渲染每日一机卡片。
 * @param {HTMLElement} el 挂载点
 * @param {object} opts { onCheckin } 打卡后的回调(成就补检)
 */
export function renderDailyAircraft(el, opts = {}) {
  if (!el) return;
  loadList().then((list) => {
    if (!el.isConnected || !list.length) return;
    const today = todayStr();
    const idx = dailyIndex(today, list.length);
    const a = list[idx];
    const rec = storeGet('dailyAircraft', {}) || {};
    const done = rec.last === today;

    const spec = (k, v) => `<li><span>${k}</span><b>${v}</b></li>`;
    el.innerHTML = `
    <div class="da-card glass-card hud-frame">
      <div class="g-quiz-top">
        <span class="v-chip">${today}</span>
        <span class="v-chip">${a.oem}</span>
        <span class="v-chip ${done ? 'ok' : ''}">${done ? '✓ 今日已打卡' : '尚未打卡'}</span>
        <span class="v-chip" title="连续打卡天数,中断一天即重新计数">连续 ${rec.streak || 0} 天</span>
        <span class="spacer"></span>
        <span class="v-chip" title="按日期轮换,每天一款">${idx + 1} / ${list.length}</span>
      </div>
      <div class="da-main">
        <a class="da-thumb" href="#/aircraft/${a.id}" title="进入 3D 查看页">
          <img src="assets/thumbs/${a.id}.webp" alt="" decoding="async" width="640" height="400">
        </a>
        <div class="da-body">
          <h3>${a.cn}${a.approx ? ' <i class="cmp-approx">约</i>' : ''}</h3>
          <p class="da-sub"><span>${a.status}</span> · 首飞 ${a.first} 年</p>
          <ul class="da-specs">
            ${spec('机身长', `${a.length.toFixed(2)} m`)}
            ${spec('翼展', `${a.span.toFixed(2)} m`)}
            ${spec('两级座位', a.seats)}
            ${spec('最大航程', `${a.range.toLocaleString()} km`)}
          </ul>
          <div class="da-actions">
            <button class="btn ${done ? 'btn-ghost' : 'btn-primary'} btn-sm" type="button" data-da-checkin ${done ? 'disabled' : ''}>${done ? '✓ 已打卡' : '今日打卡'}</button>
            <a class="btn btn-ghost btn-sm" href="#/aircraft/${a.id}">进入机库 →</a>
          </div>
        </div>
      </div>
    </div>`;

    const btn = el.querySelector('[data-da-checkin]');
    if (btn && !done) {
      btn.addEventListener('click', () => {
        storeSet('dailyAircraft', checkin(storeGet('dailyAircraft', {}) || {}, today));
        renderDailyAircraft(el, opts);
        if (opts.onCheckin) opts.onCheckin();
      });
    }
  }).catch((err) => console.error('[daily] 机型目录加载失败:', err));
}
