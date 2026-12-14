import React from "react";
import { createRoot } from "react-dom/client";
import { ACTIONS, Duel, LEVELS } from "./engine.js";
import { drawArena } from "./arena.js";
import { createSound } from "./audio.js";
import {
  Title,
  Toolbar,
  Help,
  Pause,
  Dialog,
  Hud,
  Cue,
  Pad,
  SpellBook,
  Cast,
  Results,
  recommend,
} from "./panels.jsx";
import "../../src/styles/tokens.css";
import "./style.css";

const PREF = "gi.practice.nen.v1";
const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
function readPrefs() {
  try {
    const obj = JSON.parse(localStorage.getItem(PREF)) || {};
    const level = Number.isInteger(obj.level) && LEVELS[obj.level] ? obj.level : 0;
    const records = {};
    for (const [id, record] of Object.entries(obj.records || {})) {
      if (Number.isInteger(record?.cards) && Number.isInteger(record.accuracy)) records[id] = record;
    }
    return { muted: !!obj.muted, level, records };
  } catch {
    return { muted: false, level: 0, records: {} };
  }
}

class ArenaApp extends React.Component {
  canvas = React.createRef();
  timer = React.createRef();
  prefs = readPrefs();
  audio = createSound();
  state = { serial: 0, dialog: "" };
  game = null;
  selected = 0;
  last = 0;
  frameId = null;
  newRecord = false;
  tabFocus = false;

  componentDidMount() {
    this.audio.setMuted(this.prefs.muted);
    document.addEventListener("keydown", this.key);
    document.addEventListener("visibilitychange", this.visibility);
    window.addEventListener("blur", this.blur);
    window.addEventListener("pagehide", this.blur);
    window.addEventListener("resize", this.paint);
    document.addEventListener("pointerdown", this.pointer, true);
  }
  componentWillUnmount() {
    document.removeEventListener("keydown", this.key);
    document.removeEventListener("visibilitychange", this.visibility);
    window.removeEventListener("blur", this.blur);
    window.removeEventListener("pagehide", this.blur);
    window.removeEventListener("resize", this.paint);
    document.removeEventListener("pointerdown", this.pointer, true);
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.audio.stop();
  }
  componentDidUpdate() {
    this.paint();
    this.scheduleFrame();
  }
  // Let the screen rest while the player reads a spell or steps away.
  scheduleFrame = () => {
    if (this.game?.timed && !this.game.paused) {
      if (this.frameId === null) this.frameId = requestAnimationFrame(this.frame);
    } else if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
  };
  refresh = () => this.setState((s) => ({ serial: s.serial + 1 }));
  save = () => {
    try {
      localStorage.setItem(PREF, JSON.stringify(this.prefs));
    } catch {
      /* Offline private tabs may not persist progress. */
    }
  };
  cueSound = (name, detail) => {
    if (!this.prefs.muted) this.audio.play(name, detail);
  };
  tap = () => {
    this.audio.unlock();
    this.cueSound("tap");
  };
  mute = () => {
    this.prefs.muted = !this.prefs.muted;
    this.audio.setMuted(this.prefs.muted);
    if (!this.prefs.muted) this.tap();
    this.save();
    this.refresh();
  };
  choose = (level) => {
    this.tap();
    this.prefs.level = level;
    this.save();
    this.refresh();
  };
  start = (level = this.prefs.level) => {
    this.audio.stop();
    this.audio.unlock();
    this.prefs.level = level;
    this.save();
    this.newRecord = false;
    this.last = performance.now();
    this.game = new Duel(level, Date.now(), this.event);
    this.setState({ dialog: "" });
  };
  home = () => {
    this.audio.stop();
    this.game = null;
    this.setState({ dialog: "" });
  };
  event = (event, g) => {
    switch (event) {
      case "count":
        this.cueSound("count");
        break;
      case "cue":
        this.cueSound(g.index === 0 ? "go" : "cue", g.move.kind === "sign" ? "number" : g.move.kind);
        break;
      case "press":
        this.cueSound(g.pressed === "focus" ? "focus" : "tap");
        break;
      case "resolve":
        if (g.move.kind === "sign") this.cueSound(g.ok ? "correct" : "wrong");
        else this.cueSound(!g.ok ? "miss" : g.move.kind === "feint" ? "hold" : g.move.kind);
        break;
      case "book":
        this.selected = recommend(g);
        this.cueSound("book");
        break;
      case "cast":
        this.cueSound("cast");
        break;
      case "end": {
        const score = { cards: g.loot.length, accuracy: Math.round((100 * g.hits) / g.attempts) };
        const prior = this.prefs.records[g.level];
        this.newRecord =
          score.cards > 0 &&
          (!prior || score.cards > prior.cards || (score.cards === prior.cards && score.accuracy > prior.accuracy));
        if (this.newRecord) {
          this.prefs.records[g.level] = score;
          this.save();
        }
        this.cueSound(score.cards ? "win" : "lose");
        break;
      }
    }
    this.refresh();
  };
  visibility = () => {
    if (document.hidden) this.blur();
  };
  blur = () => {
    if (this.game?.timed && !this.game.paused) this.pause();
    this.audio.stop();
  };
  pause = () => {
    if (!this.game?.timed || this.game.paused) return;
    this.game.pause();
    this.audio.stop();
    this.setState({ dialog: "pause" });
  };
  resume = () => {
    this.audio.unlock();
    this.last = performance.now();
    this.game?.resume();
    this.setState({ dialog: "" });
  };
  help = () => {
    this.tap();
    this.setState({ dialog: "help" });
  };
  closeHelp = () => this.setState({ dialog: this.game?.paused ? "pause" : "" });
  select = (i) => {
    this.tap();
    this.selected = i;
    this.refresh();
  };
  cast = () => {
    const g = this.game;
    if (g?.phase !== "book" || this.state.dialog) return;
    this.audio.unlock();
    this.last = performance.now();
    g.cast(g.offers()[this.selected].id);
  };
  // Advance to input time, not just the previous painted frame. Never apply a
  // press through a phase boundary (e.g. a late answer from a touch event).
  press = (key) => {
    const g = this.game;
    if (!g || this.state.dialog || g.paused) return;
    const phase = g.phase,
      index = g.index;
    this.tick(performance.now());
    if (phase === g.phase && index === g.index) g.press(key);
  };
  pointer = () => {
    this.tabFocus = false;
  };
  key = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    const modal = this.state.dialog,
      g = this.game,
      code = e.code;
    if (e.repeat) {
      if (["Space", "Enter", "KeyA", "KeyS", "KeyD"].includes(code)) e.preventDefault();
      return;
    }
    if (code === "Tab") {
      this.tabFocus = true;
      return;
    }
    if (modal === "pause" && code === "KeyP") {
      this.resume();
      e.preventDefault();
      return;
    }
    if (modal) return; // Native dialog handles Escape and constrains keyboard focus.
    if (this.tabFocus && (code === "Enter" || code === "Space") && e.target instanceof HTMLButtonElement) return;
    this.tabFocus = false;
    const arrows = code === "ArrowLeft" ? -1 : code === "ArrowRight" ? 1 : 0;
    const number = /^(?:Digit|Numpad)[1-4]$/.test(code) ? Number(code.slice(-1)) : 0;
    const index = ["KeyA", "KeyS", "KeyD"].indexOf(code);
    if (code === "KeyM") this.mute();
    else if (!g) {
      if (arrows) this.choose((this.prefs.level + arrows + 3) % 3);
      else if (number && number < 4) this.choose(number - 1);
      else if (code === "Enter" || code === "Space") this.start();
      else return;
    } else if (g.phase === "book") {
      if (arrows) this.select((this.selected + arrows + 4) % 4);
      else if (number) this.select(number - 1);
      else if (code === "Enter" || code === "Space") this.cast();
      else if (code === "Escape") this.setState({ dialog: "quit" });
      else return;
    } else if (g.phase === "end") {
      if (code === "Enter") this.start();
      else if (code === "Escape") this.home();
      else return;
    } else if (code === "Escape" || code === "KeyP") this.pause();
    else if (index >= 0) this.press(g.phase === "digit" ? String(index + 1) : ACTIONS[index]);
    else if (number && g.phase === "digit") this.press(String(number));
    else return;
    e.preventDefault();
  };
  tick = (now) => {
    const g = this.game;
    if (!g?.timed || g.paused) return;
    const delta = now - this.last;
    if (delta <= 0) return;
    this.last = now;
    if (delta > 850) {
      this.pause();
      return;
    }
    const masked = g.masked,
      count = Math.ceil(g.remaining / 600),
      phase = g.phase;
    const subdivision = Math.floor(3 * g.progress);
    g.step(delta);
    if (phase === "cue" && g.phase === phase && Math.floor(3 * g.progress) > subdivision) {
      this.cueSound("beat");
    }
    if (phase === "count" && g.phase === "count" && count !== Math.ceil(g.remaining / 600)) {
      this.cueSound("count");
      this.refresh();
    } else if (masked !== g.masked) this.refresh();
  };
  paint = () => {
    const g = this.game;
    if (!g) return;
    if (this.canvas.current) drawArena(this.canvas.current, g, motionQuery.matches);
    if (this.timer.current)
      this.timer.current.style.transform =
        "scaleX(" + (g.phase === "count" ? 1 : g.phase === "resolve" ? 0 : 1 - g.progress) + ")";
  };
  frame = (now) => {
    this.frameId = null;
    if (this.game?.timed && !this.game.paused) {
      this.tick(now);
      this.paint();
    }
    this.scheduleFrame();
  };
  render() {
    const g = this.game,
      d = this.state.dialog,
      level = this.prefs.level;
    const arena = g && ["count", "cue", "resolve", "digit"].includes(g.phase);
    return (
      <div className="game" data-phase={g?.phase || "title"} data-paused={g?.paused || false}>
        {!g && (
          <Title level={level} choose={this.choose} start={() => this.start()} record={this.prefs.records[level]} />
        )}
        {g && (
          <div className="arena">
            <div className="field">
              <div className="sky" />
              <canvas ref={this.canvas} aria-label="念气对练场" />
              {arena && (
                <>
                  <Hud game={g} />
                  <Cue game={g} />
                </>
              )}
            </div>
            {arena && <Pad game={g} press={this.press} timerRef={this.timer} />}
          </div>
        )}
        {(!g || arena) && (
          <Toolbar
            muted={this.prefs.muted}
            toggleSound={this.mute}
            active={!!g}
            pause={this.pause}
            help={this.help}
          />
        )}
        {g?.phase === "book" && (
          <SpellBook
            game={g}
            selected={this.selected}
            select={this.select}
            cast={this.cast}
            home={() => this.setState({ dialog: "quit" })}
          />
        )}
        {g?.phase === "cast" && <Cast game={g} />}
        {g?.phase === "end" && (
          <Results
            game={g}
            home={this.home}
            record={this.newRecord}
            restart={() => this.start()}
            next={() => this.start(g.level + 1)}
          />
        )}
        {d === "help" && <Help close={this.closeHelp} />}
        {d === "pause" && (
          <Pause resume={this.resume} restart={() => this.start()} home={this.home} help={this.help} />
        )}
        {d === "quit" && (
          <Dialog title="退出这场对练？" quit={() => this.setState({ dialog: "" })} type="pause">
            <button className="gi-btn wide" onClick={() => this.setState({ dialog: "" })}>
              继续选牌
            </button>
            <button className="text-btn" onClick={this.home}>
              放弃本场并返回
            </button>
          </Dialog>
        )}
      </div>
    );
  }
}
createRoot(document.getElementById("root")).render(<ArenaApp />);
