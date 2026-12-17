import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import RhythmApp from "../../../experiments/nen-flow/RhythmApp.jsx";
import { createPractice } from "../../../experiments/nen-flow/practice.js";
import scoreCss from "../../../experiments/nen-flow/style.css?inline";
import tokens from "../../styles/tokens.css?inline";
import { acquireScrollLock } from "../../utils/scroll-lock.js";
import { suspendIslandMusic } from "../../utils/sound.js";
import { recoverRhythmAction } from "./rhythm-recovery.js";

// Reuse the portable stage verbatim. Keep its fullscreen layout, animations,
// and input buttons out of the book/shop's CSS and tab order.
function Stage({ byId, onAction, ...props }) {
  const dialog = useRef(null);
  const [training, setTraining] = useState(false);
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
      <style>{tokens + "\n" + scoreCss + "\n" + stageStyle}</style>
      <dialog className="live-stage" aria-label="节奏对决" ref={dialog} onCancel={(e) => e.preventDefault()}>
        {training ? (
          <RhythmApp
            key="practice"
            createPractice={(stage) => createPractice(stage, byId)}
            onExitPractice={() => setTraining(false)}
            initialMuted={props.initialMuted}
          />
        ) : (
          <RhythmApp
            key="battle"
            {...props}
            onPractice={() => setTraining(true)}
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
