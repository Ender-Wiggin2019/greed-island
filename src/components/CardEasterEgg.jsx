import React, { useState } from "react";
import { RiskDiceToy } from "./RiskDiceStage";
import {
  AccompanyGlyph,
  AngelWingGlyph,
  BluePlanetGlyph,
  BubbleOrbGlyph,
  DragonCrestGlyph,
  GreedRingGlyph,
  IcosahedronGlyph,
  MermaidShellGlyph,
  PaladinCrestGlyph,
  PassbookGlyph,
  PitcherGlyph,
  PocketWatchGlyph,
  RainbowPrismGlyph,
  SilverHoundGlyph,
} from "./IslandGlyphs";
import { api } from "../game";
import { CARD_EGG_LUCK_BONUSES } from "../game-rules";
import {
  playAngelBreath,
  playBubblePop,
  playCardFlip,
  playClick,
  playGainMaterialize,
  playMermaidSong,
  playPassbookStamp,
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
  return `gi:egg-claimed:${todayStamp()}:${cardId}`;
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

export default function CardEasterEgg({
  card,
  owned,
  ownedCardIds,
  luck = 0,
  dice = null,
  onLuckUpdated,
  onOpenDice = null,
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

  // 1. 025 风险骰子: Embedded 3D black 20-sided die + jump to full Dorias casino theater
  if (cardId === "025") {
    return (
      <div className="card-egg-panel">
        <div className="card-egg-head">
          <h4>
            <IcosahedronGlyph size={16} />
            <span>遗物互动 · 亲手掷出风险骰子</span>
          </h4>
          {onOpenDice ? (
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
        <RiskDiceToy
          luck={luck}
          dice={dice}
          ownedCardIds={ownedCardIds}
          onLuckUpdated={onLuckUpdated}
          compact
        />
      </div>
    );
  }

  // 2. 013 幸运存折
  if (cardId === "013") {
    return (
      <div className="card-egg-panel">
        <div className="card-egg-head">
          <h4>
            <PassbookGlyph size={16} />
            <span>幸运存折 · 被动奇运积蓄 +35%</span>
          </h4>
          <small>{claimed ? "今日已核印" : "今日可折现 +22 奇运"}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playPassbookStamp();
            grantEggLuck("滋滋——磁条印记落纸：已把平日攒下的微小好运折现记入奇运存折。");
          }}
        >
          <PassbookGlyph size={15} />
          <span>刷一下存折 · 折现今日小幸运</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 3. 020 心度计
  if (cardId === "020") {
    const activeMood = MOODS[moodIdx] || MOODS[0];
    return (
      <div className="card-egg-panel">
        <div className="card-egg-head">
          <h4>
            <PocketWatchGlyph size={16} angle={activeMood.angle} />
            <span>遗物互动 · 校准心度计表盘</span>
          </h4>
          <small>{claimed ? "今日已归静" : "归回 12 点 +10 奇运"}</small>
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
                if (isCalm) grantEggLuck(m.desc);
                else setFeedback(`${m.hour} · ${m.desc}`);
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

  // 7. 098 银犬
  if (cardId === "098") {
    return (
      <div className="card-egg-panel">
        <div className="card-egg-head">
          <h4>
            <SilverHoundGlyph size={16} />
            <span>遗物互动 · 抚摸银犬</span>
          </h4>
          <small>{claimed ? "今日已落银屑" : "抚摸 +12 奇运"}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playGainMaterialize();
            grantEggLuck("「汪呜。」银犬甩了甩毛发，在卡台绒布上洒下一层细碎的纯银光屑。");
          }}
        >
          <SilverHoundGlyph size={15} />
          <span>抚摸它的头 · 投喂少许金屑</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 8. 017 大天使的气息
  if (cardId === "017") {
    return (
      <div className="card-egg-panel theme-angel">
        <div className="card-egg-head">
          <h4>
            <AngelWingGlyph size={16} />
            <span>遗物互动 · 唤请大天使降临</span>
          </h4>
          <small>{claimed ? "今日已赐福" : "祛除厄运 +20 奇运"}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playAngelBreath();
            grantEggLuck("天使俯身轻吐一缕温润清息，周身积郁的厄气瞬息涤尽。");
          }}
        >
          <AngelWingGlyph size={15} />
          <span>呼唤大天使轻吹一口气息</span>
        </button>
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

  // 10. 081 蓝色行星
  if (cardId === "081") {
    return (
      <div className="card-egg-panel theme-cosmos">
        <div className="card-egg-head">
          <h4>
            <BluePlanetGlyph size={16} />
            <span>遗物互动 · 凝视宇宙蓝光</span>
          </h4>
          <small>{claimed ? "比司吉心满意足" : "鉴赏 +6 奇运"}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playCardFlip(4, true);
            grantEggLuck("深邃星蓝在切面间缓缓流转——连比司吉见了都会屏息痴迷的唯一色泽。");
          }}
        >
          <BluePlanetGlyph size={15} />
          <span>举至玛莎多拉灯下细赏蓝光</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 11. 079 彩虹钻石
  if (cardId === "079") {
    return (
      <div className="card-egg-panel theme-cosmos">
        <div className="card-egg-head">
          <h4>
            <RainbowPrismGlyph size={16} />
            <span>遗物互动 · 七彩棱镜折射</span>
          </h4>
          <small>{claimed ? "七彩见证" : "折射 +6 奇运"}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playCardFlip(3, true);
            grantEggLuck("七色折射铺满绿绒台面——这正是奇犽在多利亚斯赌场掷出大吉赢下的头奖钻石。");
          }}
        >
          <RainbowPrismGlyph size={15} />
          <span>轻转棱面 · 映出七色虹光</span>
        </button>
        {feedback && <div className="card-egg-feedback">{feedback}</div>}
      </div>
    );
  }

  // 12. 084 圣骑士的首饰
  if (cardId === "084") {
    const hasBeach = ownedCardIds?.has("002");
    return (
      <div className="card-egg-panel theme-angel">
        <div className="card-egg-head">
          <h4>
            <PaladinCrestGlyph size={16} />
            <span>圣骑士的首饰 · 御除风险骰大凶</span>
          </h4>
          <small>{claimed ? "圣光护佑中" : "净化 +6 奇运"}</small>
        </div>
        <button
          type="button"
          className="gold-btn egg-action-btn"
          onClick={() => {
            playGainMaterialize();
            grantEggLuck(
              hasBeach
                ? "隐藏彩蛋触发：首饰轻触「002 一坪的海岸线」，拟态层层剥落，显露出小杰真正带出岛的「1039 同行」。"
                : "圣光结界常驻展开：持有本卡期间，投掷风险骰子落于 1/20 大凶时将自动反弹诅咒。",
            );
          }}
        >
          <PaladinCrestGlyph size={15} />
          <span>{hasBeach ? "触碰「002 一坪的海岸线」解除拟态" : "轻触首饰检验净化结界"}</span>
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
