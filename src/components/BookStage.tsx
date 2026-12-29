import React from "react";
import BookStageImpl from "./BookStage.jsx";
import type { BookPresetId } from "../domain/types.ts";

export interface BookStageProps {
  session: Record<string, unknown> | null;
  cards?: Array<Record<string, unknown>>;
  owned?: Map<string, number>;
  ownedCardIds?: Set<string>;
  coins?: number;
  inspecting?: boolean;
  focus?: "battle" | "collection";
  onSaveDeck?: (
    deck: string[],
    meta?: {
      presetId?: BookPresetId;
      presetName?: string;
      enforceCooldown?: boolean;
      /** Save an inactive preset without replacing the live Book! deck. */
      activatePreset?: boolean;
    },
  ) => Promise<unknown> | void;
  onRenamePreset?: (presetId: BookPresetId, name: string) => Promise<unknown> | void;
  onSetDuelPreset?: (presetId: BookPresetId) => Promise<unknown> | void;
  onBindCushion?: (creatureId: string | null) => Promise<unknown> | void;
  onViewEndingCard?: () => void;
  onTriggerGmToy?: (cardId: string) => Promise<unknown> | void;
  onUpdateCardAffix?: (cardId: string, equipped: string[]) => Promise<unknown> | void;
  onInspectCard?: (card: Record<string, unknown>, variant: string, draft?: {
    deck: string[];
    toggle: (cardId: string, include: boolean) => void;
  }) => void;
  onClose?: () => void;
  adventure?: Record<string, unknown> | null;
  tutorialStep?: string;
  tutorialStage?: string;
  guideNewCardIds?: string[];
  focusCardId?: string | null;
  onConsumeFocusCard?: () => void;
  onReadNewBookCard?: (cardId: string) => void;
  onSever?: (cardId: string, on: boolean) => Promise<unknown> | void;
  onTutorialBack?: () => void;
}

const TypedBookStage = BookStageImpl as unknown as React.ComponentType<BookStageProps>;

export default function BookStage(props: BookStageProps) {
  return <TypedBookStage {...props} />;
}
