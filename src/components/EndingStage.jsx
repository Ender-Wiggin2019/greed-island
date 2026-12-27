import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal, preload } from "react-dom";
import { cardArtURL } from "../game";
import { useI18n } from "../i18n/react.jsx";
import { acquireScrollLock } from "../utils/scroll-lock";
import { prefersReducedMotion } from "../utils/coin-fx";
import {
  playCardFlip, playClick, playEndingCue, playPageTurn, playPassbookStamp,
} from "../utils/sound";
import CardPickerGrid from "./CardPickerGrid.tsx";
import EndingCount from "./EndingCount";
import { EndingCard, EndingRecord, useIslandOwnerCard } from "./EndingRecord.jsx";
import { SoundToggle } from "./SoundControls";
import { GreedEmblem } from "./book/BookArt";
import { IslandStarDial } from "./IslandGlyphs";
import "../i18n/dict-endings.js";
import "../styles/endings.css";

const FINISH = { normal: "通常版", alt: "全幅异画", stereo: "立体全幅" };

// Choose once for the stage and the exported card. In particular the PNG
// renderer must receive the actual portrait image, even on a rotated phone.
const portrait = typeof window !== "undefined" && window.matchMedia?.(
  "(max-width: 700px) and (orientation: portrait), (max-aspect-ratio: 4/5)",
);
function watchOrientation(update) {
  portrait?.addEventListener?.("change", update);
  return () => portrait?.removeEventListener?.("change", update);
}
function isPortrait() { return Boolean(portrait?.matches); }

function EndingSky({ scenery, final }) {
  const [lit, setLit] = useState(false);
  return (
    <div className="end-sky" aria-hidden="true">
      <img src={scenery} alt="" fetchPriority="high" data-lit={lit} onLoad={() => setLit(true)} />
      <div className="end-air">
        {Array.from({ length: 14 }, (_, i) => (
          <i key={i} className={final ? "end-firefly" : "end-petal"} style={{
            left: (i * 37 + 3) % 100 + "%", top: (i * 23 + 10) % 100 + "%",
            animationDelay: -(i * 3.6) + "s", animationDuration: 10 + i % 6 * 1.6 + "s",
          }} />
        ))}
        {final && <><i className="end-meteor" /><i className="end-meteor" /></>}
      </div>
      <div className="end-glints">
        {Array.from({ length: 15 }, (_, i) => (
          <i key={i} className="gi-sparkle" style={{
            left: (i * 41 + 5) % 96 + "%", top: (i * 17 + 1) % 94 + "%",
            animationDelay: -(i * .83) + "s",
          }} />
        ))}
      </div>
    </div>
  );
}

function LastCardBack() {
  return (
    <span className="end-back" aria-hidden="true">
      <img src="/art/book/card-back.webp" alt="" />
      <GreedEmblem size={86} />
    </span>
  );
}

function Departure({ name, total, onStart, souvenir }) {
  const { t } = useI18n();
  return (
    <section className="end-departure">
      <header className="end-head">
        <span className="end-overline">GAME CLEAR</span>
        <h1 className="gi-title">{t("恭喜通关！")}</h1>
        <span className="end-complete">{t("全卡收集")}<b>{total} / {total}</b></span>
      </header>
      <div className="end-host">
        <img src="/art/intro/attendant.webp" alt="" />
        <div className="end-message">
          <span>{t("接待员")}</span>
          <h2>{t("{name}，还记得第一次登岛吗？", { name })}</h2>
          <p>{souvenir
            ? t("那时，你的卡册还是空的。后来，你带着「{card}」离开了这座岛。", { card: souvenir.name })
            : t("那时，你的卡册还是空的。现在，选一张你最舍不得的卡，带回你的世界吧。")}</p>
          <button type="button" className="gi-btn gi-btn--lg" onClick={onStart}>
            {souvenir ? t("查看通关纪念") : t("选择带出卡牌")}<span className="end-arrow" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

function ReturnToIsland({ onClose }) {
  const { t } = useI18n();
  return (
    <section className="end-return">
      <div>
        <span className="end-overline">SEE YOU AGAIN</span>
        <h1 className="gi-title">{t("贪婪之岛，欢迎你回来！")}</h1>
        <p>{t("你的卡册和进度都在，随时可以继续冒险。")}</p>
      </div>
      <div>
        <p>{t("通关纪念已收进猎人通行证。")}</p>
        <button type="button" className="gi-btn gi-btn--lg" onClick={onClose}>
          {t("继续游玩")}<span className="end-arrow" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

function FinalLetter({ name, chosen, busy, onReveal }) {
  const { t } = useI18n();
  return (
    <section className="end-letter">
      <span className="end-overline">TRUE ENDING</span>
      <h1 className="gi-title">{t("真结局")}</h1>
      <button className="end-sealed" onClick={onReveal} disabled={busy} aria-label={t("揭开限定卡牌")}>
        <IslandStarDial className="end-crest" />
        <LastCardBack />
      </button>
      <div className="end-lines">
        <p>{t("{name}，你走到了贪婪之岛真正的结局。", { name })}</p>
        <p>{t("上次你带走了「{card}」。", { card: chosen.name })}{" "}
          <span className="end-last-gift">{t("这次，整座岛都交给你了。")}</span></p>
        <strong>{t("感谢你游玩我的游戏。")}</strong>
      </div>
      <button type="button" className="gi-btn gi-btn--lg" onClick={onReveal} disabled={busy}>
        {busy ? t("正在签发…") : t("翻开最后一张卡")}
      </button>
    </section>
  );
}

export default function EndingStage({ kind, user, pass, cards, discovered, altCardIds, stereoUnlocked, progress, saved, onRecord, onClose }) {
  const { t } = useI18n();
  const final = kind === "true" || kind === "card";
  const issued = final ? saved?.trueAt != null : Boolean(saved?.first);
  const [view, setView] = useState(() => {
    if (kind === "card") return "inspect";
    if (issued) return "record";
    return final || prefersReducedMotion() ? "intro" : "count";
  });
  const finishCount = useCallback(() => setView("intro"), []);
  const vertical = useSyncExternalStore(watchOrientation, isPortrait, () => false);
  const scenery = final
    ? (vertical ? "/art/ending/star-island-portrait.webp" : "/art/ending/star-island.webp")
    : (vertical ? "/art/ending/last-ferry-portrait.webp" : "/art/ending/last-ferry.webp");
  const [choice, setChoice] = useState(null);
  const [revealing, setRevealing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = useRef(null);
  const content = useRef(null);
  const turnFrom = useRef(null);
  const showpiece = useRef(null);
  const name = pass?.name || user.username || t("见习收藏家");
  const islandCard = useIslandOwnerCard();
  const picked = cards.find(card => card.id === (saved?.first?.cardId ?? choice?.cardId));
  const items = useMemo(() => cards.filter(card => card.type !== "gm").map(card => ({
    cardId: card.id, name: card.name, hasAltArt: altCardIds.has(card.id),
  })), [cards, altCardIds]);
  // An explicit replay may revisit the roll and the greeting, never the picker.
  const replay = issued && !final && (view === "count" || view === "intro");
  const scene = issued && !replay && !["inspect", "return"].includes(view) ? "record" : view;
  // Fetch the secret print while its back is still on screen. The flip
  // should never be the first request for this illustration.
  if (final && scene === "intro") preload(cardArtURL(islandCard.id, "alt"), { as: "image" });
  const shown = final ? islandCard : picked;
  const versions = ["normal", ...(altCardIds.has(picked?.id) ? ["alt"] : []),
    ...(stereoUnlocked.has(picked?.id) ? ["stereo"] : [])];

  useLayoutEffect(() => {
    const el = dialog.current;
    const release = acquireScrollLock();
    el.showModal();
    return () => { el.close(); release(); };
  }, []);
  // Start the flip where the sealed card was, even when the layout
  // changes from a centered message to a side-by-side card inspection.
  useLayoutEffect(() => {
    const start = turnFrom.current;
    const card = showpiece.current;
    if (!revealing || !start || !card?.animate || prefersReducedMotion()) return;
    const end = card.getBoundingClientRect();
    const dx = start.left - end.left + (start.width - end.width) / 2;
    const dy = start.top - end.top + (start.height - end.height) / 2;
    const flight = card.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${start.width / end.width})` },
      { transform: "none" },
    ], { duration: 1120, easing: "cubic-bezier(.34,0,.14,1)" });
    return () => flight.cancel();
  }, [revealing]);
  useEffect(() => {
    content.current.focus({ preventScroll: true });
    dialog.current.scrollTop = 0;
    if (scene === "intro") playEndingCue(final ? "letter" : "departure");
    if (scene === "return") playEndingCue("return");
  }, [scene, final]);

  function go(next) {
    setRevealing(false);
    setFailed(false);
    playPageTurn();
    setView(next);
  }
  function close() {
    if (busy) return;
    playClick();
    onClose();
  }
  function back() {
    if (busy) return;
    if (scene === "count") finishCount();
    else if (scene === "confirm") go("picker");
    else if (scene === "inspect") go("record");
    else if (scene === "picker") go("intro");
    else close();
  }
  async function record() {
    if (busy || issued) return;
    setBusy(true);
    setFailed(false);
    if (final) turnFrom.current = content.current.querySelector(".end-sealed")?.getBoundingClientRect();
    try {
      await onRecord(final ? { kind } : { kind, ...choice });
      if (!prefersReducedMotion()) navigator.vibrate?.(32);
      if (final) {
        setRevealing(true);
        playEndingCue("reveal");
      } else {
        playPassbookStamp();
      }
      setView(final ? "inspect" : "record");
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <dialog className="end-stage" data-night={final || undefined} data-reveal={revealing || undefined} ref={dialog} data-scene={scene} aria-label={final ? t("真结局") : t("通关纪念")}
      onKeyDown={event => event.stopPropagation()}
      onCancel={event => { event.preventDefault(); back(); }}>
      <EndingSky key={scenery} scenery={scenery} final={final} />
      <div className="end-content" ref={content} tabIndex={-1}>
        {scene === "count" && (
          <EndingCount name={name} cards={cards} discovered={discovered} altCardIds={altCardIds}
            total={progress.regularTotal} onDone={finishCount} />
        )}
        {scene === "intro" && (final
          ? <FinalLetter name={name} chosen={picked} busy={busy} onReveal={record} />
          : <Departure name={name} total={progress.regularTotal} souvenir={replay ? picked : null}
              onStart={() => go(replay ? "record" : "picker")} />)}
        {(scene === "picker" || scene === "confirm") && (
          <section className="end-picker" hidden={scene !== "picker"}>
            <span className="end-overline">ONE CARD ONLY</span>
            <h1 className="gi-title">{t("你想带走哪一张？")}</h1>
            <CardPickerGrid items={items} selectedId={choice?.cardId} onSelect={cardId => {
              setChoice({ cardId, variant: stereoUnlocked.has(cardId) ? "stereo" : altCardIds.has(cardId) ? "alt" : "normal" });
              go("confirm");
            }} ariaLabel={t("选择带出卡牌")} />
          </section>
        )}
        {(scene === "confirm" || scene === "inspect") && (
          <section className="end-viewer" key={scene}>
            <div className="end-showpiece" ref={showpiece}>
              <IslandStarDial className="end-crest" />
              <div className="end-card-turn">
                {revealing && <LastCardBack />}
                <div className="end-front">
                  <EndingCard card={shown} variant={final ? "alt" : (saved?.first ?? choice).variant} />
                </div>
              </div>
            </div>
            <div className="end-caption">
              <span className="end-overline">{final ? "TRUE ENDING" : "GREED ISLAND"}</span>
              <h1 className="gi-title">{shown.name}</h1>
              {scene === "confirm" ? <>
                {versions.length > 1 && <div className="end-versions" role="group" aria-label={t("选择卡面")}>
                  {versions.map(variant => <button type="button" key={variant} className="gi-chip"
                    aria-pressed={choice.variant === variant} disabled={busy} onClick={() => {
                      playCardFlip(1, variant !== "normal");
                      setChoice({ ...choice, variant });
                    }}>{t(FINISH[variant])}</button>)}
                </div>}
                <p>{t("确认后，这张卡会永久印在通关纪念上，无法更换。岛上的收藏会完整保留。")}</p>
                <div className="end-actions">
                  <button type="button" className="gi-btn gi-btn--paper" disabled={busy} onClick={back}>{t("重新选卡")}</button>
                  <button type="button" className="gi-btn" disabled={busy} onClick={record}>
                    {busy ? t("正在签发…") : t("确认带出")}
                  </button>
                </div>
              </> : <>
                <span className="end-edition">{final ? t("真结局限定 · GM 全幅") : t(FINISH[saved.first.variant])}</span>
                <p>{shown.description}</p>
                {final && <small>{t("已收入 Book! 暗域，不计入图鉴数量。")}</small>}
                <button className="gi-btn gi-btn--lg" type="button" onClick={() => go("record")}>
                  {t("查看通关纪念")}<span className="end-arrow" aria-hidden="true" />
                </button>
              </>}
            </div>
          </section>
        )}
        {scene === "record" && <EndingRecord final={final} scenery={scenery} saved={saved} progress={progress}
          user={user} pass={pass} name={name} card={shown} onInspect={() => go("inspect")}
          onNext={final ? close : () => go("return")} />}
        {scene === "return" && <ReturnToIsland onClose={close} />}
        {failed && <p className="end-warning" role="alert">{t("未能保存，请重试。你也可以稍后从通行证继续。")}</p>}
      </div>
      <div className="end-tools">
        <button type="button" className="end-later" disabled={busy} onClick={scene === "picker" || scene === "count" ? back : close}>
          {scene === "count" ? t("跳过动画") : scene === "picker" ? t("返回") : issued ? t("关闭") : t("稍后再看")}
        </button>
        {!final && scene === "record" && (
          <button type="button" className="end-replay" onClick={() => setView(prefersReducedMotion() ? "intro" : "count")}>
            {t("重播通关")}
          </button>
        )}
        <SoundToggle />
      </div>
    </dialog>, document.body,
  );
}
