# 生图需求与 Prompt 清单 · 统一视觉基准版

> 给外部生图 AI 使用。卡面印刷、星芒、书中图标继续以 `../贪婪之岛卡牌艺术风格参考/`（14 张参考图）和现有卡面原画 `public/art/island/*` 为准；新卡包的**印刷图案**沿用这套平涂画风，包材改为真实镭射薄膜，柜台 / 店面 / Book! 桌面改为简洁有体积的场景插画。
> 能用 CSS / SVG 画的（词条图标、书脊铜环、口袋封套、计分牌、弹窗、版面工艺特效）已在代码里按同一画风画好；这里只列**必须生图**的部分。
> 交付后放到对应路径并告诉我，我来接进代码。

---

## 0. 画风定义（先读这一节）

### 0.1 参考图里共同的东西

把 14 张参考图和卡面原画放在一起看，稳定出现的特征是：

| 维度 | 特征 | 反例（不要） |
| --- | --- | --- |
| 造型 | 印刷图案、星芒、书中图标保持几何化棱角；卡包主体和店内道具可有简洁体积，但轮廓仍干净 | 写实角色、解剖细节、圆润软体感、复杂摄影构图 |
| 上色 | 印刷层用**平涂色块**和硬边阴影；卡包包材用真实镭射薄膜的宽幅受控反射；场景用少量清晰明暗面表现体积 | 喷枪涂抹、油画笔触、失控彩虹反光、镜头光晕 |
| 线条 | 印刷图案和图标可用细而均匀的深靛描边；包材 / 场景边缘以干净色面和少量硬边为主 | 粗细变化的墨线、素描线、全图粗黑框 |
| 色彩 | 卡包以主题色印刷层叠在镭射膜上；场景以墨绿短绒、厚胡桃木、靛蓝暮色和左上日光为主；暗部偏紫，不用纯黑 | 灰脏色、大面积死黑、无控制的彩虹乱配 |
| 背景 | 卡包保持透明外轮廓；店面必须在可见窗边安排 2–3 个带条纹或圆点的大圆体、蛋形建筑暗示玛莎多拉；俯视柜台 / Book! 桌面只有在构图确实露出窗外时才加入 | 景深虚化、拥挤杂物、空泛渐变背景 |
| 点缀 | 印刷图案可用四芒星、小圆点、速度线；场景只保留少量星光或边缘道具 | 镜头光晕、泛滥粒子云、UI 装饰 |
| 质感 | 卡包是薄而真实的镭射薄膜；场景是可读的短绒 / 胡桃木体积色面；平涂资产仍可有轻微孔版颗粒 | 照片级木纹、皮革微纹理、塑料玩具感 |

### 0.2 平涂印刷图案锚（星芒、书中图标、卡包印刷层前加）

```
Flat cel-shaded 2D illustration in a mid-century modern cartoon style, geometric angular shape language, bold limited palette with one dominant background color, hard-edged flat shadow shapes and a single hard highlight band, thin even dark-indigo outline (#16132e) on the printed artwork only, background elements as unoutlined color blocks, patterned motifs (zigzag rays, bubbles, flame tongues or leaf fans), four-point sparkle stars and small dot particles, subtle risograph paper grain over the printed layer, playful collectible trading-card illustration feel. No text.
```

这里的星芒只属于印刷层或翻卡特效；不得变成卡包外框、封口边角或其他包装装饰。

### 0.3 卡包与场景材质锚（仅用于新卡包和场景）

`AGENTS.md` 要求的墨绿绒面、古铜、胡桃木保留；新稿只把它们画成可读的简化体积，不做照片级贴图：
- 卡包 → **真实镭射薄膜包材**，有宽幅、受控的虹彩反射和薄膜边缘；主题图案仍是平涂印刷层，不做浮雕金属。
- 柜台 / 店面 → 厚胡桃木边、墨绿短绒中心、左上方一束日光；店面若有可见窗边，露 2–3 个带条纹或圆点的大圆体 / 蛋形建筑作为玛莎多拉暗示；俯视柜台 / Book! 桌面没有窗时不要硬加建筑。
- 古铜 → 简化为赭黄 `#d9a441`、硬边浅色带 `#ffe08a`、深棕阴影块 `#7a4a1c`，只在边缘道具出现。

### 0.4 Negative（按资产类型使用）

平涂印刷层、星芒、书中图标：

```
photorealistic, 3D render, painterly, oil painting, airbrush, soft gradient shading, glossy metal reflections, realistic leather or wood texture, lens flare, bokeh, depth of field, sketch lines, crosshatching, text, letters, numbers, watermark, logo, signature, UI elements, human faces, anime style, chibi, emoji
```

卡包：

```
painterly, oil painting, 3D character render, embossed metal relief, wet plastic shell, uncontrolled rainbow flare, lens flare, bokeh, depth of field, old shared circular badge, ribbon banner, text, letters, numbers, watermark, logo, signature, human faces, UI elements
```

柜台、店面、Book! 桌面（允许简洁体积，但不做照片级场景）：

```
photorealistic interior, oil painting, painterly brushwork, excessive wood grain, leather microtexture, glossy showroom, dramatic lens flare, bokeh, depth of field, cluttered props, crowded shelves, people, faces, text, letters, numbers, watermark, logo, signature, UI elements
```

### 0.5 字体与印刷字效（代码排版 + 烘焙成图）

生图 AI 只出**无字底稿**；卡包与字标上的文字由 `tools/pack-print/` 用 SVG 排版，再用无头 Chromium 烘焙成 PNG / WebP（字体文件内嵌自 `tools/pack-print/fonts/`，不依赖外网）。2026-12 起 Book! 版界面本身也使用同一套字体（`src/assets/fonts/` 子集）。

| 用途 | 字体 | 授权 | 选择理由 |
| --- | --- | --- | --- |
| GREED ISLAND 字标、卡包英文系列名 | Luckiest Guy | Apache 2.0 | 厚重漫画体，逐字排版做中部隆起的拱形，接近经典 TCG 字标 |
| 卡包大标题、贪婪之岛缎带、张数栏 | 思源黑体 Noto Sans SC **Black (900)** | OFL | 直立特粗黑体，对标中文版 TCG（如 PTCG 简中）补充包的系列名；`make-title-font.py` 取 900 静态实例 + GB2312 一级字子集 |
| 界面里的卡名等展示字 | 得意黑 Smiley Sans | OFL | 仍用于游戏界面（`src/assets/fonts/`），卡包印刷不再使用 |
| 数字、编号、张数 | Lilita One | OFL | 粗圆数字，缩到缩略图仍清晰 |

字效（「烫金铭牌」）从后往前，整组文字一起叠层，所有字形融成一枚完整的模切铭牌：
1. 墨色阶梯挤出（立体厚度，向右下）
2. 奶油色外圈（裁切边，保证标题在任何插画上都能读出）
3. 深靛描边 `#16132e`
4. 每包专属分段金属渐变（亮顶 → 主色 → 中线暗带 → 反光 → 深色底；基础金、冒险青、生态绿、奇运焰红、咒语紫、指定天蓝、稀有玫红、三连金钴、全幅虹金、初遇橙、十包糖粉、二十包血红），叠 `feSpecularLighting` 左上光源的立体倒角
5. 斜向白色高光带

卡包标题为单行直立大字（≤4 字 168px，更长自动缩放适配 780px 宽），标题上方是深靛胶囊里的英文系列名（BASIC BOOSTER、DORIAS FORTUNE…）。全幅包额外在标题四周加四芒星，并把主画宝石区域计入烫印遮罩。品牌组合是逐字隆起的 GREED ISLAND 加红缎带「贪婪 ⊕ 之岛」，居中是与 App 图标同源的矢量罗盘（`tools/app-icon/mark.mjs`）。页眉横版字标 `public/art/brand/greed-island-*.webp`（800×200）同样换成矢量罗盘。卡包按 2× 渲染再缩到 1024×1536，字边更干净。

烘焙同时导出 `<id>-foil.webp` 烫印遮罩（字标与标题的金属字面、上下锯齿封口、侧褶）。游戏里镭射虹彩和金属闪粉只出现在这些区域，对应实体卡包的局部烫印。

重新烘焙：`PW_CORE=<playwright-core 路径>/index.mjs node tools/pack-print/bake.mjs [--only <id>|logo] [--preview]`。打印母版输出到 `美术原稿/shop-v3/卡池选览版-字体重制/`。替换 `public/` 后运行 `node tools/freeze-v1-assets.mjs` 保住第一版字节。

`pure_slot` / `slot_trio` / `full_art` 的无字底稿由 `python3 tools/pack-print/derive-art.py` 从 `relic` / `adventure` / `rare` 按色相区间重配色得到（平涂明暗结构不变，银色封口不动）；若日后补画独立主画，直接覆盖 `无字底稿/<id>.png` 与 SVG 里的 `illustration` 即可。

---

## 1. 现有素材画风审计

| 素材 | 路径 | 结论 |
| --- | --- | --- |
| 卡面原画 | `public/art/island/*` | **基准**，保持 |
| 书封 / 书内页 / 卡背 | `public/art/book/*` | 一致（描边略重，可接受），保持 |
| 导航图标 | `public/art/icons/*.webp` | 一致，保持 |
| 猎人证 | `public/art/license/*` | 一致，保持 |
| **卡包 ×4** | `public/art/shop-v3/{relic,adventure,spell,rare}.webp` | 真实镭射薄膜 + 平涂印刷图案，弃用旧圆章 / 缎带模板 |
| **补充卡包 ×4** | wilds / dorias / milestone-passbook / milestone-dice | 与 starter 一样各自使用独立 wrapper，不复用 relic |
| **首次登岛包 ×1** | `public/art/shop-v3/starter.webp` | 首次赠礼专用，不得复用 relic 的产品名或主画面 |
| **商店场景** | `public/art/shop-v3/masadora-desktop.webp` / `-mobile` | 简洁有体积，厚胡桃木边、墨绿短绒、左上日光与窗边建筑暗示 |
| **柜台桌面** | `public/art/shop-v3/counter-table*.webp` | 简洁有体积，中心留空（拆包舞台也用它） |
| 代码绘制的词条图标、弹窗、版面工艺 | `IslandGlyphs.jsx` / `affix*.css` | 已改为平涂粗剪影 + 硬边高光 + 孔版颗粒 |

---

## 2. 卡包（优先级：最高，共 12 张）

十二款正式包 = 九款付费阶梯包、两款里程碑礼包、一款首次登岛包 `starter`。统一规格：竖版 **1024×1536**，透明 PNG 无字皮版，包身高度约占画布 90%。
**新稿原则**：包材是薄而真实的镭射薄膜，有实物商品光感、宽幅受控的虹彩反射和可读的薄膜边缘；只有印刷图案使用卡面同款几何平涂、深靛描边和孔版颗粒。各款使用大面积主题构图（三款重配色派生包与母包共用构图），**不再套用旧的大圆章 + 横向缎带主版式**，不做浮雕金属。

### 2.1 包装层级与张数栏

沿用上一版的镭射袋型、锯齿银封、深色品牌区、多层主题插画和大字包名。顶部复用项目红绿罗盘与 GREED ISLAND 字标；主画里的卡背只在指定口袋包出现一次，作为后排口袋里露出的一角。其余包装使用卡牌本身的道具、生物或环境。两款里程碑礼和稀有典藏包保留上一版核心插画。

无字包材由 ImageGen 出图。品牌、正式中文包名和张数栏在 SVG 中单独排印。**包装不剧透内容**（2026-12-09 起）：不再印「卡池选览」/「固定收录」的卡图、编号或卡名，底部只有一枚张数铭牌「每包含 N 张卡牌」，N 取自 `src/pack-ladder.js` 的 `cardsPerPack`（赠礼包取源 SVG 的张数）；三款赠礼包（starter、两款里程碑礼）在铭牌左侧加红色「非卖品」标。想看卡池与概率的玩家走商店里的「卡池与概率」弹窗。源 SVG 里遗留的卡池选览图层烘焙时直接忽略。

```
Retouch the previous wordless foil wrapper for this exact product. Preserve its closed silver ribbed seals, shallow side folds, controlled rainbow glints, dark header and footer, and the depth and detail of the printed illustration. Replace the repeated card back in the indicated part of the artwork with the specified object or environment. Keep the collector's binder and translucent pocket lips on the designated-pocket design. Leave lettering and the contents legend to the separate typesetting layer. Output one finished wordless wrapper on transparency.
```

| 卡包 | 主画与局部改绘 | 包装选图 |
| --- | --- | --- |
| 基础包 `relic` | 靛蓝包身、金色地图和翻开的铜环集卡册。红色环形涌水之壶置于透明口袋前排，蓝色水流沿书页淌出，后排露出一角卡背。 | № 003 涌水之壶、№ 21449 石头（劣质杂卡） |
| 冒险包 `adventure` | 青绿浪峰围住海岛，珊瑚红指针斜穿近景。右下的浪花接回海岸线。 | № 101 详细岛屿地图、№ 010 黄金旅游书 |
| 生态包 `wilds` | 橙翼飞龙掠过浓绿树冠，放大的前爪形成近景，右下蕨丛藏着一窝斑点蛋。 | № 051 掌上飞龙、№ 049 掌上人鱼 |
| 奇运包 `dorias` | 红绒赌台上，黑色风险骰子从黄金天秤前翻过，弧形金线与硬币呼应。 | № 025 风险骰子、№ 011 黄金天秤 |
| 咒语包 `spell` | 「偷窥」原画的金色眼睛悬在紫色峡谷中，洋红轨迹绕过瞳孔。 | № 1001 偷窥、№ 1027 追踪 |
| 指定包 `pure_slot` | 由 `relic` 重配色：藏青包身，集卡册与地图改为冰蓝银色，红色涌水之壶与红色绑带保留。 | № 009 丰收之树、№ 006 产酒之泉 |
| 稀有包 `rare` | 深梅紫首饰匣托起一颗玫红切面宝石。 | № 081 蓝色行星、№ 012 黄金辞典 |
| 指定三连 `slot_trio` | 由 `adventure` 重配色：钴蓝浪峰、金色晨空，指针改为浅金。 | № 080 浮游石、№ 087 信念之盾 |
| 全幅包 `full_art` | 由 `rare` 重配色：黑曜石首饰匣与金边，宝石改为金—珊瑚—玫红—紫—青的虹金棱面。 | № 001 一坪的密林、№ 016 妖精王的忠告（全幅异画图样） |
| 登岛初遇卡包 `starter` | 日落码头上的棕色旅行袋、折叠岛图和贝壳。袋边挂虎纹脱拉A梦小吊饰。 | № 022 脱拉A梦 |
| 十包里程碑礼 `milestone-passbook` | 薄荷绿色爱心存折配奶油色双翼，金色钱币落在玫红云层前。 | № 013 幸运存折 |
| 二十包里程碑礼 `milestone-dice` | 深色二十面骰与一块红面悬在冷紫色裂谷上。 | № 025 风险骰子 |

成品主图为 `public/art/shop-v3/<id>.webp`，另有 128、384、640、1024 像素宽的规格。`美术原稿/shop-v3/卡池选览版/` 下的 `无字底稿/`、`SVG/`、`PNG/` 分别保存插画、排版源文件、透明成品。

卡池与内容必须按 `src/pack-ladder.js`（契约见 `docs/gameplay-v4.md` §3）复现，不由生图模型猜测。「常规」= 非 gm、非事件限定保留卡：

| id | 包装标题 | 价格 / 触发 | 卡池 / 固定内容 | 每包卡数 | 固定卡 ID |
| --- | --- | --- | --- | ---: | --- |
| `starter` | 登岛初遇卡包 | 首次赠礼，免费 | 首次登岛固定内容 | 1 | **022** |
| `relic` | 基础包 | 10 金币 | 常规 slot + 全部 item（含劣质杂卡） | 1 | — |
| `adventure` | 冒险包 | 35 金币 | 常规 slot + item | 3 | — |
| `wilds` | 生态包 | 28 金币 | 生态主题表 − 保留卡 | 2 | — |
| `dorias` | 奇运包 | 36 金币 | 奇运主题表 − 保留卡 | 2 | — |
| `spell` | 咒语包 | 45 金币 | 全部 spell | 3 | — |
| `pure_slot` | 指定包 | 40 金币 | 常规 slot（无杂卡） | 1 | — |
| `rare` | 稀有包 | 90 金币 | 常规 slot 的 SS / S / A | 1 | — |
| `slot_trio` | 指定三连 | 110 金币 | 常规 slot | 3 | — |
| `full_art` | 全幅包 | 480 金币 | 常规 slot，必为全幅异画 | 1 | — |
| `milestone-passbook` | 十包里程碑礼 | 累计付费 10 包后免费 | 固定内容：013 幸运存折 | 1 | **013** |
| `milestone-dice` | 二十包里程碑礼 | 累计付费 20 包后免费 | 固定内容：025 风险骰子 | 1 | **025** |

`wilds` 精确池：`001, 008, 009, 022, 035, 037, 038, 039, 040, 041, 042, 043, 044, 045, 049, 050, 051, 052, 053, 054, 096, 098, 099, 100, 101, 572, 585, 598, 673, 697, 711, 1217, 7018`。`dorias` 精确池：`011, 012, 013, 015, 018, 020, 024, 025, 027, 029, 043, 045, 046, 057, 060, 062, 073, 074, 075, 076, 077, 078, 079, 084, 089, 097, 607, unnumbered-non-beckoning-cat, unnumbered-cursed-statue-of-lady-luck`。

---

## 3. 商店与拆包舞台（优先级：高）

### 3.1 柜台桌面 `public/art/shop-v3/counter-table.webp`（+ `counter-table-mobile.webp`）

商店柜台和拆包舞台共用。**2400×1600**（桌面）/ **1350×2400**（竖版）。中心 65% 必须是干净的墨绿短绒（卡包和卡片放在上面），边缘道具稀疏而有体积。

```
Same Masadora counter as the storefront. Near-overhead view with a thick polished walnut front lip, small brass fittings and an emerald short-pile mat. Warm light from the upper left grazes the grain and casts short shadows. Place only one small card box and one or two face-down cards or sealed packs at the far edges. Keep the middle 65 percent of the mat clear for the player's cards. If the crop visibly includes a window edge, show 2–3 distant round or egg-shaped striped / dotted buildings outside it; if no window is visible, omit the buildings. Preserve the front lip and clear play area in the portrait composition. No text or UI.
```

### 3.2 商店店面底图与分层 `public/art/shop-v3/masadora-{desktop,mobile}.webp`

桌面底图 `masadora-desktop.webp` 为 **2400×640**，手机底图 `masadora-mobile.webp` 为 **1080×720**。两张底图画出室内木窗、货架、窗外地平线和落地建筑。天空留空，左侧为商店标题预留位置。三座蛋形浮空建筑由独立图层叠加。

```
View from inside a Masadora card shop through a wide arched window on a bright, clear morning. Frame a distant fixed city with honey-colored masonry, domed roofs and greenery on the horizon. Use a carved walnut window frame, a few simple shelf props and warm directional light. Keep the open sky uninterrupted for separately composited airborne buildings. Reserve the left third for the title overlay. No airborne objects, letters, figures or UI.
```

三座浮岛各用一张紧边裁切的透明 WebP。近景 `masadora-float-near.webp` 为 **1024×984**，中景 `masadora-float-mid.webp` 为 **720×872**，远景 `masadora-float-far.webp` 为 **480×606**。PNG 原稿与横幅动效预览位于 `美术原稿/shop-v3/立体材质版/场景/分层/`。网页把三座浮岛分别定位在窗外，用不同周期上下浮动并轻微摇摆。开启系统减弱动态效果时三层静止。

```
Generate one isolated, fully visible buoyant egg-shaped city on a transparent background. A round striped and dotted shell rises above a miniature inhabited stone terrace, with a small tapered underside. Match the warm upper-left sunlight and painted edges of the storefront. Make the silhouette easy to read when small. Keep the air around it clear. No sky, horizon, shelf, text, drop shadow on a floor, or other floating object.
Near: broad coral and warm yellow bands, a distinct balcony and a few windows. Mid: a smaller teal and coral oval with simplified parapets. Far: a compact pale balloon silhouette with broad bands and very little architectural detail.
```

### 3.3 稀有度爆光 `public/art/opening/rarity-burst-<tier>.webp`

翻开卡片时垫在卡后面（参考图第 2 排右、第 3 排中的星芒爆炸）。**1024×1024** 透明 PNG，5 张：`matte #e2d7bc / satin #58c2ff / holo #c973ff / cosmos #ff9124 / mythic #ffd83d`。
这些是翻卡原特效，继续保留在开包舞台；它们不作为任何包装的外框、角饰或印刷装饰。

```
[平涂印刷图案锚] A starburst explosion shape centered on a transparent background, radially symmetric: 12 long sharp triangular rays alternating with 12 short ones, built from two flat tones of {TIER COLOR} (a lighter inner burst over a darker outer burst), four large four-point sparkle stars at the diagonals and a scatter of small dots. The very center is empty (a card will cover it). No outline except on the sparkle stars.
```

---

## 4. Book! 细节（优先级：中）

书本体（封面、内页、卡背）已一致，Book! 与集卡册共用。下面是让召唤和书的实物感更强的补充件。

### 4.1 召唤魔法阵 `public/art/book/summon-sigil.webp`

喊出 "Book!" 时屏幕中央展开旋转的光阵。**1024×1024** 透明，**必须中心对称**（会旋转）。

```
[平涂印刷图案锚] A circular summoning emblem, perfectly radially symmetric, transparent background. Outer ring of eight four-point sparkle stars, middle ring of chunky sun-ray ticks, inner ring of eight simple card silhouettes arranged like flower petals, center a red-and-green four-point compass rose. Flat sun yellow #ffd23f and cream #fff6dc shapes with dark indigo outline, no glow effects.
```

### 4.2 召唤桌面 `public/art/book/book-stage-desk.webp`

Book! 打开时书下面的同店傍晚版桌面。**2400×1350**，中心 80%×70% 会被书挡住。

```
Same walnut counter and emerald felt, near-overhead in early evening. Warm lamplight from the upper left falls off into cool shadow. Keep only one small card box and one or two face-down cards or packs at the desk edges; do not add coins, compass, map, or extra floating props. Keep the central 80 by 70 percent clear for the open book overlay. Only if the composition visibly includes a window edge may 2–3 distant round / egg-shaped striped or dotted buildings appear outside; otherwise omit them. No lettering or UI.
```

### 4.3 锁页铜扣 `public/art/book/page-clasp.webp`

出战页未解锁格的书扣。**512×512** 透明，物件占 70%。

```
[平涂印刷图案锚] A single book clasp object on transparent background: a rounded brass plate in flat ochre with a hard pale highlight band, a keyhole shaped like a four-point star inside a ring, two rivets, a short maroon #69263e leather strap on top drawn as a flat shape. Dark indigo outline.
```

### 4.4 出战页印花（可选）`public/art/book/battle-watermark.webp`

**1200×1200** 透明，单色 `#1f3c5a`，我以 6% 透明度叠在出战页中心。

```
[平涂印刷图案锚] A one-color emblem, flat dark navy #1f3c5a only, transparent background: two crossed swords behind a four-point compass rose, a ring of leaf shapes around it, an arc of ten small card rectangles beneath. No outline variation, no other colors.
```

---

## 5. 不需要生图（已在代码里按同一画风完成）

- 词条图标 ×12、专属 / 共鸣 / 羁绊图标、锁扣 / 试演 / 合上 / 筛选图标 —— `IslandGlyphs.jsx`，平涂粗剪影 + 深靛描边 + 一条硬边高光，随稀有度变色。
- 词条标签、词条详情弹窗（星芒底 + 孔版颗粒 + 硬投影效果牌）—— `AffixLine.jsx` / `AffixDetail.jsx` / `affix*.css`。
- 版面工艺（烫金硬边扫光、镭射条纹、七彩色相流转、玻璃裂纹、负片反相、回响叠影）—— `book-stage.css`。这些仍由代码绘制；新卡包的真实镭射薄膜只存在于 `shop-v3` 图稿，不由 CSS 追加写实贴图。
- 书脊、铜环、丝带、薄荷绿口袋、№ 铭牌 —— 与集卡册同款 CSS。

---

## 6. 交付检查清单

1. 十二款卡包放在任意一张卡面原画旁边看：中部印刷图案像同一套卡的周边，顶部品牌预留能对应 `greed-island-768.webp` / `card-back.webp`，包材能读出真实镭射薄膜，但不是金属浮雕。
2. 十二款袋体都具备同款银色上下热封横纹、侧褶、折角和两条局部露膜；中部艺术主体占画面中部，深色顶部 / 底部可供独立排版层加入正式名称、卡池、固定 ID 与张数。
3. 卡包输出 128 / 384 / 640 / 1024 WebP；无字 PNG 与排版 SVG / PNG 源稿分别留在 `美术原稿/shop-v3/卡池选览版/`，starter 使用自己的「登岛初遇卡包」层级，不复用 relic 产品名。
4. 静态店面底图无浮物；`masadora-float-{near,mid,far}.webp` 为透明分层。店面必须在可见窗外安排建筑暗示，俯视柜台 / Book! 桌面只有在构图露出窗外时才加入；桌边只保留少量卡或卡盒。
5. 星芒、召唤阵、锁扣、水印等平涂资产仍无渐变光影、金属反射、文字、数字、Logo、人脸；翻卡星芒只在原特效层出现，暗部用偏紫深色，不用纯黑。
