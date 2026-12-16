import React, { useState } from "react";
import { Compass, Flame, HeartHandshake, ShieldCheck, Sparkles, Waves } from "lucide-react";
import { RiskDiceToy } from "./RiskDiceStage";
import {
  AccompanyGlyph,
  BubbleOrbGlyph,
  DragonCrestGlyph,
  GreedRingGlyph,
  IcosahedronGlyph,
  MermaidShellGlyph,
  PaladinCrestGlyph,
  PassbookGlyph,
  PitcherGlyph,
  PocketWatchGlyph,
} from "./IslandGlyphs";
import { api } from "../game";
import { CARD_EGG_LUCK_BONUSES } from "../game-rules";
import {
  playBubblePop,
  playClick,
  playGainMaterialize,
  playMermaidSong,
  playSpellCast,
  playWatchTick,
  playWaterPour,
} from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/luck-eggs.css";

function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function claimKey(cardId) {
  return `gi:v2:egg-claimed:${todayStamp()}:${cardId}`;
}

function isClaimedToday(cardId) {
  try {
    return localStorage.getItem(claimKey(cardId)) === "1";
  } catch {
    return false;
  }
}

function markClaimedToday(cardId) {
  try {
    localStorage.setItem(claimKey(cardId), "1");
  } catch {
    /* ignore */
  }
}

const DRAGON_LINES = [
  "「呜咿……」小飞龙眨着琥珀色的眼睛，轻蹭你的指尖。",
  "「嘎嗷！」它吐出一缕金火星，似乎记住了你的声音。",
  "「主……主……？」它歪着脑袋认真模仿你的发音。",
  "「主人！」它轻拍着膜翼，沿着卡框欢快地绕了一圈。",
  "「主人，下一包一定能开出全幅异画！」掌上飞龙终于学会完整开口说话了。",
];

const MOODS = [
  { hour: "12点", angle: 0, label: "澄静", desc: "指针归回十二点，心绪如玛莎多拉的夜湖般澄澈。" },
  { hour: "3点", angle: 90, label: "昂扬", desc: "脉搏加速，此刻指尖仿佛萦绕着炽热的念气。" },
  { hour: "6点", angle: 180, label: "沉息", desc: "缓缓吐息，把先前的不甘与阴霾全部留在上一包。" },
  { hour: "9点", angle: 270, label: "执念", desc: "「再拆最后一包就收手」——踏上贪婪之岛的猎人皆如此。" },
];

/* 奇运积蓄 tiers (docs/ui-design-guidelines.md §三). */
const LUCK_STAGES = [
  { at: 0, name: "微运初聚" },
  { at: 30, name: "气运渐盛" },
  { at: 60, name: "鸿运将至" },
  { at: 100, name: "大吉降临" },
];

function PassbookReadout({ luck = 0, visible = false }) {
  const { t } = useI18n();
  const value = Math.max(0, Math.min(100, Math.round(Number(luck) || 0)));
  const stageIdx = LUCK_STAGES.reduce((acc, s, i) => (value >= s.at ? i : acc), 0);
  const stage = LUCK_STAGES[stageIdx];
  const stageName = t(stage.name);
  if (!visible) {
    return (
      <div className="passbook-readout is-hidden">
        <span className="passbook-readout-icon" aria-hidden="true"><PassbookGlyph size={20} /></span>
        <p>{t("放进 Book! 后，存折会显示你的奇运积蓄。")}</p>
      </div>
    );
  }
  return (
    <div
      className={"passbook-readout" + (value >= 100 ? " is-full" : "")}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-label={t("奇运积蓄 {value} / 100 · {stage}", { value, stage: stageName })}
    >
      <div className="passbook-readout-head">
        <span className="passbook-readout-icon" aria-hidden="true"><PassbookGlyph size={20} /></span>
        <span className="passbook-readout-title">
          <small>{t("奇运积蓄")}</small>
          <b>{stageName}</b>
        </span>
        <span className="passbook-readout-num">
          <b>{value}</b>/100
        </span>
      </div>
      <div className="passbook-readout-track" aria-hidden="true">
        <i style={{ width: `${value}%` }} />
        {LUCK_STAGES.slice(1, 3).map((s) => (
          <em key={s.at} style={{ left: `${s.at}%` }} className={value >= s.at ? "is-past" : ""} />
        ))}
      </div>
      <p className="passbook-readout-note">
        {value >= 100 ? t("大吉降临 · 下次拆包必现 A 级以上或全幅异画") : t("没开出大奖的每一包都会存进奇运，存满 100 即大吉降临。")}
      </p>
    </div>
  );
}

function purifyCopiesLeft(owned, book, spells) {
  if (Array.isArray(spells)) {
    return Math.max(0, Math.floor(Number(spells.find((s) => String(s?.id) === "1034")?.count) || 0));
  }
  const copies = (owned?.get?.("1034-normal") || 0) + (owned?.get?.("1034-alt") || 0);
  const used = Math.max(0, Math.floor(Number(book?.spellsUsed?.["1034"]) || 0));
  return Math.max(0, copies - used);
}

/**
 * Pure check for whether a card currently has an actionable (unspoiled) hidden
 * easter egg ready for the player. Returns false whenever prerequisites are not
 * yet owned so nothing is ever spoiled prematurely.
 */
export function hasActionableHiddenEgg(cardId, { owned, ownedCardIds, book, spells } = {}) {
  const cid = String(cardId || "");
  const ownsThis = Boolean(
    ownedCardIds?.has?.(cid) ||
      (owned?.get?.(`${cid}-normal`) || 0) > 0 ||
      (owned?.get?.(`${cid}-alt`) || 0) > 0,
  );
  if (!ownsThis) return false;
  const discovered = new Set(Array.isArray(book?.discoveredEggs) ? book.discoveredEggs : []);
  if (cid === "163") {
    if (ownedCardIds?.has?.("263") || book?.villagerHealed) return false;
    return Boolean(
      ownedCardIds?.has?.("084") ||
        ownedCardIds?.has?.("017") ||
        purifyCopiesLeft(owned, book, spells) > 0,
    );
  }
  if (cid === "14170") {
    const copies = (owned?.get?.("14170-normal") || 0) + (owned?.get?.("14170-alt") || 0);
    return Boolean(ownedCardIds?.has?.("091") && copies > 0);
  }
  if (cid === "100") {
    if (ownedCardIds?.has?.("101") || book?.blankMapCompleted) return false;
    return Math.floor(Number(book?.blankMapProgress) || 0) >= 8;
  }
  if (cid === "1217") {
    return Boolean(ownedCardIds?.has?.("008") && !discovered.has("pond_companion"));
  }
  if (cid === "unnumbered-gold-dust-girl-guard") {
    return Boolean(ownedCardIds?.has?.("046") && !discovered.has("guard_duty"));
  }
  if (cid === "21449") {
    return Boolean(ownedCardIds?.has?.("1008") && !discovered.has("stone_decoy"));
  }
  return false;
}

export default function CardEasterEgg({
  card,
  owned,
  ownedCardIds,
  book = null,
  spells = null,
  luck = 0,
  dice = null,
  onLuckUpdated,
  onOpenDice = null,
  onTriggerEasterEgg = null,
  luckVisible = false,
}) {
  const { t, tx } = useI18n();
  const cardId = String(card?.id || "");
  const ownsThis = Boolean(
    owned?.get(`${cardId}-normal`) > 0 || owned?.get(`${cardId}-alt`) > 0,
  );

  const [claimed, setClaimed] = useState(() => isClaimedToday(cardId));
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  // Per-card tactile micro-state
  const [moodIdx, setMoodIdx] = useState(1);
  const [dragonStep, setDragonStep] = useState(0);
  const [waterLiters, setWaterLiters] = useState(0);
  const [poppedSet, setPoppedSet] = useState(() => new Set());

  async function grantEggLuck(customMsg) {
    const bonus = CARD_EGG_LUCK_BONUSES[cardId] || 0;
    if (!ownsThis || bonus <= 0 || claimed || busy) {
      setFeedback(customMsg);
      return;
    }
    setBusy(true);
    try {
      const res = await api("luck/event", {
        method: "POST",
        body: { event: "card_egg", cardId },
      });
      markClaimedToday(cardId);
      setClaimed(true);
      onLuckUpdated?.({ luck: res.luck, coins: res.coins });
      setFeedback(
        res.luckDelta > 0
          ? t("{msg}（今日奇运共鸣：+{delta}）", { msg: customMsg, delta: res.luckDelta })
          : t("{msg}（奇运已达满格，下一包必现大吉）", { msg: customMsg }),
      );
    } catch {
      setFeedback(customMsg);
    } finally {
      setBusy(false);
    }
  }

  // 1. 025 风险骰子: Embedded 3D black 20-sided die + jump to full Dorias casino theater (requires active in Book!)
  if (cardId === "025") {
    if (!ownsThis) return null;
    const diceActiveInBook = Boolean(dice?.activeInBook);
    return (
      <div className="card-egg-panel">
        <div className="card-egg-head">
          <h4>
            <IcosahedronGlyph size={16} />
            <span>{t("主动秘宝 · 亲手掷出风险骰子")}</span>
          </h4>
          {diceActiveInBook && onOpenDice ? (
            <button
              type="button"
              className="egg-expand-link"
              onClick={() => {
                playClick();
                onOpenDice();
              }}
            >
              {t("进入多利亚斯赌台 ↗")}
            </button>
          ) : (
            <small>{t("19 大吉 / 1 大凶")}</small>
          )}
        </div>
        {diceActiveInBook ? (
          <RiskDiceToy
            luck={luck}
            dice={dice}
            ownedCardIds={ownedCardIds}
            paladinActive={Boolean(book?.hasPaladin)}
            paladinInDeck={Boolean(Array.isArray(book?.deck) && book.deck.map(String).includes("084"))}
            luckVisible={luckVisible}
            onLuckUpdated={onLuckUpdated}
            compact
          />
        ) : (
          <p className="egg-feedback">{t("先将「025 风险骰子」放入 Book! 生效，即可在此或工作台进入多利亚斯赌台掷骰。")}</p>
        )}
      </div>
    );
  }

  // 013 幸运存折: the passbook *is* the luck readout — show the balance (only
  // while it sits in Book!, which is what makes 奇运 visible at all).
  if (cardId === "013") {
    if (!ownsThis) return null;
    return <PassbookReadout luck={luck} visible={luckVisible} />;
  }

  // 017 大天使的气息, 098 银犬, 079 彩虹钻石, 081 蓝色行星: Pure zero-click passive Auras!
  // Their active status & rules are displayed directly in CardDetail's .card-ability-plaque and LuckDock.
  if (
    cardId === "017" ||
    cardId === "098" ||
    cardId === "079" ||
    cardId === "081"
  ) {
    return null;
  }

  // 3. 020 心度计 (Pure fun tactile mood-dial toy — real +5% floor bonus is an automatic passive Aura!)
  if (cardId === "020") {
    const activeMood = MOODS[moodIdx] || MOODS[0];
    return (
      <div className="card-egg-panel">
        <div className="card-egg-head">
          <h4>
            <PocketWatchGlyph size={16} angle={activeMood.angle} />
            <span>{t("趣味遗物互动 · 拨动心度计表盘")}</span>
          </h4>
          <small>{t("当前：{hour} · {label}", { hour: t(activeMood.hour), label: t(activeMood.label) })}</small>
        </div>
        <div className="mood-dial-row">
          {MOODS.map((m, idx) => (
            <button
              key={m.hour}
              type="button"
              className={"mood-dial-btn" + (moodIdx === idx ? " is-active" : "")}
              onClick={() => {
                setMoodIdx(idx);
                const isCalm = idx === 0;
                playWatchTick(isCalm);
                setFeedback(`${t(m.hour)} · ${t(m.desc)}`);
              }}
            >
              <PocketWatchGlyph size={14} angle={m.angle} />
              <span>{t(m.hour)}</span>
              <em>{t(m.label)}</em>
            </button>
          ))}
        </div>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 4. 049 掌上人鱼
  if (cardId === "049") {
    return (
      <div className="card-egg-panel theme-water">
        <div className="card-egg-head">
          <h4>
            <MermaidShellGlyph size={16} />
            <span>{t("遗物互动 · 聆听掌上人鱼清唱")}</span>
          </h4>
          <small>{claimed ? t("今日已赠珠") : t("听歌 +8 奇运")}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playMermaidSong();
            grantEggLuck(t("小人鱼摆动尾鳍轻声吟唱，水面浮起一颗微微发亮的祝福水珠。"));
          }}
        >
          <MermaidShellGlyph size={15} />
          <span>{t("轻敲玻璃缸 · 听她吟唱一曲")}</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 5. 051 掌上飞龙
  if (cardId === "051") {
    return (
      <div className="card-egg-panel">
        <div className="card-egg-head">
          <h4>
            <DragonCrestGlyph size={16} />
            <span>{t("遗物互动 · 教掌上飞龙开口说话")}</span>
          </h4>
          <small>{t("驯养进度 {step} / 5", { step: Math.min(5, dragonStep) })}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            const next = Math.min(5, dragonStep + 1);
            setDragonStep(next);
            const line = t(DRAGON_LINES[next - 1]);
            if (next >= 5) {
              playGainMaterialize();
              grantEggLuck(line);
            } else {
              playClick();
              setFeedback(line);
            }
          }}
        >
          <DragonCrestGlyph size={15} />
          <span>{t("喂食并教它发声（{step} / 5）", { step: Math.min(5, dragonStep) })}</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 6. 585 泡泡马
  if (cardId === "585") {
    const orbs = [
      { id: 0, kind: "red", label: t("红泡") },
      { id: 1, kind: "white", label: t("白泡") },
      { id: 2, kind: "red", label: t("红泡") },
      { id: 3, kind: "white", label: t("白泡") },
    ];
    return (
      <div className="card-egg-panel theme-water">
        <div className="card-egg-head">
          <h4>
            <BubbleOrbGlyph size={16} />
            <span>{t("遗物互动 · 戳破红白念泡")}</span>
          </h4>
          <small>{claimed ? t("泡泡马心满意足") : t("全部破除 +8 奇运")}</small>
        </div>
        <div className="egg-bubbles-tray">
          {orbs.map((o) => {
            const popped = poppedSet.has(o.id);
            return (
              <button
                key={o.id}
                type="button"
                className={`egg-bubble is-${o.kind}` + (popped ? " is-popped" : "")}
                onClick={() => {
                  const next = new Set(poppedSet);
                  next.add(o.id);
                  playBubblePop(o.kind, next.size);
                  if (next.size >= orbs.length) {
                    grantEggLuck(t("红泡遇实、白泡遇念尽数碎裂，泡泡马轻快地踏步转起圈来。"));
                    setTimeout(() => setPoppedSet(new Set()), 600);
                  } else {
                    setPoppedSet(next);
                    setFeedback(
                      o.kind === "red"
                        ? t("红泡触及实体，发出清脆的一声爆响。")
                        : t("白泡感应念力，化作一缕银蓝微光。"),
                    );
                  }
                }}
              >
                {o.label}
              </button>
            );
          })}
        </div>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 9. 003 涌水之壶
  if (cardId === "003") {
    return (
      <div className="card-egg-panel theme-water">
        <div className="card-egg-head">
          <h4>
            <PitcherGlyph size={16} />
            <span>{t("遗物互动 · 倾倒永恒清泉")}</span>
          </h4>
          <small>{t("已接满 {liters} / 1,440 升", { liters: waterLiters })}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playWaterPour();
            const next = Math.min(1440, waterLiters + 144);
            setWaterLiters(next);
            grantEggLuck(
              next >= 1440
                ? t("今日的 1,440 升永恒清泉已尽数注满，泉水清冽澄明。")
                : t("清泉自壶口汩汩涌出，当前已汲取 {liters} 升。", { liters: next }),
            );
          }}
        >
          <PitcherGlyph size={15} />
          <span>{t("倾斜陶壶注水（+144 升）")}</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 12. 084 圣骑士的首饰 (Core curse deflection is a zero-click Passive Aura; optional canon secret if 002 is also owned!)
  if (cardId === "084") {
    const hasBeach = ownedCardIds?.has("002");
    if (!hasBeach) return null;
    return (
      <div className="card-egg-panel theme-angel">
        <div className="card-egg-head">
          <h4>
            <PaladinCrestGlyph size={16} />
            <span>{t("原作隐藏彩蛋 · 解除「一坪的海岸线」拟态")}</span>
          </h4>
          <small>{t("联动彩蛋")}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playGainMaterialize();
            grantEggLuck(
              t("隐藏彩蛋触发：首饰轻触「002 一坪的海岸线」，拟态层层剥落，显露出小杰真正带出岛的「1039 同行」。"),
            );
          }}
        >
          <PaladinCrestGlyph size={15} />
          <span>{t("触碰「002 一坪的海岸线」解除拟态")}</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 13. 1039 同行
  if (cardId === "1039") {
    return (
      <div className="card-egg-panel theme-angel">
        <div className="card-egg-head">
          <h4>
            <AccompanyGlyph size={16} />
            <span>{t("咒语彩蛋 · 同行（Accompany）ON")}</span>
          </h4>
          <small>{claimed ? t("启程祝福") : t("咏唱 +6 奇运")}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playSpellCast("warp");
            grantEggLuck(t("「同行 ON，目的地——Nigg。」脚下浮现二十米金色光环，星辰流转，准备启程。"));
          }}
        >
          <GreedRingGlyph size={15} />
          <span>{t("咏唱「同行 ON」")}</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  async function triggerHiddenEgg(payload, event) {
    if (!onTriggerEasterEgg || busy) return;
    setBusy(true);
    try {
      const res = await onTriggerEasterEgg(payload, event?.currentTarget ?? null);
      playGainMaterialize();
      setFeedback(res?.text ? tx(res.text) : t("隐藏奇遇已响应。"));
    } catch (e) {
      setFeedback(e?.message ? tx(e.message) : t("暂时无法触发这则奇遇。"));
    } finally {
      setBusy(false);
    }
  }

  // 14. Hidden E–H Easter Eggs (ZERO spoilers until trigger/companion cards are owned!)
  const discoveredEggs = new Set(Array.isArray(book?.discoveredEggs) ? book.discoveredEggs : []);

  if (cardId === "163") {
    if (!ownsThis) return null;
    const alreadyHealed = Boolean(ownedCardIds?.has("263") || book?.villagerHealed);
    const hasPaladin = Boolean(ownedCardIds?.has("084"));
    const hasAngel = Boolean(ownedCardIds?.has("017"));
    const purifyLeft = Array.isArray(spells)
      ? Math.max(0, Math.floor(Number(spells.find((s) => String(s?.id) === "1034")?.count) || 0))
      : Math.max(
          0,
          ((owned?.get("1034-normal") || 0) + (owned?.get("1034-alt") || 0)) -
            Math.max(0, Math.floor(Number(book?.spellsUsed?.["1034"]) || 0)),
        );
    const cureOptions = [
      hasPaladin ? { id: "084", label: t("用「084 圣骑士的首饰」驱散病气") } : null,
      hasAngel ? { id: "017", label: t("以「017 大天使的气息」治愈村民") } : null,
      purifyLeft > 0 ? { id: "1034", label: t("施放「1034 净化」驱散怪疾（剩 ×{count}）", { count: purifyLeft }) } : null,
    ].filter(Boolean);

    if (!alreadyHealed && cureOptions.length === 0) return null;
    return (
      <div className="card-egg-panel theme-angel" data-easter-egg="heal_villager">
        <div className="card-egg-head">
          <h4>
            <HeartHandshake size={16} aria-hidden="true" />
            <span>{t("隐藏奇遇 · 伸出援手")}</span>
          </h4>
          <small>{alreadyHealed ? t("已痊愈") : t("发现契机")}</small>
        </div>
        {alreadyHealed ? (
          <p className="egg-feedback">
            {feedback || t("这位村民已恢复健康，化作「263 健康的村民」常伴你的旅途。")}
          </p>
        ) : (
          <>
            <p className="egg-feedback">
              {t("你手头恰好带着能驱散怪疾的秘宝。要试着照料这位虚弱的村民吗？")}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {cureOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="gold-btn egg-action-btn"
                  disabled={busy}
                  onClick={(e) => triggerHiddenEgg({ eggId: "heal_villager", cureId: opt.id }, e)}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  <span>{busy ? t("治疗中…") : opt.label}</span>
                </button>
              ))}
            </div>
            {feedback && <div className="card-egg-feedback">{feedback}</div>}
          </>
        )}
      </div>
    );
  }

  if (cardId === "14170") {
    const gasCopies = (owned?.get("14170-normal") || 0) + (owned?.get("14170-alt") || 0);
    if (!ownedCardIds?.has("091") || (gasCopies <= 0 && !feedback)) return null;
    return (
      <div className="card-egg-panel theme-water" data-easter-egg="fuel_model_king">
        <div className="card-egg-head">
          <h4>
            <Flame size={16} aria-hidden="true" />
            <span>{t("隐藏奇遇 · 为「091 模型王」加注燃料")}</span>
          </h4>
          <small>{gasCopies > 0 ? t("库存 ×{count}", { count: gasCopies }) : t("已注入")}</small>
        </div>
        {gasCopies > 0 ? (
          <button
            type="button"
            className="gold-btn egg-action-btn"
            disabled={busy}
            onClick={(e) => triggerHiddenEgg({ eggId: "fuel_model_king" }, e)}
          >
            <Flame size={15} aria-hidden="true" />
            <span>{busy ? t("加注中…") : t("倒入 1 桶汽油发动引擎")}</span>
          </button>
        ) : null}
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  if (cardId === "100") {
    if (!ownsThis) return null;
    const mapProgress = Math.max(0, Math.floor(Number(book?.blankMapProgress) || 0));
    const mapCompleted = Boolean(ownedCardIds?.has("101") || book?.blankMapCompleted);
    if (!mapCompleted && mapProgress <= 0 && !feedback) return null;
    return (
      <div className="card-egg-panel theme-angel" data-easter-egg="complete_blank_map">
        <div className="card-egg-head">
          <h4>
            <Compass size={16} aria-hidden="true" />
            <span>{t("隐藏奇遇 · 纸面浮现的墨迹")}</span>
          </h4>
          <small>{mapCompleted ? t("已绘成") : `${Math.min(8, mapProgress)} / 8`}</small>
        </div>
        {mapCompleted ? (
          <p className="egg-feedback">
            {feedback || t("随着足迹遍布岛屿，空白羊皮纸已绘成「101 详细岛屿地图」。")}
          </p>
        ) : mapProgress >= 8 ? (
          <>
            <button
              type="button"
              className="gold-btn egg-action-btn"
              disabled={busy}
              onClick={(e) => triggerHiddenEgg({ eggId: "complete_blank_map" }, e)}
            >
              <Compass size={15} aria-hidden="true" />
              <span>{busy ? t("展开中…") : t("展开绘满墨迹的岛屿地图")}</span>
            </button>
            {feedback && <div className="card-egg-feedback">{feedback}</div>}
          </>
        ) : (
          <p className="egg-feedback">
            {t("你在岛上踏过的每一处角落，都悄然在空白纸面上勾勒出了淡淡的地形线……")}
          </p>
        )}
      </div>
    );
  }

  if (cardId === "1217") {
    if (!ownsThis || !ownedCardIds?.has("008")) return null;
    const found = discoveredEggs.has("pond_companion");
    return (
      <div className="card-egg-panel theme-water" data-easter-egg="pond_companion">
        <div className="card-egg-head">
          <h4>
            <Waves size={16} aria-hidden="true" />
            <span>{t("隐藏奇遇 · 放入「008 不可思议之池」")}</span>
          </h4>
          <small>{found ? t("已放养 · ×1.25") : t("发现联动")}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          disabled={busy}
          onClick={(e) => triggerHiddenEgg({ eggId: "pond_companion" }, e)}
        >
          <Waves size={15} aria-hidden="true" />
          <span>{busy ? t("放流中…") : found ? t("向鱼塘里的加路加打打招呼") : t("把加路加打放进不可思议之池")}</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  if (cardId === "unnumbered-gold-dust-girl-guard") {
    if (!ownsThis || !ownedCardIds?.has("046")) return null;
    const found = discoveredEggs.has("guard_duty");
    return (
      <div className="card-egg-panel theme-angel" data-easter-egg="guard_duty">
        <div className="card-egg-head">
          <h4>
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{t("隐藏奇遇 · 护卫「046 金粉少女」")}</span>
          </h4>
          <small>{found ? t("值守中 · ×1.2") : t("发现联动")}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          disabled={busy}
          onClick={(e) => triggerHiddenEgg({ eggId: "guard_duty" }, e)}
        >
          <ShieldCheck size={15} aria-hidden="true" />
          <span>{busy ? t("调遣中…") : found ? t("慰问值守中的护卫") : t("派往「046 金粉少女」身旁值守")}</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  if (cardId === "21449") {
    if (!ownsThis || !ownedCardIds?.has("1008")) return null;
    const found = discoveredEggs.has("stone_decoy");
    return (
      <div className="card-egg-panel theme-water" data-easter-egg="stone_decoy">
        <div className="card-egg-head">
          <h4>
            <Sparkles size={16} aria-hidden="true" />
            <span>{t("隐藏奇遇 · 口袋表层的诱饵")}</span>
          </h4>
          <small>{found ? t("已就位") : t("发现联动")}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          disabled={busy}
          onClick={(e) => triggerHiddenEgg({ eggId: "stone_decoy" }, e)}
        >
          <Sparkles size={15} aria-hidden="true" />
          <span>{busy ? t("藏放中…") : found ? t("检查口袋表层的石头诱饵") : t("悄悄把石头藏在口袋表层")}</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  return null;
}
