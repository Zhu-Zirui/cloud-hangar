/**
 * engine/glbVariants.js — 真实 GLB 变体表(纯数据,不依赖 three)
 * P16 自 gltfModel.js 抽出:纯 DOM 页面(时间线/发动机/航司/猜机/每日一机/航程圈)
 * 只需判断"某机型有没有 3D 模型",不应为此加载整个 three + GLTFLoader。
 * gltfModel.js 仍 re-export GLB_VARIANTS,既有调用方不受影响。
 */

/** 真实 GLB 变体表(经用户批准:只保留有真实模型的机型,无模型的舍弃) */
export const GLB_VARIANTS = {
  b738: 'b738',   // FlightGear 737-800 源(dae)转换,波音白机+招牌涂装贴图
  b789: 'b789',   // FlightGear 787-900 源(dae)转换
  a20n: 'a20n',   // FlightAirMap glTF2 A320(空客屋涂装)
  a21n: 'a21n',
  a320: 'a320',   // FlightAirMap glTF2 再导出版 A320ceo(P13 补注册;P7 时入库但为 glTF1 不可用)
  a321: 'a321',
  a332: 'a332',
  a333: 'a333',
  b788: 'b788',
  a359: 'a359',
  b748: 'b748',
  /* P13(二)2026-11-01:上游 glTF2 再导出版批量补注册(目录 78 款中可直接落地的全部机型) */
  a343: 'a343',   // FlightAirMap a340/glTF2/A343.glb
  a388: 'a388',   // a380/glTF2/A380.glb
  at42: 'at42',   // atr42/glTF2/AT45.glb(ATR 42-500 世代)
  at72: 'at72',   // atr72/glTF2/AT75.glb
  b744: 'b744',   // b744/glTF2/B747.glb
  b752: 'b752',   // b752/glTF2/B752.glb
  b763: 'b763',   // b767/glTF2/B763.glb
  a221: 'a221',   // bcs1/glTF2/BCS1.glb(原庞巴迪 CS100)
  a223: 'a223',   // bcs1/glTF2/BCS3.glb(CS300)
  e145: 'e145',   // e145/glTF2/E145.glb
  e170: 'e170',   // e190/glTF2/E170.glb
  e175: 'e175',   // e190/glTF2/E75L.glb
  e190: 'e190',   // e190/glTF2/E190.glb
  md11: 'md11',   // md11/glTF2/MD11.glb
  t134: 't134',   // t134/glTF2/T134.glb
  /* P13(三)FR24 dae 源转换(dev/dae2glb.py,pycollada 管线,Z-up 已烘焙矫正) */
  a346: 'a346',   // fr24-3d-models source/a346/a340.zip
  a318: 'a318',   // source/a318
  a319: 'a319',   // source/a319
  b753: 'b753',   // source/b753/757-300.zip
  b764: 'b764',   // source/b764/764.zip
  dh8d: 'dh8d',   // source/q400/q400.zip(DHC-8-402 Q400)
  /* P13(四)FGMEMBERS .ac 转换(dev/ac2glb.py 自研 AC3D 转换器) */
  f100: 'f100',   // FGMEMBERS/fokker100 Models/f100/fokker100.ac
  conc: 'conc',   // FGMEMBERS/Concorde Models/concorde.ac
  /* P13(五)FGMEMBERS 批量二(多文件装配经 ac2glb 合并) */
  a306: 'a306',   // A300-600 Fuselage+Wings+Gears+GE-CF6+Tail
  a310: 'a310',   // A310 Fuselage+Wings-300+Gears+Tail+PW-4156A
  dc10: 'dc10',   // DC-10-30 fuselage+wings+gear+vstab+hstab+nacelle+GE-CF6-50
  t154: 't154',   // tu154b Model/exterior.ac
  a24r: 'a24r',   // an24b Exterior/an24-model.ac(An-24B,RV≈同型)
  b39e: 'b39e',   // 737-900ER 737-900.ac
  b712: 'b712',   // 717 717-200.ac
  b722: 'b722',   // 727-200 727-200.ac
  b77w: 'b77w',   // 777-300 777-300ER.ac
};

/** 展示顺序的变体 ID 列表(与 aircraft.js 的 VARIANT_ORDER 同源同序) */
export const GLB_IDS = Object.keys(GLB_VARIANTS);
