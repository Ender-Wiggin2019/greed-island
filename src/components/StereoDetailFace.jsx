import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/react.jsx";
import ParallaxCardFace from "./ParallaxCardFace.tsx";
import StereoThumbnail from "./StereoThumbnail";
import { decodeOpeningImage, isOpeningAssetWarm } from "../utils/opening-assets.js";
import { stereoImageUrls } from "../utils/stereo-images.js";
import { stereoAction } from "../utils/stereo-motion.js";

// The inspector has already decoded this print. Both sides share its three
// images and the live side supplies the camera for the reference print.
export function StereoComparison({ card, asset }) {
  const { t, tx } = useI18n();
  const rig = useRef({});
  const action = stereoAction(card.id);
  return (
    <>
      <div className="stereo-comparison-grid">
        <section>
          <h3>{t("仅视差")}</h3>
          <ParallaxCardFace card={card} asset={asset} motionEnabled={false} comparison={rig} />
        </section>
        <section>
          <h3>{t("视差＋动效")}</h3>
          <ParallaxCardFace card={card} asset={asset} showcase="detail" comparison={rig} />
        </section>
      </div>
      <p>{t("拖动任一卡面同步视角，轻点{action}。", { action: tx(action || "") })}</p>
    </>
  );
}

// A receipt already holds its three decoded images. For direct inspection,
// leave the print in place until every plane of this one card is ready.
// No gallery-wide cache of full-resolution bitmaps.
export default function StereoDetailFace({ card, asset, flipped }) {
  const { t } = useI18n();
  const [status, setStatus] = useState(() =>
    Object.values(stereoImageUrls(asset)).every(isOpeningAssetWarm) ? "ready" : "loading",
  );
  useEffect(() => {
    if (status !== "loading") return;
    const controller = new AbortController();
    const { signal } = controller;
    const urls = Object.values(stereoImageUrls(asset));
    Promise.all(urls.map(url => decodeOpeningImage(url, { signal }))).then(
      () => { if (!signal.aborted) setStatus("ready"); },
      () => { if (!signal.aborted) setStatus("error"); },
    );
    return () => controller.abort();
  }, [asset, status]);

  if (status === "ready") return <ParallaxCardFace card={card} asset={asset} flipped={flipped} showcase="detail" />;
  return (
    <div className="stereo-still" aria-busy={status === "loading"}>
      <StereoThumbnail cardId={card.id} />
      {status === "error" && (
        <button className="gi-btn gi-btn--paper gi-btn--sm" onClick={() => setStatus("loading")} type="button">
          {t("重新加载立体卡面")}
        </button>
      )}
    </div>
  );
}
