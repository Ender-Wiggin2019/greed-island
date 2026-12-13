import React, { useEffect, useRef, useState } from "react";
import { subscribeFlyFx, type FlyRewardEvent } from "../utils/fly-fx.ts";

interface ActiveFlight extends FlyRewardEvent {
  createdAt: number;
}

const FLIGHT_DURATION_MS = 760;

export default function FlyFxLayer() {
  const [flights, setFlights] = useState<ActiveFlight[]>([]);
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeFlyFx((ev) => {
      const item: ActiveFlight = { ...ev, createdAt: Date.now() };
      setFlights((prev) => [...prev.slice(-14), item]);
      window.setTimeout(() => {
        setFlights((prev) => prev.filter((f) => f.id !== ev.id));
      }, FLIGHT_DURATION_MS + 60);
    });
  }, []);

  useEffect(() => {
    const el = layerRef.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!el) return;
    try {
      if (flights.length > 0) {
        if (el.showPopover && !el.matches(":popover-open")) el.showPopover();
      } else if (el.matches?.(":popover-open")) {
        el.hidePopover?.();
      }
    } catch {
      // Fallback to high z-index in browsers without Popover API
    }
  }, [flights.length]);

  return (
    <div ref={layerRef} popover="manual" className="gi-fly-fx-layer" aria-hidden="true">
      {flights.map((f) => {
        const dx = f.to.x - f.from.x;
        const dy = f.to.y - f.from.y;
        const style = {
          left: `${f.from.x}px`,
          top: `${f.from.y}px`,
          "--fly-dx": `${dx}px`,
          "--fly-dy": `${dy}px`,
        } as React.CSSProperties;
        return (
          <span
            key={f.id}
            className={`gi-fly-token is-${f.kind}`}
            style={style}
          >
            <i className="gi-sparkle" />
            {f.label ? <b>{f.label}</b> : null}
          </span>
        );
      })}
    </div>
  );
}
