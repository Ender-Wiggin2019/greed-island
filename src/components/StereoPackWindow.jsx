import React, { useEffect, useRef, useState } from "react";
import { assetUrl } from "../../shared/pwa/assets.js";
import { STEREO_FULL_ART_PACK_ID } from "../utils/parallax-cards.ts";

const planes = ["far", "mid", "near"];

// The normal print is the complete scene at rest. Never put an optional
// animation on the critical path for a purchase, or show a half-loaded whale.
export default function StereoPackWindow() {
  const frame = useRef(null);
  const [ready, setReady] = useState(false);
  const [motion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)"));
  const [reduced, setReduced] = useState(motion.matches);
  useEffect(() => {
    const update = () => setReduced(motion.matches);
    motion.addEventListener("change", update);
    return () => motion.removeEventListener("change", update);
  }, [motion]);

  const enabled = !reduced && !navigator.connection?.saveData && !/(^|-)2g$/.test(navigator.connection?.effectiveType || "");
  useEffect(() => {
    if (!enabled) {
      setReady(false);
      return;
    }
    let live = true;
    const images = [...frame.current.querySelectorAll("img")];
    Promise.all(images.map(image => image.decode())).then(() => {
      if (live) setReady(true);
    }).catch(() => { /* Keep the complete, flat foil print. */ });
    return () => { live = false; };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <span ref={frame} className="stereo-window" data-ready={ready} aria-hidden="true">
      {planes.map(plane => (
        <img key={plane} className={`stereo-window-${plane}`}
          src={assetUrl(`/art/shop-v3/${STEREO_FULL_ART_PACK_ID}-${plane}.webp`)}
          alt="" width="528" height="440" decoding="async" fetchPriority="low" draggable={false} />
      ))}
    </span>
  );
}
