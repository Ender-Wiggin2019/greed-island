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

export default function CardImage(props) {
  const { card, variant, asset = "display", thumbnail = false } = props;
  return <CardImageResource key={[card.id, variant, asset, thumbnail].join(":")} {...props} />;
}

function CardImageResource({
  card,
  variant,
  thumbnail = false,
  /** One of display, thumb, or source; display is the UI default. */
  asset = "display",
  className = "",
}) {
  const { t } = useI18n();
  const [failed, setFailed] = useState([]);
  const [displayReady, setDisplayReady] = useState(false);
  const urls = useMemo(() => ({
    display: cardArtURL(card.id, variant, "display"),
    thumb: cardArtURL(card.id, variant, "thumb"),
    source: cardArtURL(card.id, variant, "source"),
    primary: thumbnail
      ? cardArtURL(card.id, variant, "thumb")
      : cardArtURL(card.id, variant, asset),
  }), [asset, card.id, thumbnail, variant]);

  // A card opened from the book can keep its already-decoded thumb visible
  // while the 896 px display image decodes. Opening cards are different: the
  // purchase-scoped preloader retains the exact URL chosen for the fan.
  const showThumbPlaceholder = !thumbnail && asset === "display" &&
    !displayReady && !failed.length &&
    !hasWarmCardPreview(urls.display) &&
    hasWarmCardPreview(urls.thumb) &&
    !isOpeningAssetWarm(urls.display);

  const candidates = useMemo(() => {
    // A display failure gets one cheap 480 px chance before falling back to
    // the 2048 px source. The browser only requests the next candidate after
    // an error, so this does not eagerly fetch hidden duplicates.
    const values = thumbnail || asset === "thumb"
      ? [urls.thumb, urls.display, urls.source]
      : asset === "source"
        ? [urls.source, urls.thumb, urls.display]
        : [urls.primary, urls.thumb, urls.source];
    return [...new Set(values)];
  }, [asset, thumbnail, urls]);

  const src = showThumbPlaceholder ? urls.thumb : candidates.find(url => !failed.includes(url));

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

  if (!src)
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
      onError={() => setFailed(previous => previous.includes(src) ? previous : [...previous, src])}
    />
  );
}
