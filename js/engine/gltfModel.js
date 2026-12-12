/**
 * engine/gltfModel.js — 真实模型加载通道(铁律 2026-10-25 修订后启用)
 *
 * 模型实体存移动硬盘 D:\云端机库-assets\models\<id>\<id>.glb,
 * 经 junction cloud-hangar/assets 以相对路径 assets/models/... 访问。
 * 来源:Flightradar24/fr24-3d-models(GPL-2.0),见 assets/CREDITS.md。
 *
 * 职责:GLB → THREE.Group;归一化(米制、机鼻 +Z、轮子接地);
 * partId 补齐(遍历命名猜测:P3 热点依赖);动画混入器透出(若有)。
 * 无模型的变体(C919/A35K/B38M)仍走参数化引擎,两条通道按 VARIANT_CHANNELS 切换。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getEnvMap } from './materials.js';

/* 真实 GLB 变体表已抽到 ./glbVariants.js(纯数据);这里 re-export 保持既有导入方不变 */
import { GLB_VARIANTS } from './glbVariants.js';
export { GLB_VARIANTS };
/* 仍舍弃(上游无免费可分发真实模型,含 .ac 格式需转换器):b38m/c919/a35k 及
   目录其余约 50 款(737 系/777/A330neo/787-10/CRJ/Q400/福克/协和等)。 */

const cache = new Map(); // assetId → Promise<THREE.Group>(克隆模板)

/* 源模型机鼻朝向表(key = GLB 文件名主名,涂装变体如 b788-cz 共用主型号值)。
   实测方法:解包 GLB,按名字定位机鼻证据(鼻锥/前起舱门/皮托管)与机尾证据
   (方向舵/垂尾/APU 排气)比较 z。其余 9 变体机鼻 +Z → yaw 0;
   a20n/a320/a321 机鼻 +X → −90°(a320/a321 的"端均高度"启发式曾误判为 −X,
   2026-11-01 以页内世界坐标逐网格实测定案:试 +90° 后机鼻落 −Z,故取 −90°)。
   新增变体必须先实测后补表,勿再引入全局盲翻转。 */
const SOURCE_NOSE_YAW = {
  a20n: -Math.PI / 2, a320: -Math.PI / 2,
  /* P13(二)批量:页内 matrixWorld 命名网格证据实测(离线 trimesh 场景图变换方向
     易反,不可作为定案依据;a388/a223/e145/e170/e175/e190/md11/t134 均源机鼻 +Z) */
  b752: -Math.PI / 2,
  /* FG 系 .ac:机身沿源 X 轴(FG 惯例),机鼻源 −X → yaw +90°(页内顶点高度分布实测定案) */
  f100: Math.PI / 2,
  conc: Math.PI / 2,
  /* P13(五)批量:FG 惯例机鼻 −X → +90°(页内逐款复核) */
  a306: Math.PI / 2, a310: Math.PI / 2, a24r: Math.PI / 2,
  b39e: Math.PI / 2, b712: Math.PI / 2, b722: Math.PI / 2,
  b77w: Math.PI / 2, dc10: Math.PI / 2, t154: Math.PI / 2,
};

function sourceNoseYaw(assetId) {
  const base = String(assetId).split('/').pop().replace(/\.glb$/i, '').split('-')[0];
  return SOURCE_NOSE_YAW[base] ?? 0;
}

/** 加载 GLB(缓存原始模板,调用方 clone) */
export function loadGltfTemplate(assetId) {
  if (!cache.has(assetId)) {
    const p = new Promise((resolve, reject) => {
      new GLTFLoader().load(
        assetId,
        (gltf) => {
          const scene = gltf.scene;
          scene.traverse((o) => {
            if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; }
          });
          resolve(scene);
        },
        undefined,
        (err) => reject(new Error(`GLB 加载失败 ${assetId}: ${err}`)),
      );
    });
    cache.set(assetId, p);
  }
  return cache.get(assetId);
}

/**
 * 归一化模型:中心原点(机身轴线中点)、机鼻 +Z、轮子贴 y=0。
 * 源模型朝向不做自动猜测:2026-10-26 逐 GLB 解包核验,9 变体中 8 个源机鼻 +Z、
 * a20n 源机鼻 +X(见 SOURCE_NOSE_YAW);此前"FR24 机鼻 −Z,统一 +180°"的盲翻转
 * 把 8 个机型转成机鼻 −Z,导致查看页前视/尾翼预设与部件图鉴空间分类全部首尾颠倒。
 * @param {THREE.Group} scene gltf.scene
 * @param {object} dims { length, span, height } 权威数据表米数
 * @param {number} yaw 源模型机鼻对准 +Z 所需的绕 Y 旋转(弧度,见 sourceNoseYaw)
 * @returns {THREE.Group} 归一化后的根组(y=0 为地面,机身轴线 ≈ dims.axisY)
 */
export function normalizeAircraft(scene, dims, yaw = 0) {
  const root = new THREE.Group();
  const inner = scene; // 直接操作原场景(每个变体只加载一份,viewer 一次一机)

  // 1) 先按实测表对准机鼻,再测包围盒(yaw 为 ±90° 时纵轴随旋转从 X 落到 Z)
  inner.rotation.y = yaw;
  const size = new THREE.Box3().setFromObject(inner).getSize(new THREE.Vector3());

  // 2) 等比缩放到真实长度
  const scale = dims.length / size.z;
  inner.scale.multiplyScalar(scale);
  size.multiplyScalar(scale);

  // 3) 重新计算包围盒:水平居中(z/x),底面(机轮)贴 y=0 —— 模型自带起落架
  const box2 = new THREE.Box3().setFromObject(inner);
  const c2 = new THREE.Vector3();
  box2.getCenter(c2);
  inner.position.set(-c2.x, -box2.min.y, -c2.z);

  root.add(inner);
  root.userData.dims = { ...dims, actual: { x: size.x, y: size.y, z: size.z }, scale };
  return root;
}

/**
 * 无 UV 网格的兜底材质:保留底色/双面/粗糙度,去掉全部贴图并按不透明渲染。
 * three.js 对缺失的 uv 属性按常量 (0,0) 采样,整段网格只会取到贴图左上角那一个纹素——
 * FG 系 .ac 转换的 11 款里有 35 个图元缺 UV:a310 左上角纹素透明(材质又是 BLEND)→ 整机隐形;
 * b722 左上角纹素是深色 → 整架发黑。真正的修复在转换器补 UV,这里先保证飞机看得见。
 */
function untexturedFallback(src, cache) {
  if (!cache.has(src)) {
    const m = src.clone();
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap']) m[key] = null;
    m.transparent = false;
    m.depthWrite = true;
    m.needsUpdate = true;
    cache.set(src, m);
  }
  return cache.get(src);
}

/**
 * 真实模型通道:返回与 buildAircraft 兼容的接口。
 * 动画:GLB 自带动画则播放(风扇/舵面),否则静态;开关面板仅夜间模式生效。
 * @param {string} url GLB 地址(变体基础模型或涂装模型)
 */
export async function buildGltfAircraftUrl(url, renderer, dims) {
  const assetId = url;
  /* 缓存的是未归一化模板;每次发深克隆——模板一旦被 normalizeAircraft 原地改过
     scale/rotation,同 URL 二次加载(A→涂装B→切回A)就会在已缩放基础上再乘,
     即"换装双倍缩放"。clone(true) 共享几何/材质,显存不翻倍。 */
  const scene = (await loadGltfTemplate(assetId)).clone(true);
  const root = normalizeAircraft(scene, dims, sourceNoseYaw(assetId));

  // 环境反射:GLB 材质接入 PMREM RoomEnvironment,观感与参数化通道一致
  const envMap = getEnvMap(renderer);
  const fallback = new Map(); // 原材质 → 去 UV 兜底材质(本次构建内共享)
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    if (o.geometry && !o.geometry.attributes.uv) {
      for (let i = 0; i < list.length; i++) {
        if (list[i].map) list[i] = untexturedFallback(list[i], fallback);
      }
      o.material = Array.isArray(o.material) ? list : list[0];
    }
    for (const m of list) {
      if ('envMap' in m) {
        m.envMap = envMap;
        m.envMapIntensity = 0.85;
        m.needsUpdate = true;
      }
    }
  });

  const mixer = new THREE.AnimationMixer(scene);
  const actions = scene.animations ? scene.animations.map((clip) => mixer.clipAction(clip)) : [];
  actions.forEach((a) => a.play());

  function triCount() {
    let n = 0;
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const g = o.geometry;
      n += (g.index ? g.index.count / 3 : g.attributes.position ? g.attributes.position.count / 3 : 0);
    });
    return Math.round(n);
  }

  return {
    root,
    variant: dims,
    familyCn: '',
    update: (dt) => { if (actions.length) mixer.update(dt); },
    setNight: () => {},
    setGear: () => {},
    setFlaps: () => {},
    setFan: () => {},
    setStrobes: () => {},
    triCount,
    dispose: () => {
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        mats.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      });
    },
  };
}

export async function buildGltfAircraft(variantId, renderer, dims) {
  const assetId = GLB_VARIANTS[variantId];
  if (!assetId) throw new Error(`变体 ${variantId} 无真实模型通道`);
  return buildGltfAircraftUrl(`assets/models/${assetId}/${assetId}.glb`, renderer, dims);
}
