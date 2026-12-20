import React, { useEffect, useRef, useState } from "react";
import { CHARACTER_ISLAND_NAMES } from "../island-pass.js";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound.js";

export default function ArrivalNamePicker({ name, profileName, onPick, trigger }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const list = useRef(null);
  const options = profileName && !CHARACTER_ISLAND_NAMES.includes(profileName)
    ? [profileName, ...CHARACTER_ISLAND_NAMES]
    : CHARACTER_ISLAND_NAMES;
  const display = (option) => option === profileName ? option : t(option);

  useEffect(() => {
    if (!open) return;
    const selected = list.current.querySelector('[aria-selected="true"]');
    selected?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current.focus();
  }

  function handleListKey(event) {
    const choices = Array.from(list.current.querySelectorAll('[role="option"]'));
    const active = choices.indexOf(event.target);
    let next;
    switch (event.key) {
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      case "ArrowDown":
        next = (active + 1) % choices.length;
        break;
      case "ArrowUp":
        next = (active - 1 + choices.length) % choices.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = choices.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    choices[next]?.focus();
  }

  return (
    <div className="gi-arrival-name-picker" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button type="button" id="arrival-player" className="gi-arrival-name-trigger" ref={trigger}
        aria-labelledby="arrival-name-label arrival-name-value" aria-describedby="arrival-hint"
        aria-expanded={open} aria-haspopup="listbox" aria-controls={open ? "arrival-names" : undefined}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          setOpen(true);
        }}
        onClick={() => { playClick(); setOpen((shown) => !shown); }}>
        <bdi id="arrival-name-value">{display(name)}</bdi>
      </button>
      {open && (
        <div id="arrival-names" ref={list} className="gi-arrival-name-menu" role="listbox"
          aria-labelledby="arrival-name-label" onKeyDown={handleListKey}>
          {options.map((option) => (
            <button key={option} role="option" type="button" tabIndex={-1} aria-selected={name === option}
              onClick={() => { playClick(); onPick(option); close(); }}>
              <bdi>{display(option)}</bdi>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
