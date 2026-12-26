/**
 * ui/tour.js — 自动导览(P16):查看页一键环绕讲解。
 * 相机按「整机 → 机头 → 机身 → 机翼 → 动力 → 起落架 → 尾翼 → 灯光 → 收尾」的顺序飞向各部位,
 * 底部字幕条显示该部件知识卡(data/parts.json)里的位置与原理,当前部件同步高亮。
 * 字幕取自部件知识卡,不另写讲解词,内容与「部件图鉴」同源。
 * 完整看完一遍才计入成就「随队讲解」(cav3d.tourDone),中途退出不计;导览不算部件打卡。
 */
import * as THREE from 'three';
import { storeSet } from '../core/store.js';

/* 站位:按绕机顺序,每个部位挑一个代表部件。机型上没有对应网格的站位(如无小翼的机型)自动跳过 */
const STOPS = [
  'nose_radome', 'windshield', 'cabin_window', 'door_l1',
  'wing_box', 'winglet', 'engine_nacelle', 'main_gear',
  'vertical_stabilizer', 'horizontal_stabilizer', 'strobe_light',
];

/** 知识卡的原理只取第一句(以句号 / 感叹号 / 问号结尾):字幕要短,观众在驻留时间内读得完 */
function firstSentence(text, max = 62) {
  const s = String(text || '').split(/(?<=[\u3002\uFF01\uFF1F!?])/)[0] || '';
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

/** 驻留时长按字幕字数定(按每秒约 9 字的阅读速度),并限制在 4–10 秒 */
const holdMs = (stop) => Math.min(10000, Math.max(4000, 2400 + stop.text.length * 90));

/**
 * @param {object} ctx
 *   base      场景基座(addTick)
 *   acRef     { ac } 当前整机
 *   parts     部件图层(ui/parts.js):取景 / 高亮 / 知识卡
 *   dims      变体权威尺寸 { length, span, height }
 *   title     机型中文名(开场字幕用)
 *   flyTo     (preset, dur) 相机飞行通道(与相机预设共用 tween)
 *   mountEl   查看页主卡容器(字幕条挂载点)
 *   setParts  (on) 开关部件图层(导览期间打开,高亮才有脉冲;结束时还原)
 *   onDone    () 完整看完时的回调(查看页据此补检成就)
 */
export function createTour(ctx) {
  const { base, acRef, parts, dims, title, flyTo, mountEl, setParts, onDone } = ctx;

  const bar = document.createElement('div');
  bar.className = 'tour-bar glass-card hud-frame';
  bar.hidden = true;
  bar.innerHTML = `
    <div class="tour-progress"><i></i></div>
    <div class="tour-body">
      <div class="tour-kicker"><span class="tour-step"></span><b class="tour-name"></b></div>
      <p class="tour-text"></p>
    </div>
    <div class="tour-actions">
      <button class="btn btn-ghost btn-sm" type="button" data-tour="toggle">暂停</button>
      <button class="btn btn-ghost btn-sm" type="button" data-tour="next">下一站 →</button>
      <button class="btn btn-ghost btn-sm" type="button" data-tour="exit">退出</button>
    </div>`;
  /* 部件名牌:镜头每站都对准部件中心,所以名牌固定在舞台正中即可指明当前讲的是哪个部件 */
  const tag = document.createElement('div');
  tag.className = 'tour-tag';
  tag.hidden = true;
  tag.innerHTML = '<i></i><span></span>';
  mountEl.append(bar, tag);
  if (getComputedStyle(mountEl).position === 'static') mountEl.style.position = 'relative';

  let stops = [];
  let i = 0;
  let timer = 0;            // 驻留计时器
  let left = 0;             // 暂停时剩余的驻留时间
  let since = 0;            // 本段驻留开始时刻
  let paused = false;
  let playing = false;
  let partsWasActive = false;

  /** 整机取景:与查看页初始机位同款(左前上方,距离约 0.95 倍机长) */
  function overall(sign) {
    const bb = new THREE.Box3().setFromObject(acRef.ac.root);
    const c = bb.getCenter(new THREE.Vector3());
    const L = dims.length;
    const d = Math.max(L * 0.95, 16);
    return { pos: [sign * d * 0.72, c.y + L * 0.18, d * 0.95 * sign], tgt: [0, c.y * 0.8, 0] };
  }

  function buildStops() {
    const list = [{
      name: '整机概览',
      /* 机型名单独成节点(渲染时插入 <b>),非中文语言下才能按名称映射表翻译 */
      before: '这是', nameNode: title,
      text: `:机身长 ${dims.length.toFixed(1)} 米、翼展 ${dims.span.toFixed(1)} 米。镜头将从机头到机尾带你走一圈。`,
      frame: overall(1),
    }];
    for (const id of STOPS) {
      const frame = parts.hasPart(id) ? parts.framePart(id) : null;
      const p = parts.partInfo(id);
      if (!frame || !p) continue;
      list.push({ name: p.name, part: id, frame, text: `${p.where}${firstSentence(p.principle)}` });
    }
    list.push({
      name: '导览结束',
      text: '以上就是整机的主要部位。点「部件图鉴」可以逐个查看完整知识卡,也可以切换涂装或打开夜间模式。',
      frame: overall(-1),
    });
    return list;
  }

  function render() {
    const s = stops[i];
    bar.querySelector('.tour-progress i').style.width = `${((i + 1) / stops.length) * 100}%`;
    bar.querySelector('.tour-step').textContent = `自动导览 · 第 ${i + 1} / ${stops.length} 站`;
    bar.querySelector('.tour-name').textContent = s.name;
    const textEl = bar.querySelector('.tour-text');
    if (s.nameNode) {
      textEl.textContent = s.before;
      textEl.appendChild(Object.assign(document.createElement('b'), { textContent: s.nameNode }));
      textEl.appendChild(document.createTextNode(s.text));
    } else {
      textEl.textContent = s.text;
    }
    tag.hidden = !s.part;                      // 整机概览 / 结束两站没有具体部件
    tag.querySelector('span').textContent = s.name;
  }

  function setToggle() {
    bar.querySelector('[data-tour="toggle"]').textContent = paused ? '继续' : '暂停';
  }

  function clearTimer() {
    clearTimeout(timer);
    timer = 0;
  }

  function goTo(n) {
    i = n;
    if (i >= stops.length) { finish(); return; }
    const s = stops[i];
    parts.highlight(s.part || null);
    flyTo(s.frame, 1.5);
    render();
    left = holdMs(s);
    since = performance.now();
    paused = false;
    clearTimer();
    timer = setTimeout(() => goTo(i + 1), left);
    setToggle();
  }

  function stop() {
    clearTimer();
    playing = false;
    paused = false;
    parts.highlight(null);
    bar.hidden = true;
    tag.hidden = true;
    if (!partsWasActive) setParts(false);
  }

  function finish() {
    storeSet('tourDone', true);
    stop();
    if (onDone) onDone();
  }

  function toggle() {
    if (!playing) return;
    if (paused) {
      paused = false;
      since = performance.now();
      timer = setTimeout(() => goTo(i + 1), Math.max(300, left));
    } else {
      paused = true;
      left -= performance.now() - since;
      clearTimer();
    }
    setToggle();
  }

  function onKey(e) {
    if (e.key === 'Escape' && playing) stop();
  }
  bar.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tour]');
    if (!btn || !playing) return;
    const act = btn.dataset.tour;
    if (act === 'toggle') toggle();
    else if (act === 'next') { paused = false; goTo(i + 1); }
    else if (act === 'exit') stop();
  });
  document.addEventListener('keydown', onKey);
  /* 用户手动关掉部件图层时,导览随之结束(字幕与高亮都依赖它) */
  base.addTick(() => {
    if (playing && !parts.active()) stop();
  });

  return {
    active: () => playing,
    start() {
      if (playing) return;
      stops = buildStops();
      partsWasActive = parts.active();
      if (!partsWasActive) setParts(true);
      playing = true;
      bar.hidden = false;
      goTo(0);
    },
    stop,
    dispose() {
      stop();
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      bar.remove();
      tag.remove();
    },
  };
}
