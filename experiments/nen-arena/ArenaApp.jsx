import React from "react";
import { createMusic } from "../nen-flow/music.js";
import { castFlight } from "../nen-flow/flow.js";
import { sendAura, paintAura } from "./aura.js";
import { KEYS, GUIDES, byId } from "./roster.js";
import { Rally } from "./engine.js";
import { Trial } from "./trial.js";
import { Nav, Journey, Brief, Tournament, Roster, Expressions, Results } from "./Views.jsx";
import { Combat } from "./Combat.jsx";
import "../../src/styles/tokens.css";
import "./arena.css";
import "./combat.css";

const PROGRESS = "gi.nen.arena.v1";
function completed(persist) {
  if (persist)
    try {
      const saved = JSON.parse(localStorage.getItem(PROGRESS));
      if (Array.isArray(saved)) return GUIDES.map((g) => g.id).filter((id) => saved.includes(id));
    } catch {
      /* File previews and private windows can disable storage. */
    }
  return [];
}
function recommended(done) {
  const next = GUIDES.findIndex((g) => !done.includes(g.id));
  return next < 0 ? GUIDES.length - 1 : next;
}

// The trial and its clock belong only to this mounted screen. React redraws
// when the judgement changes, not for individual notes or frames.
export default class ArenaApp extends React.Component {
  root = React.createRef();
  encounters = new Set();
  constructor(props) {
    super(props);
    const { entry = "map", stageId = "basics", persist = false } = props;
    const done = completed(persist);
    const selected = GUIDES.findIndex((g) => g.id === stageId);
    this.state = {
      page: entry === "brief" && stageId === "arena" ? "tournament" : entry,
      selected: selected > 0 ? selected : recommended(done),
      stage: byId(stageId),
      done,
      muted: false,
      paused: false,
      impact: null,
      target: 0,
    };
  }
  componentDidMount() {
    this.music = createMusic();
    this.noMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.touchRoot = this.root.current;
    this.touchRoot.addEventListener("touchstart", this.touch, { passive: false });
    document.addEventListener("keydown", this.key);
    document.addEventListener("visibilitychange", this.visibility);
    window.addEventListener("pagehide", this.away);
  }
  componentWillUnmount() {
    this.touchRoot.removeEventListener("touchstart", this.touch);
    document.removeEventListener("keydown", this.key);
    document.removeEventListener("visibilitychange", this.visibility);
    window.removeEventListener("pagehide", this.away);
    this.endClock();
    this.music.destroy();
  }
  endClock = () => {
    cancelAnimationFrame(this.frame);
    this.music.stop();
    this.trails = [];
    this.flight = null;
  };
  go = (page, changes = {}) => {
    this.endClock();
    this.rally = null;
    this.setState({ page, paused: false, impact: null, target: 0, ...changes }, () => {
      this.root.current.scrollTop = 0;
    });
  };
  choose = (i) => {
    this.setState({ selected: i });
  };
  brief = (stage) => this.go("brief", { stage, ...(stage.lesson ? { selected: stage.lesson - 1 } : {}) });
  start = (stage, { guide = false, tournament = false } = {}) => {
    this.endClock();
    this.session = { stage, guide, tournament };
    this.trial = new Trial(stage, { tournament, encounters: this.encounters });
    this.music.unlock();
    this.openRally(guide, true);
  };
  restart = () => this.start(this.session.stage, this.session);
  openRally = (guide = false, fresh = false) => {
    const { stage, bag, round, aura } = this.trial;
    if (fresh) this.music.start(stage.bpm, stage.band, Infinity, round);
    else this.music.setPhase("play", round);
    const origin = fresh ? 0 : this.music.position();
    this.rally = new Rally(stage, { guide, bag, origin, aura });
    this.trails = [];
    this.flight = null;
    const canvas = this.root.current.querySelector("canvas.flow");
    if (canvas) canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    this.impactEnd = null;
    cancelAnimationFrame(this.frame);
    this.setState({ page: "combat", stage, paused: false, impact: null, target: 0 }, () => {
      this.root.current.scrollTop = 0;
      this.frame = requestAnimationFrame(this.tick);
    });
  };
  challenge = () => this.openRally();
  advance = () => {
    if (this.rally.advance(this.music.position())) this.changed();
  };
  mute = () => {
    this.music.unlock();
    this.setState({ muted: this.music.setMuted(!this.state.muted) });
  };
  visibility = () => {
    if (document.hidden) this.away();
  };
  away = () => {
    if (this.rally && !this.state.paused) this.pause();
  };
  pause = () => {
    if (!this.rally) return;
    const flying = this.root.current.querySelector(".flying-spell");
    for (const animation of flying?.getAnimations?.() || []) {
      if (this.state.paused) animation.play();
      else animation.pause();
    }
    if (this.state.paused) {
      this.music.unlock();
      this.music.resume();
      this.setState({ paused: false }, () => {
        this.frame = requestAnimationFrame(this.tick);
      });
    } else {
      this.music.pause();
      cancelAnimationFrame(this.frame);
      this.setState({ paused: true });
    }
  };
  tick = () => {
    const r = this.rally;
    if (!r || this.state.paused) return;
    const at = this.music.position();
    if (this.flight && at >= this.flight.land) {
      this.resolveSpell(at);
    }
    if (this.impactEnd !== null && at >= this.impactEnd) {
      if (this.trial.done) this.complete();
      else {
        const promoted = this.state.impact.promoted;
        this.trial.continue();
        this.openRally(false, promoted);
      }
      return;
    }
    const serial = r.serial;
    r.update(at);
    if (r.serial !== serial) this.changed();
    const root = this.root.current;
    const pulse = root.querySelector(".na-pulse");
    if (pulse) {
      const fraction = at - Math.floor(at);
      const remaining = Number.isFinite(r.until)
        ? Math.max(0, Math.min(1, (r.until - at) / (r.until - r.begin)))
        : 1;
      pulse.style.setProperty("--fraction", fraction.toFixed(3));
      pulse.style.setProperty("--remaining", remaining.toFixed(3));
      pulse.style.setProperty("--kick", this.noMotion.matches ? 0 : (1 - fraction) ** 4);
    }
    if (this.trails.length) this.trails = paintAura(this.trails, at);
    this.frame = requestAnimationFrame(this.tick);
  };
  changed = () => {
    const r = this.rally;
    if (r.phase === "deal") this.music.setPhase("opening", this.trial.round);
    if (r.phase === "cards") {
      this.trial.offer(r);
      this.music.setPhase("cards", this.trial.round);
    }
    if (r.sound) this.music.fx(r.sound);
    this.forceUpdate();
  };
  // iOS may dispatch a compatibility click to the *new* element beneath the
  // finger if the last technique key becomes a Next button on contact.
  // Cancel that click before the pad changes. Judge the down edge, not release.
  touch = (e) => {
    const key = e.target.closest?.(".na-key");
    if (!key || !this.rally) return;
    e.preventDefault();
    if (key.disabled || e.changedTouches.length !== 1) return;
    const value = key.dataset.key;
    this.press(this.rally.phase === "number" ? Number(value) : value);
  };
  press = (id) => {
    const r = this.rally;
    if (!r || this.state.paused || this.impactEnd !== null) return;
    const serial = r.serial;
    const at = this.music.position();
    if (r.input(id, at) && !this.noMotion.matches) {
      const root = this.root.current;
      this.trails = sendAura(this.trails, root, id, at);
      const key = root.querySelector('[data-key="' + id + '"]');
      key?.animate?.([{ transform: "translateY(5px) scale(.96)" }, { transform: "none" }], { duration: 165 });
    }
    if (serial !== r.serial) this.changed();
  };
  target = (index) => {
    if (!this.flight) {
      this.music.fx("tap");
      this.setState({ target: index });
    }
  };
  cast = (id, button) => {
    if (this.state.paused || this.impactEnd !== null || this.rally?.phase !== "cards") return;
    if (this.flight || !this.trial.options.includes(id)) return;
    const at = this.music.position();
    const target = this.state.target;
    const aimed = id === "1021" || (id === "1007" && this.rally.sneak);
    const animate = id !== "hard" && !this.noMotion.matches;
    const flight = animate && castFlight(this.root.current, button, !this.rally.won, aimed ? target : null);
    this.flight = { land: at + 330 / this.rally.beatMs, id, target };
    if (flight) {
      this.music.fx("flip");
      this.forceUpdate();
    } else this.resolveSpell(at);
  };
  resolveSpell = (at) => {
    const { id, target } = this.flight;
    this.flight = null;
    const result = this.trial.cast(id, target);
    if (!result) return;
    this.music.setPhase("impact", this.trial.round);
    this.music.fx(result.attack ? "steal" : id === "hard" ? "miss" : "block");
    this.impactEnd = Math.ceil(at) + (result.promoted ? 3 : 2);
    this.setState({ impact: result });
  };
  complete = () => {
    const t = this.trial;
    let done = this.state.done;
    if (t.won && t.mode !== "spar") {
      const id = t.mode === "ladder" ? "arena" : t.stage.id;
      done = [...new Set([...done, id])];
      if (this.props.persist)
        try {
          localStorage.setItem(PROGRESS, JSON.stringify(done));
        } catch {
          /* Session only. */
        }
    }
    this.go("result", { done, selected: recommended(done) });
    this.music.fx(t.won ? "win" : "retry");
  };
  key = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return;
    const k = e.code;
    const r = this.rally;
    if (k === "KeyM" && !e.repeat) {
      e.preventDefault();
      this.mute();
      return;
    }
    if (!r) return;
    if (k === "KeyP" || (k === "Escape" && !this.state.paused)) {
      e.preventDefault();
      if (!e.repeat) this.pause();
      return;
    }
    if (this.state.paused || this.flight || this.impactEnd !== null) return;
    if (e.repeat) {
      if (KEYS[k] || k === "Space" || k === "Enter" || /^(Digit|Numpad)\d$/.test(k)) e.preventDefault();
      return;
    }
    if (
      (r.phase === "explain" || r.phase === "trained") &&
      (k === "Space" || k === "Enter") &&
      !e.target.closest?.("button")
    ) {
      e.preventDefault();
      if (r.phase === "trained") this.challenge();
      else this.advance();
      return;
    }
    const digit = /^(Digit|Numpad)\d$/.test(k) ? Number(k.slice(-1)) : null;
    if (r.phase === "cards") {
      if (digit && this.trial.options[digit - 1]) {
        e.preventDefault();
        const id = this.trial.options[digit - 1];
        this.cast(id, this.root.current.querySelector('[data-spell="' + id + '"]'));
      } else if (r.won && ["ArrowLeft", "ArrowRight"].includes(k)) {
        e.preventDefault();
        const size = this.trial.pocket.length;
        this.target((this.state.target + (k === "ArrowLeft" ? -1 : 1) + size) % size);
      }
      return;
    }
    let id = KEYS[k];
    if (r.phase === "number") {
      const i = ["KeyA", "KeyS", "KeyD"].indexOf(k);
      id = i >= 0 ? r.quiz.options[i] : digit;
    }
    if (id != null) {
      e.preventDefault();
      this.press(id);
    }
  };
  render() {
    const { page, stage } = this.state;
    return (
      <main ref={this.root} className={"na na-page-" + page} data-page={page} lang="zh-CN">
        {page === "combat" ? (
          <Combat app={this} />
        ) : (
          <div className="na-wrap">
            <Nav app={this} />
            <div className="na-content" key={page}>
              {page === "map" ? (
                <Journey app={this} />
              ) : page === "brief" ? (
                <Brief app={this} stage={stage} />
              ) : page === "roster" ? (
                <Roster app={this} />
              ) : page === "expressions" ? (
                <Expressions app={this} />
              ) : page === "tournament" ? (
                <Tournament app={this} />
              ) : (
                <Results app={this} />
              )}
            </div>
            <div className="na-footer">修行试玩 · 卡牌与奖励仅在本次挑战中生效</div>
          </div>
        )}
      </main>
    );
  }
}
