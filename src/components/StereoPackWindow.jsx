import React, { useEffect, useRef, useState } from "react";
import { assetUrl } from "../../shared/pwa/assets.js";
import { STEREO_FULL_ART_PACK_ID } from "../utils/parallax-cards.ts";
import { PACK_CLIP, STEREO_PACK_PLANES } from "../utils/stereo-pack.js";
import { waitForImageElement } from "../utils/decode-image-element.js";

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
    const node = frame.current;
    if (!node) return () => { live = false; };
    setReady(false);
    const images = [...node.querySelectorAll("img")];
    Promise.all(images.map(image => waitForImageElement(image))).then(() => {
      if (live) setReady(true);
    }).catch(() => { /* Keep the complete, flat foil print. */ });
    return () => { live = false; };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <span ref={frame} className="stereo-window" data-ready={ready}
      style={{ clipPath: PACK_CLIP }} aria-hidden="true">
      {STEREO_PACK_PLANES.map(({ name, width, height, travelX, travelY }) => {
        const src = assetUrl(`/art/shop-v3/${STEREO_FULL_ART_PACK_ID}-${name}.webp`);
        const travel = { "--travel-x": `${travelX / 1024 * 100}%`, "--travel-y": `${travelY / 1536 * 100}%` };
        return (
          <React.Fragment key={name}>
            <img className={`stereo-window-${name}`} style={travel} src={src}
              alt="" width={width} height={height} decoding="async" fetchPriority="low" draggable={false} />
            {/* Wait for a decoded plate so a missing CSS mask cannot retry on every tilt. */}
            {ready && name === "title" && (
              <span className="stereo-title-glint" style={{ ...travel, "--title-mask": `url("${src}")` }} />
            )}
          </React.Fragment>
        );
      })}
    </span>
  );
}
