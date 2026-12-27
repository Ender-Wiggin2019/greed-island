import { useEffect, useMemo, useState } from "react";
import { endingProgress, pendingEnding } from "../domain/endings.js";

// Eligibility is derived on every load, including for old complete saves.
// "Later" only defers this visit. Only book/ending persists a completion.
export function useEndingCeremony(session, available) {
  const owner = session?.user?.id;
  const book = session?.bookState;
  const progress = useMemo(() => endingProgress(book ?? {}), [book]);
  const saved = book?.endings;
  const pending = pendingEnding(progress, saved);
  const [stage, setStage] = useState(null);
  const [later, setLater] = useState(null);
  const active = stage && stage.owner === owner ? stage.kind : null;
  const deferred = later?.owner === owner && later?.kind === pending;

  useEffect(() => {
    setStage(null);
    setLater(null);
  }, [owner]);

  useEffect(() => {
    if (!owner || !pending || active || !available || deferred) return;
    let timer;
    function enterWhenFree() {
      // A reward sheet can unmount directly, without a DOM close event.
      if (document.hidden || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) {
        timer = setTimeout(enterWhenFree, 450);
        return;
      }
      setStage({ owner, kind: pending });
    }
    timer = setTimeout(enterWhenFree, 450);
    return () => clearTimeout(timer);
  }, [owner, pending, available, active, deferred]);

  return {
    active, progress, saved,
    open: kind => setStage({ owner, kind }),
    close: () => {
      if (active === pending) setLater({ owner, kind: active });
      setStage(null);
    },
  };
}
