import React from "react";
import ActivationPage from "../../../../shared/ui/ActivationPage.jsx";
import { Coin } from "./Pack";
import { KeyCodeGlyph, ShieldLockGlyph } from "./IslandGlyphs";
import { getGameMode, previewRecoveryCode, redeemRecoveryCode } from "../storage/game-api";
import { summarizeProgress } from "../storage/memory-code";
import { playClick, playCoinClaim, playGainMaterialize } from "../utils/sound";

const SOUNDS = { click: playClick, coin: playCoinClaim, gain: playGainMaterialize };

export default function RecoveryPage({ session = null, collection = [], onRecovered = null }) {
  return (
    <ActivationPage
      session={session}
      collection={collection}
      onRecovered={onRecovered}
      isLocal={getGameMode() === "local"}
      previewRecoveryCode={previewRecoveryCode}
      redeemRecoveryCode={redeemRecoveryCode}
      summarizeProgress={summarizeProgress}
      Coin={Coin}
      KeyCodeGlyph={KeyCodeGlyph}
      ShieldLockGlyph={ShieldLockGlyph}
      sounds={SOUNDS}
    />
  );
}
