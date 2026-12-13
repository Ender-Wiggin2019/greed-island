# 魔法商店 · v2 全系列卡包

七款在售卡包、登岛首包和两款里程碑礼共十款。另保留冒险包供旧记录显示。包顶的小号英文罗盘标志、下方的中文包名、卡池说明和张数都使用局部镭射。插画只选取下表中的细节反光，银色封口和折角沿用原袋型。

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
| 十包礼 | [幸运存折](originals/milestone-passbook.png) | [milestone-passbook](prints/milestone-passbook.png) | 爱心翅膀与金币 |
| 二十包礼 | [风险骰子](originals/milestone-dice.png) | [milestone-dice](prints/milestone-dice.png) | 骰面上的光点 |
| 冒险包 | [海湾上空的热气球](originals/adventure.png) | [adventure](prints/adventure.png) | 气球的亮色布面 |

## 文件与渲染

[旧基础包画稿](archive/relic-book.png)、[已下架的生态包画稿](archive/wilds.png)和[生态包印刷稿](archive/wilds-print.png)仅作备份，不随游戏发布。

- `originals/` 保存内置 imagegen 生成的 1122 × 1402 PNG。[提示词记录](prompts.md)列出了各张图的参考素材。
- `wrapper.png` 取自原「卡池选览版 / 无字底稿 / starter.png」，只露出封口、折角和两侧。
- [island-print.mjs](../../../tools/pack-print/island-print.mjs) 定义插画位置、局部镭射与说明行。七款在售包和三款赠礼的张数来自游戏规则。退役的冒险包沿用三张规格。
- [英文标志和中文包名](../../../tools/pack-print/lettering.mjs) 使用矢量轮廓。卡池说明和张数使用得意黑。登岛初遇、十包礼和二十包礼采用包装短名，游戏里的完整名称保持不变。
- `prints/` 是 2048 × 3072 PNG 印刷母版。游戏加载 `public/art/shop-v3/` 下各自的 128、384、640 和 1024 像素宽 WebP、无宽度后缀的 1024 兼容版本和 640 × 960 的独立镭射遮罩。源稿和提示词不进入游戏包。

## 重建

在项目根目录运行。需要 Node 22、Playwright Core、Chromium 和 cwebp。可用环境变量 `PW_CORE`、`PW_CHROME` 指定 Playwright Core 入口与 Chromium 可执行文件。底稿、字体和插画均在仓库内。

```sh
node tools/pack-print/bake.mjs --preview
node tools/pack-print/bake.mjs
node tools/pack-print/bake.mjs --only spell
node tools/pack-print/bake.mjs --only logo
```

预览模式只在 `/tmp/gi-pack-print/` 生成印刷稿与镭射遮罩。更换插画时，先核对 `top` 的纵向位置和 `spot` 的局部烫印范围，再检查商店缩略图和拆包画面。
