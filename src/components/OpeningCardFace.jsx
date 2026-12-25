import React from "react";
import CardFace from "./CardFace";
import OpeningStereoFace from "./OpeningStereoFace";

// The shop fan and the reward theater have different controls and timing,
// but render the same print, including the three layers of a stereo card.
export default function OpeningCardFace({
  item, index, progress, quality, motionEnabled, showcase, compact = true,
  openingArt, lite = false, autoShimmer = false,
}) {
  if (item.stereoAsset) {
    return (
      <OpeningStereoFace
        card={item.card}
        asset={item.stereoAsset}
        index={index}
        progress={progress}
        quality={quality}
        revealMode="materialize"
        motionEnabled={motionEnabled}
        showcase={showcase}
        depthIntensity={1.05}
        foilIntensity={1.0}
        className="opening-stereo-face"
      />
    );
  }
  return (
    <CardFace
      card={item.card}
      variant={item.entry.variant}
      openingArt={openingArt}
      lite={lite}
      tilt={motionEnabled}
      showcase={showcase}
      autoShimmer={autoShimmer}
      idleWobble={false}
      compact={compact}
      phase={index * 1.15}
    />
  );
}
