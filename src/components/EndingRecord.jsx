import React, { useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n/react.jsx";
import { TRUE_ENDING_BONUS_CARD } from "../domain/endings.js";
import { cardArtURL, thumbURL } from "../game";
import { assetUrl } from "../../shared/pwa/assets.js";
import { getParallaxCardAsset } from "../utils/parallax-cards.ts";
import { playClick } from "../utils/sound";
import { waitForImageElement } from "../utils/decode-image-element";
import { flushCardPrint } from "../utils/card-print";
import { canvasToPngResult } from "../utils/share-export";
import HunterLicense, { licenseNumberFor } from "./HunterLicense";
import { portraits } from "./island-portraits";
import ImageShareModal from "./ImageShareModal";
import CardFace from "./CardFace";
import ParallaxCardFace from "./ParallaxCardFace.tsx";
import { GreedRingGlyph, IslandStarDial } from "./IslandGlyphs";
import "../i18n/dict-endings.js";
import "../styles/endings.css";

// Existence of trueAt is the single entitlement. This print has no catalog
// entry, inventory key, pack weight, trading value, or GM toy action.
export function useIslandOwnerCard() {
  const { lang, t } = useI18n();
  return useMemo(() => ({
    ...TRUE_ENDING_BONUS_CARD, number: "∞", type: "gm", rank: "GM", limit: 1,
    name: t("贪婪之岛"), en: "Greed Island", language: lang,
    description: t("一款收集卡牌的游戏。当你集齐了所有卡牌，游戏本身也变成了一张卡。持有此卡的人就是贪婪之岛的主人，能掌握岛上的一切信息。"),
  }), [lang, t]);
}

export function EndingCard({ card, variant, print = false }) {
  if (variant === "stereo") {
    return <ParallaxCardFace card={card} asset={getParallaxCardAsset(card.id)} motionEnabled={!print} />;
  }
  return <CardFace card={card} variant={variant} tilt={!print} lite={print}
    autoShimmer={!print} openingArt={print ? "display" : undefined} />;
}

function issueDate(ms) {
  const date = new Date(ms);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join(".");
}

export function EndingKeepsakes({ ceremony, cards }) {
  const { t } = useI18n();
  const { saved, progress, open } = ceremony;
  const first = saved?.first;
  const card = cards.find(entry => entry.id === first?.cardId);
  const ownerCard = useIslandOwnerCard();
  return (
    <section className="end-keepsakes" aria-label={t("通关纪念")}>
      <button type="button" onClick={() => { playClick(); open("first"); }}>
        {card ? <img src={first.variant === "stereo" ? assetUrl(`/art/parallax/previews/${card.id}.webp`)
          : thumbURL(card.id, first.variant)} alt="" />
          : <img src="/art/book/card-back.webp" alt="" />}
        <span><b>{t("通关纪念")}</b>
          <small>{card ? issueDate(first.at) + "  ·  " + card.name : t("选择一张卡带出岛")}</small></span>
        <GreedRingGlyph size={30} />
      </button>
      {first && (saved.trueAt != null || progress.trueReady) && (
        <button type="button" onClick={() => { playClick(); open("true"); }}>
          <img src={saved.trueAt != null ? cardArtURL(ownerCard.id, "alt") : "/art/book/card-back.webp"} alt="" />
          <span><b>{t("真结局")}</b>
            <small>{saved.trueAt != null ? issueDate(saved.trueAt) + "  ·  " + ownerCard.name : t("翻开最后一张卡")}</small></span>
          <GreedRingGlyph size={30} />
        </button>
      )}
    </section>
  );
}

async function renderPrint(node) {
  const { snapdom } = await import("@zumer/snapdom");
  await Promise.all(Array.from(node.querySelectorAll("img"), img => waitForImageElement(img, { timeoutMs: 5000 })));
  if (node.querySelector(".art-unavailable")) throw new Error("Incomplete card art");
  if (document.fonts?.status === "loading") {
    await Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1500))]);
  }
  flushCardPrint();
  await new Promise(resolve => requestAnimationFrame(resolve));
  // Capture only the print, never the browser, toolbar or save dialog.
  const canvas = await snapdom.toCanvas(node, {
    dpr: 1, scale: 2160 / Math.max(node.offsetWidth, node.offsetHeight),
    backgroundColor: getComputedStyle(node).backgroundColor,
  });
  return canvasToPngResult(canvas);
}

export function EndingRecord({ final, scenery, saved, card, user, pass, name, progress, onNext, onInspect }) {
  const { t, lang } = useI18n();
  const print = useRef(null);
  const [image, setImage] = useState(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const { first, trueAt } = saved;
  const record = final ? progress : first;
  const variant = final ? "alt" : first.variant;
  const number = "GI-" + licenseNumberFor(user.id);
  const date = issueDate(final ? trueAt : first.at);
  const title = final ? t("贪婪之岛的主人") : t("通关纪念");
  const totals = [
    [t("图鉴收录"), progress.regularTotal, progress.regularTotal],
    [t("全幅异画"), record.alt, progress.regularTotal],
    [t(lang === "ja" && final ? "立体" : "立体全幅"), record.stereo, progress.stereoTotal],
    ...(final ? [["GM", record.gm, progress.gmTotal]] : []),
  ];
  async function save() {
    playClick();
    setSaving(true);
    setFailed(false);
    try {
      setImage(await renderPrint(print.current));
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={"end-record" + (final ? " is-final" : "")}>
      <div className="end-print-wrap">
        <article className="end-print" ref={print} aria-label={title}>
          <img className="end-scenery" src={scenery} alt="" />
          <div className="end-gilt" aria-hidden="true">
            {[0, 1, 2, 3].map(i => <i key={i} className="gi-sparkle" />)}
          </div>
          <header className="end-issuer">
            <img src="/art/brand/greed-island-512.webp" alt="GREED ISLAND" />
            <i aria-hidden="true" />
            <span>{final ? "TRUE ENDING" : "GAME CLEAR"}</span>
          </header>
          <h1 className="gi-title">{title}</h1>
          <div className="end-license">
            <HunterLicense faceOnly playerName={name} playerNumber={number}
              portraitSrc={portraits[pass?.portrait]?.src}
              rank={final ? t("岛主") : t("典藏家")}
              collection={{ current: progress.regularTotal, total: progress.regularTotal }}
              alt={{ current: record.alt, total: progress.regularTotal }}
              endingStats={{
                stereo: { current: record.stereo, total: progress.stereoTotal },
                gm: final ? { current: record.gm, total: progress.gmTotal } : null,
              }} />
          </div>
          <div className="end-tally">
            {totals.map(([label, count, total]) => <div key={label}>
              <span>{label}</span><b>{count}<small> / {total}</small></b>
            </div>)}
          </div>
          <div className="end-card-mount">
            <IslandStarDial className="end-crest" />
            <button className="end-print-card" type="button" onClick={onInspect}
              aria-label={t("鉴赏「{name}」", { name: card.name })}>
              <EndingCard card={card} variant={variant} print />
            </button>
            <span className="end-ribbon">{final ? t("真结局限定") : t("带出卡牌")}</span>
          </div>
          <footer className="end-imprint">
            <time>{date}</time><i aria-hidden="true" />
            <strong>{final ? t("感谢你游玩我的游戏。") : t("下次见，{name}。", { name })}</strong>
          </footer>
        </article>
      </div>
      <div className="end-actions">
        <button type="button" className="gi-btn gi-btn--paper" onClick={save} disabled={saving}>
          {saving ? t("正在生成…") : t("保存纪念图")}
        </button>
        <button type="button" className="gi-btn" onClick={onNext} disabled={saving}>
          {final ? t("继续游玩") : "NEXT"}<span className="end-arrow" aria-hidden="true" />
        </button>
      </div>
      {failed && <p role="alert">{t("纪念图生成失败，请重试或直接截图保存。")}</p>}
      {image && <ImageShareModal {...image} title={title} shareTitle={title} shareText={t("我在贪婪之岛带出了「{name}」。", { name: card.name })}
        fileName={`greed-island-${final ? "true-ending" : "clear"}-${date}.png`} onClose={() => setImage(null)} />}
    </section>
  );
}
