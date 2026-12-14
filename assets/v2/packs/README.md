# 魔法商店 · v2 全系列卡包

八款在售卡包、登岛首包和两款里程碑礼共十一款。另保留冒险包供旧记录显示。包顶的小号英文罗盘标志、下方的中文包名、卡池说明和张数都使用局部镭射。插画只选取下表中的细节反光，银色封口和折角沿用原袋型。

| 包名 | 无字插画 | 印刷母版 | 镭射细节 |
| --- | --- | --- | --- |
| 登岛初遇 | [首次抵达玛莎多拉](originals/starter.png) | [starter](prints/starter.png) | 书店招牌 |
| 基础包 | [玛莎多拉魔法商店](originals/relic.png) | [relic](prints/relic.png) | 圆形招牌与橱窗药水 |
| 咒语包 | [魔药与飞鸟](originals/spell.png) | [spell](prints/spell.png) | 飞鸟与药水 |
| 奇运包 | [多利亚斯的轮盘](originals/dorias.png) | [dorias](prints/dorias.png) | 轮盘与小球 |
| 指定包 | [通往指定口袋的钥匙](originals/pure_slot.png) | [pure_slot](prints/pure_slot.png) | 钥匙与绿宝石 |
| 稀有包 | [王冠上的红宝石](originals/rare.png) | [rare](prints/rare.png) | 宝石切面 |
| 指定三连 | [三张风景卡](originals/slot_trio.png) | [slot_trio](prints/slot_trio.png) | 三张卡的浅色边缘 |
| 全幅包 | [飞出卡框的彩鳐](originals/full_art.png) | [full_art](prints/full_art.png) | 彩鳐的翼面 |
| 立体全幅包 | [月夜海湾](originals/stereo-ocean.png)与[跃出卡框的金鲸](originals/stereo-whale.png) | [stereo_art](prints/stereo_art.png) | 银封固定，海景、金鲸、浮雕字和浪花分层移动 |
| 十包礼 | [幸运存折](originals/milestone-passbook.png) | [milestone-passbook](prints/milestone-passbook.png) | 爱心翅膀与金币 |
| 二十包礼 | [风险骰子](originals/milestone-dice.png) | [milestone-dice](prints/milestone-dice.png) | 骰面上的光点 |
| 冒险包 | [海湾上空的热气球](originals/adventure.png) | [adventure](prints/adventure.png) | 气球的亮色布面 |

## 文件与渲染

[旧基础包画稿](archive/relic-book.png)、[已下架的生态包画稿](archive/wilds.png)和[生态包印刷稿](archive/wilds-print.png)仅作备份，不随游戏发布。

- `originals/` 保存内置 imagegen 生成的 PNG。[提示词记录](prompts.md)列出了各张图的参考素材。
- `wrapper.png` 取自原「卡池选览版 / 无字底稿 / starter.png」，只露出封口、折角和两侧。
- [island-print.mjs](../../../tools/pack-print/island-print.mjs) 定义插画位置、局部镭射与说明行。八款在售包和三款赠礼的张数来自游戏规则。退役的冒险包沿用三张规格。
- [英文标志和中文包名](../../../tools/pack-print/lettering.mjs) 使用矢量轮廓。五字标题「立体全幅包」单独调整字宽与字高，保留左右金线的间隙。卡池说明和张数使用得意黑。登岛初遇、十包礼和二十包礼采用包装短名，游戏里的完整名称保持不变。
- `prints/` 是 2048 × 3072 PNG 印刷母版。游戏加载 `public/art/shop-v3/` 下各自的 128、384、640 和 1024 像素宽 WebP、无宽度后缀的 1024 兼容版本和 640 × 960 的独立镭射遮罩。源稿和提示词不进入游戏包。

## 镭射字面

印刷母版保留象牙金底色。验收成品时用 [PackArt](../../../src/components/Pack.jsx) 查看。它把 `<id>-foil.webp` 对准包面，再由 [packet-lettering](../../../src/styles/shop-art.css) 单独裁出顶部字标和下方的包名、说明及张数。指针位置控制字面虹彩，白色扫光每 5.8 秒经过一次。系统开启减弱动态效果后保留静态虹彩。

商店选包栏和开包记录使用 128 像素静态小图。制版脚本将同一层镭射字面在正视角合进缩略图。大图仍由游戏实时叠加字效，保留倾斜时的色彩变化。立体全幅包的缩略图直接使用合成好的浮雕字，镭射遮罩仅保留银封；其中文包名使用彩虹金属渐变，同时保留普通包的多层倒角与深色投影，缩小或静态回退时仍能读清。动态视差窗口只在移动字面本身的明亮字芯上叠加虹彩和独立的 5.8 秒扫光，避免把投影染成光晕或与固定字标重影。

## 立体全幅包的通版视差

[制版脚本](../../../tools/pack-print/stereo-depth.mjs)把海景、金鲸、浮雕字和前景浪花输出为四张 WebP。浮雕字为 704 × 1056，其余三层为 576 × 864。除海景外都保留透明度。静态稿和动态层共用[袋身轮廓与图层顺序](../../../src/utils/stereo-pack.js)，画面从上银封延伸至下银封。两侧和折角外保留移动余量。包名、英文标志和说明随字层移动，扫光以该层的透明通道为遮罩。

选中卡包后才加载动态层，全部解码成功后一次显示。省流量、2G、减弱动态效果或任一图层加载失败时沿用完整印刷稿。卡面和包面的分层文件各自独立，选包不会提前下载卡池里的卡面。

## 重建

在项目根目录运行。需要 Node 22、Playwright Core、Chromium 和 cwebp。可用环境变量 `PW_CORE`、`PW_CHROME` 指定 Playwright Core 入口与 Chromium 可执行文件。底稿、字体和插画均在仓库内。

```sh
node tools/pack-print/bake.mjs --preview
node tools/pack-print/bake.mjs
node tools/pack-print/bake.mjs --only spell
node tools/pack-print/bake.mjs --only stereo_art
node tools/pack-print/bake.mjs --only logo
```

预览模式只在 `/tmp/gi-pack-print/` 生成文件。用 `<id>-lettering.png` 检查正视角镭射字面，`<id>.png` 检查印刷底稿，`<id>-type.png` 检查烫印范围。更换插画时，先核对 `top` 的纵向位置和 `spot` 的局部烫印范围，再检查商店缩略图和拆包画面。
