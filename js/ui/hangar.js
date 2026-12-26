/**
 * ui/hangar.js — 机库首页(#/hangar)
 * hero 区:文案 + 3D 场景(场景基座 + 真实 GLB 整机轮展 + 1.8m 人形剪影立牌)
 * 机队区:机型卡片栅格(读 data/aircraft/*.json;封面为 dev/thumbs.html 离线渲染的真实模型缩略图)
 */
import * as THREE from 'three';
import { createSceneBase } from '../scene.js';
import { loadAllVariants, loadVariant } from '../engine/aircraft.js';
import { buildGltfAircraft } from '../engine/gltfModel.js';
import { getAllLiveries } from '../engine/livery.js';
import { storeGet } from '../core/store.js';
import { checkAchievements, RANKS } from './game.js';
import { renderDailyAircraft } from './daily.js';

/* 机型卡片:数据来自 data/aircraft/*.json(仅真实模型变体,loadAllVariants 已过滤) */
const CARD_DESC = {
  b738: '波音 737NG 系列中坚,国内航线最常见的窄体机之一。',
  a20n: '空客窄体销量王牌,鲨鳍小翼与大直径发动机一眼可辨。',
  a21n: '窄体加长旗舰,国内干线和热点商务航线的主力机型。',
  a320: 'A320 家族开山之作,ceo 世代经典翼尖小翼,国内早期空客机队主力。',
  a321: 'A320 加长型,单通道里的"准干线",航班密度极高的双舱门布局。',
  a332: '中远程宽体双发,航程突出,长期服务洲际航线。',
  a333: 'A330 加长客运型,国内区域宽体与客改货市场的常客。',
  b788: '梦想客机首发型号,复合材料机身与超大舷窗是标志。',
  b789: '787 加长型,国内航司洲际航线的主力宽体之一。',
  a359: '空客新一代宽体,XWB 复合机翼与"墨镜"式风挡醒目。',
  b748: '珍宝巨机最新一代,国内当前以国航客机为主。',
  /* P13(二):批量补注册 15 变体 */
  a343: '四发远程宽体,四具发动机一排挂在翼下,辨识度极高。',
  a388: '全球最大客机,全双层机身与 80 米翼展一眼可辨。',
  at42: '双涡桨支线主力,高翼平直机翼与六叶螺旋桨。',
  at72: 'ATR 42 的加长支线涡桨,欧洲区域航线常客。',
  b744: '经典珍宝客机,上凸驼峰加四发,曾是洲际航线的图腾。',
  b752: '窄体里的远程快线,国内已退役但性能依旧出色。',
  b763: '双发宽体先驱,国内老牌洲际与货运机型。',
  a221: '原庞巴迪 CS100,新一代高效支线窄体。',
  a223: '原庞巴迪 CS300,A220 家族加长型。',
  e145: '50 座 T 形尾翼支线喷气,支线航空黄金年代的记忆。',
  e170: 'E 喷气家族首发型号,70 座级支线主力。',
  e175: 'E170 加长型,北美支线市场保有量最大。',
  e190: '百座级 E 喷气,国内曾由天津航空等批量运营。',
  md11: 'DC-10 的现代化三发宽体,翼梢小翼是其标志。',
  t134: '苏联短程双发,发动机后置机身两侧,图氏经典。',
  /* P13(三):FR24 dae 源转换 6 变体 */
  a346: 'A340 家族加长旗舰,机身 75 米,四发长航程宽体。',
  a318: 'A320 家族最小成员,短跑道与高高原机场的灵活选手。',
  a319: 'A320 缩短型,国内高高原与支线干线的经典选择。',
  b753: '757 家族加长型,纤长机身配大推力发动机。',
  b764: '767 系列最大客运型,跨洋舒适性口碑出众。',
  dh8d: '冲 8 Q400,涡桨支线里的速度标杆,客舱降噪出色。',
  /* P13(四):FGMEMBERS .ac 转换 2 变体 */
  f100: '荷兰福克旗舰支线,机尾发动机与 T 形尾翼是标志。',
  conc: '唯一投入运营的超音速客机,三角翼与可下垂机头绝无仅有。',
  /* P13(五):FGMEMBERS 批量二 9 变体 */
  a306: '世界首款双发宽体的收官改进型,国内老一辈旅客的记忆。',
  a310: 'A300 缩短型,翼梢小翼的首批应用者。',
  dc10: '麦道三发宽体,翼根双发加垂尾根一发布局独特。',
  t154: '苏联干线三发主力,中国民航 80-90 年代的俄式记忆。',
  a24r: '苏联支线涡桨,中国运-7 的原型机。',
  b39e: '737NG 最长型号,单通道里的大容量选手。',
  b712: '原 MD-95,尾置双发 T 尾的末代麦道血统。',
  b722: '三发尾置的波音经典,60-70 年代全球干线主力。',
  b77w: '777 家族旗舰,全球最大双发客机,洲际航线绝对主力。',
};

/* 首页 hero 轮展机型(点击切换、按需加载;必须是已有真实 GLB 的变体) */
const HERO_PICKS = [
  { id: 'b788', label: '787-8' },
  { id: 'a359', label: 'A350-900' },
  { id: 'b738', label: '737-800' },
  { id: 'a388', label: 'A380' },
];

/* 机型卡封面缺失时的回退:自绘民航客机俯视剪影(内联 SVG) */
const SILHOUETTE_SVG = `
<svg viewBox="0 0 96 72" fill="none" stroke="currentColor" stroke-width="1.6"
     stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
  <path d="M48 3 C49.6 3 50.8 6.5 51 12 L51 38 L51.6 58 L49.6 67 L48 69 L46.4 67 L44.4 58 L45 38 L45 12 C45.2 6.5 46.4 3 48 3 Z"/>
  <path d="M45.6 31 L9 45 L9 49 L45.6 39 Z"/>
  <path d="M50.4 31 L87 45 L87 49 L50.4 39 Z"/>
  <path d="M46.4 57 L34 64 L34 66.5 L46.4 62.5 Z"/>
  <path d="M49.6 57 L62 64 L62 66.5 L49.6 62.5 Z"/>
  <rect x="19" y="36" width="6.5" height="9" rx="2.2"/>
  <rect x="70.5" y="36" width="6.5" height="9" rx="2.2"/>
</svg>`;

/** 1.8m 人形剪影立牌:Canvas 画剪影,双面贴片,旁置对比比例 */
function buildHumanStandee() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#16222f';
  ctx.beginPath(); // 头
  ctx.arc(128, 58, 32, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); // 肩、身、双腿剪影(画布 512px 高 ↔ 2.1m,人形约 440px ↔ 1.8m)
  ctx.moveTo(72, 116);
  ctx.quadraticCurveTo(74, 96, 102, 92);
  ctx.quadraticCurveTo(128, 84, 154, 92);
  ctx.quadraticCurveTo(182, 96, 184, 116);
  ctx.lineTo(170, 300);
  ctx.lineTo(164, 460); ctx.lineTo(138, 460); ctx.lineTo(132, 320);
  ctx.lineTo(124, 320); ctx.lineTo(118, 460); ctx.lineTo(92, 460); ctx.lineTo(86, 300);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7fd4ff';
  ctx.font = '600 44px Consolas, "SF Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('1.8 m', 128, 504);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const standee = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 2.1),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }),
  );
  standee.position.set(9, 1.05, 9); // 机头右侧
  return standee;
}

/* ---------- 页面渲染 ---------- */

export function render(container) {
  let disposed = false;
  container.innerHTML = `
  <div class="container">
    <section class="hero">
      <div class="hero-copy glass-card anim-fade-up">
        <div class="hero-en">AEROATLAS · CHINA CIVIL AVIATION 3D</div>
        <h1>AeroAtlas</h1>
        <p class="hero-desc"><span id="hero-count">-- 款真实民航机型的 3D 模型:</span>
          360° 赏机、切换真实涂装、点选部件学知识——你的私人民航图鉴机库。</p>
        <div class="hero-chips">
          <span class="chip">360° 赏机</span><span class="chip">涂装切换</span>
          <span class="chip">部件知识</span><span class="chip">机场图鉴</span>
          <span class="chip rank-chip" id="hero-rank" hidden title="答题等级(P6)"></span>
        </div>
        <div class="hero-actions">
          <button class="btn btn-primary" id="btn-goto-fleet">浏览机队 ↓</button>
          <a class="btn btn-ghost" href="#/compare">机型对比</a>
          <a class="btn btn-ghost" href="#/wiki">了解项目</a>
        </div>
      </div>
      <div class="hero-stage glass-card hud-frame anim-fade-up anim-delay-1">
        <div class="stage-3d" id="hero-3d"></div>
        <div class="stage-pick" id="hero-pick" role="group" aria-label="切换展示机型"></div>
        <div class="stage-name" id="hero-name"></div>
        <div class="v-loading" id="hero-loading"><div class="ring"></div>整机总装中…</div>
        <div class="stage-hint">
          <span>拖拽 旋转</span><span>滚轮 缩放</span><span>右键 平移</span>
        </div>
        <a class="btn btn-primary btn-sm stage-enter" id="hero-enter" href="#/aircraft/b788">进入机库 →</a>
      </div>
    </section>

    <section class="g-daily-sec anim-fade-up" id="home-daily">
      <h2 class="section-title">每日一机 <span class="sub">DAILY AIRCRAFT · 每天认识一款机型</span></h2>
      <div id="home-daily-card"></div>
    </section>

    <section id="fleet">
      <h2 class="section-title">机队图鉴
        <span class="sub" id="fleet-sub">FLEET · -- VARIANTS · 点击卡片进入机库</span>
      </h2>
      <div class="grid grid-cards" id="fleet-cards">
        <div class="v-loading" style="grid-column:1/-1;position:static;padding:40px 0"><div class="ring"></div>加载机型数据…</div>
      </div>
    </section>
  </div>`;

  /* 等级徽章(P6):hero 处显示答题等级;并全量补检一次成就(P3/P5 打卡的徽章在此触发 toast) */
  const rankEl = container.querySelector('#hero-rank');
  const rank = storeGet('pilotRank', 0) || 0;
  if (rank > 0 && rankEl) {
    rankEl.hidden = false;
    rankEl.textContent = `${RANKS[rank]} ${'★'.repeat(rank === 4 ? 5 : rank)}`;
  }
  checkAchievements().catch(() => {});

  /* P16 每日一机卡片(与成就中心共用 daily.js;打卡后补检成就) */
  renderDailyAircraft(container.querySelector('#home-daily-card'), { onCheckin: () => checkAchievements().catch(() => {}) });

  /* 机队卡片:异步读全量变体 JSON;涂装角标读 liveries.json(可切换涂装数);
     机型数量回填 hero 文案与标题(不再写死) */
  Promise.all([loadAllVariants(), getAllLiveries().catch(() => ({ liveries: [] }))]).then(([variants, lv]) => {
    if (disposed) return;
    const wrap = container.querySelector('#fleet-cards');
    if (!wrap) return;
    const countEl = container.querySelector('#hero-count');
    const subEl = container.querySelector('#fleet-sub');
    if (countEl) countEl.textContent = `${variants.length} 款真实民航机型的 3D 模型:`;
    if (subEl) subEl.textContent = `FLEET · ${variants.length} VARIANTS · 点击卡片进入机库`;
    const lvCount = {};
    for (const l of lv.liveries) lvCount[l.variant] = (lvCount[l.variant] || 0) + 1;
    const exploredN = (storeGet('exploredParts', []) || []).length;   // P3 部件打卡进度
    const seenLv = new Set(storeGet('seenLiveries', []) || []);       // P6 涂装收集进度
    wrap.innerHTML = variants.map((v, i) => {
      const vLv = lv.liveries.filter((l) => l.variant === v.id);
      const seenN = vLv.filter((l) => seenLv.has(l.id)).length;
      return `
      <article class="ac-card glass-card anim-fade-up anim-delay-${(i % 3) + 1}">
        <div class="ac-art">
          <img class="ac-thumb" src="assets/thumbs/${v.id}.webp" alt="" loading="lazy" decoding="async" width="640" height="400">
          <span class="art-badges">
            <span class="parts-badge" title="部件图鉴探索进度(共 30 项)">部件 ${exploredN}/30</span>
            <span class="livery-badge" title="该机型可选涂装数量(含原厂)">涂装 ×${vLv.length}</span>
          </span>
        </div>
        <div class="ac-meta">
          <span class="ac-family">${v.familyCn}</span>
          <span class="collect-badge" title="该机型涂装收集进度(看过即点亮)"><span class="dot"></span>涂装 ${seenN}/${vLv.length}</span>
        </div>
        <h3>${v.cnName.replace(/^空客 |^波音 |^中国商飞 /, '')}</h3>
        <p class="ac-desc">${CARD_DESC[v.id] || ''}</p>
        <a class="btn btn-ghost btn-sm" href="#/aircraft/${v.id}">进入机库 →</a>
      </article>`;
    }).join('');
    /* 封面缺失(新增机型尚未跑 dev/thumbs.html)时回退为剪影,不留破图 */
    const tpl = document.createElement('template');
    tpl.innerHTML = SILHOUETTE_SVG.trim();
    wrap.querySelectorAll('.ac-thumb').forEach((img) => {
      img.addEventListener('error', () => {
        const art = img.closest('.ac-art');
        art.classList.add('no-thumb');
        img.replaceWith(tpl.content.firstElementChild.cloneNode(true));
      }, { once: true });
    });
  }).catch((err) => console.error('[hangar] 机型数据加载失败:', err));

  /* 3D 场景:基座 + 真实 GLB 整机 + 剪影立牌 */
  const stageEl = container.querySelector('#hero-3d');
  const base = createSceneBase(stageEl, {
    cameraPos: [40, 12, 48],
    target: [0, 3.5, 0],
    minDistance: 12,
    maxDistance: 260,
  });
  const standee = buildHumanStandee();
  base.scene.add(standee);

  /* hero 真机轮展:默认首项,点机型标签按需加载替换;换机过程中旧机留在台上,不出现空场 */
  const heroPick = container.querySelector('#hero-pick');
  const heroName = container.querySelector('#hero-name');
  const heroEnter = container.querySelector('#hero-enter');
  const heroLoading = container.querySelector('#hero-loading');
  heroPick.innerHTML = HERO_PICKS.map((p) => `<button type="button" data-id="${p.id}">${p.label}</button>`).join('');
  const hero = { cur: null, tick: null, token: 0, id: null };

  /* 取景:停机坪前左上方 3/4 视角。距离按"机长与翼展较大者"取,
     保证自转一圈任何方位整机都在画面内(hero 舞台约 1.5:1) */
  function frameHero(v) {
    const R = Math.max(v.length, v.span) / 2;
    const d = R * 2.8;
    base.camera.position.set(d * 0.60, d * 0.30 + v.height * 0.5, d * 0.74);
    base.controls.target.set(0, v.height * 0.42, 0);
    base.controls.minDistance = R * 0.9;
    base.controls.maxDistance = R * 7;
    base.controls.update();
  }

  async function showHero(id) {
    const token = ++hero.token;
    hero.loadingId = id;
    heroLoading.hidden = false;
    try {
      const info = await loadVariant(id);
      const v = info && info.variant;
      if (!v) throw new Error(`机型数据缺失:${id}`);
      const ac = await buildGltfAircraft(id, base.renderer, { length: v.length, span: v.span, height: v.height });
      if (disposed || token !== hero.token) { ac.dispose(); return; } // 已换机/已离开页面
      if (hero.cur) {
        base.removeTick(hero.tick);
        base.scene.remove(hero.cur.root);
        hero.cur.dispose();
      }
      hero.cur = ac;
      hero.id = id;
      base.scene.add(ac.root);
      hero.tick = (dt, t) => ac.update(dt, t);
      base.addTick(hero.tick);
      frameHero(v);
      standee.position.set(-(v.span / 2) - 6, 1.05, v.length * 0.18); // 人形立牌挪到左翼尖外
      heroName.textContent = v.cnName;
      heroEnter.href = `#/aircraft/${id}`;
      heroPick.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
      base.controls.autoRotate = true; // 换机后重新开始展示自转
    } catch (err) {
      console.error('[hangar] hero 机型加载失败:', err);
      if (token === hero.token && !hero.cur) heroName.textContent = '机型数据加载失败,请刷新重试';
    } finally {
      if (token === hero.token && !disposed) { hero.loadingId = null; heroLoading.hidden = true; }
    }
  }
  const onPick = (e) => {
    const btn = e.target.closest('button[data-id]');
    if (btn && btn.dataset.id !== hero.id && btn.dataset.id !== hero.loadingId) showHero(btn.dataset.id);
  };
  heroPick.addEventListener('click', onPick);
  showHero(HERO_PICKS[0].id);

  // 无人操作时缓慢自转展示,用户接管即停
  base.controls.autoRotate = true;
  base.controls.autoRotateSpeed = 0.55;
  base.controls.addEventListener('start', () => { base.controls.autoRotate = false; });

  /* hero 滚出视口或标签页隐藏时暂停渲染(真机比占位机重得多,空闲时不占 GPU) */
  let inView = true;
  const syncActive = () => base.setActive(inView && !document.hidden);
  const io = new IntersectionObserver((entries) => { inView = entries[entries.length - 1].isIntersecting; syncActive(); });
  io.observe(stageEl);
  document.addEventListener('visibilitychange', syncActive);

  // "浏览机队"平滑滚动
  const btn = container.querySelector('#btn-goto-fleet');
  const fleet = container.querySelector('#fleet');
  const onGoFleet = () => fleet.scrollIntoView({ behavior: 'smooth' });
  btn.addEventListener('click', onGoFleet);

  // 清理:移除 DOM 监听 + 完整释放 3D 场景(防内存泄漏);在途的换机请求返回后自行释放
  return () => {
    disposed = true;
    hero.token++;
    btn.removeEventListener('click', onGoFleet);
    heroPick.removeEventListener('click', onPick);
    io.disconnect();
    document.removeEventListener('visibilitychange', syncActive);
    base.dispose();
  };
}
