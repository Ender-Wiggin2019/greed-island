import React, { useEffect, useMemo, useRef, useState } from "react";
import { Coin } from "./Coin";
import { GuideHint, guideClass } from "./GuideSpotlight";
import { HourglassGlyph, VaultGlyph } from "./IslandGlyphs";
import { thumbURL } from "../game";
import { VAULT_DEFS, computeVaultViews, evaluateBookDeck } from "../book-engine";
import { resolveCardLevelDisplay } from "../domain/widgets-engine.ts";
import { useI18n } from "../i18n/react.jsx";
import { playClick, preloadBookVoice } from "../utils/sound";
import "../styles/vault.css";

/* ============================================================================
 * 秘宝金库台 · VAULT DOCK (v4 money UI)
 * One die-cut sticker per vault that sits on an active Book! page: card thumb,
 * short name, a gauge shaped like the vault (pocket cells / fish steps / wine
 * jar / fruit / silver basin), a live countdown and the claimable coins.
 * One big 【领取】 claims every ready vault; the harvest replay itself plays
 * on the Book! rail below (BookDeckDock). Accent: --sun.
 * Numbers are recomputed client-side every second from bookState
 * (computeVaultViews), falling back to the session snapshot.
 * ========================================================================== */

const EMPTY_SET = new Set();
const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

/** mm:ss, or h:mm:ss past an hour. */
export function formatVaultTime(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** 0..1 progress toward the next unit of a timed vault (1 when full). */
export function vaultUnitProgress(view) {
  if (!view || view.kind === "pile" || view.nextInMs == null || !view.intervalMs) return 0;
  if (view.units >= view.maxUnits) return 1;
  const per = Number(view.intervalMs) / (Number(view.speed) || 1);
  return per > 0 ? clamp01(1 - Number(view.nextInMs) / per) : 0;
}

export function isVaultFull(view) {
  if (!view) return false;
  if (view.kind === "pile") return view.maxAmount > 0 && view.amount >= view.maxAmount;
  return view.units >= view.maxUnits;
}

/** Ticks once a second unless the parent already passes a ticking `now`. */
export function useVaultClock(external) {
  const has = external != null && Number.isFinite(Number(external));
  const [own, setOwn] = useState(() => Date.now());
  useEffect(() => {
    if (has) return undefined;
    const t = setInterval(() => setOwn(Date.now()), 1000);
    return () => clearInterval(t);
  }, [has]);
  return has ? Number(external) : own;
}

function snapshotLive(view, now) {
  if (!view) return view;
  const at = view.nextAt ? Date.parse(view.nextAt) : NaN;
  if (!Number.isFinite(at) || view.nextInMs == null) return view;
  return { ...view, nextInMs: Math.max(0, at - now) };
}

/** Live VaultView[] — bookState first (exact), session snapshot as fallback. */
export function useLiveVaultViews({ bookState, adventure, byId, ownedCardIds, altCardIds, now }) {
  return useMemo(() => {
    if (bookState && typeof bookState === "object") {
      try {
        const list = computeVaultViews({
          bookState,
          ownedCardIds: ownedCardIds || EMPTY_SET,
          altCardIds: altCardIds || EMPTY_SET,
          catalogById: byId instanceof Map ? byId : new Map(),
          now,
        });
        if (Number(bookState.schemaVersion) >= 6) {
          return list.map((v) => ({ ...v, level: resolveCardLevelDisplay(v.cardId, bookState).baseLevel }));
        }
        return list;
      } catch {
        /* unexpected shape: use the server snapshot below */
      }
    }
    const list = Array.isArray(adventure?.vaults) ? adventure.vaults : [];
    return list.map((v) => snapshotLive(v, now));
  }, [adventure?.vaults, altCardIds, bookState, byId, now, ownedCardIds]);
}

/* ---------- Gauges: one shape per vault kind ---------- */

function Fill({ axis = "x", value = 0 }) {
  const v = clamp01(value);
  const transform = axis === "y" ? `scaleY(${v})` : axis === "xy" ? `scale(${v})` : `scaleX(${v})`;
  return <span className={`vg-fill is-${axis}`} style={{ transform }} />;
}

function cellState(i, units, charging) {
  if (i < units) return "is-on";
  if (charging && i === units) return "is-next";
  return "";
}

/** Kind-specific gauge for one VaultView (decorative; numbers live next to it). */
export function VaultGauge({ view, compact = false }) {
  if (!view) return null;
  const units = Math.max(0, Number(view.units) || 0);
  const max = Math.max(1, Number(view.maxUnits) || 1);
  const full = isVaultFull(view);
  const charging = Boolean(view.active) && !full && view.kind !== "pile" && view.nextInMs != null;
  const p = charging ? vaultUnitProgress(view) : 0;
  const cls = `vg vg-${view.kind}` + (compact ? " is-compact" : "") + (full ? " is-full" : "");

  if (view.kind === "charges") {
    return (
      <span className={cls} aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <i key={i} className={cellState(i, units, charging)}>
            {charging && i === units && <Fill axis="x" value={p} />}
          </i>
        ))}
      </span>
    );
  }

  if (view.kind === "pond") {
    // Triangular stack: every round adds one more step (5, 10, 15 …).
    return (
      <span className={cls} aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <i key={i} className={cellState(i, units, charging)} style={{ "--h": ((i + 1) / max).toFixed(3) }}>
            {charging && i === units && <Fill axis="y" value={p} />}
          </i>
        ))}
      </span>
    );
  }

  if (view.kind === "wine") {
    const def = VAULT_DEFS[view.cardId] || VAULT_DEFS["006"];
    const top = Math.max(1, Number(view.maxAmount) || def.ladder[def.ladder.length - 1]);
    const ladder = [...def.ladder.slice(0, 6), top];
    const level = Math.min(1, (Math.min(units, 6) + (charging ? p : 0)) / 6);
    return (
      <span className={cls} aria-hidden="true">
        <span className="vg-jar">
          <span className="vg-jar-body">
            <Fill axis="y" value={level} />
          </span>
        </span>
        <span className="vg-days">
          {[1, 2, 3, 4, 5, 6].map((d) => (
            <i
              key={d}
              className={cellState(d - 1, units, charging)}
              style={{ "--h": (Math.max(ladder[d], 1) / top).toFixed(3) }}
            >
              {charging && d - 1 === units && <Fill axis="y" value={p} />}
            </i>
          ))}
        </span>
      </span>
    );
  }

  if (view.kind === "tree") {
    return (
      <span className={cls} aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <i key={i} className={cellState(i, units, charging)}>
            {charging && i === units && <Fill axis="xy" value={p} />}
          </i>
        ))}
      </span>
    );
  }

  // pile: a silver basin that fills up to its cap
  const ratio = view.maxAmount > 0 ? Number(view.amount) / Number(view.maxAmount) : 0;
  return (
    <span className={cls} aria-hidden="true">
      <span className="vg-basin">
        <Fill axis="x" value={ratio} />
      </span>
    </span>
  );
}

const PILE_HINT = { "098": "开出重复卡入盆", "089": "买包征税入库" };

function VaultSticker({ view, card, variant, claimingNow, onInspect }) {
  const { t, tx, lang, cardNameById } = useI18n();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const full = isVaultFull(view);
  const timed = view.kind !== "pile" && view.nextInMs != null;
  const fast = view.active && Number(view.speed) > 1.001;
  const vName = cardNameById(view.cardId, view.name);
  const vProgress = view.progressText ? tx(view.progressText) : "";
  const classes = [
    "vd-vault",
    `is-${view.kind}`,
    view.ready && !view.frozen ? "is-ready" : "",
    full ? "is-full" : "",
    view.frozen ? "is-frozen" : "",
    claimingNow && view.ready && view.active ? "is-claiming" : "",
  ]
    .filter(Boolean)
    .join(" ");

  let status;
  if (view.frozen) status = <span className="vd-hint">{t("放回 Book! 继续")}</span>;
  else if (timed && full) status = <span className="vd-full">{t("已满")}</span>;
  else if (timed) {
    status = (
      <time className="vd-timer">
        <HourglassGlyph size={12} />
        {formatVaultTime(view.nextInMs)}
      </time>
    );
  } else status = <span className="vd-hint">{t(PILE_HINT[view.cardId] || "开包时入账")}</span>;

  return (
    <li className="vd-item">
      <button
        type="button"
        className={classes}
        onClick={() => {
          playClick();
          onInspect?.(card, variant);
        }}
        aria-label={
          t("{name} · {progress} · 可领 {amount} 金币", {
            name: vName,
            progress: vProgress,
            amount: view.amount,
          }) + (view.frozen ? t(" · 已冻结") : "")
        }
      >
        <span className="vd-thumb">
          <img src={thumbURL(view.cardId, variant)} alt="" loading="lazy" draggable="false" />
          <span className="vd-code">{view.cardId}</span>
        </span>
        <span className="vd-body">
          <span className="vd-name">
            <VaultGlyph kind={view.kind} size={15} />
            <b>{vName}</b>
            {view.level > 1 && <em className="vd-lv">Lv.{view.level}</em>}
          </span>
          <VaultGauge view={view} />
          <span className="vd-meta">
            {vProgress && <span className="vd-progress">{vProgress}</span>}
            {status}
            {fast && <span className="vd-speed">×{view.speed}</span>}
          </span>
        </span>
        <span className={"vd-amount gi-coins" + (view.ready && !view.frozen ? " is-ready" : "")}>
          <Coin size="sm" />
          {Number(view.amount || 0).toLocaleString(locale)}
        </span>
      </button>
    </li>
  );
}

export default function VaultDock({
  session = null,
  adventure = null,
  bookState = null,
  byId = null,
  ownedCardIds = null,
  altCardIds = null,
  now = null,
  claiming = false,
  tutorialStep = null,
  onClaim = null,
  onOpenBook = null,
  onInspectCard = null,
}) {
  const { t, lang } = useI18n();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const clock = useVaultClock(now);
  const book = bookState || session?.bookState || null;
  const adv = adventure || session?.adventure || null;
  const views = useLiveVaultViews({ bookState: book, adventure: adv, byId, ownedCardIds, altCardIds, now: clock });

  const active = views.filter((v) => v.active);
  const frozen = views.filter((v) => !v.active);
  const claimable = active.filter((v) => Number(v.amount) > 0);
  const ready = claimable.length > 0;
  const empty = active.length === 0;

  // Expected payout: re-run the deterministic preview only when a vault's
  // claimable amount changes (not every tick).
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const signature = views.map((v) => `${v.cardId}:${v.active ? 1 : 0}:${v.amount}`).join("|");
  const wallet = Number(session?.coins) || 0;
  const preview = useMemo(() => {
    if (book && typeof book === "object") {
      try {
        return evaluateBookDeck({
          bookState: book,
          ownedCardIds: ownedCardIds || EMPTY_SET,
          altCardIds: altCardIds || EMPTY_SET,
          catalogById: byId instanceof Map ? byId : new Map(),
          walletCoins: wallet,
          now: clockRef.current,
        }).harvestPreview;
      } catch {
        /* fall back to the session preview */
      }
    }
    return adv?.harvestPreview || null;
  }, [signature, book, ownedCardIds, altCardIds, byId, wallet, adv?.harvestPreview]); // eslint-disable-line react-hooks/exhaustive-deps

  const expected = Math.max(
    0,
    Math.round(
      Number(preview?.expectedCoins) > 0
        ? Number(preview.expectedCoins)
        : claimable.reduce((sum, v) => sum + (Number(v.amount) || 0), 0),
    ),
  );
  const soonest = active
    .filter((v) => v.kind !== "pile" && v.nextInMs != null && !isVaultFull(v))
    .reduce((min, v) => (min == null || v.nextInMs < min ? v.nextInMs : min), null);

  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => {
    if (!failed) return undefined;
    const t = setTimeout(() => setFailed(false), 3200);
    return () => clearTimeout(t);
  }, [failed]);

  const busy = Boolean(claiming) || pending;
  const guided = tutorialStep === "harvest" && !empty;

  async function handleClaim(event) {
    const el = event.currentTarget;
    if (!ready || busy) return;
    setPending(true);
    setFailed(false);
    try {
      await onClaim?.(el);
    } catch {
      if (alive.current) setFailed(true);
    } finally {
      if (alive.current) setPending(false);
    }
  }

  const openBook = () => {
    playClick();
    preloadBookVoice();
    onOpenBook?.();
  };

  if (session && session.authenticated === false) return null;

  const variantOf = (id) => (altCardIds?.has?.(id) ? "alt" : "normal");
  const cardOf = (v) => (byId instanceof Map ? byId.get(v.cardId) : null) || { id: v.cardId, name: v.name };

  return (
    <section
      className={["vault-dock", ready ? "is-ready" : "", empty ? "is-empty" : "", busy ? "is-busy" : ""]
        .filter(Boolean)
        .join(" ")}
      aria-label={t("秘宝金库")}
    >
      <header className="vd-head">
        <span className="gi-eyebrow">VAULTS</span>
        <h2 className="gi-title">{t("秘宝金库")}</h2>
      </header>

      {empty ? (
        <div className="vd-empty">
          <span className="vd-empty-glyph" aria-hidden="true">
            <VaultGlyph kind="charges" size={26} />
          </span>
          <p>{t("把金库卡放进 Book! 才会攒钱")}</p>
          <button type="button" className="gi-btn gi-btn--sm" onClick={openBook} onPointerEnter={preloadBookVoice}>
            {t("去 Book!")}
          </button>
        </div>
      ) : (
        <div className="vd-claim">
          {guided && (
            <span className="vd-guide">
              <GuideHint text={t("领取第一笔金币")} arrow="down" />
            </span>
          )}
          <button
            type="button"
            className={guideClass(guided, "gi-btn gi-btn--lg vd-claim-btn" + (ready && !busy ? " is-ready" : ""))}
            disabled={!ready || busy}
            onClick={handleClaim}
            aria-label={ready ? t("领取全部金库，预计 {coins} 金币", { coins: expected }) : t("金库还在积蓄")}
          >
            <span className="vd-claim-main">{busy ? t("开库中…") : ready ? t("领取") : t("还在积蓄")}</span>
            <span className="vd-claim-sub">
              {ready ? (
                <>
                  {t("预计")} <Coin size="sm" />
                  <b>{expected.toLocaleString(locale)}</b>
                </>
              ) : soonest != null ? (
                <>
                  <HourglassGlyph size={12} />
                  <time>{formatVaultTime(soonest)}</time>
                </>
              ) : (
                t("拆包推进")
              )}
            </span>
          </button>
          {failed && (
            <span className="vd-error" role="alert">
              {t("没领到，再点一次")}
            </span>
          )}
        </div>
      )}

      {views.length > 0 && (
        <ul className="vd-rail" aria-label={t("Book! 里的金库")}>
          {[...active, ...frozen].map((v) => (
            <VaultSticker
              key={v.cardId}
              view={v}
              card={cardOf(v)}
              variant={variantOf(v.cardId)}
              claimingNow={busy}
              onInspect={onInspectCard}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
