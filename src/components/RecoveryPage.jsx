import React from "react";
import ActivationPage from "../../shared/ui/ActivationPage.jsx";
import { useI18n } from "../i18n/react.jsx";
import { Coin, Coins } from "./Coin";
import { CoinText } from "./CoinText";
import { KeyCodeGlyph, ShieldLockGlyph } from "./IslandGlyphs";
import { getGameMode, previewRecoveryCode, redeemRecoveryCode } from "../storage/game-api";
import { summarizeProgress } from "../storage/memory-code";
import { playClick, playCoinClaim, playGainMaterialize } from "../utils/sound";

const SOUNDS = { click: playClick, coin: playCoinClaim, gain: playGainMaterialize };

// Book! shows every amount as coin + number (tier labels arrive as "… · 150 J").
const formatCoins = (n) => <Coins value={n} />;
const formatTierLabel = (label) => <CoinText text={label} />;

/* `onRedeemed(res, buttonEl)` launches the coin reward from the redeem button. */
export default function RecoveryPage({ session = null, collection = [], onRecovered = null, onRedeemed = null }) {
  const { lang } = useI18n();
  return (
    <ActivationPage
      lang={lang}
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
      formatCoins={formatCoins}
      formatTierLabel={formatTierLabel}
      onRedeemed={onRedeemed}
    />
  );
}
