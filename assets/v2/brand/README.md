# GREED ISLAND · v2 英文罗盘字标

[英文标志 SVG](island-lettering.svg) 与 [1600 × 400 PNG](island-lettering.png) 是顶栏源稿。游戏加载 `public/art/brand/greed-island-{256,512,768}.webp`。包面与顶栏的字母共用 [lettering.mjs](../../../tools/pack-print/lettering.mjs) 中绘制的字形和四向罗盘。

包顶的 GREED ISLAND 宽 434 个制版单位，罗盘放在两个词之间。三字包名宽 482，四字包名宽 625。包名的字高约为英文字母的三倍。手机顶栏将字母略微拉高，以便在 92 像素宽的空间里看清笔画。

修改矢量字形后，运行 `node tools/pack-print/bake.mjs` 重建全部包装和顶栏。单独更新顶栏时用 `--only logo`。详见[卡包原稿](../packs/README.md)。

## 集卡书徽记与独立罗盘

[集卡书徽记](island-marks/book-mark.svg) 使用实心圆心、连续圆环和四枚分离的三角。Bilibili Toy 主图标用暖色漫画网点衬底，另有幻彩卡膜和靛紫烫金书布两版。透明 PNG 导出时，32 和 96 像素使用[无排线的小尺寸原稿](island-marks/book-mark-small.svg)。

[山海](island-marks/summit.svg) 将集卡册上的日出、山峰和河流收进罗盘。[星芒](island-marks/northstar.svg) 保留经典同心圆与十字轴线，适合小尺寸。[潮汐](island-marks/breaker.svg) 用浪花和棕榈勾勒海岛。

以上 SVG 均为透明底，可独立使用。它们只用于商店物料，游戏内的卡背、顶栏字标和桌面图标沿用原稿。按 [Toy 交接文档](../../../apps/bilibili-toy/HANDOFF.md#21-图标已重制) 的渲染步骤可同时导出透明 PNG 和带底纹的 500 × 500 商店成品。

## 保留的中文试稿

[金色包装字标](compass-gold.png) 由内置 imagegen 生成。[顶栏 SVG](compass-display.svg) 与 [PNG](compass-display.png) 为上一版的矢量试稿。当前 v2 不加载这些文件。

参考[《符文战场》官网](https://playriftbound.com/zh-cn/)与[中文版「起源」包装](https://www.figurines-goodies.com/19707-thickbox_default/display-de-12-boosters-jumbo-riftbound-set-1-origins-carte-chinoise.jpg)的标题层级和徽记位置。

### 中文试稿提示词

```text
Create a single original, exceptionally refined Chinese custom lettering logo for a premium fantasy island card game. Only the isolated wordmark on a fully transparent canvas. Exact Chinese title: 贪婪之岛 . Four SIMPLIFIED Chinese characters ONLY, all on one perfectly straight horizontal line: 贪 婪 之 岛. Keep every stroke anatomically correct. In between the second character 婪 and the third character 之, insert one striking bespoke four-point navigation compass rose of the same height with a subtle open ring, faceted pale gold needles north and south, shorter gold east and west needles, and a tiny teal emerald core. Composition reads 贪婪 [compass] 之岛. The icon must be visually unified with the lettering, the two adjacent characters gesture toward the compass. Design beautiful angular cut-paper display lettering. Thick and confident, superbly legible. Purpose-designed, elegantly proportioned broad Chinese characters with dynamic tilted inner cuts, bold geometric vertical strokes and tapered triangular wedge terminals like wind in sails, carefully controlled negative space and a few diamond details, perfectly aligned. The island's final stroke has an expressive calligraphic low taper. Warm metallic satin gold with restrained fine champagne glints and crisp amber bevels, a thin deep midnight indigo keyline to read against a dark violet game header. Aspirational collectible card game, inviting and elegant not warlike. Beautifully simple readable silhouette, premium typesetting, not busy or cluttered, no banners, no flames, no shadows or dust outside the mark. Stay flat to camera, no scene or perspective. Center one continuous very wide logo in a LANDSCAPE canvas. Have the single mark fill canvas WIDTH with slight breathing room on each side. Its total width is about 5 times its height. Absolutely no Latin letters, no other words, no subtitle, no extra border or ornaments, no other icons, no background. This is an original design; do not imitate any existing game logo.
```
