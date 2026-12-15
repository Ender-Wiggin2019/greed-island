import React, { useEffect, useRef, useState } from "react";
import { BookOpen, ChevronRight, MapPin } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import useOffscreenPause from "../utils/useOffscreenPause";
import "../styles/shop.css";

/* 玛莎多拉 · 魔法商店 hero — flat "Island Pop" sky diorama.
 * Everything except the three balloon islands is CSS/SVG, so first paint is
 * instant. Motion = CSS loops (drift / bob / sway on different periods) on
 * inner wrappers + a JS parallax transform (pointer + scroll) on the outer
 * [data-depth] wrappers. Loops pause off-screen / in hidden tabs and the
 * whole thing is static under prefers-reduced-motion. */

function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/* Deterministic Masadora skyline silhouettes (domes, spires, flags). */
function buildSkyline(seed, { minH, maxH, minW, maxW, base = 150 }) {
  const rand = seeded(seed);
  const shapes = [];
  const windows = [];
  const flags = [];
  let x = -12;
  while (x < 1452) {
    const w = Math.round(minW + rand() * (maxW - minW));
    const h = Math.round(minH + rand() * (maxH - minH));
    const top = base - h;
    const kind = rand();
    let d = `M${x} ${base}V${top}`;
    if (kind < 0.34) {
      // onion dome + finial
      d += `C${x} ${top - w * 0.36} ${x + w * 0.5} ${top - w * 0.4} ${x + w * 0.5} ${top - w * 0.6}`;
      d += `C${x + w * 0.5} ${top - w * 0.4} ${x + w} ${top - w * 0.36} ${x + w} ${top}`;
      if (rand() > 0.4) flags.push([x + w * 0.5, top - w * 0.6]);
    } else if (kind < 0.62) {
      // pointed spire
      d += `L${x + w * 0.5} ${top - Math.min(64, w * 0.9)}L${x + w} ${top}`;
      if (rand() > 0.5) flags.push([x + w * 0.5, top - Math.min(64, w * 0.9)]);
    } else if (kind < 0.82) {
      // crenellated keep
      const step = w / 5;
      for (let i = 0; i < 5; i += 1) {
        d += `H${x + step * i + step * 0.5}V${top + (i % 2 ? 0 : -7)}`;
      }
      d += `H${x + w}`;
    } else {
      // flat roof with chimney
      d += `H${x + w * 0.62}V${top - 12}H${x + w * 0.76}V${top}H${x + w}`;
    }
    d += `V${base}Z`;
    shapes.push(d);
    if (w > 40 && h > 46) {
      const rows = h > 70 ? 2 : 1;
      for (let r = 0; r < rows; r += 1) {
        windows.push([x + w * 0.3, top + 14 + r * 20]);
        if (w > 60) windows.push([x + w * 0.62, top + 14 + r * 20]);
      }
    }
    x += w - Math.round(rand() * 8);
  }
  return { shapes, windows, flags };
}

const BACK = buildSkyline(7, { minH: 46, maxH: 92, minW: 40, maxW: 84 });
const FRONT = buildSkyline(23, { minH: 24, maxH: 62, minW: 30, maxW: 78 });

function Skyline({ data, className, detail = false }) {
  return (
    <svg className={className} viewBox="0 0 1440 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      {detail &&
        data.flags.map(([fx, fy], i) => (
          <g key={"f" + i} className="sh-flag">
            <path d={`M${fx} ${fy}V${fy - 18}`} />
            <path d={`M${fx} ${fy - 18}l13 4l-13 4z`} />
          </g>
        ))}
      <path className="sh-sky-fill" d={data.shapes.join("")} />
      {detail &&
        data.windows.map(([wx, wy], i) => (
          <rect key={"w" + i} className="sh-window" x={wx} y={wy} width="7" height="10" rx="3.5" />
        ))}
    </svg>
  );
}

const CLOUD_PATH = "M12 44H108A12 12 0 0 0 104 21A18 18 0 0 0 72 12A22 22 0 0 0 32 19A13 13 0 0 0 12 44Z";
function Cloud({ className }) {
  return (
    <svg className={"sh-cloud " + className} viewBox="0 0 120 48" aria-hidden="true" focusable="false">
      <path d={CLOUD_PATH} />
      <path className="sh-cloud-belly" d="M18 44H104A9 9 0 0 0 100 36H24A8 8 0 0 0 18 44Z" />
    </svg>
  );
}

const BALLOONS = [
  { id: "far", src: "/art/shop-v3/masadora-float-far.webp", w: 480, h: 606, depth: 0.35 },
  { id: "mid", src: "/art/shop-v3/masadora-float-mid.webp", w: 720, h: 872, depth: 0.62 },
  { id: "near", src: "/art/shop-v3/masadora-float-near.webp", w: 1024, h: 984, depth: 1 },
];

export default function ShopHero({ ready, ownedTypes, collectibleCount, paused = false, onBookClick, onBookIntent }) {
  const { lang, t } = useI18n();
  const heroRef = useRef(null);
  const inViewRef = useRef(true);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const activeRef = useRef(!paused);
  const kickRef = useRef(() => {});
  const [loaded, setLoaded] = useState(() => new Set());

  useOffscreenPause(heroRef, (active) => {
    inViewRef.current = active;
    activeRef.current = active && !pausedRef.current;
    if (activeRef.current) kickRef.current();
  });

  useEffect(() => {
    activeRef.current = inViewRef.current && !paused;
    if (activeRef.current) kickRef.current();
  }, [paused]);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || typeof window === "undefined") return undefined;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const layers = Array.from(hero.querySelectorAll("[data-depth]")).map((el) => ({
      el,
      depth: Number(el.dataset.depth) || 0,
    }));
    let raf = 0;
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let lastScroll = NaN;

    const frame = () => {
      raf = 0;
      cx += (tx - cx) * 0.085;
      cy += (ty - cy) * 0.085;
      const top = hero.getBoundingClientRect().top;
      const scroll = Math.min(0, top);
      for (const { el, depth } of layers) {
        const x = cx * depth * 14;
        const y = cy * depth * 7 + scroll * depth * 0.22;
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      }
      const moving = Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002 || scroll !== lastScroll;
      lastScroll = scroll;
      if (moving && activeRef.current) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (raf || reduce.matches || !activeRef.current) return;
      raf = requestAnimationFrame(frame);
    };
    kickRef.current = kick;

    const onMove = (event) => {
      if (!finePointer.matches || event.pointerType !== "mouse") return;
      tx = (event.clientX / window.innerWidth - 0.5) * 2;
      ty = (event.clientY / window.innerHeight - 0.5) * 2;
      kick();
    };
    const onLeave = () => {
      tx = 0;
      ty = 0;
      kick();
    };
    const onReduce = () => {
      if (reduce.matches) for (const { el } of layers) el.style.transform = "";
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("scroll", kick, { passive: true });
    reduce.addEventListener?.("change", onReduce);
    return () => {
      cancelAnimationFrame(raf);
      kickRef.current = () => {};
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", kick);
      reduce.removeEventListener?.("change", onReduce);
    };
  }, []);

  return (
    <section ref={heroRef} className="shop-hero" aria-labelledby="shop-heading">
      <div className="sh-scene" aria-hidden="true">
        <div className="sh-rays" />
        <div className="sh-layer" data-depth="0.08">
          <div className="sh-sun" />
        </div>
        <div className="sh-layer sh-clouds" data-depth="0.18">
          <Cloud className="c1" />
          <Cloud className="c2" />
          <Cloud className="c3" />
          <Cloud className="c4" />
        </div>
        <div className="sh-layer" data-depth="0.22">
          <Skyline data={BACK} className="sh-skyline sh-skyline--back" />
        </div>
        {BALLOONS.map((b) => (
          <div key={b.id} className={`sh-layer sh-balloon sh-balloon--${b.id}`} data-depth={b.depth}>
            <div className="sh-drift">
              <div className="sh-bob">
                <img
                  className={loaded.has(b.id) ? "is-loaded" : ""}
                  src={b.src}
                  alt=""
                  width={b.w}
                  height={b.h}
                  decoding="async"
                  fetchPriority={b.id === "near" ? "high" : "low"}
                  draggable="false"
                  ref={(img) => {
                    if (img?.complete && img.naturalWidth > 0 && !loaded.has(b.id)) {
                      setLoaded((cur) => new Set(cur).add(b.id));
                    }
                  }}
                  onLoad={() => setLoaded((cur) => (cur.has(b.id) ? cur : new Set(cur).add(b.id)))}
                />
              </div>
            </div>
          </div>
        ))}
        <div className="sh-layer" data-depth="0.4">
          <Skyline data={FRONT} className="sh-skyline sh-skyline--front" detail />
        </div>
        <div className="sh-layer sh-sparkles" data-depth="0.75">
          <i className="gi-sparkle s1" />
          <i className="gi-sparkle s2" />
          <i className="gi-sparkle s3" />
          <i className="gi-sparkle s4" />
          <i className="gi-sparkle s5" />
        </div>
      </div>

      <div className="sh-copy">
        <span className="sh-place">
          <MapPin size={13} strokeWidth={2.4} />{" "}
          {lang === "en" ? <b>MASADORA</b> : <>{t("玛莎多拉")} <b>MASADORA</b></>}
        </span>
        <h1 id="shop-heading" className="gi-title">
          {t("魔法商店")}
        </h1>
        {ready && (
          <a
            className="sh-book-link"
            href="#album"
            onClick={onBookClick}
            onPointerEnter={onBookIntent}
            onFocus={onBookIntent}
            onPointerDown={onBookIntent}
          >
            <BookOpen size={15} strokeWidth={2.2} />
            <span>{t("Book! 收录")}</span>
            <b className="gi-coins">
              {ownedTypes}
              <small>/{collectibleCount}</small>
            </b>
            <ChevronRight size={14} strokeWidth={2.4} />
          </a>
        )}
      </div>
    </section>
  );
}
