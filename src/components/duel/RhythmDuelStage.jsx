import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import RhythmApp from "../../../experiments/nen-flow/RhythmApp.jsx";
import ArenaApp from "../../../experiments/nen-arena/ArenaApp.jsx";
import arenaCss from "../../../experiments/nen-arena/styles.css?inline";
import { opponentAlias } from "../../../experiments/nen-arena/catchup.js";
import { resumeTrial } from "../../domain/nen-session.js";
import { nenEncounter } from "./NenEncounter.jsx";
import scoreCss from "../../../experiments/nen-flow/style.css?inline";
import tokens from "../../styles/tokens.css?inline";
import battleCss from "../../styles/adventure-battle.css?inline";
import { acquireScrollLock } from "../../utils/scroll-lock.js";
import { suspendIslandMusic } from "../../utils/sound.js";
import { recoverRhythmAction } from "./rhythm-recovery.js";

// Reuse the portable stage verbatim. Keep its fullscreen layout, animations,
// and input buttons out of the book/shop's CSS and tab order.
function Stage({ onAction, profile, match, onArena, allowPractice, ...props }) {
  const dialog = useRef(null);
  const [training, setTraining] = useState(false);
  const hasDreamMirror = Boolean(profile?.dreamMirror);
  const practiceStageId =
    training && props.battle && hasDreamMirror
      ? opponentAlias[props.battle.npcId] || props.battle.npcId
      : props.stageId;
  const practiceEntry =
    training && props.battle && hasDreamMirror
      ? "brief"
      : props.entry;
  useLayoutEffect(() => {
    const el = dialog.current;
    const releaseScroll = acquireScrollLock();
    const releaseMusic = suspendIslandMusic();
    el.showModal();
    return () => {
      el.close();
      releaseScroll();
      releaseMusic();
    };
  }, []);
  return (
    <>
      <style>{tokens + "\n" + scoreCss + "\n" + arenaCss + "\n" + battleCss + "\n" + stageStyle}</style>
      <dialog
        className="live-stage"
        aria-label={props.battle && !training ? "节奏对决" : "念力修行"}
        ref={dialog}
        onCancel={(e) => e.preventDefault()}
      >
        {training || !props.battle ? (
          <ArenaApp
            key="practice"
            entry={practiceEntry}
            stageId={practiceStageId}
            initialProfile={profile}
            host={{
              call: onArena,
              match,
              resume: resumeTrial,
              exit: props.battle ? () => setTraining(false) : props.onClose,
              exitLabel: props.battle ? "回到备战" : "返回小岛",
            }}
            initialMuted={props.initialMuted}
          />
        ) : (
          <RhythmApp
            key="battle"
            nen={nenEncounter}
            {...props}
            dreamMirror={hasDreamMirror}
            onPractice={allowPractice ? () => setTraining(true) : undefined}
            onAction={(payload, from) =>
              onAction(payload, from, {
                quiet: true,
                recover: (session) => recoverRhythmAction(payload, session),
              })
            }
          />
        )}
      </dialog>
    </>
  );
}

const stageStyle = `
.live-stage {
  inset:0; margin:0; padding:0; border:0; width:100%; height:100%;
  max-width:none; max-height:none; overflow:hidden; overscroll-behavior:none;
  font:500 16px/1.45 var(--font-body); color:var(--cream); background:var(--night-950);
}
.live-stage::backdrop { background:var(--night-950); }
`;

export default function RhythmDuelStage(props) {
  const host = useRef(null);
  const [shadow, setShadow] = useState(null);
  useLayoutEffect(() => {
    const node = host.current;
    setShadow(node.shadowRoot || node.attachShadow({ mode: "open" }));
  }, []);
  return (
    <div className="gi-rhythm-host" ref={host}>
      {shadow && createPortal(<Stage {...props} />, shadow)}
    </div>
  );
}
