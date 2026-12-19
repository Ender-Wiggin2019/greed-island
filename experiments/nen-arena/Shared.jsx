import React, { useEffect, useRef } from "react";
import { ArenaGlyph as Glyph, NenGlyph, SoundGlyph } from "../../src/components/IslandGlyphs.jsx";
import { BASE, SKILLS, SEQUENCES, responses } from "./roster.js";
import { portraits, moodsFor, biskyPoses } from "./art.js";

export function Face({ who, frame = 0, pose, digit, className = "", children }) {
  const [sheet, slot, label] = biskyPoses[pose] ?? [portraits[who.face], frame, moodsFor(who.face)[frame]];
  const cols = pose ? 2 : 4;
  return (
    <span
      role="img"
      aria-label={who.name + " · " + label + (digit == null ? "" : " · 指尖的气显出 " + digit)}
      className={"na-face " + className}
      data-face={who.face}
      data-mood={pose ? undefined : frame}
      data-pose={pose}
    >
      <i
        style={{
          backgroundImage: "url(" + sheet + ")",
          backgroundSize: cols * 100 + "% 200%",
          backgroundPosition: ((slot % cols) * 100) / (cols - 1) + "% " + (slot >= cols ? 100 : 0) + "%",
        }}
      />
      {children}
    </span>
  );
}

export function Sound({ app }) {
  return (
    <button
      className="na-icon"
      title="音乐和音效 (M)"
      onClick={app.mute}
      aria-label={app.state.muted ? "开启声音" : "关闭声音"}
    >
      <SoundGlyph muted={app.state.muted} size={23} />
    </button>
  );
}
export function Primary({ children, onClick, action }) {
  return (
    <button data-action={action} className="na-primary" onClick={onClick}>
      {children}
      <Glyph name="arrow" size={23} />
    </button>
  );
}
export function Skill({ id, short = false }) {
  return (
    <span className={"na-skill tone-" + id}>
      <Glyph name={id} size={20} />
      <strong>{SKILLS[id].name}</strong>
      {!short && <small>{SKILLS[id].what}</small>}
    </span>
  );
}
export function Recipe({ skill }) {
  return (
    <span className="na-recipe">
      {SEQUENCES[skill].map((id, i) => (
        <React.Fragment key={i}>
          {i > 0 && <NenGlyph name="next" size={14} />}
          <Skill id={id} short />
        </React.Fragment>
      ))}
    </span>
  );
}

export function Reference({ stage }) {
  return (
    <div className="na-reference">
      <p className="na-defense-note">
        {stage.moves.some((m) => m.power === 2)
          ? "1 攻用缠，2 攻用坚。缠耗 1 格，只挡重击的一半。坚耗 2 格。接住重击返 1 格。"
          : "缠能挡 1 攻。"}
        两招之间回 1 格念气。
      </p>
      {responses(stage).map((group) => (
        <div key={group.name}>
          <span>{group.tells.join("、")}</span>
          {group.name !== SKILLS[group.skill].name || SEQUENCES[group.skill].length > 1 ? (
            <b>{group.name}</b>
          ) : null}
          <span className="na-inputs">
            <Recipe skill={group.skill} />
            {BASE[group.skill] && <kbd>{BASE[group.skill].key}</kbd>}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Panel({ children, label, close, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={"na-modal na-paper" + (wide ? " wide" : "")}
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="na-modal-head">
        <h2>{label}</h2>
        <button className="na-icon" aria-label="关闭" onClick={close}>
          <NenGlyph name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
