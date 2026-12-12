import React, { useMemo, useState } from "react";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  NPCS,
  RESERVED_CARD_IDS,
  SPELLS,
  battleAction,
  battleView,
  isBattleSpellDef,
  startBattle,
} from "../spell-engine";
import { createFirstSpellTutorialDuel } from "../domain/duel-engine.ts";
import { PASSIVE_PRIMARY_EFFECTS, evaluateActiveBuffs, getPrimaryAffixView } from "../domain/widgets-engine.ts";
import { ARMORY_TAG_IDS } from "../domain/card-tags.ts";
import { readCardLanguage, writeCardLanguage } from "../card-language";
import { CardLanguageContext } from "./CardLanguagePicker";
import BattleStage from "./BattleStage";
import FoePortrait, { FOE_PORTRAIT_KEYS, PORTRAIT_MOODS } from "./duel/FoePortrait";
import { playClick } from "../utils/sound";
import "../styles/duel-debug.css";

const CATALOG_BY_ID = new Map(catalog.map((c) => [String(c.id), c]));
const REGULAR_CARDS = catalog.filter(
  (c) => (c.type === "slot" || c.type === "item") && !RESERVED_CARD_IDS.has(String(c.id)),
);
const DUEL_VISIBLE_CARD_IDS = new Set([
  ...ARMORY_TAG_IDS,
  "019", "021", "055", "057", "073", "598", "711", "21449", "25008",
]);

const SANDBOX_NPCS = [
  { id: "arrogant_riverbank_collector", label: "河滩上的傲慢集卡客", sub: "教学对手 · 必带未收录 A 级奇兽", tutorial: true },
  { id: "pickpocket", label: "河滩扒手", sub: "1 阶 · 贪婪抢卡" },
  { id: "rookie", label: "落单的新手玩家", sub: "1 阶 · 胆小易逃" },
  { id: "forger", label: "夜市赝品师", sub: "1 阶 · 防壁与试探" },
  { id: "bounty_hunter", label: "磁力赏金猎人", sub: "2 阶 · 高频强夺与左迁" },
  { id: "bara", label: "巴拉", sub: "2 阶 · 凶弹毁战利品" },
  { id: "sub", label: "萨布", sub: "2 阶 · 透视盯梢" },
  { id: "gang_boss", label: "猎卡团首领", sub: "3 阶 · 口袋肥厚（含 S/SS 卡）" },
  { id: "tsezguerra", label: "绝兹绝拉", sub: "3 阶 · 精明防壁的职业猎人" },
  { id: "genthru", label: "根斯（炸弹魔）", sub: "3 阶 · 蓄力解放连抢" },
];

const HAND_PRESETS = [
  { id: "all", label: "全套满配（28 种战内咒语各 ×3）", sub: "测试看牌放大、偷窃、反射、同行/再来/漂流/磁力" },
  { id: "starter", label: "首包 3 卡（念视 + 强夺 + 同行）", sub: "完整复刻第一包咒语的黄金偷跑循环" },
  { id: "reflect", label: "暴怒反杀流（念视 + 反射×3 + 强夺 + 同行）", sub: "用敲钱挑衅或调试条拉满 3/3 破绽，体验反射瞬间反杀" },
  { id: "empty", label: "空手牌保底（0 咒语）", sub: "测试免咒语「破壁奇袭 / 敲钱挑衅」与「徒步逃跑」" },
];

const ARMORY_OPTIONS = [
  { id: "085", note: "开局 2 层念甲防盾" },
  { id: "088", note: "开局震晕对手 1 拍 + 首击破壁" },
  { id: "084", note: "防壁 / 城门升级为反射" },
  { id: "082", note: "被偷反抢最稀有卡并震晕（破绽反杀）" },
  { id: "087", note: "战利品全程坚牢 + 免疫左迁" },
  { id: "094", note: "偷牌锁定最稀有卡" },
  { id: "095", note: "开局暗幕 + 100% 逃跑" },
  { id: "091", note: "单回合连打 2 张咒语" },
  { id: "090", note: "开局直接翻开 2 张对手卡" },
  { id: "034", note: "任意偷牌可自选目标" },
  { id: "021", note: "开局看穿对手意图" },
  { id: "057", note: "保护钱袋不被顺走金币" },
  { id: "711", note: "假铠甲首挡偷窃 + 逃跑 +40%" },
  { id: "086", note: "挫折之弓（10 支放逐直胜箭）" },
  { id: "21449", note: "石头假卡钓鱼挡刀并震晕 1 拍" },
  { id: "070", note: "肌肉增强剂（无视防壁 + 首偷多抢 1 卡）" },
];

function buildCollectionForPreset(presetId, armoryIds) {
  const col = { "022|normal": 1 };
  for (const aid of armoryIds) {
    col[`${aid}|normal`] = 1;
  }
  if (presetId === "all") {
    for (const def of Object.values(SPELLS)) {
      if (isBattleSpellDef(def) || def.id === "1020") {
        col[`${def.id}|normal`] = 3;
      }
    }
  } else if (presetId === "starter") {
    col["1015|normal"] = 1;
    col["1021|normal"] = 1;
    col["1039|normal"] = 1;
  } else if (presetId === "reflect") {
    col["1015|normal"] = 1;
    col["1004|normal"] = 3;
    col["1019|normal"] = 2;
    col["1021|normal"] = 2;
    col["1039|normal"] = 2;
  }
  return col;
}

function buildSandboxCtx(bookState, collection, walletCoins) {
  const owned = new Set(Object.keys(collection).map((k) => k.split("|")[0]));
  const buffEval = evaluateActiveBuffs(bookState, {
    now: Date.now(),
    ownedCardIds: owned,
    walletCoins,
    basePages: 12,
  });
  const battleMods = {
    ...(buffEval.seeIntent ? { seeIntent: true } : {}),
    ...(buffEval.revealCards > 0 ? { revealCards: buffEval.revealCards } : {}),
    ...(buffEval.ignoreWall ? { ignoreWall: true } : {}),
    ...(buffEval.startStun ? { startStun: true } : {}),
    ...(buffEval.alwaysFlee ? { alwaysFlee: true } : {}),
    ...(buffEval.hideStart ? { hideStart: true } : {}),
    ...(buffEval.firstTurnRandomEnemy ? { firstTurnRandomEnemy: true } : {}),
    ...(buffEval.stealChooseCard ? { stealChooseCard: true } : {}),
    ...(buffEval.stealPriorityRare ? { stealPriorityRare: true } : {}),
    ...(buffEval.stealCount > 1 ? { stealCount: buffEval.stealCount } : {}),
    ...(buffEval.hasStoneDecoy ? { stoneDecoy: true } : {}),
    ...(buffEval.hasDarkJade ? { curseTransfer: true } : {}),
    ...(buffEval.hasPaladin ? { wallToReflect: true } : {}),
    ...(buffEval.doubleCastDuel ? { doubleCast: true } : {}),
    ...(buffEval.rememberOpponents ? { rememberNpc: true } : {}),
    ...(buffEval.muscleDuelBoost ? { muscleDuelBoost: true } : {}),
    ...(buffEval.firstStrikePierce ? { firstStrikePierce: true } : {}),
    ...(buffEval.firstStrikeIgnoreWall ? { firstStrikeIgnoreWall: true } : {}),
    ...(buffEval.walletProtect ? { walletProtect: true } : {}),
    ...(buffEval.fortressStart ? { fortressStart: true } : {}),
    ...(buffEval.fakeArmorDecoy ? { fakeArmorDecoy: true } : {}),
    ...(buffEval.counterOnSteal ? { counterOnSteal: true } : {}),
    ...(buffEval.counterStunOnSteal ? { counterStunOnSteal: true } : {}),
    ...(buffEval.immuneTeleport ? { immuneTeleport: true } : {}),
    ...(buffEval.startWolfWeaken > 0 ? { startWolfWeaken: buffEval.startWolfWeaken } : {}),
    ...(buffEval.duelCoinMult > 1 ? { duelCoinMult: buffEval.duelCoinMult } : {}),
    shields: buffEval.startShields || 0,
  };
  const activeArmory = (buffEval.pipeline?.slots || [])
    .filter((s) => s.active && DUEL_VISIBLE_CARD_IDS.has(String(s.cardId)))
    .map((s) => {
      const card = CATALOG_BY_ID.get(String(s.cardId));
      const pv = card ? getPrimaryAffixView(card, { exp: 0 }) : null;
      return {
        id: String(s.cardId),
        name: card?.name || String(s.cardId),
        rank: card?.rank || "B",
        level: s.effectiveLevel || 1,
        effectLine: pv?.effectLine || PASSIVE_PRIMARY_EFFECTS[String(s.cardId)] || "对决武装生效中",
      };
    });

  return {
    now: Date.now(),
    wallet: walletCoins,
    collection,
    owned,
    catalogById: CATALOG_BY_ID,
    regularCards: REGULAR_CARDS,
    battleMods,
    activeArmory,
    bookState,
  };
}

export default function DuelDebug() {
  const [language, setLanguage] = useState(readCardLanguage);
  const [npcId, setNpcId] = useState("gang_boss");
  const [handPreset, setHandPreset] = useState("all");
  const [selectedArmory, setSelectedArmory] = useState(() => ["085", "090", "084"]);
  const [mode, setMode] = useState("clash");
  const [sandbox, setSandbox] = useState(null); // { bookState, collection, coins, view, key }
  const [lastSummary, setLastSummary] = useState("");

  const selectLanguage = (v) => {
    writeCardLanguage(v);
    setLanguage(v);
  };

  function toggleArmory(id) {
    playClick();
    setSelectedArmory((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function launchBattle() {
    playClick();
    const deck = selectedArmory.filter((id) => id !== "070");
    const hasMuscle = selectedArmory.includes("070");
    const collection = buildCollectionForPreset(handPreset, selectedArmory);
    const coins = 300;
    const bookState = {
      deck,
      cardExp: {},
      spellsUsed: {},
      consumables: selectedArmory.includes("086")
        ? { "086": { remaining: 10, max: 10, lockedByRepair: false } }
        : {},
      activeOverlays: hasMuscle
        ? [
            {
              id: "sandbox-muscle",
              cardId: "070",
              kind: "muscle_duel_boost",
              label: "肌肉增强",
              detail: "本场无视防壁，首次偷牌多抢 +1 张",
              accent: "coral",
              chargesLeft: 1,
              expiresAt: null,
            },
          ]
        : [],
      adventure: { battle: null, event: null, relics: [], visited: [], met: [], lastNpc: null, goldDust: 0 },
      stats: { battlesWon: 0, spellsCast: 0 },
    };

    const ctx = buildSandboxCtx(bookState, collection, coins);
    if (npcId === "arrogant_riverbank_collector") {
      bookState.adventure.battle = createFirstSpellTutorialDuel({ ownedCardIds: new Set(["022"]) });
    } else {
      startBattle(bookState, { mode, npcId }, ctx);
    }
    const view = battleView(bookState.adventure.battle, ctx);
    setLastSummary("");
    setSandbox({ bookState, collection, coins, view, key: "sb-" + Date.now() });
  }

  function mutateLive(fn, label) {
    if (!sandbox?.bookState?.adventure?.battle) return;
    playClick();
    fn(sandbox.bookState, sandbox.bookState.adventure.battle);
    const ctx = buildSandboxCtx(sandbox.bookState, sandbox.collection, sandbox.coins);
    const nextView = battleView(sandbox.bookState.adventure.battle, ctx);
    setSandbox((cur) => (cur ? { ...cur, view: nextView } : null));
    setLastSummary(`已执行调试动作：${label}`);
  }

  async function handleBattleAction(payload) {
    if (!sandbox) return null;
    const ctx = buildSandboxCtx(sandbox.bookState, sandbox.collection, sandbox.coins);
    const res = battleAction(sandbox.bookState, payload, ctx);
    const nextCoins = Math.max(0, sandbox.coins + (Number(res.delta?.coins) || 0));
    setSandbox((cur) =>
      cur
        ? {
            ...cur,
            coins: nextCoins,
            view: res.battle || cur.view,
          }
        : null,
    );
    if (res.ended && res.outcome) {
      const gainedCards = (res.outcome.cards || [])
        .map((c) => CATALOG_BY_ID.get(String(c.id))?.name || c.id)
        .join("、");
      setLastSummary(
        `上局结果：${res.outcome.result} · 获得 ${res.outcome.coins || 0} 金币${gainedCards ? ` · 战利品卡：${gainedCards}` : ""}`,
      );
    }
    return res;
  }

  const activeNpcMeta = useMemo(
    () => SANDBOX_NPCS.find((n) => n.id === npcId) || SANDBOX_NPCS[0],
    [npcId],
  );

  return (
    <CardLanguageContext.Provider value={{ language, selectLanguage }}>
      <main className="dd-page">
        <header className="dd-header">
          <div className="dd-header-left">
            <a href="#shop" className="dd-back">← 返回魔法商店</a>
            <span className="gi-eyebrow">DUEL SANDBOX</span>
            <h1 className="gi-title">猎人对决测试沙盒</h1>
            <p className="dd-sub">纯内存运行，绝不改动你的正式本地存档。可自由组合 10 位对手、全套咒语与 Book! 武装卡。</p>
          </div>
          <div className="dd-header-cta">
            <button type="button" className="gi-btn gi-btn--lg" onClick={launchBattle}>
              立即开战测试
            </button>
          </div>
        </header>

        {lastSummary && <p className="dd-banner gi-paper">{lastSummary}</p>}

        <div className="dd-grid">
          <section className="dd-card gi-panel">
            <h2 className="dd-section-title">1. 选择对手与口袋强度</h2>
            <div className="dd-mode-row" role="radiogroup" aria-label="口袋强度">
              <button
                type="button"
                className={"dd-pill" + (mode === "magnet" ? " is-on" : "")}
                onClick={() => { playClick(); setMode("magnet"); }}
              >
                普通遭遇（标准口袋）
              </button>
              <button
                type="button"
                className={"dd-pill" + (mode === "clash" ? " is-on" : "")}
                onClick={() => { playClick(); setMode("clash"); }}
              >
                冲突高配（钱袋 ×1.5 · 最多 4 张卡）
              </button>
            </div>
            <div className="dd-npc-grid">
              {SANDBOX_NPCS.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={"dd-choice" + (npcId === n.id ? " is-on" : "")}
                  onClick={() => { playClick(); setNpcId(n.id); }}
                >
                  <b>{n.label}</b>
                  <small>{n.sub}</small>
                </button>
              ))}
            </div>
          </section>

          <section className="dd-card gi-panel">
            <h2 className="dd-section-title">2. 选择对决手牌预设</h2>
            <div className="dd-preset-list">
              {HAND_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={"dd-choice" + (handPreset === p.id ? " is-on" : "")}
                  onClick={() => { playClick(); setHandPreset(p.id); }}
                >
                  <b>{p.label}</b>
                  <small>{p.sub}</small>
                </button>
              ))}
            </div>

            <div className="dd-quick-tips">
              <strong>推荐测法：</strong>
              <ul>
                <li>点选偷牌咒语时，警戒条会实时预演「警戒 +1 / 无声 +0 / 消怒 -2 / →破绽!」，并自动预锁最稀有的明牌。</li>
                <li>偷到卡后「同行 / 再来 / 漂流」会亮起「带赃跑」；把卡页偷剩 1 张时偷牌卡会亮起「洗劫完胜」。</li>
                <li>把警戒撩到 3/3 破绽（或点沙盒调试一键拉满），对手杀招自动曝光、反射卡发光「反杀！」，直接一击翻盘！</li>
              </ul>
            </div>
          </section>

          <section className="dd-card gi-panel dd-card--wide">
            <div className="dd-armory-head">
              <h2 className="dd-section-title">3. 勾选 Book! 出战武装卡（已选 {selectedArmory.length} 张）</h2>
              <div className="dd-armory-btns">
                <button type="button" className="dd-mini-btn" onClick={() => { playClick(); setSelectedArmory(["085", "088", "090", "084", "094"]); }}>
                  推荐一套神装
                </button>
                <button type="button" className="dd-mini-btn" onClick={() => { playClick(); setSelectedArmory([]); }}>
                  全部清空
                </button>
              </div>
            </div>
            <div className="dd-armory-grid">
              {ARMORY_OPTIONS.map((opt) => {
                const card = CATALOG_BY_ID.get(opt.id);
                const on = selectedArmory.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={"dd-armory-opt" + (on ? " is-on" : "")}
                    aria-pressed={on}
                    onClick={() => toggleArmory(opt.id)}
                  >
                    <span className="dd-armory-top">
                      <b>{card?.name || opt.id}</b>
                      <i>{card?.rank || ""}</i>
                    </span>
                    <small>{opt.note}</small>
                  </button>
                );
              })}
            </div>

            <div className="dd-launch-foot">
              <span>当前对手：{activeNpcMeta.label} · 模式：{mode === "clash" ? "冲突高配" : "普通遭遇"}</span>
              <button type="button" className="gi-btn gi-btn--lg" onClick={launchBattle}>
                立即开战测试
              </button>
            </div>
          </section>
        </div>

        <section className="dd-card gi-panel dd-portraits" aria-label="对手头像图鉴">
          <h2 className="dd-section-title">对手头像 · 表情图鉴</h2>
          <div className="dd-portrait-grid">
            {FOE_PORTRAIT_KEYS.map((key) => (
              <div key={key} className="dd-portrait-row">
                <b>{key.replace(/^npc-/, "")}</b>
                <div className="dd-portrait-moods">
                  {PORTRAIT_MOODS.map((m) => (
                    <figure key={m}>
                      <FoePortrait portraitKey={key} mood={m} size={88} />
                      <figcaption>{m}</figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {sandbox && (
          <>
            <BattleStage
              key={sandbox.key}
              battle={sandbox.view}
              byId={CATALOG_BY_ID}
              coins={sandbox.coins}
              bookState={sandbox.bookState}
              onAction={handleBattleAction}
              onClose={() => {
                playClick();
                setSandbox(null);
              }}
            />
            {sandbox.bookState.adventure?.battle && (
              <details className="dd-live-bar" aria-label="对决沙盒快捷调试条">
                <summary className="dd-live-tag">沙盒调试</summary>
                <button
                  type="button"
                  onClick={() =>
                    mutateLive((_bs, b) => {
                      for (const c of b.pouch.cards) c.revealed = true;
                      b.pouch.coinsRevealed = true;
                      b.flags.seeIntent = true;
                    }, "已翻开对手全部卡页与意图")
                  }
                >
                  一键明牌
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mutateLive((_bs, b) => {
                      b.npc.alert = 3;
                      b.npc.stunned = 0;
                      b.intent = { kind: "rob", charged: false };
                    }, "警戒拉满 3/3 破绽（杀招自动曝光，适合测反射反杀）")
                  }
                >
                  警戒 3/3 破绽
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mutateLive((_bs, b) => {
                      b.npc.charged = true;
                      b.npc.stunned = 0;
                      b.intent = { kind: "rob", charged: true };
                    }, "对手进入蓄力爆发态（适合测反射反杀）")
                  }
                >
                  对手蓄力
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mutateLive((_bs, b) => {
                      if (b.pouch.cards.length > 1) b.pouch.cards = [b.pouch.cards[0]];
                      if (b.pouch.cards[0]) b.pouch.cards[0].revealed = true;
                      b.pouch.coinsRevealed = true;
                    }, "卡页压到仅剩 1 张明牌（适合测洗劫一空完胜）")
                  }
                >
                  偷剩 1 张
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mutateLive((_bs, b) => {
                      b.npc.wall = 1;
                    }, "对手竖起防壁（适合测免费「破壁奇袭」）")
                  }
                >
                  对手加防壁
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mutateLive((bs) => {
                      bs.spellsUsed = {};
                    }, "重置全部手牌次数")
                  }
                >
                  补满手牌
                </button>
                <button
                  type="button"
                  className="is-reset"
                  onClick={() => {
                    playClick();
                    setSandbox(null);
                  }}
                >
                  换配置
                </button>
              </details>
            )}
          </>
        )}
      </main>
    </CardLanguageContext.Provider>
  );
}
