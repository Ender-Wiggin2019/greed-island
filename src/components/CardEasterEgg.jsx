import React, { useState } from "react";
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
  const value = Math.max(0, Math.min(100, Math.round(Number(luck) || 0)));
  const stageIdx = LUCK_STAGES.reduce((acc, s, i) => (value >= s.at ? i : acc), 0);
  const stage = LUCK_STAGES[stageIdx];
  if (!visible) {
    return (
      <div className="passbook-readout is-hidden">
        <span className="passbook-readout-icon" aria-hidden="true"><PassbookGlyph size={20} /></span>
        <p>放进 Book! 后，存折会显示你的奇运积蓄。</p>
      </div>
    );
  }
  return (
    <div className={"passbook-readout" + (value >= 100 ? " is-full" : "")} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={`奇运积蓄 ${value} / 100 · ${stage.name}`}>
      <div className="passbook-readout-head">
        <span className="passbook-readout-icon" aria-hidden="true"><PassbookGlyph size={20} /></span>
        <span className="passbook-readout-title">
          <small>奇运积蓄</small>
          <b>{stage.name}</b>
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
        {value >= 100 ? "大吉降临 · 下次拆包必现 A 级以上或全幅异画" : "没开出大奖的每一包都会存进奇运，存满 100 即大吉降临。"}
      </p>
    </div>
  );
}

export default function CardEasterEgg({
  card,
  owned,
  ownedCardIds,
  luck = 0,
  dice = null,
  onLuckUpdated,
  onOpenDice = null,
  luckVisible = false,
}) {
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
          ? `${customMsg}（今日奇运共鸣：+${res.luckDelta}）`
          : `${customMsg}（奇运已达满格，下一包必现大吉）`,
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
            <span>主动秘宝 · 亲手掷出风险骰子</span>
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
              进入多利亚斯赌台 ↗
            </button>
          ) : (
            <small>19 大吉 / 1 大凶</small>
          )}
        </div>
        {diceActiveInBook ? (
          <RiskDiceToy
            luck={luck}
            dice={dice}
            ownedCardIds={ownedCardIds}
            luckVisible={luckVisible}
            onLuckUpdated={onLuckUpdated}
            compact
          />
        ) : (
          <p className="egg-feedback">先将「025 风险骰子」放入 Book! 生效，即可在此或工作台进入多利亚斯赌台掷骰。</p>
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
            <span>趣味遗物互动 · 拨动心度计表盘</span>
          </h4>
          <small>当前：{activeMood.hour} · {activeMood.label}</small>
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
                setFeedback(`${m.hour} · ${m.desc}`);
              }}
            >
              <PocketWatchGlyph size={14} angle={m.angle} />
              <span>{m.hour}</span>
              <em>{m.label}</em>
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
            <span>遗物互动 · 聆听掌上人鱼清唱</span>
          </h4>
          <small>{claimed ? "今日已赠珠" : "听歌 +8 奇运"}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playMermaidSong();
            grantEggLuck("小人鱼摆动尾鳍轻声吟唱，水面浮起一颗微微发亮的祝福水珠。");
          }}
        >
          <MermaidShellGlyph size={15} />
          <span>轻敲玻璃缸 · 听她吟唱一曲</span>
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
            <span>遗物互动 · 教掌上飞龙开口说话</span>
          </h4>
          <small>驯养进度 {Math.min(5, dragonStep)} / 5</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            const next = Math.min(5, dragonStep + 1);
            setDragonStep(next);
            const line = DRAGON_LINES[next - 1];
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
          <span>喂食并教它发声（{Math.min(5, dragonStep)} / 5）</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 6. 585 泡泡马
  if (cardId === "585") {
    const orbs = [
      { id: 0, kind: "red", label: "红泡" },
      { id: 1, kind: "white", label: "白泡" },
      { id: 2, kind: "red", label: "红泡" },
      { id: 3, kind: "white", label: "白泡" },
    ];
    return (
      <div className="card-egg-panel theme-water">
        <div className="card-egg-head">
          <h4>
            <BubbleOrbGlyph size={16} />
            <span>遗物互动 · 戳破红白念泡</span>
          </h4>
          <small>{claimed ? "泡泡马心满意足" : "全部破除 +8 奇运"}</small>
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
                    grantEggLuck("红泡遇实、白泡遇念尽数碎裂，泡泡马轻快地踏步转起圈来。");
                    setTimeout(() => setPoppedSet(new Set()), 600);
                  } else {
                    setPoppedSet(next);
                    setFeedback(
                      o.kind === "red"
                        ? "红泡触及实体，发出清脆的一声爆响。"
                        : "白泡感应念力，化作一缕银蓝微光。",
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
            <span>遗物互动 · 倾倒永恒清泉</span>
          </h4>
          <small>已接满 {waterLiters} / 1,440 升</small>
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
                ? "今日的 1,440 升永恒清泉已尽数注满，泉水清冽澄明。"
                : `清泉自壶口汩汩涌出，当前已汲取 ${next} 升。`,
            );
          }}
        >
          <PitcherGlyph size={15} />
          <span>倾斜陶壶注水（+144 升）</span>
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
            <span>原作隐藏彩蛋 · 解除「一坪的海岸线」拟态</span>
          </h4>
          <small>联动彩蛋</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playGainMaterialize();
            grantEggLuck(
              "隐藏彩蛋触发：首饰轻触「002 一坪的海岸线」，拟态层层剥落，显露出小杰真正带出岛的「1039 同行」。",
            );
          }}
        >
          <PaladinCrestGlyph size={15} />
          <span>触碰「002 一坪的海岸线」解除拟态</span>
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
            <span>咒语彩蛋 · 同行（Accompany）ON</span>
          </h4>
          <small>{claimed ? "启程祝福" : "咏唱 +6 奇运"}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playSpellCast("warp");
            grantEggLuck("「同行 ON，目的地——Nigg。」脚下浮现二十米金色光环，星辰流转，准备启程。");
          }}
        >
          <GreedRingGlyph size={15} />
          <span>咏唱「同行 ON」</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  return null;
}
