import React, { useEffect, useMemo, useState } from "react";
import { ImageOff } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { cardArtURL } from "../game";
import { isOpeningAssetWarm } from "../utils/opening-assets";
import {
  hasWarmCardPreview,
  markCardPreviewReady,
  warmCardPreview,
} from "../utils/card-previews";

export default function CardImage({
  card,
  variant,
  thumbnail = false,
  /** One of display, thumb, or source; display is the UI default. */
  asset = "display",
  className = "",
}) {
  const { t } = useI18n();
  const [failed, setFailed] = useState("");
  const [displayReady, setDisplayReady] = useState(false);
  const urls = useMemo(() => ({
    display: cardArtURL(card.id, variant, "display"),
    thumb: cardArtURL(card.id, variant, "thumb"),
    primary: thumbnail
      ? cardArtURL(card.id, variant, "thumb")
      : cardArtURL(card.id, variant, asset),
    fallback: thumbnail || asset === "display"
      ? cardArtURL(card.id, variant, thumbnail ? "display" : "source")
      : cardArtURL(card.id, variant, "source"),
  }), [asset, card.id, thumbnail, variant]);

  // A card opened from the book can keep its already-decoded thumb visible
  // while the 704 px display image decodes. Opening cards are different: the
  // purchase-scoped preloader retains their exact display URL, so they mount
  // display art directly and never fetch an unknown thumb.
  const showThumbPlaceholder = !thumbnail && asset === "display" &&
    !displayReady &&
    !hasWarmCardPreview(urls.display) &&
    hasWarmCardPreview(urls.thumb) &&
    !isOpeningAssetWarm(urls.display);

  const candidates = useMemo(() => {
    const values = showThumbPlaceholder
      ? [urls.thumb, urls.display, urls.fallback]
      : [urls.primary, urls.fallback];
    return [...new Set(values)];
  }, [showThumbPlaceholder, urls]);

  const failedIndex = candidates.indexOf(failed);
  const src = candidates[Math.min(failedIndex + 1, candidates.length - 1)];

  useEffect(() => {
    setFailed("");
    setDisplayReady(false);
  }, [asset, card.id, thumbnail, variant]);

  useEffect(() => {
    if (!showThumbPlaceholder) return undefined;
    let active = true;
    // Decode off-DOM, then the normal <img> swaps to the same URL. This keeps
    // the thumb visible through the entire decode and avoids a blank frame.
    warmCardPreview(urls.display, "high").then(
      () => {
        if (active) {
          markCardPreviewReady(urls.display);
          setDisplayReady(true);
        }
      },
      () => {
        // Keep the thumb in place on a transient display failure. The helper
        // removes failed entries, so a later intent can retry cleanly.
      },
    );
    return () => {
      active = false;
    };
  }, [showThumbPlaceholder, urls.display]);

  if (failedIndex === candidates.length - 1)
    return (
      <span className={className + " art-unavailable"}>
        <ImageOff size={17} />
        {t("插画暂不可用")}
      </span>
    );

  return (
    <img
      className={className}
      src={src}
      alt={card.name + (variant === "alt" ? t(" · 全幅异画") : t(" · 通常版"))}
      loading={thumbnail ? "lazy" : "eager"}
      decoding="async"
      fetchPriority={thumbnail || showThumbPlaceholder ? "low" : "high"}
      onLoad={() => markCardPreviewReady(src)}
      onError={() => setFailed(src)}
    />
  );
}
