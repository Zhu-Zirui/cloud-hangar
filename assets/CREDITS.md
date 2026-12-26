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
