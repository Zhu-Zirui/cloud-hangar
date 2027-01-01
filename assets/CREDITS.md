# assets/CREDITS.md — 素材来源与许可记录

> 铁律 §4(2026-10-25 修订)要求:所有二进制素材记录来源与许可。
> 素材实体存放于移动硬盘 `D:\云端机库-assets\`,本目录为 junction 引用。

## 3D 模型 `models/<id>/<id>.glb`

来源仓库:**[Flightradar24/fr24-3d-models](https://github.com/Flightradar24/fr24-3d-models)**
(FlightRadar24 官方 3D 视图机型模型,glTF/GLB 格式)
许可:**GPL-2.0**(详见原仓库 LICENSE)。本项目为非商业爱好者图鉴,免费再分发;
如后续转为任何形式的商业用途,需按 GPL-2.0 义务开放相应源。已尽量保留原文件完整性。

| 文件 | 对应变体 ID | 用途 | 备注 |
| --- | --- | --- | --- |
| b738.glb | b738 波音 737-800 | 真实模型通道 | 由原仓库 source/b738/737.zip 的 737.dae + 737-800.png 贴图转换(trimesh/pycollada,2026-10-25),含波音牌示涂装 |
| a20n.glb | a20n A320neo(暂代) | 真实模型通道 | 为 ceo 世代模型(空客屋涂装),鲨鳍小翼一致,发动机细节与 neo 有差异 |
| a21n.glb | a21n A321neo(暂代) | 真实模型通道 | 同上 |
| a332.glb | a332 A330-200 | 真实模型通道 | 原生变体 |
| a333.glb | a333 A330-300 | 真实模型通道 | 原生变体 |
| b788.glb | b788 787-8 | 真实模型通道 | 原生变体 |
| b789.glb | b789 787-9 | 真实模型通道 | 由原仓库 source/b789/789.zip 的 787-900.dae + 4 张贴图转换(2026-10-25) |
| a359.glb | a359 A350-900 | 真实模型通道 | 原生变体 |
| b748.glb | b748 747-8 | 真实模型通道 | 原生变体 |
| a320.glb | a320 A320-200 | 真实模型通道 | 见下方 P13 补录(2026-11-01,glTF2 版替换注册) |
| a321.glb | a321 A321-200 | 真实模型通道 | 见下方 P13 补录(2026-11-01,glTF2 版替换注册) |
| (已舍弃) | b38m / c919 / a35k | — | 无免费可分发真实模型,经批准从图鉴中舍弃(2026-10-25) |

注:全部真实模型均为静态(无动画数据),起落架为停放姿态并贴地;默认涂装为波音/空客原厂牌示涂装,发动机为真实对应型号(如 747-8 的 GEnx 带 GE 标志)。

下载日期:2026-10-25。

### P13 补录 `a320.glb` / `a321.glb`(2026-11-01)

来源仓库:**[Ysurac/FlightAirMap-3dmodels](https://github.com/Ysurac/FlightAirMap-3dmodels)**
(`a320/glTF2/A320.glb`、`A321.glb`,A320 家族 blend 工程的 glTF2 再导出版)。
许可:**GPL-2.0**(原仓库 COPYING)。P7 时入库的两个旧文件为 glTF1 格式(r160 加载器
不支持)故一直未注册变体;本次下载同仓库 glTF2 版替换,并注册为
a320(A320-200ceo)/ a321(A321-200ceo)。机鼻朝向经页内世界坐标逐网格实测:机鼻 +X
(与 a20n 同),归一化 yaw −90°(SOURCE_NOSE_YAW 已记)。

### P13(二) 批量补录 15 变体 `models/<id>/<id>.glb`(2026-11-01)

来源仓库同上(Ysurac/FlightAirMap-3dmodels),各目录 `glTF2/` 再导出版,许可 **GPL-2.0**:
a343(A340-300)、a388(A380-800)、at42(ATR 42-500 世代)、at72(ATR 72)、b744(747-400)、
b752(757-200)、b763(767-300ER)、a221(原庞巴迪 CS100)、a223(CS300)、e145(ERJ-145)、
e170/e175(文件名 E75L)/e190(E 喷气)、md11(MD-11)、t134(Tu-134A)。
经目录(data/aircraft-catalog.json)ID 对应注册;机鼻朝向以**页内 matrixWorld 命名网格
证据**(nosecone/nosegrdoor/wiper/Rudder/vstab/noze/顶点高度分布)逐一实测后接入。

### 厂商标志 `logos/oem-*.png`(P13,2026-11-01)

来源:**Wikimedia Commons**(SVG 矢量原文件 Special:FilePath 渲染 PNG,≤800px):
oem-atr.png(File:ATR Logo (French-Italian).svg,源文件 viewBox 画歪,已修正后经浏览器
canvas 栅格化)、oem-embraer.png(File:Embraer logo.svg)、oem-mdc.png
(File:McDonnell Douglas logo.svg)、oem-tupolev.png(File:Tupolev Logo historisch.svg,
历史版与 Tu-134 年代匹配)、oem-dhc.png(File:Logo text De Havilland Aircraft of
Canada.png)。白色剪影用于机库柱幅。各字标为各自公司注册商标,
本项目为非商业爱好者图鉴的标识性引用,不再分发;如需商用须取得权利人授权。

### P13(三) FR24 源转换 6 变体 `models/<id>/<id>.glb`(2026-11-01)

来源仓库:**[Flightradar24/fr24-3d-models](https://github.com/Flightradar24/fr24-3d-models)**
的 `source/<id>/*.zip`(dae + 贴图,仓库 models/*.glb 为 glTF1 不可用)。
许可:**GPL-2.0**(见原仓库 LICENSE)。经 `dev/dae2glb.py`(pycollada/trimesh 管线,
与 P1 b738/b789 同法)转 glTF2;dae 为 Z-up,已烘焙根旋转四元数 [0,√2/2,√2/2,0]
(高度 Z→Y、机身 Y→Z,P7 b738 同法)。a346(A340-600)、a318、a319、b753(757-300)、
b764(767-400ER)、dh8d(DHC-8-402 Q400);机鼻朝向以页内 matrixWorld 命名网格证据
逐一实测(COCKPIT/GeardoorN 在 +Z,HSTAB/Elevator/VStab 在 -Z)。

## 厂商标志 `logos/`(机库内景品牌面板用)

来源:**Wikimedia Commons**(SVG 矢量原文件转 PNG,1200px 宽,透明底)。
波音/空客字标为各自公司注册商标,本项目为非商业爱好者图鉴的标识性引用,
不再分发、不用于任何商业用途;如需商用须取得权利人授权。

| 文件 | 内容 | 来源页面 |
| --- | --- | --- |
| logos/boeing.png | Boeing full logo(蓝色字标+圆环) | commons:File:Boeing_full_logo.svg |
| logos/airbus.png | Airbus 2017 现行字标 | commons:File:Airbus_Logo_2017.svg |

下载日期:2026-10-25。

## 照片 `photos/`(预留)

用于涂装/比例校准参考的照片(计划取自 Wikimedia Commons,CC BY-SA,逐张记录),
尚未下载。

## 涂装模型 `models/b788/b788-<airline>.glb`(P2 真实涂装,2026-10-25)

来源:**[FGMEMBERS/787](https://github.com/FGMEMBERS/787)**(FlightGear 787-8,Models/787-8.ac + Liveries 贴图)
许可:**GPL-2.0**(与项目现有模型同源同许可)。转换:`D:\云端机库-assets\_toolsc2glb.py`
(自研 AC3D 文本格式解析 → trimesh → glTF2,材质双面/金属度 0.12/粗糙度 0.78,灯光贴图以自发光呈现)。

| 文件 | 涂装 | 贴图来源 |
| --- | --- | --- |
| b788-hu.glb | 海南航空 | Liveries/CHH.png |
| b788-cz.glb | 中国南方航空 | Liveries/CSN.png |
| b788-mf.glb | 厦门航空 | Liveries/CXA.png |
| b788-ca.glb | 中国国际航空(B-2727) | Liveries/B-2727.png |
| b788-boe.glb | 波音演示涂装 | Liveries/BOE.png |
| b788-afr.glb | 法国航空 | Liveries/AFR.png |
| b788-baw.glb | 英国航空 | Liveries/BAW.png |
| b788-ual.glb | 美国联合航空 | Liveries/UAL.png |
| b788-ana.glb | 全日空 | Liveries/ANA-Livery.png |

注:几何为 FlightGear 787-8(低多边形),与 FR24 版 b788.glb(波音原厂默认)并存,涂装切换时整体换装。

## 航司标志 `logos/`(P2 涂装色卡/机库品牌用,2026-10-25)

ca/mu/cz/hu/3u/mf/zh/sc/fu/ho/9c.png:维基百科对应条目官方标志文件,经
`Special:FilePath?width=1200` 服务端渲染下载(透明底 PNG);其中 fu.png 仅 293×340
(全网可得的最高清晰度)、9c.png 为 Commons 公有领域版本放大至 1200px。
afr.png(Air France Logo.svg)、ual.png(United Airlines Logo.svg):en.wikipedia
Special:FilePath 下载(960px)。baw/ana 暂无可分发标志文件,色卡仅用品牌底色。
全部标志为各航司注册商标,本项目为非商业爱好者图鉴的标识性引用,不再分发。

## 转换工具 `_tools/ac2glb.py`

自研脚本(本项目产出,GPL-2.0 同源随项目分发),解析 AC3D 格式并经 trimesh 导出 glTF2。

## 航司标志补录 `logos/`(P5 机场图鉴"基地航司"用,2026-10-26)

kn.png(中国联合航空,File:China United Airlines logo.svg → 960px PNG)、
eu.png(成都航空,File:Chengdu Airlines logo.png)、pn.png(西部航空,
File:West Air (China) Logo.png)、8l.png(祥鹏航空,File:Lucky Air New Logo 2015.png)、
gj.png(浙江长龙航空,File:LoongAir logo.png):均取自 en.wikipedia
Special:FilePath 服务(2026-10-26 下载,原始分辨率 168–960px)。
与上节一致:全部标志为各航司注册商标,本项目为非商业爱好者图鉴的标识性引用,不再分发。

## 航司标志补录 `logos/`(P5 扩容 52 机场"基地航司"用,2026-10-29)

qd/gs/bk/ns/ry/jd/gx/dr/tv/9d/g5/aq/ky/fm.png(青岛航空、天津航空、奥凯航空、
河北航空、江西航空、首都航空、北部湾航空、多彩贵州航空、西藏航空、天骄航空、
华夏航空、九元航空、昆明航空、上海航空):经 360 图片搜索(image.so.com)检索
公开网络图片下载,长边压缩至 ≤400px、白底化处理。来源图片为各航司注册商标,
本项目为非商业爱好者图鉴的标识性引用,不再分发。

## 航司标志补录 `logos/`(P5 扩容 165 机场"基地航司"用,2026-10-29 第二批)

ci/cx/br/jx/it/b7/nx/hx/uo/a6.png(中华航空、国泰航空、长荣航空、星宇航空、
台湾虎航、立荣航空、澳门航空、香港航空、香港快运、湖南航空):经 360 图片搜索
(image.so.com)检索公开网络图片下载,长边压缩至 ≤400px、白底化处理,个别图源
附带水印已裁除。来源图片为各航司注册商标,本项目为非商业爱好者图鉴的标识性
引用,不再分发。

## 航司标志补录 `logos/`(P5 287 机场货运航司基地 + baw/ana 修复,2026-10-31)

sf/jg/cao/ck/fx/baw/ana.png(顺丰航空、京东航空、中国国际货运航空、
中国货运航空、联邦快递、英国航空、全日空):经百度图片搜索(image.baidu.com,
360 图片接口限流后切换)检索公开网络图片下载,白底修边、长边 ≤800px,
图源附带水印(头条号/socologo/品牌星球)已裁除;替换 2026-10-26 下载失败的
baw.png/ana.png 坏文件。来源图片为各航司注册商标,本项目为非商业爱好者
图鉴的标识性引用,不再分发。

### P13(四) FGMEMBERS .ac 转换 2 变体(2026-11-01)

来源仓库:**[FGMEMBERS](https://github.com/FGMEMBERS)**(FlightGear 官方机型镜像组织):
Fokker 100(`fokker100` 仓库 Models/f100/fokker100.ac + fokker100.rgb,FGPL v2+)、
Concorde(`Concorde` 仓库 Models/concorde.ac + concorde.png,GPL-2.0)。
经 **dev/ac2glb.py(自研 AC3D→glTF2 转换器,kids 层级/loc/rot 累积、UV v 翻转、
缺贴图内部件丢弃)** 转换;FG 惯例机身沿源 X 轴,机鼻 −X,归一化 yaw +90°
(页内顶点高度分布实测定案)。座舱贴图缺失的 15 个内部件已按先例丢弃。
oem-fokker.png(File:Fokker 70 logo.png 裁取 FOKKER 字标)、oem-concorde.png
(File:Concorde logó.png 裁除 © 符号)。

### P13(五) FGMEMBERS 批量二 9 变体(2026-11-01)

来源:FGMEMBERS(FlightGear 官方镜像,GPL-2.0/.ac 格式,经 dev/ac2glb.py 转换,
多文件装配机型合并部件):a306(A300-600:Fuselage+Wings+Gears+GE-CF6+Tail)、
a310(A310:Fuselage+Wings-300+Gears+Tail+PW-4156A)、dc10(DC-10-30:7 部件合并)、
t154(tu154b exterior.ac)、a24r(an24b Exterior/an24-model.ac,模型为 An-24B 型)、
b39e(737-900ER)、b712(717-200)、b722(727-200)、b77w(777-300ER)。
oem-antonov.png(File:ANTONOV logo.svg)。**重要修复**:ac2glb 节点名冲突导致
trimesh 导出丢网格(同纹理不同材质组共用节点名),已改唯一名并补算法线;
777-300 仓库灯光贴片经离群剔除(顶点超 45m 丢弃)。

## 机型缩略图 `thumbs/<变体>.webp`(P15,2026-12-07)

机队卡片封面,由 **dev/thumbs.html**(站点自身的 Three.js 加载管线,前左上方 3/4 视角、透明底)
对上述各变体的基础模型逐架离线渲染:640×400 WebP,43 张共约 480KB。
缩略图是各模型的派生图像,许可与来源随对应模型(见上表);新增或重转机型后重跑对应 id。

## 看图猜机题图 `guess/<机型>-<序号>.webp`(P16 批四,2026-12-26)

来源:**[Wikimedia Commons](https://commons.wikimedia.org)**(维基共享资源)上飞友上传的民航机实拍照片。
用 **dev/guess_photos.py** 经维基共享资源接口按机型分类检索候选(排除座舱 / 特写 / 模型 / 事故等),
联系表人工挑图后**逐张核对机型**(标题 / 分类 / 文件描述里认准型号,否则追分类链上两级;相近型号
如 A321neo、E190-E2 与混进来的别款一律不收),再取缩略图服务器的 1280 档位缩略图,长边缩到 1280px
转 WebP(q78),不裁剪、不调色。共 748 张,覆盖图鉴全部 43 个机型变体;其中 14 张是彩绘机
(美国航空 TWA 传统涂装、达美航空百年纪念、寰宇一家 / 星空联盟 / 天合联盟涂装、全日空《星球大战》
R2-D2、阿提哈德 F1、以色列航空复古、汉莎航空复古、俄罗斯 Transaero「西伯利亚虎」、阿联酋航空
「阿森纳足球俱乐部」),彩绘名只在文件名或画面能确认时才标注。
许可:各张不一,均为开放授权——CC BY-SA(2.0 / 2.5 / 3.0 / 4.0 及各地域版,共 538 张)、
CC BY(2.0 / 3.0 / 4.0 及地区版,139 张)、仅标注“Attribution”的通用署名授权(10 张)、
Public domain(24 张)、CC0(22 张)、GFDL 1.2(13 张)、FAL(1 张)、OGL 2(1 张)。**每张照片的
作者、授权名与原始文件页链接逐条记录在 `data/guess.json` 的 `author` / `license` / `page` 字段**,
答题后在页面上署名并链接到原始文件页,以满足各授权的署名要求。照片版权归各作者;本目录文件是
原作的缩放转码派生件,再分发时须保留上述署名信息,CC BY-SA 的派生件按相同方式共享;如后续出现
任何商业用途,须逐张复核授权条款。下载日期:2026-12-26。

## 航司标志补录 `logos/<IATA>.png`(P17 航司图鉴扩充 135 家航司,2027-01-01)

新增 135 个 LOGO,由 **dev/wiki_fetch.py** 按航司维基条目的 logo 字段取图,统一栅格化为 500px、
裁去空白边、长边压到 ≤128px。来源分两类:

- **71 个取自维基共享资源(Commons)的自由文件**(多为 SVG / PNG 标志,本目录的 PNG 栅格化件是派生件),
  各文件许可不一(公有领域 / CC BY-SA / CC BY 等),以各自文件页为准:
  7c 济州航空、a3 爱琴海航空、ac 加拿大航空、ah 阿尔及利亚航空、ai 印度航空、ak 亚洲航空、as 阿拉斯加航空、at 摩洛哥皇家航空、ay 芬兰航空、az ITA航空、b6 捷蓝航空、bc 天马航空、bt 波罗的海航空、bx 釜山航空、dl 达美航空、dv 斯卡特航空、dy 挪威穿梭航空、ek 阿联酋航空、et 埃塞俄比亚航空、ey 阿提哈德航空、fd 泰国亚洲航空、fi 冰岛航空、fz 迪拜航空、g3 高尔航空、g9 阿拉伯航空、hz 阿芙罗拉航空、ia 伊拉克航空、ib 西班牙国家航空、ir 伊朗航空、ix 印度快运航空、j2 阿塞拜疆航空、j9 半岛航空、jq 捷星航空、kc 阿斯塔纳航空、ke 大韩航空、kl 荷兰皇家航空、kq 肯尼亚航空、la 南美航空、lh 汉莎航空、lx 瑞士国际航空、ly 以色列航空、mm 乐桃航空、nz 新西兰航空、oz 韩亚航空、pa 蓝色航空、pc 飞马航空、pd 波特航空、pr 菲律宾航空、qg 连城航空、qh 越竹航空、qp 阿卡萨航空、rx 利雅得航空、s7 西伯利亚航空、sk 北欧航空、sn 布鲁塞尔航空、tg 泰国国际航空、tk 土耳其航空、tp TAP葡萄牙航空、tr 酷航、tw 泰瑞航空、u2 易捷航空、u6 乌拉尔航空、vj 越捷航空、vs 维珍航空、vy 伏林航空、w6 维兹航空、wn 西南航空、ws 西捷航空、xy 纳斯航空、y4 沃拉里斯航空、zg ZIPAIR Tokyo。
- **64 个在维基共享资源没有可用的自由版本,取自英文维基百科(en.wikipedia)本地的非自由标志文件**
  (依据当地「非自由内容」方针以合理使用方式收录的商标图,源文件名见下表)。这类文件**不是自由授权**:
  本站只以缩小尺寸(长边 ≤128px)标识对应航司,不作其他用途;商标权归各航司所有,如权利人提出异议将立即移除。

| 文件 | 航司 | en.wikipedia 源文件 |
| ---- | ---- | --------------------- |
| 5j.png | 宿务太平洋航空 | Cebu Pacific logo.svg |
| 6e.png | 靛蓝航空 | IndiGo.svg |
| 7j.png | 塔吉克航空 | Tajik Air Logo.svg |
| 8m.png | 缅甸国际航空 | Myanmar Airways International Logo.svg |
| 9s.png | 撒马尔罕航空 | Air_Samarkand_Logo.jpg |
| a9.png | 格鲁吉亚航空 | Georgian Airways logo.svg |
| aa.png | 美国航空 | American Airlines logo 2013.svg |
| am.png | 墨西哥航空 | Aeroméxico_Logo_2024_-_Navy.svg |
| ar.png | 阿根廷航空 | Logo Aerolíneas Argentinas (2010).svg |
| av.png | 哥伦比亚航空 | Logo Avianca (Colombia) 2023.svg |
| bg.png | 孟加拉航空 | Biman Airlines classic logo.svg |
| bi.png | 文莱皇家航空 | Royal Brunei Airlines Logo.svg |
| bs.png | 孟加拉优速航空 | Logo of US-Bangla Airlines.svg |
| cm.png | 巴拿马航空 | Copa airlines logo.svg |
| d7.png | 亚洲航空长途 | AirAsia X logo.svg |
| fj.png | 斐济航空 | Fiji Airways logo.svg |
| fr.png | 瑞安航空 | Ryanair.svg |
| ga.png | 嘉鲁达印尼航空 | Garuda Indonesia Logo.svg |
| gf.png | 海湾航空 | Gulf Air Logo 2018.svg |
| ha.png | 夏威夷航空 | Hawaiian Airlines logo 2017.svg |
| hy.png | 乌兹别克斯坦航空 | Uzbekistan Airways logo.svg |
| id.png | 峇迪航空 | Batik Air logo.svg |
| iz.png | 阿基亚以色列航空 | Arkia_logo.svg |
| jl.png | 日本航空 | Japan Airlines Logo (2011).svg |
| jt.png | 狮子航空 | Lion Air.svg |
| ju.png | 塞尔维亚航空 | Air Serbia logo-en.svg |
| k6.png | 柬埔寨国家航空 | Air_Cambodia_new_logo.png |
| kb.png | 不丹皇家航空 | Drukair-royal-bhutan-airlines-logo.svg |
| ku.png | 科威特航空 | Kuwait Airways logo.svg |
| lj.png | 真航空 | Jin Air logo.svg |
| lo.png | LOT波兰航空 | LOT Polish Airlines.svg |
| lyn.png | 吉尔吉斯航空 | AirKyrgyz_logo_en.png |
| me.png | 中东航空 | Middle East Airlines (logo).svg |
| mh.png | 马来西亚国际航空 | Malaysia Airlines Logo.svg |
| ms.png | 埃及航空 | Egypt Air.svg |
| od.png | 马来西亚峇迪航空 | Batik Air logo.svg |
| om.png | 蒙古民用航空 | MIAT Eng Logo.svg |
| os.png | 奥地利航空 | Austrian Airlines logo.svg |
| ov.png | 萨拉姆航空 | Salam Air Logo.svg |
| pg.png | 曼谷航空 | Bangkok Airways logo.svg |
| pk.png | 巴基斯坦国际航空 | Pakistan International Airlines logo (2004).svg |
| q2.png | 马尔代夫航空 | Maldivian (airline) logo.svg |
| qf.png | 澳洲航空 | Qantas Airways logo 2016.svg |
| qr.png | 卡塔尔航空 | Qatar Airways Logo.svg |
| qv.png | 老挝航空 | LaoAirlineslogo.svg |
| ra.png | 尼泊尔航空 | Nepal Airlines logo.svg |
| rj.png | 皇家约旦航空 | Royal Jordanian Logo.svg |
| sa.png | 南非航空 | SAA logo (2019).svg |
| sg.png | 香料航空 | SpiceJet_logo.svg |
| sl.png | 泰国狮子航空 | Thai Lion Air logo.png |
| sq.png | 新加坡航空 | Singapore Airlines Logo 2.svg |
| su.png | 俄罗斯航空 | Aeroflot Logo en.svg |
| sv.png | 沙特阿拉伯航空 | Logo of Saudia.svg |
| sz.png | 索蒙航空 | Somon Air logo.png |
| t5.png | 土库曼斯坦航空 | Turkmenistan Airlines logo.svg |
| tu.png | 突尼斯航空 | Tunisair logo.svg |
| u4.png | 佛陀航空 | Buddha Air logo.svg |
| ub.png | 缅甸国家航空 | Myanmar National Airlines Logo.svg |
| ul.png | 斯里兰卡航空 | SriLankan Airlines Logo.svg |
| va.png | 维珍澳洲航空 | Virgin Australia Logo 2022.svg |
| vn.png | 越南航空 | Vietnam Airlines logo 2015.svg |
| w5.png | 马汉航空 | Mahan Air Logo.svg |
| wb.png | 卢旺达航空 | RwandAir logo.svg |
| wy.png | 阿曼航空 | Oman Air logo.svg |

## 世界地图海岸线 `data/geo/land-110m.json`(P17 机场图鉴世界地图,2027-01-01)

取自 **[Natural Earth](https://www.naturalearthdata.com/)** 1:110m 陆地层 `ne_110m_land`(公有领域数据集,
无需署名、可自由使用;来源 [nvkelso/natural-earth-vector](https://github.com/nvkelso/natural-earth-vector) 的
GeoJSON),经 **dev/geo_land.py** 存为经纬度 ×10 的整数多边形;只画海岸线、不含国界数据,
仅用于示意机场所在位置。

## 看图猜机题图补充 `guess/<机型>-<序号>.webp`(P17,2027-01-01)

在上面 748 张的基础上新增 **427 张**(题库共 1175 张,合计 92.9 MB),来源同为
**[Wikimedia Commons](https://commons.wikimedia.org)** 上飞友上传的开放授权实拍照片,用 **dev/guess_airline.py**
按航司 / 彩绘定向检索候选(`intitle:` 平铺检索式,本地按标题去掉座舱 / 特写 / 模型 / 事故等),
联系表逐张目检挑图(机头特写、同框两种机型、带水印、客舱内饰等不收),导出前再逐张核实机型;
处理方式与上节相同(1280 档位缩略图、长边 1280px、WebP q78,不裁剪、不调色)。

- **按航司 390 张**:中国大陆 26 家 + 港澳台 9 家,各家的张数——上海航空 23、四川航空 21、天津航空 21、中华航空 21、海南航空 19、香港航空 19、中国南方航空 18、中国东方航空 17、祥鹏航空 15、中国国际航空 14、厦门航空 14、吉祥航空 14、港龙航空 14、香港快运 14、深圳航空 13、西部航空 13、澳门航空 12、成都航空 10、中国联合航空 10、长荣航空 9、首都航空 7、河北航空 7、顺丰航空 7、国泰航空 7、星宇航空 7、山东航空 5、春秋航空 5、浙江长龙航空 5、九元航空 5、东海航空 5、台湾虎航 5、奥凯航空 4、昆明航空 4、多彩贵州航空 4、中国货运航空 2。
- **彩绘专题 37 张**(全库带彩绘名的共 63 张):全日空《星球大战》BB-8 / R2-D2、长荣航空 Hello Kitty(苹果 / 魔幻星辰 / 环游世界)与酷企鹅、
  日本航空东京迪士尼度假区 35 周年、汉莎 / 荷航 / 英航(BEA、Negus)/ 奥地利航空复古涂装、新西兰航空全黑队与霍比特人;
  国内航司的厦航「联合梦想号」、吉祥航空牡丹彩绘、长龙航空 5G 彩绘、天津航空「70」纪念彩绘、四川航空中华龙号 / 长虹号 / 五粮液号 / 成都大运会、
  河北航空「乐享河北」号、上航 / 深航 / 厦航的星空联盟涂装、山东航空青岛世园会彩绘等。彩绘名只在文件名、文件描述或画面能确认时才标注。
- **检索词撞车的均未收录**:为"西部航空"检索到的 West Air Sweden ATR-72 与 Transamerica DC-10、为"九元航空"检索到的
  加拿大航空 / 国航 787、为"中国货运航空"检索到的 TUI 737,以及"华夏航空"命中的历史公司"大新华快运"照片(华夏航空本次未采到)。
- 许可:各张不一,均为开放授权——CC BY-SA 2.0 203 张、CC BY-SA 4.0 79 张、CC BY-SA 3.0 58 张、CC BY 2.0 38 张、CC BY 4.0 37 张、CC0 6 张、CC BY 3.0 4 张、Public domain 1 张、CC BY-SA 3.0 au 1 张。
  **每张照片的作者、授权名与原始文件页链接逐条记录在 `data/guess.json` 的 `author` / `license` / `page` 字段**;
  新题图另有 `airline`(航司图鉴里的 id)与 `an`(航司中文名)字段,答题后在页面上显示航司并署名、链接原始文件页。
  照片版权归各作者,本目录文件是原作的缩放转码派生件,再分发时须保留署名信息,CC BY-SA 的派生件按相同方式共享。下载日期:2027-01-01。
