# 念力节拍的美术来源

## 人物和卡牌

- 比司吉、西索、甘舒、巴拉、萨布与绝兹绝拉来自项目里的 `assets/v2/characters/portraits/{bisky-v2,hisoka,genthru,bara,sub,tsezguerra}.png`。本目录保留同名的 WebP 版本，使用 `cwebp -q 91 -m 6` 转码，保留画面和宽高比。
- 其余七位对手复用 `public/art/duel/{rookie,pickpocket,collector,forger,wanderer,bounty-hunter,gang-boss}.webp`。每张图为四列两行的表情表，按出招、受击、防守和结算状态切换。
- 小杰和奇犽来自 `public/art/intro/gon.webp` 和 `public/art/intro/killua.webp`。三张人物卡在选关页排成扇形。演奏时只保留当前出题者，卡边浮现对应手势。
- 卡背取自 `public/art/book/card-back.webp`。咒语与战利品卡面复用 `public/art/island-thumbs/*-normal.webp` 与 `*-full.webp`。离线版只打包 [试用牌表](../art.js) 中的普通卡面和对手用的凶弹，实战按卡片版本加载。
- 数手指的手势、招式与出牌标志在 `src/components/IslandGlyphs.jsx` 绘制。攻击键、手牌和轨道分别渲染，以便在小屏上独立调整触控面积。
- 标志取自 `public/art/brand/greed-island-512.webp`。配色、字形与纸张阴影沿用 `src/styles/tokens.css` 和 `src/assets/fonts`。
- `src/components/IslandGlyphs.jsx` 内的 `NenGlyph` 与 `BeatSticker` 用 SVG 绘制按键、拳套、靶心、飞牌、隐线、时钟、炸弹与气流。`LessonHand` 从比司吉的粉色泡袖延伸出手臂。举掌和三种报数手势分别绘制，确保指尖轮廓清楚。按键到金圈的短弧线由 `flow.js` 按拍绘制。减弱动态效果时停用短弧线和卡面跳动。

## 峡谷背景

本次沿用这条分支早期由内置 imagegen 生成的 `canyon.webp`。人物、字幕、判定圈和按钮分别叠放在背景之上。背景原始生成记录如下。

画风参照项目文件 `public/art/island-thumbs/092-full.webp` 与 `051-full.webp`。使用不透明画布。

Use case: illustration-story. Asset type: a pristine panoramic fighting game arena BACKGROUND ONLY, wide landscape 16:9, no characters, no interface. A brilliant, playful and expertly composed cel-painted fantasy canyon above a sea of clouds for a very polished Japanese pop collectible-card game. It is warm golden hour on a high desert island. From a near-ground side view we see a broad flat ochre-gold training plateau, horizon of the playable floor exactly 72 percent down the image, fine polygonal cracks and a few bright little tufts of grass at extreme edges. Keep the entire middle of the platform flat and clear; a few rocks crop into the two lower corners. In the distance a magical valley with layered red-violet and orange sandstone spires with flat grass-green tops, a tiny winding ribbon river, two slender white waterfalls. Huge flanking cliffs act as proscenium at the edges. A tiny faraway whimsical town of orange roofs on the left cliffs. Several small floating bits of rock. The expansive central sky is turquoise and robin's egg blue shading toward pale luminous yellow at the horizon, graceful sweeping ivory and light apricot clouds curling behind layered soft violet mesas, a few tiny drifting four-point glints. Keep center serene with plenty of breathing room, bold silhouettes and rich, graphic depth. Match the references' vibrant yet restrained flat print colors, chunky, angular shape language, two-tone hard-edged cel shadows, delightful almost linocut composition, discrete paper-grain texture, handcrafted cartoon backgrounds. No photorealism, no hyperdetail, no 3D, no haze over foreground, no lens effects, no UI, no border, no text, no people or creatures. This is one full-bleed wide landscape. References are for rendering style and color only, do not reproduce the objects or people.
