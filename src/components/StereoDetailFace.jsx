import React, { useEffect, useState } from "react";
import ParallaxCardFace from "./ParallaxCardFace.tsx";
import StereoThumbnail from "./StereoThumbnail";
import { decodeOpeningImage, isOpeningAssetWarm } from "../utils/opening-assets.js";
import { stereoImageUrls } from "../utils/stereo-images.js";

// A receipt already holds its three decoded images. For direct inspection,
// leave the print in place until every plane of this one card is ready.
// No gallery-wide cache of full-resolution bitmaps.
export default function StereoDetailFace({ card, asset, flipped }) {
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

  if (status === "ready") return <ParallaxCardFace card={card} asset={asset} flipped={flipped} />;
  return (
    <div className="stereo-still" aria-busy={status === "loading"}>
      <StereoThumbnail cardId={card.id} />
      {status === "error" && (
        <button className="gi-btn gi-btn--paper gi-btn--sm" onClick={() => setStatus("loading")} type="button">
          重新加载立体卡面
        </button>
      )}
    </div>
  );
}
