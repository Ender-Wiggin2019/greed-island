import { getRegisteredDicts, registerPatterns, translateCardName } from "./index.js";

/* Slice 3 ordered regex pattern translators (ja / en) for dynamic strings from:
 *  - src/domain/widgets-engine.ts
 *  - src/widgets/widget-presentation.ts
 *  - src/storage/{errors,memory-code,save-archive,local-game-api,game-api}.js
 *  - shared/storage/activation-codes.js
 */

function dictLookup(text, lang) {
  const dicts = getRegisteredDicts();
  const map = lang === "ja" ? dicts.ja : dicts.en;
  return map.get(text);
}

function card(name, lang) {
  const mapped = translateCardName(name, lang);
  if (mapped && mapped !== name) return mapped;
  return dictLookup(name, lang) || name;
}

function dictOrCard(text, lang) {
  const hit = dictLookup(text, lang);
  if (hit !== undefined) return hit;
  return card(text, lang);
}

function cardList(raw, lang) {
  const items = String(raw)
    .split("、")
    .map((part) => part.replace(/^[「【]|[」】]$/g, "").trim())
    .filter(Boolean)
    .map((name) => card(name, lang));
  if (lang === "ja") {
    return items.map((n) => `「${n}」`).join("、");
  }
  const quoted = items.map((n) => `"${n}"`);
  return quoted.length <= 2 ? quoted.join(" & ") : `${quoted.slice(0, -1).join(", ")} & ${quoted[quoted.length - 1]}`;
}

function discountOffPct(numStr) {
  const n = Number(numStr);
  if (!Number.isFinite(n)) return numStr;
  return n < 10 ? (10 - n) * 10 : 100 - n;
}

const UNIT_JA = {
  "颗": "粒",
  "块": "枚",
  "粒": "粒",
  "瓶": "本",
  "支箭": "本",
  "张": "枚",
  "次": "回",
  "份": "回分",
};

const UNIT_EN_SHORT = {
  "颗": "pcs",
  "块": "pcs",
  "粒": "pills",
  "瓶": "btl",
  "支箭": "arrows",
  "张": "pcs",
  "次": "uses",
  "份": "chg",
};

function unitEnWord(unit, count) {
  const n = Number(count);
  switch (unit) {
    case "颗": return n === 1 ? "candy" : "candies";
    case "块": return n === 1 ? "cookie" : "cookies";
    case "粒": return n === 1 ? "pill" : "pills";
    case "瓶": return n === 1 ? "bottle" : "bottles";
    case "支箭": return n === 1 ? "arrow" : "arrows";
    case "张": return n === 1 ? "ticket" : "tickets";
    case "次": return n === 1 ? "use" : "uses";
    case "份": return n === 1 ? "batch" : "batches";
    default: return unit;
  }
}

const patternsJa = [
  // ---- Passive / Primary Effect & Buff Badges (widgets-engine.ts) ----
  [
    /^复刻最近一笔大额收益的一部分，每次最多 (\d+) 金币$/,
    "直近の大口コイン収益の一部を再現（1回あたり最大 $1 コイン）",
  ],
  [
    /^感恩村民：每次岛屿奇遇赠送 (\d+) 金币$/,
    "感謝する村人：島の奇遇ごとに $1 コインを贈呈",
  ],
  [
    /^全幅异画 · 主效果 \+(\d+)% · 双副词条槽$/,
    "フルアート · メイン効果 +$1% · サブ効果枠×2",
  ],
  [
    /^变色龙拟态 · (.+)$/,
    (_, name) => `カメレオン模倣 · ${card(name, "ja")}`,
  ],
  [
    /^变色龙猫：固定扩容 \+1，并复制「(.+)」主词条$/,
    (_, name) => `カメレオンキャット：容量 +1 ページ、「${card(name, "ja")}」のメイン効果をコピー`,
  ],
  [
    /^密林 · 生物 ×([\d.]+)$/,
    "密林 · 生物 ×$1",
  ],
  [
    /^天秤 · 正面↑ \/ 奖励 \+(\d+)%$/,
    "黄金天秤 · 吉率↑ / 報酬 +$1%",
  ],
  [
    /^黄金天秤：提高正面福缘概率、事件奖励 \+(\d+)% 并高亮最优项$/,
    "黄金天秤：吉イベント率アップ、イベント報酬 +$1%、最適選択肢を強調表示",
  ],
  [
    /^奇运留底 (\d+) 点$/,
    "奇運の底値 $1",
  ],
  [
    /^大吉兑现后，奇运积蓄从 (\d+) 点重新开始$/,
    "大吉の発動後、奇運ゲージは $1 から再スタート",
  ],
  [
    /^妖精王 · 成长 \+(\d+)%$/,
    "妖精王 · 成長 +$1%",
  ],
  [
    /^妖精王 · 左右每次经验 \+(\d+) 点$/,
    "妖精王 · 左右隣接カードの経験値 +$1",
  ],
  [
    /^通行券 · 全店 (\d+) 折$/,
    (_, num) => `回数券 · 全店 ${discountOffPct(num)}%OFF`,
  ],
  [
    /^万用通行回数券：全店常驻降价 (\d+)%$/,
    "顔パス回数券：全店パック購入が常時 $1%OFF",
  ],
  [
    /^香气少女 · 右2张 \+(\d+)%$/,
    "発香少女 · 右 2 枚 +$1%",
  ],
  [
    /^人鱼歌声 · 产金 \+(\d+)%$/,
    "人魚の歌声 · コイン +$1%",
  ],
  [
    /^掌上人鱼 Lv\.(\d+)：全书秘宝金币收益 \+(\d+)%$/,
    "手乗り人魚 Lv.$1：Book! 全体のコイン収益 +$2%",
  ],
  [
    /^恐龙进化 · 新卡 ×([\d.]+)$/,
    "恐竜進化 · 未収録 ×$1",
  ],
  [
    /^掌上恐龙 Lv\.(\d+)：拆包未收录新卡权重 ×([\d.]+)$/,
    "手乗りザウルス Lv.$1：パック開封の未収録カード出現重み ×$2",
  ],
  [
    /^凤蝶 · 副词条 \+(\d+)%$/,
    "千年アゲハ · サブ効果 +$1%",
  ],
  [
    /^千年凤蝶：抽卡觉醒 A\/S\/SS 副词条率 \+(\d+)%$/,
    "千年アゲハ：開封時の A/S/SS サブ効果覚醒率 +$1%",
  ],
  [
    /^绿宝石 · 异画 ×([\d.]+)$/,
    "エメラルド · フルアート ×$1",
  ],
  [
    /^召唤美的绿宝石：全幅异画率 ×([\d.]+)，付费包出异画赠 1 张稀有券$/,
    "美を呼ぶエメラルド：フルアート率 ×$1、有料パックでフルアート出現時にレアパック券 ×1 進呈",
  ],
  [
    /^蓝色行星 · 宝石 ×([\d.]+)$/,
    "ブループラネット · 宝石 ×$1",
  ],
  [
    /^产速 \+(\d+)%$/,
    "産速 +$1%",
  ],
  [
    /^睡眠少女 · 产速 \+(\d+)%$/,
    "睡眠少女 · 速度 +$1%",
  ],
  [
    /^定时与长蓄力加速 \+(\d+)%，离线储格翻倍$/,
    "定期産出と長期チャージ速度 +$1%、オフライン保管枠が 2 倍",
  ],
  [
    /^增强右侧【宝石】效果，图鉴产金 \+(\d+)%（合计上限 \+(\d+)%）$/,
    "右側の【宝石】効果を強化、図鑑コイン収益 +$1%（合計上限 +$2%）",
  ],
  [
    /^(.+)专属特权生效$/,
    (_, name) => `${card(name, "ja")}の固有効果が発動中`,
  ],

  // ---- Widget Progress & Status Lines (widgets-engine.ts) ----
  [
    /^(\d+)\/(\d+)(颗|块|粒|瓶|支箭|张|次|份) · (\d+)\/(\d+) 次$/,
    (_, c, m, unit, p, pm) => `${c}/${m}${UNIT_JA[unit] || unit} · ${p}/${pm}回`,
  ],
  [
    /^(\d+)\/(\d+)(颗|块|粒|瓶|支箭|张)$/,
    (_, c, m, unit) => `${c}/${m}${UNIT_JA[unit] || unit}`,
  ],
  [
    /^还能用 (\d+)\s*(颗|块|粒|瓶|支箭|张|次|份)$/,
    (_, n, unit) => `残り ${n}${UNIT_JA[unit] || unit} 使用可能`,
  ],
  [
    /^(\d+)\/(\d+) 已满$/,
    "$1/$2 上限到達",
  ],
  [
    /^空瓶（0\/1），可放回收屋恢复（余 (\d+) 次额度）$/,
    "空瓶（0/1）· リサイクルルームで修理可能（残り枠 $1 回）",
  ],
  [
    /^还能永久减页 (\d+) 次$/,
    "永久ページ削減：残り $1 回",
  ],
  [
    /^生效中（余 (\d+) 包）· 空瓶可放回收屋恢复$/,
    "発動中（残り $1 パック）· 空瓶はリサイクルルームで修理可",
  ],
  [
    /^生效中（余 (\d+) 包）· 可再喷洒 1 瓶$/,
    "発動中（残り $1 パック）· さらに 1 本追加散布可能",
  ],
  [
    /^满瓶就绪，下 (\d+) 包必多开 1 张$/,
    "満タン準備完了 · 次の $1 パックで必ず +1 枚追加ドロー",
  ],
  [
    /^「(.+)」到货了$/,
    (_, name) => `「${card(name, "ja")}」が到着しました`,
  ],
  [
    /^奇运积蓄 · (.+)$/,
    (_, tier) => `奇運ゲージ · ${dictOrCard(tier, "ja")}`,
  ],
  [
    /^还能掷 (\d+) 次$/,
    "あと $1 回振れます",
  ],
  [
    /^攒了 (\d+) 份，可领取$/,
    "$1 回分貯まっています（受取可能）",
  ],
  [
    /^(\d+)\/(\d+) 阶$/,
    "$1/$2段階",
  ],
  [
    /^陈酿 (\d+) 阶，越久越值钱$/,
    "熟成 $1 段階 · 寝かせるほど高値",
  ],
  [
    /^(\d+) 尾$/,
    "$1匹",
  ],
  [
    /^塘里有 (\d+) 尾鱼，可捕捞 (\d+) 尾$/,
    "池に $1 匹 · $2 匹を収穫可能",
  ],
  [
    /^(\d+)\/(\d+) 分$/,
    "$1/$2分",
  ],
  [
    /^流浪金到手，可领 (\d+) 金币$/,
    "流浪コイン獲得！$1 コイン受取可能",
  ],
  [
    /^返奖额度可领 (\d+)\/(\d+) 金币，余款购包后补领$/,
    "還元枠で $1/$2 コイン受取可（残額はパック購入後に受取）",
  ],
  [
    /^已攒 (\d+) 金币，付费买包补回返奖额度后可领$/,
    "$1 コイン蓄積済（有料パック購入で還元枠を補充後に受取可）",
  ],
  [
    /^已攒 (\d+) 退税，付费买包补回返奖额度后可领$/,
    "還付 $1 コイン蓄積済（有料パック購入で還元枠を補充後に受取可）",
  ],
  [
    /^可代领 (\d+) 项产出 · 温养 (\d+) 枚奇蛋$/,
    "産出 $1 件を一括受取 · 奇卵 $2 個を温め可",
  ],
  [
    /^可代领 (\d+) 项产出$/,
    "産出 $1 件を一括受取可",
  ],
  [
    /^可温养 (\d+) 枚奇蛋$/,
    "奇卵 $1 個を温め可",
  ],
  [
    /^温养奇蛋 ×(\d+)$/,
    "奇卵温め ×$1",
  ],
  [
    /^已蓄 (\d+) 层怨气$/,
    "恨み $1 層蓄積中",
  ],
  [
    /^(\d+)\/(\d+) 张$/,
    "$1/$2枚",
  ],
  [
    /^燃料×(\d+)$/,
    "ガソリン×$1",
  ],
  [
    /^(\d+)\/(\d+) 章$/,
    "$1/$2印",
  ],
  [
    /^实付退税 ([0-9.]+)% · Lv\.(\d+) 上限 (\d+) 金币$/,
    "実払額の $1% 還付 · Lv.$2 上限 $3 コイン",
  ],
  [
    /^有退税可以领 (\d+) 金币$/,
    "還付コイン $1 コイン受取可能",
  ],
  [
    /^最多剪 (\d+) 张$/,
    "最大 $1 枚除外",
  ],
  [
    /^正在模仿「(.+)」$/,
    (_, name) => `「${card(name, "ja")}」を模倣中`,
  ],
  [
    /^剩余 (\d+)\/(\d+)$/,
    "残り $1/$2",
  ],
  [
    /^卡片冷却中，剩余 (\d+) 秒。$/,
    "カードはクールダウン中です（残り $1 秒）。",
  ],

  // ---- Egg, Sanctuary & Repair Results (widgets-engine.ts) ----
  [
    /^怀孕之石光芒绽放，诞下指定卡「(.+)」！$/,
    (_, name) => `身重の石がまばゆく輝き、指定カード「${card(name, "ja")}」が誕生！`,
  ],
  [
    /^诞下 (.+)$/,
    (_, name) => `誕生：${card(name, "ja")}`,
  ],
  [
    /^「(.+)」已觉醒：(.+)$/,
    (_, title, label) => `「${dictOrCard(title, "ja")}」覚醒済み：${dictOrCard(label, "ja")}`,
  ],
  [
    /^破壳觉醒！揭晓「(.+)」$/,
    (_, label) => `孵化覚醒！「${dictOrCard(label, "ja")}」が解放されました！`,
  ],
  [
    /^掌心温养 \+(\d+) · 蛋壳裂开了，可以破壳！$/,
    "手で温めた +$1 · 殻が割れました！孵化できます！",
  ],
  [
    /^掌心温养 \+(\d+) · (.+)$/,
    (_, gain, omen) => `手で温めた +${gain} · ${dictOrCard(omen, "ja")}`,
  ],
  [
    /^旅途 \+(\d+)$/,
    "旅路 +$1",
  ],
  [
    /^神隐之洞重铸成功：「(.+)」获得 ([A-Za-z]+) 阶副词条！$/,
    (_, name, rank) => `神隠しの洞の再鍛造成功：「${card(name, "ja")}」が ${rank} ランクのサブ効果を獲得！`,
  ],
  [
    /^([A-Za-z]+) 阶升华$/,
    "$1 ランク昇華",
  ],
  [
    /^黄金辞典传承完成：将「(.+)」的 ([A-Za-z]+) 阶副词条移至「(.+)」，来源卡保留。$/,
    (_, src, rank, tgt) => `黄金辞典の継承完了：「${card(src, "ja")}」の ${rank} ランクのサブ効果を「${card(tgt, "ja")}」へ移しました。元カードは残ります。`,
  ],
  [
    /^黄金辞典传承完成：销毁「(.+)」，将 ([A-Za-z]+) 阶词条移至「(.+)」！$/,
    (_, src, rank, tgt) => `黄金辞典の継承完了：「${card(src, "ja")}」を消費し、${rank} ランクのサブ効果を「${card(tgt, "ja")}」へ移しました！`,
  ],
  [
    /^「(.+)」已经拥有全幅异画。$/,
    (_, name) => `「${card(name, "ja")}」はすでにフルアートを所持しています。`,
  ],
  [
    /^奇迹降临！「(.+)」被大天使的气息点化为全幅异画！$/,
    (_, name) => `奇跡が舞い降りた！「${card(name, "ja")}」が大天使の息吹でフルアートへ昇華！`,
  ],
  [
    /^强制预约券签收成功：获得指定卡牌「(.+)」！$/,
    (_, name) => `強制予約券の受取完了：指定カード「${card(name, "ja")}」を入手！`,
  ],
  [
    /^签收 (.+)$/,
    (_, name) => `受取：${card(name, "ja")}`,
  ],
  [
    /^已盖章预约「(.+)」（([A-Za-z]+) 级），预计 (\d+) 分钟后必达！$/,
    (_, name, rank, min) => `「${card(name, "ja")}」（${rank} ランク）を予約押印しました。約 ${min} 分後に確定到着します！`,
  ],
  [
    /^预约 (.+)$/,
    (_, name) => `予約：${card(name, "ja")}`,
  ],
  [
    /^寄出「(.+)」收到回函，「(.+)」经验 \+(\d+)！$/,
    (_, mailed, recip, gain) => `「${card(mailed, "ja")}」を投函して返事が届いた！「${card(recip, "ja")}」の経験値 +${gain}！`,
  ],
  [
    /^回函成长 \+(\d+)$/,
    "返礼成長 +$1",
  ],
  [
    /^忍不住提前推门偷看，回收屋修复作废！「(.+)」原样退回。$/,
    (_, name) => `待ちきれず扉を覗いてしまい、リサイクルルームの修理が失敗！「${card(name, "ja")}」がそのまま戻りました。`,
  ],
  [
    /^回收屋开门验收：「(.+)」已完好恢复至 (\d+)\/(\d+)！$/,
    (_, name, c, m) => `リサイクルルーム検収完了：「${card(name, "ja")}」が新品同様（${c}/${m}）に回復しました！`,
  ],
  [
    /^「魔女的瘦身药」本档 (\d+) 次永久减页额度已用完，无需再恢复。$/,
    "「魔女の痩せ薬」はこのセーブの永久ページ削減上限（$1 回）に達しているため、修理不要です。",
  ],
  [
    /^已将「(.+)」锁入回收屋，预计 ([\d.]+) (小时|分钟) 恢复（中途勿开门）！$/,
    (_, name, amount, unit) => `「${card(name, "ja")}」をリサイクルルームに預けました。約 ${amount} ${unit === "小时" ? "時間" : "分"}で回復します（途中で開けないで）！`,
  ],
  [
    /^([\d.]+) 小时$/,
    "$1 時間",
  ],
  [
    /^(\d+) 分钟$/,
    "$1 分",
  ],

  // ---- Hot Spring, Sleep Clock, Active Widgets & Treasury ----
  [
    /^温泉异画值积蓄中（(\d+)\/(\d+)），蓄满即可开启！$/,
    "温泉ゲージ蓄積中（$1/$2）· 満タンで開湯できます！",
  ],
  [
    /^温泉异画 \+(\d+)%$/,
    "温泉フルアート +$1%",
  ],
  [
    /^美肌温泉热气升腾：(\d+) 分钟内全幅异画概率 \+(\d+)%$/,
    "美肌温泉の湯気が立ち昇る：$1 分間フルアート出現率 +$2%",
  ],
  [
    /^美肌温泉开启！接下来 (\d+) 分钟全幅异画概率 \+(\d+)%！$/,
    "美肌温泉オープン！これから $1 分間、フルアート出現率 +$2%！",
  ],
  [
    /^异画 \+(\d+)% \((\d+)分\)$/,
    "フルアート +$1% ($2分)",
  ],
  [
    /^早安！昨夜 00:00–07:00 安眠未熬夜，心度计献上 \+(\d+) 金币！$/,
    "おはよう！昨夜 00:00–07:00 の安眠を確認。心度計から +$1 コイン進呈！",
  ],
  [
    /^安眠金 \+(\d+)$/,
    "安眠コイン +$1",
  ],
  [
    /^掌上飞龙喷吐龙息，立刻刷新 (.+) 冷却！$/,
    (_, list) => `手乗りドラゴンがブレスを放ち、${cardList(list, "ja")} のクールダウンを即リセット！`,
  ],
  [
    /^刷新 (\d+) 张卡$/,
    "$1 枚リフレッシュ",
  ],
  [
    /^变色龙猫已拟态「(.+)」主词条！$/,
    (_, name) => `カメレオンキャットが「${card(name, "ja")}」のメイン効果を模倣しました！`,
  ],
  [
    /^已将「(.+)」放回抽卡池$/,
    (_, name) => `「${card(name, "ja")}」を排出プールへ戻しました`,
  ],
  [
    /^剪掉了「(.+)」的一张重复卡，经验 \+(\d+)。$/,
    (_, name, gain) => `「${card(name, "ja")}」の重複カードを1枚切断し、経験値 +${gain}。`,
  ],
  [
    /^当前等级断缘之剪最多剔除 (\d+) 张卡。$/,
    "現在のレベルでは縁切り鋏で除外できるのは最大 $1 枚までです。",
  ],
  [
    /^咔嚓！「(.+)」已移出抽卡池（(\d+)\/(\d+)）$/,
    (_, name, cur, cap) => `チョキン！「${card(name, "ja")}」を排出プールから除外しました（${cur}/${cap}）`,
  ],
  [
    /^倾倒 1440L 清泉，全场 (\d+) 张短周期秘宝冷却缩短一半！$/,
    "1440L の清水を注ぎ、短周期アイテム $1 枚のクールダウンが半減！",
  ],
  [
    /^鳞粉不足（(\d+)\/(\d+)），购包即可积蓄。$/,
    "鱗粉が不足しています（$1/$2）。パック購入で貯まります。",
  ],
  [
    /^集章不足（(\d+)\/(\d+)），买包会自动盖章。$/,
    "スタンプが不足しています（$1/$2）。パック購入で自動押印されます。",
  ],
  [
    /^(\d+) 分钟内全店 9 折且旅途事件收益 \+35%$/,
    "$1 分間、全店 10%OFF＆旅路イベント報酬 +35%",
  ],
  [
    /^启动外语计时器（(\d+) 分钟）：商店 9 折 \+ 事件收益 \+35%！$/,
    "外語タイマー起動（$1 分間）：ショップ 10%OFF ＋ イベント報酬 +35%！",
  ],
  [
    /^学时 (\d+)分$/,
    "授業 $1分",
  ],
  [
    /^集齐 3 张兑换券即可直接兑换「017 大天使的气息」（当前 (\d+)\/3）。$/,
    "引き換え券を 3 枚集めると「017 大天使の息吹」と交換できます（現在 $1/3）。",
  ],
  [
    /^向复仇商店支付 (\d+) 金币加码，怨气增至 (\d+)\/(\d+)！$/,
    "仕返し商店に $1 コイン投じ、恨みが $2/$3 に上昇！",
  ],
  [
    /^怨气 (\d+)\/(\d+)$/,
    "恨み $1/$2",
  ],
  [
    /^收下流浪红宝石旅途巨款 \+(\d+) 金币(（双倍触发！）)?！$/,
    (_, n, dbl) => `さまようルビーの旅の収穫、+${n} コインを受け取りました${dbl ? "（2倍発動！）" : ""}！`,
  ],
  [
    /^千里眼之蛇吞下重复卡，吐出 (\d+) 张「1015 念视」咒语！$/,
    "千里眼の蛇が重複カードを飲み込み、「1015 念視（サイトビジョン）」を $1 枚吐き出した！",
  ],
  [
    /^念视 ×(\d+)$/,
    "念視 ×$1",
  ],
  [
    /^银盆白银不足（(\d+)\/(\d+)）。$/,
    "銀皿の銀が足りません（$1/$2）。",
  ],
  [
    /^银犬炼银换得万能成长瓶，「(.+)」经验 \+(\d+)！$/,
    (_, name, pts) => `シルバードッグが精錬した銀で成長瓶を獲得！「${card(name, "ja")}」の経験値 +${pts}！`,
  ],
  [
    /^成长 \+(\d+)$/,
    "成長 +$1",
  ],
  [
    /^整形大成功！「(.+)」觉醒 ([A-Za-z]+) 阶副词条！$/,
    (_, name, rank) => `施術大成功！「${card(name, "ja")}」に ${rank} ランクのサブ効果が覚醒！`,
  ],
  [
    /^([A-Za-z]+) 阶新词条$/,
    "$1 新サブ効果",
  ],
  [
    /^任性魔神补来一张重复卡「(.+)」！$/,
    (_, name) => `きまぐれ魔人が重複カード「${card(name, "ja")}」を1枚授けた！`,
  ],
  [
    /^任性魔神补来一张你可能需要的卡「(.+)」！$/,
    (_, name) => `きまぐれ魔人が必要かもしれないカード「${card(name, "ja")}」を1枚授けた！`,
  ],
  [
    /^任性魔神变出一张未收录全幅异画「(.+)」！$/,
    (_, name) => `きまぐれ魔人が未収録フルアート「${card(name, "ja")}」を創り出した！`,
  ],
  [
    /^(.+) · 全幅异画$/,
    (_, name) => `${card(name, "ja")} · フルアート`,
  ],
  [
    /^任性魔神变出一张未收录指定卡「(.+)」！$/,
    (_, name) => `きまぐれ魔人が未収録の指定カード「${card(name, "ja")}」を創り出した！`,
  ],
  [
    /^任性魔神变出一张未收录非指定卡「(.+)」！$/,
    (_, name) => `きまぐれ魔人が未収録カード「${card(name, "ja")}」を創り出した！`,
  ],
  [
    /^任性魔神满足了财富心愿，赐下 \+(\d+) 金币！$/,
    "きまぐれ魔人が富の願いを叶え、+$1 コインを授けた！",
  ],
  [
    /^失物速递签收咒语包裹：拾回「(.+)」！$/,
    (_, name) => `失し物宅配便の呪文小包を受取：「${card(name, "ja")}」を発見！`,
  ],
  [
    /^失物速递签收失物钱袋，拆出 \+(\d+) 金币！$/,
    "失し物宅配便の財布を受取：+$1 コインが入っていた！",
  ],
  [
    /^失物速递签收成功：找回遗失的未收录卡「(.+)」！$/,
    (_, name) => `失し物宅配便を受取：未収録カード「${card(name, "ja")}」が届いた！`,
  ],
  [
    /^体检「发现异常」前往诊所调理，反获赠「(.+)」！$/,
    (_, name) => `検診で「異常あり」と診断され診療所へ——お見舞いに「${card(name, "ja")}」を獲得！`,
  ],
  [
    /^体检结果「无异常」！返还健康红利 \+(\d+) 金币并推进旅途！$/,
    "検診結果「異常なし」！健康ボーナス +$1 コインを獲得し旅路も進行！",
  ],
  [
    /^健康红利 \+(\d+)$/,
    "健康ボーナス +$1",
  ],
  [
    /^虚拟餐厅享完大餐，营养剂令「(.+)」\+(\d+) 张成长进度！$/,
    (_, name, n) => `バーチャルレストランで満腹！栄養剤で「${card(name, "ja")}」の成長進度 +${n}！`,
  ],
  [
    /^啪啪啪戳破 (\d+) 颗红白念泡！赢得 \+(\d+) 金币与轻快旅途！$/,
    "赤白 $1 個の念の泡をパチンと割った！+$2 コイン獲得＆旅路も進行！",
  ],
  [
    /^3D 相机快门定格「(.+)」，当场复现 \+(\d+) 金币收益！$/,
    (_, name, coins) => `3Dカメラのシャッターが「${card(name, "ja")}」を捉え、即座に +${coins} コインを再現！`,
  ],
  [
    /^复现 \+(\d+)$/,
    "再現 +$1",
  ],
  [
    /^代领包券 ×(\d+)$/,
    "代理受取パック券 ×$1",
  ],
  [
    /^佣人熊猫管家代领完成（(?:(\d+) 项产出)?(?:，)?(?:温养 (\d+) 枚奇蛋)?），共计入账 \+(\d+) 金币(（双倍触发！）)?！$/,
    (_, cnt, eggs, coins, dbl) => {
      const parts = [];
      if (cnt != null) parts.push(`${cnt} 件回収`);
      if (eggs != null) parts.push(`奇卵 ${eggs} 個温め`);
      return `メイドパンダが一括対応完了（${parts.join("・")}）、合計 +${coins} コインを獲得${dbl ? "（2倍発動！）" : ""}！`;
    },
  ],
  [
    /^管家代领 \+(\d+)$/,
    "一括受取 +$1",
  ],
  [
    /^满阶陈酿开坛飘香，拍出 \+(\d+) 金币(（双倍触发！）)?并推进 \+(\d+) 旅途！$/,
    (_, coins, dbl, prog) => `最高熟成の美酒を開封！+${coins} コイン${dbl ? "（2倍発動！）" : ""}で落札＆旅路 +${prog} 進行！`,
  ],
  [
    /^第 (\d+) 阶美酒开坛飘香，拍出 \+(\d+) 金币(（双倍触发！）)?！$/,
    (_, stage, coins, dbl) => `熟成 ${stage} 段階の美酒を開封！+${coins} コイン${dbl ? "（2倍発動！）" : ""}で落札！`,
  ],
  [
    /^捕捞鱼塘 (\d+) 尾肥鱼（留下 (\d+) 尾鱼苗）(（隐藏彩蛋 · 池中游出肥美加路加打！）)?，兑得 \+(\d+) 金币(（双倍触发！）)?并推进旅途！$/,
    (_, grown, seed, easter, coins, dbl) =>
      `不思議ヶ池から ${grown} 匹を収穫（稚魚 ${seed} 匹を残す）${easter ? "（隠し要素 · 脂の乗ったガルガイダーが出現！）" : ""}、+${coins} コイン${dbl ? "（2倍発動！）" : ""}を獲得し旅路も進行！`,
  ],
  [
    /^回忆照相馆暗房显影，复刻上次高光收入 \+(\d+) 金币(（双倍触发！）)?！$/,
    (_, coins, dbl) => `思い出写真館の暗室で現像し、前回の大口収益から +${coins} コインを再現${dbl ? "（2倍発動！）" : ""}！`,
  ],
  [
    /^已记高光 \+(\d+) · 可复刻 \+(\d+) 金币(（精力双倍）)?$/,
    (_, peak, coins, vigor) => `記録 +${peak} · +${coins} コイン再現可${vigor ? "（精力2倍）" : ""}`,
  ],
  [
    /^冷却中 · 已记高光 \+(\d+)$/,
    "クールダウン中 · 記録 +$1",
  ],
  [
    /^可以剪掉一张重复卡牌并获得该卡经验$/,
    "重複カードを1枚切断して経験値を獲得できます",
  ],
  [
    /^剪刀蓄力中 · 还需 (.+)$/,
    (_, eta) => `縁切り鋏チャージ中 · 残り ${eta.replace(/小时/g, "時間").replace(/分钟/g, "分")}`,
  ],
  [
    /^魔神已就绪 · 左右摩擦后可以许愿$/,
    "魔人準備完了 · ランプを左右にこすって願えます",
  ],
  [
    /^魔神冷却中 · 还需 (.+)$/,
    (_, eta) => `魔人はクールダウン中 · 残り ${eta.replace(/小时/g, "時間").replace(/分钟/g, "分")}`,
  ],
  [
    /^魔神已就绪 · 财富心愿可领 \+(\d+) 金币(（精力双倍）)?$/,
    (_, coins, vigor) => `魔神準備完了 · 財富の願い +${coins} コイン${vigor ? "（精力2倍）" : ""}`,
  ],
  [
    /^(存满了|独自出战|攒了 \d+ 份|陈酿满阶|陈酿 \d+ 阶|塘里有 \d+ 尾鱼) · 可领 \+(\d+) 金币(（精力双倍）)?$/,
    (_, head, coins, vigor) => {
      const headJa = head
        .replace(/^存满了$/, "満タン")
        .replace(/^独自出战$/, "単独出撃")
        .replace(/^攒了 (\d+) 份$/, "$1 回分蓄積")
        .replace(/^陈酿满阶$/, "最高熟成")
        .replace(/^陈酿 (\d+) 阶$/, "熟成 $1 段階")
        .replace(/^塘里有 (\d+) 尾鱼$/, "$1 匹生育中");
      return `${headJa} · +${coins} コイン受取可${vigor ? "（精力2倍）" : ""}`;
    },
  ],
  [
    /^昨夜睡得好，可领 \+(\d+) 金币(（精力双倍）)?$/,
    (_, coins, vigor) => `昨夜は安眠 · +${coins} コイン受取可${vigor ? "（精力2倍）" : ""}`,
  ],
  [
    /^本轮返奖，余款已保留，实际入账 (\d+) 金币(.*)$/,
    (_, coins, extra) => {
      const extraJa = extra
        ? extra
            .replace(/，另获(.+?)券 ×(\d+)/g, (_, p, n) => `・${dictOrCard(p, "ja")}券 ×${n}`)
            .replace(/，已温养奇蛋 ×(\d+)/g, "・奇卵温め ×$1")
        : "";
      return `還元枠により残額繰越により、実受取 +${coins} コイン${extraJa}`;
    },
  ],
  [
    /^复刻 \+(\d+)$/,
    "再現 +$1",
  ],
  [
    /^税务长的护手发放退税 \+(\d+) 金币(（效果倍率翻倍）)?！$/,
    (_, n, dbl) => `税務長の籠手から還付金 +${n} コインを受け取りました${dbl ? "（効果倍率2倍）" : ""}！`,
  ],
  [
    /^领取「(.+)」(\d+) 份产出，入账 \+(\d+) 金币(（双倍触发！）)?(（隐藏彩蛋 · 门外护卫妥帖守夜！）)?！( 满树金果额外掉落基础包券 ×1！)?$/,
    (_, title, accrued, coins, dbl, guard, treeBonus) =>
      `「${dictOrCard(title, "ja")}」の産出 ${accrued} 回分を受け取り、+${coins} コイン獲得${dbl ? "（2倍発動！）" : ""}${guard ? "（隠し要素 · 門前の護衛がしっかり警備！）" : ""}！${treeBonus ? " 満樹の黄金果実からベーシックパック券 ×1 を追加獲得！" : ""}`,
  ],
  [
    /^国王白大甲虫费洛蒙吸引群落，献上 \+(\d+) 林间金币！$/,
    "キングホワイトオオクワガタのフェロモンが群れを呼び、+$1 コインを献上！",
  ],
  [
    /^变色龙猫拟态国王白大甲虫，额外献上 \+(\d+) 林间金币！$/,
    "カメレオンキャットがキングホワイトオオクワガタを模倣し、追加で +$1 コインを献上！",
  ],
  [
    /^([+-]\d+) 金币$/,
    "$1 コイン",
  ],

  // ---- Presentation CTA & Countdowns (widget-presentation.ts) ----
  [
    /^(\d+) 天 (\d+) 时$/,
    "$1日 $2時間",
  ],
  [
    /^(\d+) 时 (\d+) 分$/,
    "$1時間 $2分",
  ],
  [
    /^([^\s·：:，。！？()（）]+) (\d+) 份$/,
    (_, action, count) => `${dictOrCard(action, "ja")} ×${count}`,
  ],

  // ---- Storage & Activation Codes ----
  [
    /^出战页已达 (\d+) 张上限，请先取出其他卡牌。$/,
    "編成ページの上限（$1 枚）に達しています。先に他のカードを外してください。",
  ],
  [
    /^不支持的记忆码版本（v([^）]+)）。$/,
    "未対応のメモリーコード形式です（v$1）。",
  ],
  [
    /^不支持的存档格式版本（v([^）]+)）。$/,
    "未対応のセーブファイル形式です（v$1）。",
  ],
  [
    /^游客-([A-Za-z0-9_-]+)$/,
    "ゲスト-$1",
  ],
  [
    /^服务器健康检查返回 (\d+)$/,
    "サーバーのヘルスチェックがステータス $1 を返しました",
  ],
  [
    /^专属补偿 · (\d+)\s+J$/,
    "特別補填 · $1 コイン",
  ],
];

const patternsEn = [
  // ---- Passive / Primary Effect & Buff Badges (widgets-engine.ts) ----
  [
    /^复刻最近一笔大额收益的一部分，每次最多 (\d+) 金币$/,
    "Reprints a share of your latest big Coin gain (up to $1 Coins each)",
  ],
  [
    /^感恩村民：每次岛屿奇遇赠送 (\d+) 金币$/,
    "Grateful Villagers: Gifts $1 Coins on every Island Event",
  ],
  [
    /^全幅异画 · 主效果 \+(\d+)% · 双副词条槽$/,
    "Full Art · Primary +$1% · 2 Sub-Affix Slots",
  ],
  [
    /^变色龙拟态 · (.+)$/,
    (_, name) => `Chameleon Mimic · ${card(name, "en")}`,
  ],
  [
    /^变色龙猫：固定扩容 \+1，并复制「(.+)」主词条$/,
    (_, name) => `Chameleon Cat: +1 Book! page and copies "${card(name, "en")}" primary effect`,
  ],
  [
    /^密林 · 生物 ×([\d.]+)$/,
    "Forest · Creatures ×$1",
  ],
  [
    /^天秤 · 正面↑ \/ 奖励 \+(\d+)%$/,
    "Golden Scales · Fortune↑ / Rewards +$1%",
  ],
  [
    /^黄金天秤：提高正面福缘概率、事件奖励 \+(\d+)% 并高亮最优项$/,
    "Golden Scales: Boosts positive odds, +$1% event rewards, and highlights the best choice",
  ],
  [
    /^奇运留底 (\d+) 点$/,
    "Luck Floor $1",
  ],
  [
    /^大吉兑现后，奇运积蓄从 (\d+) 点重新开始$/,
    "After Great Luck triggers, Luck Reserve restarts from $1",
  ],
  [
    /^妖精王 · 成长 \+(\d+)%$/,
    "Fairy King · Growth +$1%",
  ],
  [
    /^妖精王 · 左右每次经验 \+(\d+) 点$/,
    "Fairy King · Adjacent-card EXP +$1",
  ],
  [
    /^通行券 · 全店 (\d+) 折$/,
    (_, num) => `V.I.P. Pass · ${discountOffPct(num)}% Off Shop`,
  ],
  [
    /^万用通行回数券：全店常驻降价 (\d+)%$/,
    "Book of V.I.P. Passes: Permanent $1% discount on all shop packs",
  ],
  [
    /^香气少女 · 右2张 \+(\d+)%$/,
    "Aroma Girl · Next 2 +$1%",
  ],
  [
    /^人鱼歌声 · 产金 \+(\d+)%$/,
    "Mermaid Song · Coins +$1%",
  ],
  [
    /^掌上人鱼 Lv\.(\d+)：全书秘宝金币收益 \+(\d+)%$/,
    "Miniature Mermaid Lv.$1: Book! Coin income +$2%",
  ],
  [
    /^恐龙进化 · 新卡 ×([\d.]+)$/,
    "Dino Evolution · New Cards ×$1",
  ],
  [
    /^掌上恐龙 Lv\.(\d+)：拆包未收录新卡权重 ×([\d.]+)$/,
    "Miniature Dino Lv.$1: Uncollected card pull weight ×$2",
  ],
  [
    /^凤蝶 · 副词条 \+(\d+)%$/,
    "Butterfly · Sub-Affix +$1%",
  ],
  [
    /^千年凤蝶：抽卡觉醒 A\/S\/SS 副词条率 \+(\d+)%$/,
    "Millennium Butterfly: A/S/SS Sub-Affix awaken rate +$1%",
  ],
  [
    /^绿宝石 · 异画 ×([\d.]+)$/,
    "Emerald · Full Art ×$1",
  ],
  [
    /^召唤美的绿宝石：全幅异画率 ×([\d.]+)，付费包出异画赠 1 张稀有券$/,
    "Beauty Magnet Emerald: Full Art rate ×$1; paid Full Art pulls award 1 Rare Pack voucher",
  ],
  [
    /^蓝色行星 · 宝石 ×([\d.]+)$/,
    "Blue Planet · Gems ×$1",
  ],
  [
    /^产速 \+(\d+)%$/,
    "Speed +$1%",
  ],
  [
    /^睡眠少女 · 产速 \+(\d+)%$/,
    "Sleeping Girl · Speed +$1%",
  ],
  [
    /^定时与长蓄力加速 \+(\d+)%，离线储格翻倍$/,
    "Timed & sanctuary charge speed +$1%; doubles offline storage slots",
  ],
  [
    /^增强右侧【宝石】效果，图鉴产金 \+(\d+)%（合计上限 \+(\d+)%）$/,
    "Boosts [Gem] cards to its right; Binder Coin income +$1% (cap +$2%)",
  ],
  [
    /^(.+)专属特权生效$/,
    (_, name) => `${card(name, "en")} exclusive effect active`,
  ],

  // ---- Widget Progress & Status Lines (widgets-engine.ts) ----
  [
    /^(\d+)\/(\d+)(颗|块|粒|瓶|支箭|张|次|份) · (\d+)\/(\d+) 次$/,
    (_, c, m, unit, p, pm) => `${c}/${m} ${UNIT_EN_SHORT[unit] || unit} · ${p}/${pm} used`,
  ],
  [
    /^(\d+)\/(\d+)(颗|块|粒|瓶|支箭|张)$/,
    (_, c, m, unit) => `${c}/${m} ${UNIT_EN_SHORT[unit] || unit}`,
  ],
  [
    /^还能用 (\d+)\s*(颗|块|粒|瓶|支箭|张|次|份)$/,
    (_, n, unit) => `${n} ${unitEnWord(unit, n)} remaining`,
  ],
  [
    /^(\d+)\/(\d+) 已满$/,
    "$1/$2 Max",
  ],
  [
    /^空瓶（0\/1），可放回收屋恢复（余 (\d+) 次额度）$/,
    (_, n) => `Empty bottle (0/1)—repair in Recycling Room (${n} ${Number(n) === 1 ? "use" : "uses"} left)`,
  ],
  [
    /^还能永久减页 (\d+) 次$/,
    (_, n) => `${n} permanent page ${Number(n) === 1 ? "reduction" : "reductions"} left`,
  ],
  [
    /^生效中（余 (\d+) 包）· 空瓶可放回收屋恢复$/,
    (_, n) => `Active (${n} ${Number(n) === 1 ? "pack" : "packs"} left) · Repair empty bottle in Recycling Room`,
  ],
  [
    /^生效中（余 (\d+) 包）· 可再喷洒 1 瓶$/,
    (_, n) => `Active (${n} ${Number(n) === 1 ? "pack" : "packs"} left) · Ready to spray 1 more bottle`,
  ],
  [
    /^满瓶就绪，下 (\d+) 包必多开 1 张$/,
    (_, n) => `Full bottle ready—next ${n} ${Number(n) === 1 ? "pack draws" : "packs draw"} +1 extra card`,
  ],
  [
    /^「(.+)」到货了$/,
    (_, name) => `"${card(name, "en")}" has arrived`,
  ],
  [
    /^奇运积蓄 · (.+)$/,
    (_, tier) => `Luck Reserve · ${dictOrCard(tier, "en")}`,
  ],
  [
    /^还能掷 (\d+) 次$/,
    (_, n) => `${n} ${Number(n) === 1 ? "roll" : "rolls"} ready`,
  ],
  [
    /^攒了 (\d+) 份，可领取$/,
    (_, n) => `${n} ${Number(n) === 1 ? "batch" : "batches"} ready to claim`,
  ],
  [
    /^(\d+)\/(\d+) 阶$/,
    "Tier $1/$2",
  ],
  [
    /^陈酿 (\d+) 阶，越久越值钱$/,
    "Aged Tier $1—value grows the longer it matures",
  ],
  [
    /^(\d+) 尾$/,
    "$1 fish",
  ],
  [
    /^塘里有 (\d+) 尾鱼，可捕捞 (\d+) 尾$/,
    "$1 fish in pond—$2 ready to harvest",
  ],
  [
    /^(\d+)\/(\d+) 分$/,
    "$1/$2 min",
  ],
  [
    /^流浪金到手，可领 (\d+) 金币$/,
    "Roaming payout ready: claim $1 Coins",
  ],
  [
    /^返奖额度可领 (\d+)\/(\d+) 金币，余款购包后补领$/,
    "Return allowance pays $1/$2 Coins now (rest saved for after paid packs)",
  ],
  [
    /^已攒 (\d+) 金币，付费买包补回返奖额度后可领$/,
    "$1 Coins banked—buy paid packs to refill return allowance",
  ],
  [
    /^已攒 (\d+) 退税，付费买包补回返奖额度后可领$/,
    "$1 rebate Coins banked—buy paid packs to refill return allowance",
  ],
  [
    /^可代领 (\d+) 项产出 · 温养 (\d+) 枚奇蛋$/,
    "Ready to collect $1 & warm $2 Eggs",
  ],
  [
    /^可代领 (\d+) 项产出$/,
    (_, n) => `Ready to collect ${n} ${Number(n) === 1 ? "output" : "outputs"}`,
  ],
  [
    /^可温养 (\d+) 枚奇蛋$/,
    (_, n) => `Ready to warm ${n} ${Number(n) === 1 ? "Egg" : "Eggs"}`,
  ],
  [
    /^温养奇蛋 ×(\d+)$/,
    "Warmed Eggs ×$1",
  ],
  [
    /^已蓄 (\d+) 层怨气$/,
    (_, n) => `${n} Grudge ${Number(n) === 1 ? "stack" : "stacks"} built`,
  ],
  [
    /^(\d+)\/(\d+) 张$/,
    "$1/$2 cards",
  ],
  [
    /^燃料×(\d+)$/,
    "Fuel ×$1",
  ],
  [
    /^(\d+)\/(\d+) 章$/,
    "$1/$2 stamps",
  ],
  [
    /^实付退税 ([0-9.]+)% · Lv\.(\d+) 上限 (\d+) 金币$/,
    "$1% rebate · Lv.$2 cap $3 Coins",
  ],
  [
    /^有退税可以领 (\d+) 金币$/,
    "Rebate ready: claim $1 Coins",
  ],
  [
    /^最多剪 (\d+) 张$/,
    "Banish up to $1",
  ],
  [
    /^正在模仿「(.+)」$/,
    (_, name) => `Mimicking "${card(name, "en")}"`,
  ],
  [
    /^剩余 (\d+)\/(\d+)$/,
    "$1/$2 Left",
  ],
  [
    /^卡片冷却中，剩余 (\d+) 秒。$/,
    (_, s) => `Card on cooldown (${s}s remaining).`,
  ],

  // ---- Egg, Sanctuary & Repair Results (widgets-engine.ts) ----
  [
    /^怀孕之石光芒绽放，诞下指定卡「(.+)」！$/,
    (_, name) => `Pregnancy Stones glowed brightly and delivered Specified card "${card(name, "en")}"!`,
  ],
  [
    /^诞下 (.+)$/,
    (_, name) => `Delivered ${card(name, "en")}`,
  ],
  [
    /^「(.+)」已觉醒：(.+)$/,
    (_, title, label) => `"${dictOrCard(title, "en")}" awakened: ${dictOrCard(label, "en")}`,
  ],
  [
    /^破壳觉醒！揭晓「(.+)」$/,
    (_, label) => `Hatched & Awakened! Revealed "${dictOrCard(label, "en")}"`,
  ],
  [
    /^掌心温养 \+(\d+) · 蛋壳裂开了，可以破壳！$/,
    "Warmed +$1 · The shell is cracking—ready to hatch!",
  ],
  [
    /^掌心温养 \+(\d+) · (.+)$/,
    (_, gain, omen) => `Warmed +${gain} · ${dictOrCard(omen, "en")}`,
  ],
  [
    /^旅途 \+(\d+)$/,
    "Journey +$1",
  ],
  [
    /^神隐之洞重铸成功：「(.+)」获得 ([A-Za-z]+) 阶副词条！$/,
    (_, name, rank) => `Spirited Away Hollow reforged "${card(name, "en")}" with a Tier-${rank} Sub-Affix!`,
  ],
  [
    /^([A-Za-z]+) 阶升华$/,
    "Tier-$1 Reforge",
  ],
  [
    /^黄金辞典传承完成：将「(.+)」的 ([A-Za-z]+) 阶副词条移至「(.+)」，来源卡保留。$/,
    (_, src, rank, tgt) => `Golden Dictionary transfer complete: moved a Tier-${rank} Sub-Affix from "${card(src, "en")}" to "${card(tgt, "en")}". The source card was kept.`,
  ],
  [
    /^黄金辞典传承完成：销毁「(.+)」，将 ([A-Za-z]+) 阶词条移至「(.+)」！$/,
    (_, src, rank, tgt) => `Golden Dictionary transfer complete: sacrificed "${card(src, "en")}" to move a Tier-${rank} Sub-Affix onto "${card(tgt, "en")}"!`,
  ],
  [
    /^「(.+)」已经拥有全幅异画。$/,
    (_, name) => `"${card(name, "en")}" already has Full Art unlocked.`,
  ],
  [
    /^奇迹降临！「(.+)」被大天使的气息点化为全幅异画！$/,
    (_, name) => `A miracle descends! Angel's Breath blessed "${card(name, "en")}" into Full Art!`,
  ],
  [
    /^强制预约券签收成功：获得指定卡牌「(.+)」！$/,
    (_, name) => `Pre-Order delivery signed: received "${card(name, "en")}"!`,
  ],
  [
    /^签收 (.+)$/,
    (_, name) => `Claimed ${card(name, "en")}`,
  ],
  [
    /^已盖章预约「(.+)」（([A-Za-z]+) 级），预计 (\d+) 分钟后必达！$/,
    (_, name, rank, min) => `Pre-Order stamped for "${card(name, "en")}" (Rank ${rank})—guaranteed arrival in ${min} min!`,
  ],
  [
    /^预约 (.+)$/,
    (_, name) => `Reserved ${card(name, "en")}`,
  ],
  [
    /^寄出「(.+)」收到回函，「(.+)」经验 \+(\d+)！$/,
    (_, mailed, recip, gain) => `Mailed "${card(mailed, "en")}" and received a reply—"${card(recip, "en")}" gained +${gain} EXP!`,
  ],
  [
    /^回函成长 \+(\d+)$/,
    "Reply EXP +$1",
  ],
  [
    /^忍不住提前推门偷看，回收屋修复作废！「(.+)」原样退回。$/,
    (_, name) => `You peeked before the repair finished—Recycling Room job ruined! "${card(name, "en")}" returned unchanged.`,
  ],
  [
    /^回收屋开门验收：「(.+)」已完好恢复至 (\d+)\/(\d+)！$/,
    (_, name, c, m) => `Recycling Room inspection complete: "${card(name, "en")}" restored to ${c}/${m}!`,
  ],
  [
    /^「魔女的瘦身药」本档 (\d+) 次永久减页额度已用完，无需再恢复。$/,
    "\"Witch's Diet Pills\" has reached its limit of $1 permanent page reductions on this save—no repair needed.",
  ],
  [
    /^已将「(.+)」锁入回收屋，预计 ([\d.]+) (小时|分钟) 恢复（中途勿开门）！$/,
    (_, name, amount, unit) => `Locked "${card(name, "en")}" in the Recycling Room—ready in ~${amount} ${unit === "小时" ? "h" : "min"} (do not peek early)!`,
  ],
  [
    /^([\d.]+) 小时$/,
    "$1 h",
  ],
  [
    /^(\d+) 分钟$/,
    "$1 min",
  ],

  // ---- Hot Spring, Sleep Clock, Active Widgets & Treasury ----
  [
    /^温泉异画值积蓄中（(\d+)\/(\d+)），蓄满即可开启！$/,
    "Hot Spring charging ($1/$2)—open once full!",
  ],
  [
    /^温泉异画 \+(\d+)%$/,
    "Hot Spring Art +$1%",
  ],
  [
    /^美肌温泉热气升腾：(\d+) 分钟内全幅异画概率 \+(\d+)%$/,
    "Skin Care Hot Springs steaming: Full Art rate +$2% for $1 min",
  ],
  [
    /^美肌温泉开启！接下来 (\d+) 分钟全幅异画概率 \+(\d+)%！$/,
    "Skin Care Hot Springs opened! Full Art rate +$2% for the next $1 minutes!",
  ],
  [
    /^异画 \+(\d+)% \((\d+)分\)$/,
    "Full Art +$1% ($2m)",
  ],
  [
    /^早安！昨夜 00:00–07:00 安眠未熬夜，心度计献上 \+(\d+) 金币！$/,
    "Good morning! Sound sleep logged (00:00–07:00)—Mood Clock awards +$1 Coins!",
  ],
  [
    /^安眠金 \+(\d+)$/,
    "Rest Coins +$1",
  ],
  [
    /^掌上飞龙喷吐龙息，立刻刷新 (.+) 冷却！$/,
    (_, list) => `Miniature Dragon breathed fire and instantly refreshed ${cardList(list, "en")}!`,
  ],
  [
    /^刷新 (\d+) 张卡$/,
    (_, n) => `Refreshed ${n} ${Number(n) === 1 ? "Card" : "Cards"}`,
  ],
  [
    /^变色龙猫已拟态「(.+)」主词条！$/,
    (_, name) => `Chameleon Cat is now mimicking "${card(name, "en")}"!`,
  ],
  [
    /^已将「(.+)」放回抽卡池$/,
    (_, name) => `Returned "${card(name, "en")}" to the pull pool`,
  ],
  [
    /^剪掉了「(.+)」的一张重复卡，经验 \+(\d+)。$/,
    (_, name, gain) => `Clipped one duplicate of "${card(name, "en")}" for +${gain} EXP.`,
  ],
  [
    /^当前等级断缘之剪最多剔除 (\d+) 张卡。$/,
    (_, cap) => `Connection Severing Scissors can banish at most ${cap} ${Number(cap) === 1 ? "card" : "cards"} at its current level.`,
  ],
  [
    /^咔嚓！「(.+)」已移出抽卡池（(\d+)\/(\d+)）$/,
    (_, name, cur, cap) => `Snip! Banished "${card(name, "en")}" from the pull pool (${cur}/${cap})`,
  ],
  [
    /^倾倒 1440L 清泉，全场 (\d+) 张短周期秘宝冷却缩短一半！$/,
    (_, n) => `Poured 1440L of spring water—halved cooldowns on ${n} short-cycle ${Number(n) === 1 ? "item" : "items"}!`,
  ],
  [
    /^鳞粉不足（(\d+)\/(\d+)），购包即可积蓄。$/,
    "Not enough butterfly dust ($1/$2)—buy packs to accumulate more.",
  ],
  [
    /^集章不足（(\d+)\/(\d+)），买包会自动盖章。$/,
    "Not enough stamps ($1/$2)—buying packs stamps your pass automatically.",
  ],
  [
    /^(\d+) 分钟内全店 9 折且旅途事件收益 \+35%$/,
    "10% off all shop packs and +35% Journey event rewards for $1 min",
  ],
  [
    /^启动外语计时器（(\d+) 分钟）：商店 9 折 \+ 事件收益 \+35%！$/,
    "Language timer started ($1 min): 10% off shop + 35% Journey event rewards!",
  ],
  [
    /^学时 (\d+)分$/,
    "Class $1m",
  ],
  [
    /^集齐 3 张兑换券即可直接兑换「017 大天使的气息」（当前 (\d+)\/3）。$/,
    "Collect 3 Vouchers to trade directly for \"017 Angel's Breath\" ($1/3 owned).",
  ],
  [
    /^向复仇商店支付 (\d+) 金币加码，怨气增至 (\d+)\/(\d+)！$/,
    "Paid $1 Coins to Revenge Shop—Grudge increased to $2/$3!",
  ],
  [
    /^怨气 (\d+)\/(\d+)$/,
    "Grudge $1/$2",
  ],
  [
    /^收下流浪红宝石旅途巨款 \+(\d+) 金币(（双倍触发！）)?！$/,
    (_, n, dbl) => `Collected +${n} Coins from Roaming Ruby${dbl ? " (Double Proc!)" : ""}!`,
  ],
  [
    /^千里眼之蛇吞下重复卡，吐出 (\d+) 张「1015 念视」咒语！$/,
    (_, n) => `Clairvoyant Snake swallowed your duplicate and spat out ${n} "1015 Clairvoyance" ${Number(n) === 1 ? "spell" : "spells"}!`,
  ],
  [
    /^念视 ×(\d+)$/,
    "Clairvoyance ×$1",
  ],
  [
    /^银盆白银不足（(\d+)\/(\d+)）。$/,
    "Not enough silver in the bowl ($1/$2).",
  ],
  [
    /^银犬炼银换得万能成长瓶，「(.+)」经验 \+(\d+)！$/,
    (_, name, pts) => `Silver Dog refined silver into a Growth Bottle—"${card(name, "en")}" gained +${pts} EXP!`,
  ],
  [
    /^成长 \+(\d+)$/,
    "EXP +$1",
  ],
  [
    /^整形大成功！「(.+)」觉醒 ([A-Za-z]+) 阶副词条！$/,
    (_, name, rank) => `Surgery success! "${card(name, "en")}" awakened a Tier-${rank} Sub-Affix!`,
  ],
  [
    /^([A-Za-z]+) 阶新词条$/,
    "New Tier-$1 Affix",
  ],
  [
    /^任性魔神补来一张重复卡「(.+)」！$/,
    (_, name) => `Fickle Genie granted one duplicate card "${card(name, "en")}"!`,
  ],
  [
    /^任性魔神补来一张你可能需要的卡「(.+)」！$/,
    (_, name) => `Fickle Genie granted one card you may need: "${card(name, "en")}"!`,
  ],
  [
    /^任性魔神变出一张未收录全幅异画「(.+)」！$/,
    (_, name) => `Fickle Genie conjured uncollected Full Art "${card(name, "en")}"!`,
  ],
  [
    /^(.+) · 全幅异画$/,
    (_, name) => `${card(name, "en")} · Full Art`,
  ],
  [
    /^任性魔神变出一张未收录指定卡「(.+)」！$/,
    (_, name) => `Fickle Genie conjured uncollected Specified card "${card(name, "en")}"!`,
  ],
  [
    /^任性魔神变出一张未收录非指定卡「(.+)」！$/,
    (_, name) => `Fickle Genie conjured uncollected card "${card(name, "en")}"!`,
  ],
  [
    /^任性魔神满足了财富心愿，赐下 \+(\d+) 金币！$/,
    "Fickle Genie granted your wish for riches: +$1 Coins!",
  ],
  [
    /^失物速递签收咒语包裹：拾回「(.+)」！$/,
    (_, name) => `Long Lost Delivery spell parcel signed: recovered "${card(name, "en")}"!`,
  ],
  [
    /^失物速递签收失物钱袋，拆出 \+(\d+) 金币！$/,
    "Long Lost Delivery purse signed: unpacked +$1 Coins!",
  ],
  [
    /^失物速递签收成功：找回遗失的未收录卡「(.+)」！$/,
    (_, name) => `Long Lost Delivery signed: recovered missing card "${card(name, "en")}"!`,
  ],
  [
    /^体检「发现异常」前往诊所调理，反获赠「(.+)」！$/,
    (_, name) => `Checkup flagged "Abnormal"—a quick clinic visit sent you home with "${card(name, "en")}"!`,
  ],
  [
    /^体检结果「无异常」！返还健康红利 \+(\d+) 金币并推进旅途！$/,
    "Checkup result: \"No Abnormalities\"! Refunded +$1 health bonus Coins & advanced Journey!",
  ],
  [
    /^健康红利 \+(\d+)$/,
    "Health Bonus +$1",
  ],
  [
    /^虚拟餐厅享完大餐，营养剂令「(.+)」\+(\d+) 张成长进度！$/,
    (_, name, n) => `Finished a Virtual Restaurant feast—nutrient pack gave "${card(name, "en")}" +${n} growth EXP!`,
  ],
  [
    /^啪啪啪戳破 (\d+) 颗红白念泡！赢得 \+(\d+) 金币与轻快旅途！$/,
    "Pop! Burst all $1 red & white aura bubbles for +$2 Coins and breezy Journey progress!",
  ],
  [
    /^3D 相机快门定格「(.+)」，当场复现 \+(\d+) 金币收益！$/,
    (_, name, coins) => `3-D Camera snapped "${card(name, "en")}" and reproduced +${coins} Coins on the spot!`,
  ],
  [
    /^复现 \+(\d+)$/,
    "Snapshot +$1",
  ],
  [
    /^代领包券 ×(\d+)$/,
    "Collected Voucher ×$1",
  ],
  [
    /^佣人熊猫管家代领完成（(?:(\d+) 项产出)?(?:，)?(?:温养 (\d+) 枚奇蛋)?），共计入账 \+(\d+) 金币(（双倍触发！）)?！$/,
    (_, cnt, eggs, coins, dbl) => {
      const parts = [];
      if (cnt != null) parts.push(`collected ${cnt} ${Number(cnt) === 1 ? "output" : "outputs"}`);
      if (eggs != null) parts.push(`warmed ${eggs} ${Number(eggs) === 1 ? "Egg" : "Eggs"}`);
      return `Panda Maid ${parts.join(" & ")} for +${coins} Coins${dbl ? " (Double Proc!)" : ""}!`;
    },
  ],
  [
    /^管家代领 \+(\d+)$/,
    "Maid Claim +$1",
  ],
  [
    /^满阶陈酿开坛飘香，拍出 \+(\d+) 金币并推进 \+(\d+) 旅途！$/,
    "Uncorked a peak vintage! Sold for +$1 Coins and +$2 Journey progress!",
  ],
  [
    /^第 (\d+) 阶美酒开坛飘香，拍出 \+(\d+) 金币！$/,
    "Uncorked a Tier-$1 vintage! Sold for +$2 Coins!",
  ],
  [
    /^捕捞鱼塘 (\d+) 尾肥鱼（留下 (\d+) 尾鱼苗）(（隐藏彩蛋 · 池中游出肥美加路加打！）)?，兑得 \+(\d+) 金币并推进旅途！$/,
    (_, grown, seed, easter, coins) =>
      `Harvested ${grown} plump fish from Mystery Pond (leaving ${seed} fry)${easter ? " (Hidden Easter Egg · A prized Galgaida surfaced!)" : ""} for +${coins} Coins & Journey progress!`,
  ],
  [
    /^回忆照相馆暗房显影，复刻上次高光收入 \+(\d+) 金币！$/,
    "Perfect Memory Studio developed your latest windfall—reprinted +$1 Coins!",
  ],
  [
    /^复刻 \+(\d+)$/,
    "Reprint +$1",
  ],
  [
    /^已记高光 \+(\d+) · 可复刻 \+(\d+) 金币(（精力双倍）)?$/,
    (_, peak, coins, vigor) => `Peak +${peak} · Reprint +${coins} Coins${vigor ? " (Vigor 2×)" : ""}`,
  ],
  [
    /^冷却中 · 已记高光 \+(\d+)$/,
    "Cooldown · Peak +$1",
  ],
  [
    /^可以剪掉一张重复卡牌并获得该卡经验$/,
    "Clip one duplicate card to grant that card EXP",
  ],
  [
    /^剪刀蓄力中 · 还需 (.+)$/,
    (_, eta) => `Scissors charging · ${eta.replace(/小时/g, "h").replace(/分钟/g, "min")} remaining`,
  ],
  [
    /^魔神已就绪 · 左右摩擦后可以许愿$/,
    "Genie ready · Rub the lamp left and right to make a wish",
  ],
  [
    /^魔神冷却中 · 还需 (.+)$/,
    (_, eta) => `Genie cooling down · ${eta.replace(/小时/g, "h").replace(/分钟/g, "min")} remaining`,
  ],
  [
    /^魔神已就绪 · 财富心愿可领 \+(\d+) 金币(（精力双倍）)?$/,
    (_, coins, vigor) => `Genie ready · Coin wish +${coins} Coins${vigor ? " (Vigor 2×)" : ""}`,
  ],
  [
    /^(存满了|独自出战|攒了 \d+ 份|陈酿满阶|陈酿 \d+ 阶|塘里有 \d+ 尾鱼) · 可领 \+(\d+) 金币(（精力双倍）)?$/,
    (_, head, coins, vigor) => {
      const headEn = head
        .replace(/^存满了$/, "Full")
        .replace(/^独自出战$/, "Solo")
        .replace(/^攒了 (\d+) 份$/, "$1 ready")
        .replace(/^陈酿满阶$/, "Max vintage")
        .replace(/^陈酿 (\d+) 阶$/, "Stage $1")
        .replace(/^塘里有 (\d+) 尾鱼$/, "$1 fish");
      return `${headEn} · +${coins} Coins${vigor ? " (Vigor 2×)" : ""}`;
    },
  ],
  [
    /^昨夜睡得好，可领 \+(\d+) 金币(（精力双倍）)?$/,
    (_, coins, vigor) => `Well rested · +${coins} Coins${vigor ? " (Vigor 2×)" : ""}`,
  ],
  [
    /^本轮返奖，余款已保留，实际入账 (\d+) 金币(.*)$/,
    (_, coins, extra) => {
      const extraEn = extra
        ? extra
            .replace(/，另获(.+?)券 ×(\d+)/g, (_, p, n) => ` + ${dictOrCard(p, "en")} Voucher ×${n}`)
            .replace(/，已温养奇蛋 ×(\d+)/g, ", warmed Eggs ×$1")
        : "";
      return `Return allowance applied (remainder saved): received +${coins} Coins${extraEn}`;
    },
  ],
  [
    /^税务长的护手发放退税 \+(\d+) 金币(（效果倍率翻倍）)?！$/,
    (_, n, dbl) => `Tax Collector's Gauntlet paid out +${n} Coins${dbl ? " (effect multiplier doubled)" : ""}!`,
  ],
  [
    /^领取「(.+)」(\d+) 份产出，入账 \+(\d+) 金币(（双倍触发！）)?(（隐藏彩蛋 · 门外护卫妥帖守夜！）)?！( 满树金果额外掉落基础包券 ×1！)?$/,
    (_, title, accrued, coins, dbl, guard, treeBonus) =>
      `Claimed ${accrued} ${Number(accrued) === 1 ? "batch" : "batches"} from "${dictOrCard(title, "en")}" for +${coins} Coins${dbl ? " (Double Proc!)" : ""}${guard ? " (Hidden Easter Egg · Guard kept watch outside!)" : ""}!${treeBonus ? " Full harvest dropped a bonus Basic Pack Voucher ×1!" : ""}`,
  ],
  [
    /^国王白大甲虫费洛蒙吸引群落，献上 \+(\d+) 林间金币！$/,
    "King White Stag Beetle's pheromones drew a swarm bearing +$1 forest Coins!",
  ],
  [
    /^变色龙猫拟态国王白大甲虫，额外献上 \+(\d+) 林间金币！$/,
    "Chameleon Cat mimicked King White Stag Beetle for an extra +$1 forest Coins!",
  ],
  [
    /^([+-]\d+) 金币$/,
    "$1 Coins",
  ],

  // ---- Presentation CTA & Countdowns (widget-presentation.ts) ----
  [
    /^(\d+) 天 (\d+) 时$/,
    "$1d $2h",
  ],
  [
    /^(\d+) 时 (\d+) 分$/,
    "$1h $2m",
  ],
  [
    /^([^\s·：:，。！？()（）]+) (\d+) 份$/,
    (_, action, count) => `${dictOrCard(action, "en")} ×${count}`,
  ],

  // ---- Storage & Activation Codes ----
  [
    /^出战页已达 (\d+) 张上限，请先取出其他卡牌。$/,
    "Active Pages limit reached ($1 cards)—remove another card first.",
  ],
  [
    /^不支持的记忆码版本（v([^）]+)）。$/,
    "Unsupported Memory Code version (v$1).",
  ],
  [
    /^不支持的存档格式版本（v([^）]+)）。$/,
    "Unsupported save archive format version (v$1).",
  ],
  [
    /^游客-([A-Za-z0-9_-]+)$/,
    "Guest-$1",
  ],
  [
    /^服务器健康检查返回 (\d+)$/,
    "Server health check returned HTTP $1",
  ],
  [
    /^专属补偿 · (\d+)\s+J$/,
    "Special Grant · $1 Coins",
  ],
];

registerPatterns(patternsJa, patternsEn);
