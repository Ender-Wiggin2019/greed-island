# 贪婪之岛卡牌资料与参考图来源

## 资料范围

- 资料主表：Hunterpedia（Hunter × Hunter Wiki）的 [Greed Island Card Lists](https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists)。该页明确列出 100 张指定卡、40 张普通咒语、卡表中的自由槽样本和 4 张 Game Master-only 黑框卡。
- `cards.json` 目前收录 170 条：100 `slot`（000–099）、40 `spell`（1001–1040）、26 `item`（18 个有专页自由槽卡 + 卡表中 7018 Chidon 与无编号 Gold Dust Girl Guard + 4 个剧情提到的普通卡 + 2 个仅被提及的卡名）、4 `gm`（-000 至 -003）。`gm` 不应进入玩家商店卡池。
- 4 个普通卡名（Cursed Statue of Lady Luck、Someone's Colored Paper、Antique Clock、Non-Beckoning Cat）是漫画第 129 / 133 话剧情中被该页 Trivia 汇总的名称；White Spear of Glory 与 Holy Golden Flag 是漫画第 331 话 Ickshonpe 提到的名称。它们是“有名但未编号”的 canon 线索，不是已确认的卡册完整条目；等级、限额、效果和原画均明确标未知。
- `limit` 为数字时使用整数；∞ 或未知使用 `null`，并以 `limitText` 区分 `∞` / `—`。等级未知用 `—`。

## 核查与不确定项

- 逐页读取了 Hunterpedia 卡牌页的 `Type / Number / Rank / Transform / Card Effect`，并将英文效果改写为简洁中文；卡牌页 URL 已写入每条记录的 `source`。
- `referenceImage` 只指向本地研究资产；游戏界面应继续使用重绘图，不直接展示这些原作/动画/实体卡参考图。
- 本地图片均来自卡牌页模板的 Fandom 静态媒体 URL；文件名带 `=scan=` 的通常是页面标注的 2011 动画或漫画 scan，其余是卡牌截图/卡面图。未使用参考商店作为卡图资料。
- 卡表中 `Free Slot Card - Template (G.I card).png` 只是 Wiki 占位模板；它对应的 Chidon 与 Gold Dust Girl Guard 没有被误当作原画下载。其余本地文件都对应卡牌页实际提供的卡面媒体。
- **编号冲突：Giant Cyclops。** Hunterpedia 卡表与卡页字段均记为 **#572**（故数据使用 `572`），但对应 2011 动画 scan 的卡面印刷为 **527**。这是原图版本/资料间冲突，不能把 scan 上的 527 当成主表编号；本地 `references/cards/572.webp` 保留该冲突证据。
- Chidon（7018）和七个无编号条目均保留 `referenceImage: null`。两种游戏插画只依已知名称或剧情制作，卡片详情注明了原图缺失。四张 GM 原卡只有「RULER ONLY」字样，其两种游戏插画依据已知权限设计。

## 三语卡面

每个编号在 `card-locales.json` 中对应中文、日文、英文卡名及效果。卡名沿用原文或已有玩家译名，效果是按同一组设定事实写成的三语摘要。可以按任意语言的名称检索。「原作没有公开」的字段在三语版中都明确保留。

日文名称和设定按动画官方词典、原卡参考图及日文编号目录交叉校对。例：006 的泉水放置一周后变酒，024 的录像节目时长为一至三十小时，035 变形时不变的是体积。[日本电视台 G.I. 卡说明](https://www.ntv.co.jp/hunterhunter/dictionary/gi.html) · [日文编号卡表](https://hunter.noihjp.com/Greed-Island_Card/) · [Hunterpedia 英文卡表](https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists)

实体卡 1025「暗幕」印有「盗視」「透視」，防御一次，重复使用不会累加次数。日本电视台网页在这一条写作「窃盗」；游戏三语效果依照[本地原卡照片](../references/cards/1025.webp)。

## 本地参考图清单

每个有原图引用的条目下载为 `references/cards/<id>.webp`；右列是原始 Fandom 静态媒体 URL，便于追溯。空白条目没有可核实原图。

| id | local file | original media URL |
|---|---|---|
| `000` | [`references/cards/000.webp`](../references/cards/000.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/5/54/Ruler%27s_Blessing_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202170452 |
| `001` | [`references/cards/001.webp`](../references/cards/001.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/e/e5/Patch_of_Forest_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202201652 |
| `002` | [`references/cards/002.webp`](../references/cards/002.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/be/Patch_of_Shore_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202204353 |
| `003` | [`references/cards/003.webp`](../references/cards/003.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/3/3d/Pitcher_of_Eternal_Water_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202205733 |
| `004` | [`references/cards/004.webp`](../references/cards/004.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/cf/Skin_Care_Hot_Springs_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202211313 |
| `005` | [`references/cards/005.webp`](../references/cards/005.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/1/1d/Spirited_Away_Hollow_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202212945 |
| `006` | [`references/cards/006.webp`](../references/cards/006.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/a2/Liquor_Spring_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202222422 |
| `007` | [`references/cards/007.webp`](../references/cards/007.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/cb/Pregnancy_Stones_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202223934 |
| `008` | [`references/cards/008.webp`](../references/cards/008.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/94/Mystery_Pond_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202225348 |
| `009` | [`references/cards/009.webp`](../references/cards/009.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/0c/Tree_of_Plenty_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922083047 |
| `010` | [`references/cards/010.webp`](../references/cards/010.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/97/Golden_Guidebook_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922185339 |
| `011` | [`references/cards/011.webp`](../references/cards/011.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/6d/Golden_Scales_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131202232202 |
| `012` | [`references/cards/012.webp`](../references/cards/012.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/60/Golden_Dictionary_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131203203440 |
| `013` | [`references/cards/013.webp`](../references/cards/013.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/5/54/Luck_Bankbook_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922085413 |
| `014` | [`references/cards/014.webp`](../references/cards/014.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/5/5f/Connection_Severing_Scissors_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131203210541 |
| `015` | [`references/cards/015.webp`](../references/cards/015.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/01/Fickle_Genie_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131203211833 |
| `016` | [`references/cards/016.webp`](../references/cards/016.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/95/Fairy_King%27s_Advice_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131203213136 |
| `017` | [`references/cards/017.webp`](../references/cards/017.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/a1/Breath_of_Archangel_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131203214616 |
| `018` | [`references/cards/018.webp`](../references/cards/018.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/86/Imp%27s_Wink_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131203220159 |
| `019` | [`references/cards/019.webp`](../references/cards/019.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/e/ee/Poltergeist_Pillow_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922084902 |
| `020` | [`references/cards/020.webp`](../references/cards/020.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/d1/Mood_Clock_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131203222652 |
| `021` | [`references/cards/021.webp`](../references/cards/021.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/a5/X-Ray_Goggles_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131206155034 |
| `022` | [`references/cards/022.webp`](../references/cards/022.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/f/fd/Toraemon_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131209225908 |
| `023` | [`references/cards/023.webp`](../references/cards/023.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/2/24/Tome_of_a_Thousand_Tales_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131209230724 |
| `024` | [`references/cards/024.webp`](../references/cards/024.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/ab/Hypothetical_T.V._%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131209231224 |
| `025` | [`references/cards/025.webp`](../references/cards/025.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/1/1c/Risky_Dice_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922084401 |
| `026` | [`references/cards/026.webp`](../references/cards/026.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/78/Night_Shift_Dwarves_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922085215 |
| `027` | [`references/cards/027.webp`](../references/cards/027.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/06/Book_of_V.I.P_Passes_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131209234347 |
| `028` | [`references/cards/028.webp`](../references/cards/028.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/8b/Capricious_Remote_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131209235218 |
| `029` | [`references/cards/029.webp`](../references/cards/029.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/2/2c/Pre-Order_Vouchers_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131210000031 |
| `030` | [`references/cards/030.webp`](../references/cards/030.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/c3/Favor_Cushion_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131226170845 |
| `031` | [`references/cards/031.webp`](../references/cards/031.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/89/Double_Postcard_to_the_Dead_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131226172404 |
| `032` | [`references/cards/032.webp`](../references/cards/032.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/7c/Parrot_Candy_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131226173448 |
| `033` | [`references/cards/033.webp`](../references/cards/033.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/7c/Hormone_Cookies_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131226174720 |
| `034` | [`references/cards/034.webp`](../references/cards/034.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/d7/Universal_Survey_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131226183647 |
| `035` | [`references/cards/035.webp`](../references/cards/035.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/af/Chameleon_Cat_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20131226185524 |
| `036` | [`references/cards/036.webp`](../references/cards/036.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/7e/Recycling_Room_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140101190757 |
| `037` | [`references/cards/037.webp`](../references/cards/037.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/e/e3/Fledgling_Athlete_%28G.I_card%29.png/revision/latest?cb=20140101193712 |
| `038` | [`references/cards/038.webp`](../references/cards/038.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/f/f9/Fledgling_Artist_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922185756 |
| `039` | [`references/cards/039.webp`](../references/cards/039.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/93/Fledgling_Politician_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140109173015 |
| `040` | [`references/cards/040.webp`](../references/cards/040.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/4/4a/Fledgling_Musician_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922185526 |
| `041` | [`references/cards/041.webp`](../references/cards/041.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/af/Fledgling_Pilot_%28G.I_card%29_41.png/revision/latest?cb=20160525171227 |
| `042` | [`references/cards/042.webp`](../references/cards/042.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/7d/Fledgling_Novelist_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120200530 |
| `043` | [`references/cards/043.webp`](../references/cards/043.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/89/Fledgling_Gambler_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120200741 |
| `044` | [`references/cards/044.webp`](../references/cards/044.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/b0/Fledgling_Actor_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120201217 |
| `045` | [`references/cards/045.webp`](../references/cards/045.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/f/f2/Fledgling_CEO_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120201507 |
| `046` | [`references/cards/046.webp`](../references/cards/046.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/7d/Gold_Dust_Girl_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120201645 |
| `047` | [`references/cards/047.webp`](../references/cards/047.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/67/Sleeping_Girl_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120201856 |
| `048` | [`references/cards/048.webp`](../references/cards/048.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/0c/Aromatherapy_Girl_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120202013 |
| `049` | [`references/cards/049.webp`](../references/cards/049.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/8e/Miniature_Mermaid_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120202209 |
| `050` | [`references/cards/050.webp`](../references/cards/050.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/76/Miniature_Dino_%28G.I_card%29_50.png/revision/latest?cb=20160525173040 |
| `051` | [`references/cards/051.webp`](../references/cards/051.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/7f/Miniature_Dragon_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120202531 |
| `052` | [`references/cards/052.webp`](../references/cards/052.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/af/Pearl_Locusts_GI_Card_52.png/revision/latest?cb=20150915115626 |
| `053` | [`references/cards/053.webp`](../references/cards/053.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/7e/King_Great_White_Beetle_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120203109 |
| `054` | [`references/cards/054.webp`](../references/cards/054.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/b2/Millennium_Butterfly_%28G.I_card%29_54.png/revision/latest?cb=20160525173100 |
| `055` | [`references/cards/055.webp`](../references/cards/055.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/05/Revenge_Shop_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922084613 |
| `056` | [`references/cards/056.webp`](../references/cards/056.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/f/fd/Perfect_Memory_Studio_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922085048 |
| `057` | [`references/cards/057.webp`](../references/cards/057.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/72/Hideout_Realtor_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140120204019 |
| `058` | [`references/cards/058.webp`](../references/cards/058.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/c2/Secrets_Video_Rental_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922084232 |
| `059` | [`references/cards/059.webp`](../references/cards/059.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/01/Instant_Foreign_Language_School_%28G.I_card%29_59.png/revision/latest?cb=20160525171345 |
| `060` | [`references/cards/060.webp`](../references/cards/060.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/9e/Long_Lost_Delivery_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217171858 |
| `061` | [`references/cards/061.webp`](../references/cards/061.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/f/fb/Vending_Check_Up_Rule_GI_Card_61.png/revision/latest?cb=20150917122147 |
| `062` | [`references/cards/062.webp`](../references/cards/062.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/dd/Club_You_Rule_GI_Card_62.png/revision/latest?cb=20150922190924 |
| `063` | [`references/cards/063.webp`](../references/cards/063.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/5/57/Virtual_Restaurant_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217172900 |
| `064` | [`references/cards/064.webp`](../references/cards/064.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/9f/Witch%27s_Love_Potion_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217173131 |
| `065` | [`references/cards/065.webp`](../references/cards/065.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/03/Witch%27s_Rejuvenation_Potion_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217173315 |
| `066` | [`references/cards/066.webp`](../references/cards/066.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/6d/Witch%27s_Diet_Pills_%28G.I_card%29_66.png/revision/latest?cb=20160525171607 |
| `067` | [`references/cards/067.webp`](../references/cards/067.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/2/2c/Doyen%27s_Growth_Pills_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217173916 |
| `068` | [`references/cards/068.webp`](../references/cards/068.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/00/Doyen%27s_Virility_Pills_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217174916 |
| `069` | [`references/cards/069.webp`](../references/cards/069.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/76/Doyen%27s_Hair_Restorer_%28G.I_card%29_69.png/revision/latest?cb=20160525170658 |
| `070` | [`references/cards/070.webp`](../references/cards/070.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/00/Mad_Scientist%27s_Steroids_%28G.I_card%29_70.png/revision/latest?cb=20160525171538 |
| `071` | [`references/cards/071.webp`](../references/cards/071.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/1/13/Mad_Scientist%27s_Pheromones_%28G.I_card%29_71.png/revision/latest?cb=20160525171040 |
| `072` | [`references/cards/072.webp`](../references/cards/072.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/4/4e/Mad_Scientist%27s_Plastic_Surgery_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217175848 |
| `073` | [`references/cards/073.webp`](../references/cards/073.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/8f/Night_Jade_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922085333 |
| `074` | [`references/cards/074.webp`](../references/cards/074.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/2/21/Sage%27s_Aquamarine_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217180412 |
| `075` | [`references/cards/075.webp`](../references/cards/075.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/0b/Wild_Luck_Alexandrite_GI_Card_75.png/revision/latest?cb=20150917122208 |
| `076` | [`references/cards/076.webp`](../references/cards/076.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/f/f8/Roaming_Ruby_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217181645 |
| `077` | [`references/cards/077.webp`](../references/cards/077.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/2/2c/Beauty_Magnet_Emerald_GI_Card_77.png/revision/latest?cb=20150916121608 |
| `078` | [`references/cards/078.webp`](../references/cards/078.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/df/Lonely_Sapphire_GI_Card_78.png/revision/latest?cb=20150914200131 |
| `079` | [`references/cards/079.webp`](../references/cards/079.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/88/Rainbow_Diamond_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20150922084759 |
| `080` | [`references/cards/080.webp`](../references/cards/080.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/e/ef/Levitation_Stone_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217182534 |
| `081` | [`references/cards/081.webp`](../references/cards/081.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/6b/Blue_Planet_%28G.I_card%29.png/revision/latest?cb=20130815135721 |
| `082` | [`references/cards/082.webp`](../references/cards/082.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/dd/Staff_of_Judgment_%28G.I_card%29_82.png/revision/latest?cb=20160525172847 |
| `083` | [`references/cards/083.webp`](../references/cards/083.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/0f/Sword_of_Truth_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217183207 |
| `084` | [`references/cards/084.webp`](../references/cards/084.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/f/f7/Paladin%27s_Necklace_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217184231 |
| `085` | [`references/cards/085.webp`](../references/cards/085.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/9d/Sacrifice_Armor_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217184449 |
| `086` | [`references/cards/086.webp`](../references/cards/086.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/bd/Quiver_of_Frustration_%28G.I_card%29_86.png/revision/latest?cb=20160525172910 |
| `087` | [`references/cards/087.webp`](../references/cards/087.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/72/Shield_of_Faith_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217184853 |
| `088` | [`references/cards/088.webp`](../references/cards/088.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/b7/Eternal_Hammer_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217185111 |
| `089` | [`references/cards/089.webp`](../references/cards/089.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/6b/Tax_Collector%27s_Gauntlet_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217185309 |
| `090` | [`references/cards/090.webp`](../references/cards/090.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/df/Memory_Helmet_%28G.I_card%29_90.png/revision/latest?cb=20160525173101 |
| `091` | [`references/cards/091.webp`](../references/cards/091.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/c3/Plastic_King_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217185800 |
| `092` | [`references/cards/092.webp`](../references/cards/092.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/07/Swap_Ticket_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217190839 |
| `093` | [`references/cards/093.webp`](../references/cards/093.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/b7/Book_of_Life_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217191101 |
| `094` | [`references/cards/094.webp`](../references/cards/094.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/ca/Bandit%27s_Blade_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217191313 |
| `095` | [`references/cards/095.webp`](../references/cards/095.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/1/19/Secret_Cape_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217191526 |
| `096` | [`references/cards/096.webp`](../references/cards/096.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/de/Clairvoyant_Snake_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217191825 |
| `097` | [`references/cards/097.webp`](../references/cards/097.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/df/3-D_Camera_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217192025 |
| `098` | [`references/cards/098.webp`](../references/cards/098.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/7e/Silver_Dog_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217192230 |
| `099` | [`references/cards/099.webp`](../references/cards/099.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/2/2f/Panda_Maid_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20140217192420 |
| `1001` | [`references/cards/1001.webp`](../references/cards/1001.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/2/24/Steal_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041028 |
| `1002` | [`references/cards/1002.webp`](../references/cards/1002.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/be/Fluroscopy_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041056 |
| `1003` | [`references/cards/1003.webp`](../references/cards/1003.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/c5/Defensive_Wall_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041109 |
| `1004` | [`references/cards/1004.webp`](../references/cards/1004.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/89/Reflection_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041129 |
| `1005` | [`references/cards/1005.webp`](../references/cards/1005.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/cc/Magnetic_Force_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041148 |
| `1006` | [`references/cards/1006.webp`](../references/cards/1006.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/e/e6/Pick_Pocket_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041204 |
| `1007` | [`references/cards/1007.webp`](../references/cards/1007.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/0b/Thief_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041220 |
| `1008` | [`references/cards/1008.webp`](../references/cards/1008.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/a4/Trade_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041239 |
| `1009` | [`references/cards/1009.webp`](../references/cards/1009.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/4/45/Return_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041252 |
| `1010` | [`references/cards/1010.webp`](../references/cards/1010.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/c2/Transform_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041307 |
| `1011` | [`references/cards/1011.webp`](../references/cards/1011.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/af/Clone_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041417 |
| `1012` | [`references/cards/1012.webp`](../references/cards/1012.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/cd/Railguide_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041428 |
| `1013` | [`references/cards/1013.webp`](../references/cards/1013.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/71/Departure_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041443 |
| `1014` | [`references/cards/1014.webp`](../references/cards/1014.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/0f/Leap_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041456 |
| `1015` | [`references/cards/1015.webp`](../references/cards/1015.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/03/Sightvision_Rule_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041510 |
| `1016` | [`references/cards/1016.webp`](../references/cards/1016.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/8a/Drift_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041523 |
| `1017` | [`references/cards/1017.webp`](../references/cards/1017.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/3/3c/Collision_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041539 |
| `1018` | [`references/cards/1018.webp`](../references/cards/1018.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/4/42/Levy_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041550 |
| `1019` | [`references/cards/1019.webp`](../references/cards/1019.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/5/57/Castle_Gate_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041604 |
| `1020` | [`references/cards/1020.webp`](../references/cards/1020.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/e/ef/Fake_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041616 |
| `1021` | [`references/cards/1021.webp`](../references/cards/1021.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/f/fc/Rob_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041731 |
| `1022` | [`references/cards/1022.webp`](../references/cards/1022.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/e/e7/Corruption_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041745 |
| `1023` | [`references/cards/1023.webp`](../references/cards/1023.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/c2/Compromise_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041759 |
| `1024` | [`references/cards/1024.webp`](../references/cards/1024.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/ce/Penetrate_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041814 |
| `1025` | [`references/cards/1025.webp`](../references/cards/1025.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/97/Blackout_Curtain_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041827 |
| `1026` | [`references/cards/1026.webp`](../references/cards/1026.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/a0/Holy_Water_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041839 |
| `1027` | [`references/cards/1027.webp`](../references/cards/1027.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/d1/Trace_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041852 |
| `1028` | [`references/cards/1028.webp`](../references/cards/1028.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/92/Stone_Throw_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041906 |
| `1029` | [`references/cards/1029.webp`](../references/cards/1029.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/f/f9/Shot_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041920 |
| `1030` | [`references/cards/1030.webp`](../references/cards/1030.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/00/Guidepost_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222041932 |
| `1031` | [`references/cards/1031.webp`](../references/cards/1031.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/5/59/Analysis_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222042051 |
| `1032` | [`references/cards/1032.webp`](../references/cards/1032.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/a8/Lottery_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222042102 |
| `1033` | [`references/cards/1033.webp`](../references/cards/1033.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/dc/Adhesion_Rule_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222042114 |
| `1034` | [`references/cards/1034.webp`](../references/cards/1034.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/5/5c/Purify_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222042125 |
| `1035` | [`references/cards/1035.webp`](../references/cards/1035.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/cd/Prison_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222053208 |
| `1036` | [`references/cards/1036.webp`](../references/cards/1036.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/e/e4/God_Eye_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222053229 |
| `1037` | [`references/cards/1037.webp`](../references/cards/1037.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/61/Recycle_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222042206 |
| `1038` | [`references/cards/1038.webp`](../references/cards/1038.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/09/List_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222042219 |
| `1039` | [`references/cards/1039.webp`](../references/cards/1039.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/a5/Accompany_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222042230 |
| `1040` | [`references/cards/1040.webp`](../references/cards/1040.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/b1/Contact_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190222042242 |
| `100` | [`references/cards/100.webp`](../references/cards/100.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/3/32/Map_%27empty%27_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190116022319 |
| `101` | [`references/cards/101.webp`](../references/cards/101.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/4/43/Map_%27detail%27_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190116022531 |
| `102` | [`references/cards/102.webp`](../references/cards/102.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/0f/Voucher_%28G.I_card%29.png/revision/latest?cb=20130815223937 |
| `110` | [`references/cards/110.webp`](../references/cards/110.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/7/7c/110_Ruler%27s_Invitation_v2.png/revision/latest?cb=20130815224516 |
| `163` | [`references/cards/163.webp`](../references/cards/163.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/6a/Sick_Villagers_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190116022629 |
| `263` | [`references/cards/263.webp`](../references/cards/263.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/3/3a/Healthy_Villagers_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190116022717 |
| `266` | [`references/cards/266.webp`](../references/cards/266.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/99/Passage_Ticket_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20220915021739 |
| `572` | [`references/cards/572.webp`](../references/cards/572.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/6c/Giant_Cyclops_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20230507020800 |
| `585` | [`references/cards/585.webp`](../references/cards/585.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/3/32/Bubble_Horse_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190115235631 |
| `598` | [`references/cards/598.webp`](../references/cards/598.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/87/Chief_of_Wolf_Pack_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20220915020937 |
| `607` | [`references/cards/607.webp`](../references/cards/607.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/d/dd/10000J_%28G.I_Card_1999%29.png/revision/latest?cb=20130919234643 |
| `673` | [`references/cards/673.webp`](../references/cards/673.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/3/3e/Hyper_Puffball_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190116005850 |
| `697` | [`references/cards/697.webp`](../references/cards/697.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/b9/Melanin_Lizard_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190116011250 |
| `711` | [`references/cards/711.webp`](../references/cards/711.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/6/6e/Radio_Rat_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190116012343 |
| `1217` | [`references/cards/1217.webp`](../references/cards/1217.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/2/23/Galgaida_%28G.I_card%29.png/revision/latest?cb=20130816133702 |
| `14170` | [`references/cards/14170.webp`](../references/cards/14170.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/8/8b/Gasoline_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190116021643 |
| `21449` | [`references/cards/21449.webp`](../references/cards/21449.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/a/a8/Rock_%28G.I_card%29.png/revision/latest?cb=20130816134835 |
| `25008` | [`references/cards/25008.webp`](../references/cards/25008.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/c/ce/Large_Rock_%28G.I_card%29_%3Dscan%3D.png/revision/latest?cb=20190117194603 |
| `-003` | [`references/cards/-003.webp`](../references/cards/-003.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/b/b0/Elliminate_%28G.I_card%29.png/revision/latest?cb=20130813012218 |
| `-002` | [`references/cards/-002.webp`](../references/cards/-002.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/9/97/Reset_%28G.I_card%29.png/revision/latest?cb=20240603060041 |
| `-001` | [`references/cards/-001.webp`](../references/cards/-001.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/0/0a/Under_Control_%28G.I_card%29.png/revision/latest?cb=20240603060001 |
| `-000` | [`references/cards/-000.webp`](../references/cards/-000.webp) | https://static.wikia.nocookie.net/hunterxhunter/images/e/e0/Debug_%28G.I_card%29.png/revision/latest?cb=20240603055707 |

## 无原画 / 不可核实图像

- `7018` Chidon：卡表记为 7018 号鱼类，仅在第 172 话登场；未公开完整效果或限额。（来源：https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists#List_of_the_Un-Restricted_Slot_Cards_(Free_Slots)）
- `unnumbered-antique-clock` Antique Clock：Hunterpedia 只在剧情或 Trivia 中提到此名称；未公开编号、等级、限额、效果或卡面，故不推测。（来源：https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists#Trivia）
- `unnumbered-cursed-statue-of-lady-luck` Cursed Statue of Lady Luck：Hunterpedia 只在剧情或 Trivia 中提到此名称；未公开编号、等级、限额、效果或卡面，故不推测。（来源：https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists#Trivia）
- `unnumbered-gold-dust-girl-guard` Gold Dust Girl Guard：自由槽卡表仅记为守卫金粉少女的 NPC；未公开编号、限额、效果或卡面。（来源：https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists#List_of_the_Un-Restricted_Slot_Cards_(Free_Slots)）
- `unnumbered-holy-golden-flag` Holy Golden Flag：Hunterpedia 只在剧情或 Trivia 中提到此名称；未公开编号、等级、限额、效果或卡面，故不推测。（来源：https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists#Trivia）
- `unnumbered-non-beckoning-cat` Non-Beckoning Cat：Hunterpedia 只在剧情或 Trivia 中提到此名称；未公开编号、等级、限额、效果或卡面，故不推测。（来源：https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists#Trivia）
- `unnumbered-someones-colored-paper` Someone's Colored Paper：Hunterpedia 只在剧情或 Trivia 中提到此名称；未公开编号、等级、限额、效果或卡面，故不推测。（来源：https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists#Trivia）
- `unnumbered-white-spear-of-glory` White Spear of Glory：Hunterpedia 只在剧情或 Trivia 中提到此名称；未公开编号、等级、限额、效果或卡面，故不推测。（来源：https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists#Trivia）

## 复核入口

- [Hunterpedia card list](https://hunterxhunter.fandom.com/wiki/Greed_Island_Card_Lists)
- [Hunterpedia Greed Island Cards category](https://hunterxhunter.fandom.com/wiki/Category:Greed_Island_Cards)
- [日本电视台 G.I. card dictionary（独立效果交叉核查）](https://www.ntv.co.jp/hunterhunter/dictionary/gi.html)
