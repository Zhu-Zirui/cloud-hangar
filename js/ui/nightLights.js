/**
 * ui/nightLights.js — 夜间灯光层(P16):查看页切到夜间模式时点亮整机的外部灯光与客舱灯光。
 *
 * 全部用 THREE.Points 渲染:每类灯组一次绘制,材质是「彩色亮芯 + 柔边」的点精灵,不加任何真实光源——
 * 渲染体检基线(P15)显示本机集显的瓶颈正是阴影与点光。夜间模式下机库整体隐藏,整机停在夜色中的停机坪上,
 * 机身只剩月光,灯光用普通混合就足够醒目。闪烁节律(频闪双闪 / 防撞灯脉冲)
 * 在顶点着色器里按 uTime 计算,CPU 每帧只更新一个 uniform。
 *
 * 位置来源(各模型灯光网格命名不统一,多数机型没有独立灯光网格,所以以几何为主、命名为辅):
 *   舷窗   —— 模型自带舷窗条带的用条带;否则在机翼之前的等截面段沿中线量机背 / 机腹,
 *              舷窗线定在机腹上方 0.64 倍机高处(带舷窗条带的机型实测值),再从机身外侧逐站位打射线贴到蒙皮上;
 *              747 / A380 按两层地板高差再加一排上层客舱舷窗
 *   翼尖灯 —— 机翼网格的最外缘 x;再从上方向下探测翼尖内侧一站的翼面,把左红右绿放在前缘、
 *              白色频闪放在后缘(有命名的翼尖灯网格时用它的中心校正)
 *   防撞灯 —— 机顶 / 机腹红色脉冲:有 beacon 网格用网格,否则在机翼之前的机身段上下打射线
 *   着陆灯 —— 机翼前缘:有命名着陆灯网格用网格,否则向下探测指定站位的翼面取前缘
 *   驾驶舱 —— 风挡中心略高于舷窗线,从前方打射线到风挡,三点冷色微光
 * 左右舷判定:坐标约定为机鼻 +Z、Y 向上,右手系下左舷在 +X;再用网格名里的 L / R、red / green 证据复核。
 * 坐标系与 ui/parts.js、engine/gltfModel.normalizeAircraft 一致:原点在机身轴线中点,地面 y=0,米制。
 */
import * as THREE from 'three';
import { classifyAll } from './parts.js';
import { storeGet, storeSet } from '../core/store.js';

/* 灯组(查看页逐组开关):舷窗(含驾驶舱微光)/ 航行灯 / 频闪与防撞 / 着陆灯 */
export const NL_GROUPS = ['windows', 'nav', 'blink', 'landing'];
const KIND = { WINDOW: 0, STEADY: 1, STROBE: 2, BEACON: 3 };
/* 舷窗线定在机身截面(机腹 → 机背)里的高度占比。
   单通道机型 0.64:取自带独立舷窗条带的机型实测值(A320 0.640 / A321 0.638 / A340 0.665 / 787 0.627)。
   双通道机型下面还有整层货舱,主客舱在截面里偏低,上层客舱靠近机背——按各模型贴图上的舷窗位置实测:
   upper = 上层舷窗线的高度占比;upperZ = 上层客舱段的 z 范围(× 机长,机鼻为正,按各自的上层客舱长度);
   upperMinW = 上层那一排认作机身的最大半宽下限(× 最大半宽):机尾收窄时到这个宽度为止 */
const MAIN_RATIO = 0.64;
/* 没有舷窗条带、但同族机型有条带可对照的,按条带实测值单独给 */
const RATIO = { at42: 0.57, at72: 0.57, a223: 0.69, a346: 0.665 };
const TWO_DECK = {
  a388: { main: 0.41, upper: 0.88, upperZ: [0.29, -0.42], upperMinW: 0.15 },
  b744: { main: 0.48, upper: 0.87, upperZ: [0.36, -0.10], upperMinW: 0.25 },
  b748: { main: 0.48, upper: 0.87, upperZ: [0.36, -0.12], upperMinW: 0.25 },
};
/* 量机身截面用的站位(× 机长):机头锥之后、翼根之前的等截面段,没有机翼 / 短舱 / 起落架干扰 */
const SECTION_Z = [0.10, 0.14, 0.18, 0.22];
const BEACON_Z = 0.22;                           // 防撞灯站位(× 机长):取机翼之前的机身段,高翼机型也不会打到机翼
const LANDING_X = [0.19, 0.50];                  // 着陆灯站位(× 半翼展):避开常见发动机站位
const BIN = 1.0;                                 // 射线求交的 z 分桶宽度(米)

const COLOR = {
  warm: [1.0, 0.84, 0.62], cool: [0.78, 0.88, 1.0], cockpit: [0.62, 0.82, 1.0],
  red: [1.0, 0.13, 0.10], green: [0.12, 1.0, 0.38], white: [0.92, 0.96, 1.0],
  strobe: [1.0, 1.0, 1.0], landing: [1.0, 0.97, 0.90],
};

const VERT = /* glsl */`
attribute vec3 aColor;
attribute float aSize;
attribute float aKind;
attribute float aPhase;
uniform float uTime;
uniform float uScale;          // 画布高度(px) / (2·tan(fov/2)):世界尺寸换算成屏幕像素
varying vec3 vColor;
varying float vAlpha;

void main() {
  float t = uTime + aPhase;
  float k = 1.0;
  if (aKind > 1.5 && aKind < 2.5) {
    /* 频闪灯:约 1.2 s 一组的双闪 */
    float p = mod(t, 1.2);
    k = (p < 0.045 || (p > 0.105 && p < 0.15)) ? 1.0 : 0.0;
  } else if (aKind > 2.5) {
    /* 防撞灯:红色脉冲,熄灭时留一点余辉 */
    float p = mod(t, 0.9);
    k = 0.05 + 0.95 * (smoothstep(0.0, 0.06, p) - smoothstep(0.07, 0.20, p));
  } else if (aKind < 0.5) {
    /* 舷窗:极轻微的明暗起伏 */
    k = 0.9 + 0.1 * sin(t * 1.3);
  }
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * uScale / max(0.5, -mv.z), 180.0);
  vColor = aColor;
  vAlpha = k;
}`;

const FRAG = /* glsl */`
varying vec3 vColor;
varying float vAlpha;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;      // 0 中心 → 1 边缘
  if (d > 1.0 || vAlpha < 0.004) discard;
  float a = 1.0 - d;
  gl_FragColor = vec4(vColor, a * a * vAlpha);      // 亮芯实、外缘柔:像发光点,不像贴片
}`;

/* ---------- 小工具 ---------- */

const _v = new THREE.Vector3();
const _c = new THREE.Vector3();
const _A = new THREE.Vector3();
const _B = new THREE.Vector3();
const _C = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _ray = new THREE.Ray();

function makeBuilder() {
  const b = { p: [], c: [], s: [], k: [], ph: [] };
  /* col 为 [r,g,b],mul 是亮度系数 */
  b.add = (x, y, z, col, mul, size, kind, phase = 0) => {
    b.p.push(x, y, z); b.c.push(col[0] * mul, col[1] * mul, col[2] * mul);
    b.s.push(size); b.k.push(kind); b.ph.push(phase);
  };
  return b;
}

function builderToPoints(b, material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(b.c, 3));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(b.s, 1));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(b.k, 1));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(b.ph, 1));
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;      // 点精灵的屏幕尺寸远大于顶点包络,按顶点剔除会在近景被误裁
  return points;
}

/** 可复现的伪随机数(同一机型每次构建的舷窗明暗一致) */
function makeRnd(seed = 11) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/**
 * 轴对齐射线求交器:把各网格的三角形换算到世界坐标,按 z 分桶(每桶 BIN 米),射线只查所在桶里的三角形。
 * 整机单网格模型(如 a306 有 14 万个三角形)用 THREE.Raycaster 逐条射线全量求交要卡住数秒;
 * 本模块的射线都沿 ±X / ±Y / −Z 三个轴向,每条只经过很少的桶。不做背面剔除,法线翻转的转换模型也能命中。
 * 调用前须已刷新世界矩阵(classifyAll 内会做)。
 */
function makeCaster(meshes) {
  const items = [];
  for (const o of meshes) {
    const pos = o.geometry && o.geometry.attributes.position;
    if (!pos) continue;
    const idx = o.geometry.index;
    const triCount = Math.floor((idx ? idx.count : pos.count) / 3);
    if (!triCount) continue;
    const m = o.matrixWorld.elements;
    const wx = (i) => pos.getX(i) * m[0] + pos.getY(i) * m[4] + pos.getZ(i) * m[8] + m[12];
    const wy = (i) => pos.getX(i) * m[1] + pos.getY(i) * m[5] + pos.getZ(i) * m[9] + m[13];
    const wz = (i) => pos.getX(i) * m[2] + pos.getY(i) * m[6] + pos.getZ(i) * m[10] + m[14];
    const v = new Float32Array(triCount * 9);     // 世界坐标三角形顶点
    const bb = new Float32Array(triCount * 6);    // 每个三角形的 minX minY minZ maxX maxY maxZ
    let z0 = Infinity;
    for (let t = 0; t < triCount; t++) {
      const p = t * 9;
      for (let k = 0; k < 3; k++) {
        const i = idx ? idx.getX(t * 3 + k) : t * 3 + k;
        v[p + k * 3] = wx(i); v[p + k * 3 + 1] = wy(i); v[p + k * 3 + 2] = wz(i);
      }
      const q = t * 6;
      bb[q] = Math.min(v[p], v[p + 3], v[p + 6]); bb[q + 1] = Math.min(v[p + 1], v[p + 4], v[p + 7]); bb[q + 2] = Math.min(v[p + 2], v[p + 5], v[p + 8]);
      bb[q + 3] = Math.max(v[p], v[p + 3], v[p + 6]); bb[q + 4] = Math.max(v[p + 1], v[p + 4], v[p + 7]); bb[q + 5] = Math.max(v[p + 2], v[p + 5], v[p + 8]);
      if (bb[q + 2] < z0) z0 = bb[q + 2];
    }
    const bins = new Map();
    const binAt = (z) => Math.floor((z - z0) / BIN);
    for (let t = 0; t < triCount; t++) {
      for (let b = binAt(bb[t * 6 + 2]), e = binAt(bb[t * 6 + 5]); b <= e; b++) {
        if (!bins.has(b)) bins.set(b, []);
        bins.get(b).push(t);
      }
    }
    items.push({ v, bb, z0, bins, binAt });
  }

  /**
   * 沿坐标轴求最近命中,返回命中点(新向量)或 null。
   * axis 0 / 1 / 2 = X / Y / Z 轴向,dir = ±1;另两个轴的坐标固定为 a、b;from 是沿轴的起点坐标。
   * sweep = true(只用于 −Z 方向)时自 binZ 起逐桶向机尾推进,遇到命中即停。
   */
  function cast(axis, dir, a, b, from, binZ, sweep) {
    const u = axis === 0 ? 1 : 0;          // 垂直于射线的两个轴
    const w = axis === 2 ? 1 : 2;
    _ray.origin.set(0, 0, 0);
    _ray.origin.setComponent(axis, from);
    _ray.origin.setComponent(u, a);
    _ray.origin.setComponent(w, b);
    _ray.direction.set(0, 0, 0);
    _ray.direction.setComponent(axis, dir);
    let best = null;
    let bestD = Infinity;
    for (const it of items) {
      const last = sweep ? it.binAt(-1e4) : it.binAt(binZ);
      for (let bin = it.binAt(binZ); bin >= last; bin--) {
        const list = it.bins.get(bin);
        for (let k = 0; list && k < list.length; k++) {
          const t = list[k];
          const q = t * 6;
          if (a < it.bb[q + u] || a > it.bb[q + u + 3] || b < it.bb[q + w] || b > it.bb[q + w + 3]) continue;
          const p = t * 9;
          _A.set(it.v[p], it.v[p + 1], it.v[p + 2]);
          _B.set(it.v[p + 3], it.v[p + 4], it.v[p + 5]);
          _C.set(it.v[p + 6], it.v[p + 7], it.v[p + 8]);
          if (!_ray.intersectTriangle(_A, _B, _C, false, _hit)) continue;
          const d = dir * (_hit.getComponent(axis) - from);
          if (d < 0 || d >= bestD) continue;
          bestD = d;
          best = (best || new THREE.Vector3()).copy(_hit);
        }
        /* 向 −Z 推进时,这一桶里已有命中就是最近的,后面的桶只会更远 */
        if (sweep && best) break;
      }
    }
    return best;
  }

  if (!items.length) return null;
  return {
    /* 从机身外侧(x = side·x0)朝轴线,返回该高度 / 站位的蒙皮点 */
    hitX: (y, z, side, x0) => cast(0, -side, y, z, side * x0, z),
    hitDown: (x, z) => cast(1, -1, x, z, 1e4, z),
    hitUp: (x, z) => cast(1, 1, x, z, -1e4, z),
    hitFwd: (x, y, z0) => cast(2, -1, x, y, z0, z0, true),
  };
}

/** 某一侧机翼的最外缘 |x|(取机翼网格的全部顶点) */
function extremeX(objects, side) {
  let tip = -Infinity;
  for (const o of objects) {
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (_v.x * side > tip) tip = _v.x * side;
    }
  }
  return tip === -Infinity ? null : tip;
}

/**
 * 从上方向下探测某个 |x| 站位上的翼面,返回 { yTop 上表面最高处, zLE 前缘, zTE 后缘 } 或 null。
 * 翼梢小翼会向外倾斜,最外缘顶点常落在小翼顶端,所以灯光位置按"翼尖内侧一站"的翼面来定。
 */
function wingStation(xAbs, side, caster, L) {
  let yTop = -Infinity, zLE = -Infinity, zTE = Infinity, n = 0;
  const step = Math.min(0.4, Math.max(0.2, L / 90));
  for (let z = L * 0.24; z > -L * 0.26; z -= step) {
    const h = caster.hitDown(side * xAbs, z);
    if (!h) continue;
    n++;
    if (h.y > yTop) yTop = h.y;
    if (h.z > zLE) zLE = h.z;
    if (h.z < zTE) zTE = h.z;
  }
  return n >= 3 ? { yTop, zLE, zTE } : null;
}

/** 机身尾部最末端(尾锥):只看靠近中轴线的顶点,避免取到平尾 / 方向舵后缘 */
function tailTip(objects, rw) {
  let best = null;
  for (const o of objects) {
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (Math.abs(_v.x) > 0.35 * rw) continue;
      if (!best || _v.z < best.z) best = (best || new THREE.Vector3()).copy(_v);
    }
  }
  return best;
}

/* 左舷命名(在 +X 则支持默认)与右舷命名(在 +X 则应翻转)的证据 */
const PORT_NAME = /(^|[^a-z])(lh|left|lft|port)(?=$|[^a-z]|\d)|rednav|nav_?red|red_?light/i;
const STARBOARD_NAME = /(^|[^a-z])(rh|right|rgt|stbd|starboard)(?=$|[^a-z]|\d)|greennav|nav_?green|green_?light/i;
/** 左舷在 +X 还是 −X:默认按右手系 +X;网格名证据一致指向另一侧时才翻转 */
function detectPort(meshes, boxOf, span) {
  let score = 0;
  for (const o of meshes) {
    const s = PORT_NAME.test(o.name) ? 1 : STARBOARD_NAME.test(o.name) ? -1 : 0;
    if (!s) continue;
    const cx = boxOf(o).getCenter(_c).x;
    if (Math.abs(cx) > 0.05 * span) score += Math.sign(cx) * s;
  }
  return score < 0 ? -1 : 1;
}

/* ---------- 构建 ---------- */

let lastStats = null;              // 最近一次构建的截面基准(调试 / 自测用)
let lastMs = 0;                    // 最近一次构建的耗时
let lastSkin = null;               // 最近一次构建的机身求交器(诊断用)
let lastX0 = 0;

/** 按整机网格求出各灯组的点位;返回 { windows, nav, blink, landing } 四个 builder */
function buildPoints(root, dims, variantId) {
  const idx = classifyAll(root, dims, variantId);
  const { L, SP, H, R, wingY, halfSpan } = idx.geo;
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position) meshes.push(o); });
  const boxes = new Map();
  const boxOf = (o) => {
    if (!boxes.has(o)) boxes.set(o, new THREE.Box3().setFromObject(o));
    return boxes.get(o);
  };
  const of = (id) => idx.partMeshes.get(id) || [];
  const all = makeCaster(meshes);

  /* 机身类网格:包络长度占大半机长的(单网格整机也算在内),外加按名字归入机身的部件与舷窗 / 舱门条带 */
  const skin = meshes.filter((o) => { const b = boxOf(o); return b.max.z - b.min.z > 0.6 * L; });
  for (const id of ['fuselage', 'apu', 'nose_radome', 'cabin_window', 'door_l1']) for (const o of of(id)) if (!skin.includes(o)) skin.push(o);
  const skinCaster = makeCaster(skin);
  const x0 = Math.max(halfSpan * 0.5, R * 3.2);
  lastSkin = skinCaster;            // 诊断接口用(控制台里可复现任一高度 / 站位的蒙皮命中)
  lastX0 = x0;
  /* 从机身外侧朝轴线打射线,返回该高度 / 站位的蒙皮点(无网格或未命中返回 null) */
  const sx = (y, z, side) => (skinCaster ? skinCaster.hitX(y, z, side, x0) : null);

  /* 机身截面基准:在各站位沿中线向下 / 向上打射线量机背与机腹。
     机背:比最低值高出 0.6 m 以上的命中是上单翼机型的机翼或天线,剔除后取均值;
     机腹:比最高值低 0.4 m 以上的命中是下垂的舱门等附件,同样剔除后取均值 */
  const tops = [];
  const bots = [];
  if (skinCaster) {
    for (const f of SECTION_Z) {
      const t = skinCaster.hitDown(0, f * L);
      const b = skinCaster.hitUp(0, f * L);
      if (t) tops.push(t.y);
      if (b) bots.push(b.y);
    }
  }
  const skinned = tops.length > 0 && bots.length > 0;   // 是否量到了真实机身(参数化机型回落到估算值)
  let crown = 0;
  let belly = 0;
  if (skinned) {
    const tKeep = tops.filter((v) => v < Math.min(...tops) + 0.6);
    const bKeep = bots.filter((v) => v > Math.max(...bots) - 0.4);
    crown = tKeep.reduce((a, v) => a + v, 0) / tKeep.length;
    belly = bKeep.reduce((a, v) => a + v, 0) / bKeep.length;
  }
  /* 最大半宽:同一段站位从两侧逐高度实测;超出估算半径 1.6 倍的命中是机翼等部件,不算机身 */
  const xMax = 1.6 * R;
  let rw = 0;
  if (skinned) {
    const h = crown - belly;
    for (const f of SECTION_Z) {
      for (let t = 0.06; t < 0.94; t += 0.04) {
        for (const sd of [1, -1]) {
          const p = sx(belly + t * h, f * L, sd);
          if (!p || Math.abs(p.x) > xMax || Math.abs(p.x) < 0.2 * R) continue;
          rw = Math.max(rw, Math.abs(p.x));
        }
      }
    }
  }
  if (!rw) rw = R;
  if (!skinned) { crown = idx.geo.axisY + R; belly = idx.geo.axisY - R; }
  const two = TWO_DECK[variantId] || null;

  /* --- 舷窗:主客舱一排(少数未亮、冷暖略有差异),上层客舱机型再加一排 --- */
  /* 模型自带舷窗条带的(FlightAirMap / FR24 系):直接用条带的高度与前后范围 */
  const strips = meshes.filter((o) => {
    if (!/window/i.test(o.name || '') || /windshield|cockpit|windscreen/i.test(o.name || '')) return false;
    const b = boxOf(o);
    return b.max.y - b.min.y < 1.2 && b.max.z - b.min.z > 0.15 * L;
  });
  let winY = null;
  let zFrom = L * 0.31;
  let zTo = -L * 0.42;
  if (strips.length) {
    const b = strips.reduce((u, o) => u.union(boxOf(o)), new THREE.Box3());
    winY = (b.min.y + b.max.y) / 2;
    zFrom = b.max.z - 0.1;
    zTo = b.min.z + 0.1;
  } else if (skinned) {
    winY = belly + (two ? two.main : (RATIO[variantId] || MAIN_RATIO)) * (crown - belly);
  } else {
    winY = (crown + belly) / 2 + 0.14 * rw;   // 没量到机身:按窄体机的截面比例估算
  }
  lastStats = {
    crown: +crown.toFixed(2), belly: +belly.toFixed(2), rw: +rw.toFixed(2),
    winY: +winY.toFixed(2), source: strips.length ? 'strip' : skinned ? 'section' : 'estimate', skinned,
  };

  const rnd = makeRnd();
  const winSize = Math.min(0.72, Math.max(0.46, 0.36 + 0.05 * rw));   // 舷窗灯直径(米):带柔边,略大于真实舷窗
  const step = 0.58;                                                   // 舷窗间距:各机型真实窗距都在 0.5–0.6 m
  const row = (b, y, from, to, minW) => {
    for (const side of [1, -1]) {
      let miss = 0;
      let hit = false;                      // 首个命中之前的空站位不算数(机头附近本来就没有舷窗)
      let lastX = null;                     // 最近一处真实蒙皮的半宽
      let carry = 0;                        // 被遮挡后沿用上一处半宽放灯的站位数
      for (let z = from; z > to; z -= step) {
        const p = sx(y, z, side);
        let x = p ? p.x : skinned ? null : side * rw * 0.93;
        if (p && Math.abs(p.x) > 1.12 * rw) {
          /* 比机身最大半宽还宽的命中是短舱 / 尾吊发动机 / 螺旋桨挡在机身前面(整机单网格模型才会遇到):
             沿用上一处半宽再放几盏,遮挡太久就先不放,等机身重新露出来再接着排 */
          if (hit && lastX !== null && carry < 6) { carry++; x = side * lastX; } else continue;
        } else {
          carry = 0;
        }
        if (x === null || Math.abs(x) < minW) { if (hit && ++miss > 3) break; continue; }
        hit = true;
        miss = 0;
        lastX = Math.abs(x);
        if (rnd() < 0.1) continue;
        b.add(x + side * 0.04, y, z, rnd() < 0.2 ? COLOR.cool : COLOR.warm, 0.75 + 0.25 * rnd(), winSize, KIND.WINDOW, rnd());
      }
    }
  };
  const windows = makeBuilder();
  row(windows, winY, zFrom, zTo, 0.45 * rw);
  if (two && skinned) row(windows, belly + two.upper * (crown - belly), L * two.upperZ[0], L * two.upperZ[1], two.upperMinW * rw);

  /* --- 驾驶舱:风挡中心略高于舷窗线,从前方打射线到风挡,三点冷色微光(只接受落在机头段的命中) --- */
  if (all) {
    for (const [fx, fy] of [[0, 0.12], [-0.3, -0.03], [0.3, -0.03]]) {
      const h = all.hitFwd(fx * rw, winY + fy, L * 1.5);
      if (h && h.z > L * 0.3 && h.z < L * 0.5) windows.add(h.x, h.y + 0.02, h.z + 0.05, COLOR.cockpit, 0.85, winSize * 1.5, KIND.STEADY);
    }
  }

  /* --- 航行灯(左红右绿常亮 + 尾白)与频闪灯(翼尖白色双闪) --- */
  const nav = makeBuilder();
  const blink = makeBuilder();
  const port = detectPort(meshes, boxOf, SP);
  const wingMeshes = [...new Set(['wing_box', 'winglet', 'aileron', 'slat', 'flap', 'spoiler', 'strobe_light'].flatMap(of))];
  const tipSrc = wingMeshes.length ? wingMeshes : meshes.filter((o) => { const b = boxOf(o); return b.max.x - b.min.x > 0.8 * SP; });
  /* 探测翼面只看机翼网格;整机单网格模型没有分类出机翼时退回整机 */
  const wingCaster = tipSrc.length && (tipSrc.length < meshes.length || tipSrc[0] !== meshes[0]) ? makeCaster(tipSrc) : all;
  for (const side of [port, -port]) {
    const col = side === port ? COLOR.red : COLOR.green;
    const st = extremeX(tipSrc, side);
    /* 命名的翼尖灯网格:中心即灯光位置(优先于几何估算) */
    const named = of('strobe_light').find((o) => {
      const cx = boxOf(o).getCenter(_c).x;
      return Math.sign(cx) === side && Math.abs(cx) > 0.8 * (st === null ? halfSpan * 0.9 : st);
    });
    const wing = st === null || !wingCaster ? null : wingStation(st - 0.6, side, wingCaster, L);
    if (named) {
      const c = boxOf(named).getCenter(new THREE.Vector3());
      nav.add(c.x, c.y, c.z, col, 1.0, 1.25, KIND.STEADY);
      blink.add(c.x, c.y, c.z - 0.4, COLOR.strobe, 1.0, 1.7, KIND.STROBE);
    } else if (wing) {
      nav.add(side * (st - 0.12), wing.yTop - 0.1, wing.zLE + 0.12, col, 1.0, 1.25, KIND.STEADY);
      blink.add(side * (st - 0.16), wing.yTop - 0.1, wing.zTE + 0.03, COLOR.strobe, 1.0, 1.7, KIND.STROBE);
    } else {
      nav.add(side * halfSpan * 0.99, wingY + 0.08 * R, -0.06 * L, col, 1.0, 1.25, KIND.STEADY);
      blink.add(side * halfSpan * 0.99, wingY + 0.08 * R, -0.12 * L, COLOR.strobe, 1.0, 1.7, KIND.STROBE);
    }
  }
  const tail = tailTip(skin, rw);
  if (tail) nav.add(tail.x, tail.y + 0.03, tail.z - 0.04, COLOR.white, 1.0, 1.1, KIND.STEADY);

  /* --- 防撞灯:机顶 / 机腹红色脉冲(有 beacon 网格用网格) --- */
  const isGearOrDoor = (o) => /gear|door/i.test(o.name || '');
  const midY = (crown + belly) / 2;
  /* 命名的 beacon 灯里落在机头下方的是鼻轮转弯灯 / 滑行灯(白光),归到着陆灯组 */
  const noseLights = [];
  const namedBeacons = meshes.filter((o) => {
    if (!/beacon/i.test(o.name || '') || isGearOrDoor(o)) return false;
    const b = boxOf(o);
    if (b.getCenter(_c).z > L * 0.35 && b.getCenter(_c).y < midY) { noseLights.push(o); return false; }
    return true;
  });
  if (namedBeacons.length) {
    for (const o of namedBeacons) {
      const c = boxOf(o).getCenter(new THREE.Vector3());
      blink.add(c.x, c.y, c.z, COLOR.red, 1.0, 1.3, KIND.BEACON, 0.3);
    }
  } else {
    const zb = L * BEACON_Z;
    const top = all ? all.hitDown(0, zb) : null;
    const bot = all ? all.hitUp(0, zb) : null;
    if (top) blink.add(top.x, top.y + 0.05, top.z, COLOR.red, 1.0, 1.3, KIND.BEACON, 0.3);
    if (bot) blink.add(bot.x, bot.y - 0.05, bot.z, COLOR.red, 1.0, 1.3, KIND.BEACON, 0.75);
    if (!top && !bot) blink.add(0, crown + 0.05, zb, COLOR.red, 1.0, 1.3, KIND.BEACON, 0.3);
  }

  /* --- 着陆灯:机翼前缘白色(有命名着陆灯网格用网格;机翼网格不全、探不到翼面时退回整机探测) --- */
  const landing = makeBuilder();
  const isLandingName = (name) => /land|taxi|turnoff|lhlight|rhlight|light_?wing|wing_?light|winglamp|llight|rlight/i.test(name || '')
    && !/gear|door|nav|strobe|beacon/i.test(name || '');
  const namedLand = [...meshes.filter((o) => isLandingName(o.name)), ...noseLights];
  const wingLights = (caster) => {
    let n = 0;
    for (const side of [1, -1]) {
      for (const fx of LANDING_X) {
        const wing = caster ? wingStation(fx * halfSpan, side, caster, L) : null;
        if (wing) { landing.add(side * fx * halfSpan, wing.yTop - 0.1, wing.zLE + 0.06, COLOR.landing, 1.0, 1.8, KIND.STEADY); n++; }
      }
    }
    return n;
  };
  if (namedLand.length) {
    for (const o of namedLand) {
      const c = boxOf(o).getCenter(new THREE.Vector3());
      landing.add(c.x, c.y, c.z + 0.08, COLOR.landing, 1.0, 1.8, KIND.STEADY);
    }
  } else if (wingLights(wingCaster) < 2) {
    /* 上一轮已放入的零星点位作废,用整机重新探测 */
    landing.c.length = landing.p.length = landing.s.length = landing.k.length = landing.ph.length = 0;
    if (wingCaster !== all) wingLights(all);
  }
  if (!landing.s.length) landing.add(0.13 * halfSpan, 0.17 * H, 0.10 * L, COLOR.landing, 1.0, 1.8, KIND.STEADY);

  return { windows, nav, blink, landing };
}

/* ---------- 灯光层 ---------- */

/**
 * @param {object} base 场景基座(scene / camera / renderer / addTick)
 */
export function createNightLights({ base }) {
  const { scene, camera, renderer } = base;
  /* 挂在场景根下:整机 root 位于原点且无额外变换,世界坐标即机体坐标 */
  const group = new THREE.Group();
  group.name = 'night-lights';
  group.visible = false;
  scene.add(group);

  const uniforms = { uTime: { value: 0 }, uScale: { value: 600 } };
  const makeMaterial = () => new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, depthTest: true,
  });

  const points = new Map();           // 组名 → THREE.Points
  let cur = null;                     // 当前整机 { root, dims, variantId }
  let builtFor = null;                // 已构建点位所对应的整机 root
  let on = false;
  const opts = { windows: true, nav: true, blink: true, landing: true, ...(storeGet('nightLights', {}) || {}) };

  function applyVisibility() {
    for (const [name, p] of points) p.visible = opts[name] !== false;
  }

  /* 惰性构建:第一次开夜间模式(或换装后仍处于夜间)才对整机打射线求位置。
     构建失败时不记为"已构建":下次开夜间模式会重试,也不会留下半套灯 */
  function rebuild() {
    for (const p of points.values()) {
      group.remove(p);
      p.geometry.dispose();
      p.material.dispose();
    }
    points.clear();
    if (!cur) { builtFor = null; return; }
    const t0 = performance.now();
    const built = buildPoints(cur.root, cur.dims, cur.variantId);
    lastMs = Math.round(performance.now() - t0);
    for (const name of NL_GROUPS) {
      if (!built[name].s.length) continue;
      const p = builderToPoints(built[name], makeMaterial());
      group.add(p);
      points.set(name, p);
    }
    builtFor = cur.root;
    applyVisibility();
  }

  /* 世界尺寸 → 像素的换算系数随画布高度 / 视场角变化 */
  let lastW = 0;
  let lastH = 0;
  const tick = (_dt, t) => {
    if (!group.visible) return;
    const cv = renderer.domElement;
    if (cv.width !== lastW || cv.height !== lastH) {
      lastW = cv.width;
      lastH = cv.height;
      uniforms.uScale.value = cv.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    }
    uniforms.uTime.value = t;
  };
  base.addTick(tick);

  return {
    /** 记录当前整机;处于夜间模式时立即重建点位(涂装换装后调用) */
    bind(root, dims, variantId) {
      cur = { root, dims, variantId };
      if (on) rebuild();
    },
    setNight(isOn) {
      on = !!isOn;
      if (on && builtFor !== (cur && cur.root)) rebuild();
      group.visible = on;
    },
    isOn: () => on,
    /** 单个灯组开关(持久化,下次进入查看页沿用) */
    setOption(name, val) {
      if (!NL_GROUPS.includes(name)) return;
      opts[name] = !!val;
      storeSet('nightLights', opts);
      applyVisibility();
    },
    getOption: (name) => opts[name] !== false,
    count: () => Object.fromEntries([...points].map(([name, p]) => [name, p.geometry.attributes.position.count])),
    stats: () => lastStats && { ...lastStats, ms: lastMs },
    /** 诊断:某个高度 / 站位上,从某一侧(1 = +X)打向轴线的蒙皮命中点 [x,y,z] 或 null */
    probeX: (y, z, side) => { const h = lastSkin && lastSkin.hitX(y, z, side, lastX0); return h ? [+h.x.toFixed(2), +h.y.toFixed(2), +h.z.toFixed(2)] : null; },
    dispose() {
      base.removeTick(tick);
      scene.remove(group);
      for (const p of points.values()) {
        p.geometry.dispose();
        p.material.dispose();
      }
      points.clear();
    },
  };
}
