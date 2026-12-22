import React, { useCallback, useSyncExternalStore } from "react";
import ParallaxCardFace from "./ParallaxCardFace.tsx";

/* The layer assembly advances every animation frame. Keeping its progress out
 * of the stage's state means one card re-renders per frame, not the whole
 * opening stage with its broadcast panel, particles and haul list. */
export function createStereoProgress() {
  let values = {};
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn());
  return {
    get: (index) => values[index] ?? 0,
    set(index, value) {
      if (values[index] === value) return;
      values = { ...values, [index]: value };
      emit();
    },
    reset(next = {}) {
      values = next;
      emit();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export default function OpeningStereoFace({ index, progress, ...props }) {
  const read = useCallback(() => progress.get(index), [index, progress]);
  const value = useSyncExternalStore(progress.subscribe, read, read);
  return <ParallaxCardFace {...props} revealProgress={value} />;
}
