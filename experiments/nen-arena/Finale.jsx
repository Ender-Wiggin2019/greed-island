import { TrackRecord, Spoils } from "./Records.jsx";
import React, { useState } from "react";
import { FinaleGlyph as Icon, NenGlyph, CourtSticker } from "../../src/components/IslandGlyphs.jsx";
import { Face, Panel, Primary, Reference } from "./Shared.jsx";
import { card, cardArt, fullArt, pages, lighthouse, farewell, back } from "./art.js";
import { RAZOR, RAZOR_PHASES, RIVALS, LADDER, byId, LESSONS } from "./roster.js";
import { bossMedals } from "./achievements.js";
import {
  canChallengeRazor,
  canEnterLadder,
  GM,
  gearFor,
  EQUIPMENT,
  prizes,
  PRIZES,
  milestones,
  heistComplete,
  HEIST_TITLE,
  collected,
  unlocked,
  hasPage,
  pageCount,
} from "./progress.js";


/* global __GI_DISABLE_EXTERNAL_LINKS__ */
const SOCIAL_LINKS =
  typeof __GI_DISABLE_EXTERNAL_LINKS__ !== "undefined" && __GI_DISABLE_EXTERNAL_LINKS__
    ? []
    : [
        ["https://www.bilibili.com/video/BV1CbCXzLEKF/", "哔哩哔哩"],
        [
          "https://www.xiaohongshu.com/discovery/item/6b1fd16d000000000d03112e?source=webshare&xhsshare=pc_web&xsec_token=ABatsWX0IL8fT330QCpzy8GH0QuOcN5Hd6pk7C-yBwx6s=&xsec_source=pc_share",
          "小红书",
        ],
      ];
const albumRivalIds = new Set(pages.map((page) => page.id));
const albumRivalCount = RIVALS.filter((stage) => albumRivalIds.has(stage.id)).length;
const albumTotal = pages.reduce((sum, page) => sum + page.cards.length, 0);
const achievements = {
  [GM.champion]: ["擂台上的最后一人", "在安多奇拔连胜 " + LADDER.length + " 擂"],
  [GM.apprentice]: ["老师，我看见了", "完成比斯吉的 " + LESSONS.length + " 课修行"],
  [GM.master]: ["岛上的老朋友", "战胜全部 " + albumRivalCount + " 位主线对手"],
  [GM.final]: ["最后一球，接住了", "在灯塔下赢过磊扎的挑战"],
};

const milestoneIds = [GM.apprentice, GM.champion, GM.master, GM.final];
export function GearButton({ app, compact = false }) {
  const { gear } = app.state.profile;
  return (
    <button
      className={"na-gear-button" + (compact ? " compact" : "")}
      data-action="equipment"
      onClick={app.equipment}
      aria-label={"出战装备 · " + (gear ? card(gear).name : "未装备")}
    >
      {gear ? <img src={cardArt(gear)} alt="" /> : <Icon name="equipment" size={20} />}
      <span>{gear ? card(gear).name : compact ? "装备" : "选择装备"}</span>
      {!compact && <NenGlyph name="next" size={14} />}
    </button>
  );
}
export function GearPanel({ app }) {
  const p = app.state.profile;
  const available = gearFor(p);
  return (
    <Panel wide label="出战装备" close={app.equipment}>
      <p>从比斯吉借给你的卡里选一张，出战时自动生效。教学示范不消耗装备。</p>
      <div className="na-gear-list">
        {EQUIPMENT.map((item) => {
          const enabled = available.includes(item);
          return (
            <button
              key={item.id}
              data-gear={item.id}
              disabled={!enabled}
              aria-pressed={p.gear === item.id}
              onClick={() => app.equip(item.id)}
            >
              <img src={cardArt(item.id)} alt="" />
              <span>
                <b>{card(item.id).name}</b>
                <small>{enabled ? item.text : "通过第 " + byId(item.source).lesson + " 课解锁"}</small>
              </span>
              {p.gear === item.id ? (
                <NenGlyph name="check" size={21} />
              ) : enabled ? (
                <NenGlyph name="next" size={15} />
              ) : null}
            </button>
          );
        })}
      </div>
      {available.length ? (
        <button className="na-link" data-gear="none" onClick={() => app.equip(null)}>
          {p.gear ? "卸下装备" : "暂不装备"}
        </button>
      ) : (
        <Primary action="learn-gear" onClick={() => app.brief(LESSONS[0])}>
          去上第一课
        </Primary>
      )}
    </Panel>
  );
}

export function CourtTicket({ app }) {
  const p = app.state.profile;
  const won = p.done.includes("razor");
  return (
    <aside className="na-ticket na-paper" data-place="razor">
      <div className="na-ticket-art na-after-hours" style={{ backgroundImage: "url(" + lighthouse + ")" }}>
        {won ? (
          <Face who={RAZOR} pose="salute" />
        ) : (
          <div className="na-seal">
            <Icon name="envelope" size={62} />
          </div>
        )}
        <span className="na-tag">赛后邀请</span>
        <span className="na-castname">{won ? "磊扎" : "没有署名"}</span>
      </div>
      <div className="na-ticket-body">
        <div className="na-place">
          <Icon name="lighthouse" size={22} />
          寿富拉比
          {won && (
            <strong>
              <NenGlyph name="check" size={16} />
              已完成
            </strong>
          )}
        </div>
        <h2>{won ? "灯塔下的再战" : "集齐 166 张卡后的邀约"}</h2>
        <p>
          {won
            ? heistComplete(p) ? "四张管理员卡都到手了。还想和磊扎再打一场吗？" : "磊扎又在灯塔下等你了。已窃得 " + p.gmStolen.length + " / 4 种管理员卡（4 胜必齐）。"
            : "集齐全部 166 张常规卡后，一张没有署名的船票悄悄夹进了卡册。日落前，来灯塔下的球场。"}
        </p>
        <Primary action="map-start" onClick={() => app.go("invitation")}>
          {won ? "再战灯塔" : "前往灯塔"}
        </Primary>
      </div>
    </aside>
  );
}
export function Invitation({ app }) {
  const [show, setShow] = useState(false);
  const p = app.state.profile;
  const moves = [
    ["serve", "一阶段 · 排球", "直球 / 重扣 / 回球"],
    ["fusion", "二阶段 · 排除 / 秩序", "2 攻 · 坚"],
    ["return", "二阶段 · 虚无 / 掌握", "练 / 绝 + 最后一球"],
  ];
  return (
    <section className="na-brief na-paper na-invitation">
      <div className="na-brief-scene" style={{ backgroundImage: "url(" + lighthouse + ")" }}>
        <span className="na-tag">寿富拉比 · 灯塔球场 · 隐藏首领</span>
        <Face who={RAZOR} pose="hold" />
        <p>{RAZOR.line}</p>
      </div>
      <div className="na-brief-info">
        <div className="na-place">
          <Icon name="ball" size={21} />
          灯塔隐藏挑战 · 游戏管理员
        </div>
        <h1>磊扎 · 两阶段决胜</h1>
        <div className="na-boss-stats" aria-label="磊扎挑战参数">
          <div>
            <b>2</b>
            <span>阶段</span>
          </div>
          <div>
            <b>6 + 8</b>
            <span>体力</span>
          </div>
          <div>
            <b>3</b>
            <span>防线</span>
          </div>
        </div>
        <div className="na-waves na-boss-moves" aria-label="磊扎的两阶段招式">
          {moves.map(([kind, title, detail]) => (
            <div key={title}>
              <CourtSticker kind={kind} />
              <b>{title}</b>
              <span>{detail}</span>
            </div>
          ))}
        </div>
        <p>一阶段接住放出系躲避球，二阶段直面四张管理员卡，最后用「发」打回决胜球！</p>
        <div className="na-final-recipe">
          <strong>窃盗</strong>
          <span>管理员卡只能靠向磊扎窃取获得。</span>
          <small>{heistComplete(p) ? "已集齐 4 种 · " + HEIST_TITLE
              : "已窃得 " + p.gmStolen.length + " / 4 种 · 每次获胜必得一张未拥有的管理员卡（4 胜必齐）。"}</small>
        </div>
        <div className="na-brief-tools">
          <GearButton app={app} />
          <button className="na-link" data-action="moves" onClick={() => setShow(true)}>
            看全套招式
            <NenGlyph name="next" size={15} />
          </button>
        </div>
        <Primary action="boss-start" onClick={() => app.start(RAZOR)}>
          上场接球
        </Primary>
        {show && (
          <Panel label="磊扎的两阶段招式" close={() => setShow(false)}>
            <p>一阶段为放出系躲避球；二阶段磊扎会直接打出四张管理员卡，最后按「发」打回决胜球。</p>
            <h3>一阶段 · 放出系躲避球</h3>
            <Reference stage={RAZOR_PHASES[0]} />
            <h3>二阶段 · 游戏管理员卡</h3>
            <Reference stage={RAZOR_PHASES[1]} />
          </Panel>
        )}
      </div>
    </section>
  );
}

function Medal({ id, onClick, stolen = false, legacy = false }) {
  const item = card(id);
  if (!item) return null;
  return (
    <button className="na-medal na-gm-card" data-prize={id} onClick={onClick}>
      <img src={cardArt(id)} alt="" />
      <span>
        <small>暗域 · 管理员卡 {id}</small>
        <b>{item.name}</b>
        <em>{stolen ? "亲手窃得" : legacy ? "旧版收录" : "已收录"}</em>
      </span>
      <NenGlyph name="next" size={17} />
    </button>
  );
}
function Milestone({ id, onClick }) {
  const achievement = achievements[id];
  if (!achievement) return null;
  return (
    <button className="na-milestone" data-milestone={id} onClick={onClick}>
      <span className="na-milestone-mark" aria-hidden="true">
        <Icon name="medal" size={24} />
      </span>
      <span>
        <small>修行里程碑</small>
        <b>{achievement[0]}</b>
        <em>{achievement[1]}</em>
      </span>
      <NenGlyph name="next" size={17} />
    </button>
  );
}
function PrizeCard({ id, close, milestone = false }) {
  const item = card(id);
  const achievement = achievements[id];
  return (
    <Panel label={milestone ? "修行里程碑 · " + achievement[0] : "暗域 · " + item.name} close={close}>
      <div className="na-showcard">
        {milestone ? (
          <div className="na-showcard-badge">
            <Icon name="medal" size={54} />
            <b>修行里程碑</b>
          </div>
        ) : (
          <img src={fullArt(id)} alt={"管理员卡 " + id + " " + (item?.name || "")} />
        )}
        <h3>{milestone ? achievement?.[0] : item?.name}</h3>
        <p>{milestone ? achievement?.[1] : item?.description}</p>
      </div>
    </Panel>
  );
}

export function BossMedal({ medal, celebration = false }) {
  const stage = byId(medal.id);
  const label = stage.name;
  return (
    <article
      className={
        "na-boss-medal" +
        (medal.earned ? " earned" : " in-progress") +
        (celebration ? " celebration" : "")
      }
    >
      {stage ? (
        <Face who={stage} frame={medal.earned ? 4 : 0} />
      ) : (
        <span className="na-boss-medal-mark" aria-hidden="true">
          <Icon name="medal" size={24} />
        </span>
      )}
      <span className="na-boss-medal-copy">
        <small>
          {label} · {medal.earned ? "已达成" : "进行中"}
        </small>
        <b>{medal.label}</b>
        <em>{medal.detail}</em>
      </span>
      {medal.earned && <Icon name="medal" size={21} />}
    </article>
  );
}

export function BossMedalCelebration({ medals }) {
  if (!medals?.length) return null;
  return (
    <section className="na-boss-celebration" aria-label="新获得的对手成就">
      <div className="na-boss-celebration-head">
        <Icon name="medal" size={21} />
        <b>新获得的对手成就</b>
      </div>
      {medals.map((medal) => (
        <BossMedal key={medal.id} medal={medal} celebration />
      ))}
    </section>
  );
}

export function Rewards({ app, hideBossCard = false }) {
  const [show, setShow] = useState(null);
  const p = app.state.profile,
    old = app.before || p;
  const freshGm = hideBossCard ? [] : prizes(p).filter((id) => !prizes(old).includes(id));
  const heistEarned = heistComplete(p) && !heistComplete(old);
  const freshMilestones = milestones(p).filter((id) => !milestones(old).includes(id));
  const gained = pageCount(p, pages) - pageCount(old, pages);
  const newPages = pages.filter((page) => hasPage(p, page) && !hasPage(old, page));
  const gear = gearFor(p).filter((g) => !gearFor(old).includes(g));
  const newFoes = unlocked(p).filter((s) => !unlocked(old).includes(s));
  if (!newPages.length && !gained && !freshGm.length && !freshMilestones.length && !newFoes.length && !gear.length && !heistEarned)
    return null;
  return (
    <div className="na-rewards">
      {(newPages.length > 0 || gear.length > 0) && (
        <div className="na-first-win-reward">
          <Icon name="album" size={19} />
          {gear.length ? "首胜收获 · 卡页与借用装备" : "首胜收获 · 新卡页"}
        </div>
      )}
      {freshGm.map((id) => (
          <Medal id={id} key={id} stolen={p.gmStolen.includes(id)} legacy={!p.gmStolen.includes(id)} onClick={() => setShow(id)} />
        ))}
      {freshMilestones.map((id) => (
        <Milestone id={id} key={id} onClick={() => setShow("milestone:" + id)} />
      ))}
      {(newPages.length > 0 || gained > 0) && (
        <button className="na-new-page" onClick={() => app.go("album")}>
          <Icon name="album" size={19} />
          卡册新收录 {newPages.length > 0 ? newPages.length + " 页" : gained + " 张"}
          <NenGlyph name="next" size={15} />
        </button>
      )}
      {newFoes.length > 0 && (
        <button className="na-new-page" onClick={() => app.go("roster")}>
          新增 {newFoes.length} 位对练对手
          <NenGlyph name="next" size={15} />
        </button>
      )}
      {gear.length > 0 && (
        <button className="na-issue" data-action="new-gear" onClick={app.equipment}>
          <Icon name="equipment" size={19} />
          可装备{gear.length > 2 ? gear.length + " 张新装备" : gear.map((g) => card(g.id).name).join("、")}
          <NenGlyph name="next" size={16} />
        </button>
      )}
      {heistEarned && (
        <div className="na-last-achievement" data-achievement="administrator-heist">
          <Icon name="medal" size={21} />
          隐藏成就 · {HEIST_TITLE}
        </div>
      )}
      {collected(p) && !collected(old) && (
        <div className="na-last-achievement">
          <Icon name="medal" size={21} />
          全收集成就 · 这座岛，记得你
        </div>
      )}
      {show && String(show).startsWith("milestone:") ? (
        <PrizeCard id={String(show).slice("milestone:".length)} milestone close={() => setShow(null)} />
      ) : (
        show && <PrizeCard id={show} close={() => setShow(null)} />
      )}
    </div>
  );
}

function Folio({ page, close }) {
  return (
    <Panel label={page.title + " · " + page.cards.length + " 张"} close={close}>
      <div className="na-folio">
        {page.cards.map((c) => (
          <figure key={c.id}>
            <img src={cardArt(c.id)} alt="" />
            <figcaption>
              <small>{c.id.startsWith("unnumbered") ? "无编号" : "No. " + c.id}</small>
              {c.name}
            </figcaption>
          </figure>
        ))}
      </div>
    </Panel>
  );
}
export function Album({ app }) {
  const p = app.state.profile;
  const [sheet, setSheet] = useState(null);
  const [show, setShow] = useState(null);
  const complete = collected(p),
    earned = prizes(p);
  const stolen = new Set(p.gmStolen);
  const earnedMilestones = new Set(milestones(p));
  const bossRevealed = canChallengeRazor(p);
  const visibleGmIds = PRIZES;
  const legacyGm = new Set(Array.isArray(p.legacyGm) ? p.legacyGm : []);
  const visibleEarned = earned.filter((id) => bossRevealed || legacyGm.has(id));
  const count = pageCount(p, pages);
  const medals = bossMedals(p);
  const known = unlocked(p).map((s) => s.id);
  const ladderReady = canEnterLadder(p);
  const mainWins = p.wins.filter((id) => albumRivalIds.has(id)).length;
  return (
    <section className="na-album">
      <div className="na-list-head">
        <h1>我的修行卡册</h1>
        <GearButton app={app} />
      </div>
      <div className="na-book">
        <div className="na-folios na-paper">
          <div className="na-tally">
            <h2>岛上相遇的人</h2>
            <strong>
              {count} / {albumTotal}
            </strong>
          </div>
          <p>初次通关或战胜新对手可收齐一页。获胜带回的战利品也会提前计入，重复只算一次。</p>
          <Spoils p={p} />
          <div className="na-volume">
            {pages.map((page) => {
              const stage = byId(page.id);
              const open = hasPage(p, page);
              const ladderEntry = LADDER.includes(page.id);
              const playable = !!stage.lesson || known.includes(page.id);
              return (
                <button
                  className={"na-page-card" + (open ? " filled" : "")}
                  data-folio={page.id}
                  key={page.id}
                  onClick={() => {
                    if (open) setSheet(page);
                    else if (playable) app.brief(stage);
                    else app.go(ladderEntry && ladderReady ? "tournament" : "map");
                  }}
                >
                  {playable ? <Face who={stage} frame={open ? 4 : 0} /> : <img src={back} alt="" />}
                  <span>
                    <b>{playable ? (stage.lesson ? "第 " + stage.lesson + " 课" : stage.name) : "尚未相遇"}</b>
                    <small>
                      {open
                        ? page.kind + " · " + page.cards.length + " 张"
                        : playable
                          ? stage.lesson
                            ? "去修行"
                            : "去对练"
                          : p.journey
                            ? "在旅途中结识"
                            : ladderEntry ? "参加连擂" : "完成修行"}
                    </small>
                  </span>
                  {open && <NenGlyph name="check" size={14} />}
                </button>
              );
            })}
          </div>
        </div>
        <aside className="na-cabinet">
          <div className="na-tally">
            <h2>{bossRevealed || visibleEarned.length ? "暗域" : "暗域 · 尚未窃得幕"}</h2>
            <span>
              {bossRevealed ? "管理员卡 · " + earned.length + " / 4 张" : visibleEarned.length ? "旧版收录 · " + visibleEarned.length + " 张" : "集齐 166 张常规卡后揭开"}
            </span>
          </div>
          {visibleEarned.map((id) => (
            <Medal
              id={id}
              key={id}
              stolen={stolen.has(id)}
              legacy={!stolen.has(id)}
              onClick={() => setShow(id)}
            />
          ))}
          {bossRevealed && (
            <section className="na-heist-progress" aria-label="管理员卡窃取进度">
              <div className="na-heist-progress-head">
                <b>管理员卡窃取</b>
                <strong>{stolen.size} / 4</strong>
              </div>
              <div className="na-heist-slots">
                {visibleGmIds.map((id) => {
                  const item = card(id);
                  return (
                    <span className={stolen.has(id) ? "taken" : "unknown"} key={id}>
                      {stolen.has(id) ? item?.name : "未窃得"}
                    </span>
                  );
                })}
              </div>
              <small>{heistComplete(p) ? "隐藏成就 · " + HEIST_TITLE : "从磊扎手中偷齐 4 种管理员卡，解锁隐藏成就。"}</small>
            </section>
          )}
          {earnedMilestones.size > 0 && (
            <section className="na-milestones" aria-label="修行里程碑">
              <div className="na-tally na-boss-medals-head">
                <h2>修行里程碑</h2>
                <span>{earnedMilestones.size} / 4 已达成</span>
              </div>
              {milestoneIds.filter((id) => earnedMilestones.has(id)).map((id) => (
                <Milestone id={id} key={id} onClick={() => setShow("milestone:" + id)} />
              ))}
            </section>
          )}
          {medals.length > 0 && (
            <section className="na-boss-medals" aria-label="对手成就">
              <div className="na-tally na-boss-medals-head">
                <h2>首领印记</h2>
                <span>
                  {medals.filter((medal) => medal.earned).length} / {medals.length} 已达成
                </span>
              </div>
              {medals.map((medal) => (
                <BossMedal key={medal.id} medal={medal} />
              ))}
            </section>
          )}
          {!earnedMilestones.has(GM.apprentice) && (
            <div className="na-quest">
              <Icon name="medal" />
              跟比斯吉学完全部修行课 <b>{LESSONS.filter((s) => p.done.includes(s.id)).length}/{LESSONS.length}</b>
            </div>
          )}
          {!earnedMilestones.has(GM.champion) && (
            <div className="na-quest">
              <Icon name="medal" />
              赢得安多奇拔三人连擂
            </div>
          )}
          {!earnedMilestones.has(GM.master) && (
            <div className="na-quest">
              <Icon name="medal" />
              战胜全部主线对手 <b>{mainWins}/{albumRivalCount}</b>
            </div>
          )}
          {bossRevealed && !p.done.includes("razor") && (
            <button className="na-after-letter" onClick={() => app.go("invitation")}>
              <Icon name="envelope" />
              一位管理员在灯塔等你
              <NenGlyph name="next" size={18} />
            </button>
          )}
          {complete && (
            <button className="na-after-letter" data-action="farewell" onClick={() => app.go("farewell")}>
              <Icon name="envelope" size={32} />
              <span>
                <small>全收集 · 重读作者来信</small>这座岛，记得你
              </span>
              <NenGlyph name="next" size={20} />
            </button>
          )}
          <TrackRecord app={app} />
        </aside>
      </div>
      {sheet && <Folio page={sheet} close={() => setSheet(null)} />}
      {show && String(show).startsWith("milestone:") ? (
        <PrizeCard id={String(show).slice("milestone:".length)} milestone close={() => setShow(null)} />
      ) : (
        show && <PrizeCard id={show} close={() => setShow(null)} />
      )}
    </section>
  );
}

export function Farewell({ app }) {
  const profile = app.state.profile;
  const digit = profile.firstDigit;
  const count = pageCount(profile, pages);
  return (
    <article className="na-letter na-paper">
      <div className="na-letter-art">
        <img src={farewell} alt="夕阳落入海面，小杰、奇犽和比斯吉在山坡上并肩望着贪婪之岛。" />
        <div className="na-tag">
          <Icon name="medal" size={23} />
          全收集成就 · {count} / {albumTotal}
        </div>
        {digit != null && (
          <div className="na-bookmark" aria-label={"第一次用凝看到的数字 " + digit}>
            <Icon name="spark" size={18} />
            <b>{digit}</b>
          </div>
        )}
      </div>
      <div className="na-letter-body">
        <h1>这座岛，记得你</h1>
        <p>
          {digit == null ? (
            "第一次看见比斯吉竖起食指时，你猜到她在指尖藏了什么吗？"
          ) : (
            <>
              还记得第一次用「凝」看到的那个 <strong>{digit}</strong> 吗？我把它留在了这枚书签上。
            </>
          )}
        </p>
        <p>后来，你看穿了西索的念线，接住了磊扎的最后一球。现在，卡册里连一个空位也没有了。</p>
        <p>做这座岛的时候，我常常想，会有人愿意一直玩到这一页吗？</p>
        <p className="na-thanks">原来，真的有。感谢你玩我的游戏！</p>
        <div className="na-author">岛的制作者 · Ender</div>
        <p className="na-invite-feedback">
          如果你喜欢这趟冒险，欢迎在我的视频或笔记下留个言。哪怕只告诉我，你最舍不得哪一刻。
        </p>
        <div className="na-social">
          {SOCIAL_LINKS.map(([href, label]) => (
            <a key={label} href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
              {label}
              <Icon name="external" size={17} />
            </a>
          ))}
          <button className="na-link" onClick={() => app.go("album")}>
            合上信，回到卡册
            <NenGlyph name="next" size={15} />
          </button>
        </div>
      </div>
    </article>
  );
}
