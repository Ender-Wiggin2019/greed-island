import React, { createContext, useContext, useEffect, useState } from "react";

export const frameOptions = [
  { id: "illustrated", label: "插画边框" },
  { id: "ui", label: "UI 边框" },
];

const key = "greed-island:v2:card-frame";
const FrameContext = createContext({ frame: "illustrated" });

function parseFrame(value) {
  return value === "ui" ? "ui" : "illustrated";
}

function readFrame() {
  try {
    return parseFrame(window.localStorage.getItem(key));
  } catch {
    return "illustrated";
  }
}

export function CardFrameProvider({ children }) {
  const [frame, setFrame] = useState(readFrame);

  useEffect(() => {
    function sync(event) {
      if (event.key === key || event.key === null) setFrame(readFrame());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function chooseFrame(next) {
    const choice = parseFrame(next);
    setFrame(choice);
    try {
      window.localStorage.setItem(key, choice);
    } catch {
      // The current tab still honors the choice when browser storage is unavailable.
    }
  }

  return <FrameContext.Provider value={{ frame, chooseFrame }}>{children}</FrameContext.Provider>;
}

export function useCardFrame() {
  return useContext(FrameContext);
}
