# 贪婪之岛 Book! · Bilibili Toy 投稿核对表

本地打包和模拟环境检查已完成。尚未向 B 站上传、送审或发起真实扣款。提交前先核对账号权限、充电档位和素材授权，再用 B 站测试链接验收。

## 投稿文件

从仓库根目录运行 `npm run check:toy`。在 `dist/bilibili-toy/submit/` 取以下三个文件，分别填入发布表单。完整备选素材和交接说明保存在 `dist/bilibili-toy/upload-ready/`，不要把该目录整体压缩上传。

| 栏位 | 文件 | 本次检查 |
|---|---|---|
| 作品 | `greed-island-bilibili-toy.zip` | 约 38.62 MiB，1,322 个文件，根目录含 705 字节的 `index.html` |
| 封面 | `cover-1200x900.jpg` | 1200 × 900，4:3，390,318 字节 |
| 图标 | `icon-500x500.png` | 第三款暖色漫画网点，500 × 500，460,250 字节 |

建议选择游戏分类、深色展示主题。确认页面地址和可见范围后再发布。封面和图标各自独立上传。游戏使用预设美术和卡牌，没有开放自由绘制。

## 当前福利配置

「登岛福利」已指向[本次宣传视频](https://www.bilibili.com/video/BV1oESwzrEkU/)。`triple.bvid` 同时用于视频跳转和互动查询。[包月充电后台](https://member.bilibili.com/platform/allowance/upower-manage/home) 已确认开通 6 元和 30 元档。充电礼已按原先的 6 元门槛启用。

1. 更换视频时在 [benefits.config.json](./benefits.config.json) 中只填 BV 号。使用同一发布账号时无需修改 `charge.authorMid`。
2. 运行 `npm run check:toy`，核对日志中的「三连福利目标视频」。若显示「仅展示预告」，请检查配置及环境变量。
3. 在原 Toy 更新页选择新 ZIP，预览后提交更新。视频需对玩家可见且投稿账号有查询权限。
4. 从视频页进入游戏的入口由[视频绑定](https://github.com/bilibili/toy/blob/main/skills/toy/SKILL.md#6-视频绑定是即时生效不走预览审核)单独管理，绑定不会改动包中的 BV 号。

## 三个福利横幅

修改 [benefits.config.json](./benefits.config.json) 后重新执行 `npm run check:toy`。配置在构建时写入游戏，改动本地 JSON 不会改变线上版本。不要在配置中写密钥。

| 配置项 | 当前值和交互 |
|---|---|
| `follow` | `enabled = true` 且填有 `authorMid` 时显示。点击打开 UP 主空间，返回时用 `getAuthorRelation` 核对。平台只查当前 Toy 作者的关注关系，`authorMid` 必须与发布账号一致。每份存档可领 1 个稀有包 `rare` 一次，之后取消关注不收回。 |
| `triple` | `enabled = true` 且 `bvid = ""` 时显示预告，预告文字由 `pendingLabel` 和 `pendingStatus` 控制。填入 BV 号重打后，点击经 `toy.navigate` 打开视频，返回时用 `getVideoUserActions` 核对点赞、投币和收藏。每份存档可领 3 个指定包 `pure_slot` 一次，更换视频不会重置已领取记录。 |
| `charge` | `minPriceFen = 600` 表示包月充电门槛 6 元，对应已开通的 6 元档位。点击调用 `openChargePanel`。不支持面板但允许导航时，打开 [UP 主空间](https://space.bilibili.com/12411973/)（`authorMid`）。按 [B 站 SDK 文档](https://www.bilibili.com/toy/publish/sdk) 用 `getChargeUnlock` 查询资格，优先复用 `onChargeUnlockChange` 回调。只有平台明确返回已解锁才可领取。查询和跳转超时均可重试。赠 1 个立体全幅包 `stereo_art`。当前 `repeatable = once`，改为 `monthly` 时按 UTC 自然月记录。 |

- 三个横幅均可单独设置 `enabled`，文案使用 `title`、`subtitle`、`actionLabel`，充电说明内的 `{yuan}` 自动替换为金额。卡包由 `packId`、`packName`、`count` 和 `art` 定义。数量为 1 至 99，素材使用项目中的 `/art/shop-v3/*.webp`。
- 兼容构建变量 `VITE_BILI_PROMO_BVID` 和 `VITE_BILI_CHARGE_MIN_PRICE_FEN`，非空时优先于 JSON。需要跨 Toy 共享存档时另配 `VITE_BILI_SHARED_STORAGE_ID`。
- 背包与领取逻辑在 [本地游戏接口](../../src/storage/local-game-api.js)。点击「立即领取」先检查平台资格，再调用 `platform/offers/claim`，拆包调用 `platform/vouchers/{packId}/open`。领取记录写进存档的 `bilibili` 扩展，可随开启的云存档同步。重复领取限制作用于该存档。当前版本没有独立服务端的账户级发券或支付校验，不能保证清档、回档、不同设备之间全局唯一。
- 三项福利都不影响基础游玩。预览、游客或缺少 SDK 能力时不发放未经验证的奖励。可以在福利页手动刷新资格。

## 已在本地检查

- [x] 架构检查、TypeScript、单测、默认 compact 构建和 `verify:toy`。打包脚本检查 ZIP 与站点逐文件一致、入口大小、图片边长、相对路径、本地后缀清单、常见外链和上传副本。项目文件数预算为 2,000，ZIP 预算为 50 MiB。
- [x] 依据 [官方内容自检清单](https://github.com/bilibili/toy/blob/main/skills/toy/references/content-checklist.md) 运行 [toy_doctor.py](https://github.com/bilibili/toy/blob/main/skills/toy/scripts/toy_doctor.py)，指定主封面并要求根入口。按 [官方 CLI](https://github.com/bilibili/toy) 的 `--help-json` 核对图标为 PNG 或 JPEG、上限 512 KB 和 1024 像素，入口上限 1 MB，包内位图各边小于 10,000 像素。
- [x] 解压实际 ZIP 并在 `/toy/<slug>/` 子路径测试游客和模拟 App。预告状态下无视频查询和跳转，独立验证包月领取、重载和拆包。另用隔离构建模拟已配置视频时的三连跳转、返回重查和领取。未使用真实账号付费。
- [x] Toy 版使用系统预设昵称或平台昵称，不开放自定义头像和公开自由输入。移除站外联系、第三方分享和兑换码入口。记忆卡保留结构化存档导入。独立 Web 与自建服务版分别构建验证。

## 提交前仍需确认

- [ ] 依照 [开发者 FAQ](https://www.bilibili.com/opus/1241171666570051585) 和 [投稿指南](https://www.bilibili.com/toy/publish/guide) 检查发布账号最新的后缀白名单、内容要求及能力权限。确认对作品名称、角色、卡面、图标、音乐和字体等拥有发布与充电福利所需的使用权。
- [ ] 核实当前投稿账号有权查询所选视频的互动状态。启用充电前确认包月充电已开通并有匹配档位。若账号不同，一并调整视频和 `authorMid`。未经核实请先用受限测试链接验收。
- [ ] 按 [SDK 文档](https://www.bilibili.com/toy/publish/sdk) 用真实 App 和网页检查右上角礼物入口、横竖屏安全区、跳转返回、未达标和已达标账号、领取与开包。用已有资格的测试账号即可，避免为验收产生真实扣款。
- [ ] 用 iPhone 上的 B 站 App 玩几步后杀掉进程再进入，确认直接回到商店，金币、卡牌、通行证编号和音效设置都在。安卓也走一遍。
- [ ] 在带刘海和不带刘海的手机上，确认顶栏、设置、开包、节奏对决的按钮都在胶囊下方。
- [ ] 用非作者账号验收关注福利：未关注、去关注、返回自动复查、领取、拆包。
- [ ] 验证真实云存档、换号冲突、手动槽位、排行榜、相册分享、二维码。默认版依赖平台 SDK，若改用外部服务，先确认已授权精确主机名。

本地检查不能替代平台权限核验、内容审核或真机验证。
