import React from "react";
import { createRoot } from "react-dom/client";
import { ORDERS, RhythmGame, STAGES } from "./engine.js";
import { createMusic } from "./music.js";
import { startFlow, paintFlow } from "./flow.js";
import { Top, HomeHero, HomeDock, Cue, Status, Rail, Pad, Finish, Modal } from "./panels.jsx";
import "../../src/styles/tokens.css";
import "./style.css";

const PREF = "gi.practice.rhythm.v1";
const MOTION = matchMedia("(prefers-reduced-motion: reduce)");
function readPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREF));
    const records = {};
    for (const [id, record] of Object.entries(p?.records || {})) {
      if (Number.isInteger(record?.hits) && record.hits >= 0)
        records[id] = { hits: record.hits, clear: !!record.clear };
    }
    return { muted: !!p?.muted, records };
  } catch {
    return { muted: false, records: {} };
  }
}

class RhythmApp extends React.Component {
  prefs = readPrefs();
  music = createMusic();
  game = null;
  node = React.createRef();
  frameId = null;
  notice = null;
  serial = 0;
  tabFocus = false;
  beat = -1;
  state = { level: 0, screen: "home", muted: this.prefs.muted, paused: false, help: false, sample: null };

  componentDidMount() {
    this.music.setMuted(this.prefs.muted);
    document.addEventListener("keydown", this.key);
    document.addEventListener("pointerdown", this.resetTab, true);
    document.addEventListener("visibilitychange", this.visibility);
    window.addEventListener("blur", this.pause);
    window.addEventListener("pagehide", this.pause);
  }
  componentWillUnmount() {
    document.removeEventListener("keydown", this.key);
    document.removeEventListener("pointerdown", this.resetTab, true);
    document.removeEventListener("visibilitychange", this.visibility);
    window.removeEventListener("blur", this.pause);
    window.removeEventListener("pagehide", this.pause);
    this.stop();
    this.music.destroy();
  }
  componentDidUpdate(_prevProps, prev) {
    if (this.state.screen === "play" && !this.state.paused) {
      if (prev.screen !== "play" || !this.rail) {
        const root = this.node.current;
        this.rail = root.querySelector(".conveyor");
        this.ring = root.querySelector(".target-aura");
        this.timeline = root.querySelector(".progress-fill");
        this.portrait = root.querySelector(".teacher-card");
      }
      if (this.frameId === null) this.frameId = requestAnimationFrame(this.frame);
      this.paint(this.music.position());
    }
  }
  save = () => {
    try {
      localStorage.setItem(PREF, JSON.stringify(this.prefs));
    } catch {
      /* Private tabs can play without storage. */
    }
  };
  stop = () => {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
    this.rail = null;
    this.flow = null;
    clearTimeout(this.sampleTimer);
    this.music.stop();
  };
  sound = (kind) => {
    this.music.unlock();
    this.music.fx(kind);
  };
  mute = () => {
    const muted = !this.prefs.muted;
    this.prefs.muted = muted;
    this.music.setMuted(muted);
    if (!muted) this.sound("tap");
    this.setState({ muted });
    this.save();
  };
  choose = (level) => {
    clearTimeout(this.sampleTimer);
    this.sound("tap");
    this.setState({ level, sample: null });
  };
  demo = (key) => {
    if (!ORDERS.slice(0, STAGES[this.state.level].tips.length).includes(key)) return;
    clearTimeout(this.sampleTimer);
    this.sound({ attack: "perfect", guard: "good", focus: "focus", ten: "number" }[key]);
    this.setState({ sample: { key } });
    this.sampleTimer = setTimeout(() => this.setState({ sample: null }), 850);
  };
  start = (level = this.state.level) => {
    this.stop();
    this.notice = null;
    this.beat = -1;
    this.game = new RhythmGame(level, Date.now());
    this.music.unlock();
    this.music.start(this.game.stage.bpm, level, this.game.endBeat);
    this.setState({ level, screen: "play", paused: false, help: false, sample: null });
  };
  home = () => {
    this.stop();
    this.game = null;
    this.notice = null;
    this.setState({ screen: "home", paused: false, help: false, sample: null });
  };
  next = () => {
    this.home();
    this.setState({ level: this.state.level + 1 });
  };
  visibility = () => {
    if (document.hidden) this.pause();
  };
  pause = () => {
    if (this.state.screen !== "play" || this.state.paused) return;
    this.music.pause();
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
    this.setState({ paused: true });
  };
  resume = () => {
    if (this.state.paused) {
      this.music.unlock();
      this.music.resume();
    }
    this.setState({ help: false, paused: false });
  };
  end = () => {
    const g = this.game;
    this.stop();
    const old = this.prefs.records[g.level];
    this.prefs.records[g.level] = { hits: Math.max(old?.hits || 0, g.hits), clear: g.passed || !!old?.clear };
    this.save();
    this.music.fx(g.passed ? "win" : "retry");
    this.setState({ screen: g.passed ? "reward" : "result" });
  };
  draw = () => {
    if (this.state.screen !== "reward") return;
    this.sound("flip");
    this.setState({ screen: "result" });
  };

  // Move the entire strip by one note-width per quarter. Every display
  // refresh, cue and input uses the same continuous music position.
  paint = (pos) => {
    if (!this.rail) return;
    this.rail.style.transform = "translate3d(" + -pos * 100 + "%,0,0)";
    this.timeline.style.transform = "scaleX(" + Math.max(0, Math.min(1, pos / this.game.endBeat)) + ")";
    const fraction = Math.max(0, pos) % 1;
    const bounce = (1 - fraction) ** 4;
    this.ring.style.opacity = String(0.26 + bounce * 0.74);
    if (this.flow) this.flow = paintFlow(this.flow, pos);
    if (!MOTION.matches) {
      this.ring.style.transform = "scale(" + (1 + 0.2 * (1 - bounce)) + ")";
      this.portrait.style.translate = "0 " + -3.2 * bounce + "px";
    }
  };
  judge = (pos, key) => {
    const g = this.game;
    const old = g.index,
      wasOpen = g.open,
      beat = Math.floor(pos + 1e-7);
    const before = this.notice;
    if (before && pos >= before.until) this.notice = null;
    if (key) g.press(key, pos);
    else g.advance(pos);
    if (g.index !== old) {
      const { grade, note, key: choice, at, ok } = g.last;
      const kind =
        grade === "skip"
          ? null
          : note.sign && ok
            ? "focus"
            : grade === "correct"
              ? "number"
              : grade === "wrongNumber"
                ? "tap"
                : ok
                  ? grade
                  : "miss";
      if (kind) this.music.fx(kind);
      if (ok && choice && !MOTION.matches) {
        this.flow = startFlow(this.node.current, choice, at);
      }
      const silent = grade === "skip" && g.results.at(-2)?.ok === false;
      this.notice = silent
        ? null
        : { grade, key: choice, id: ++this.serial, at, until: at + (note.action === "number" ? 1.25 : 0.91) };
    } else if (
      key &&
      g.current &&
      pos >= 1.7 &&
      g.current.beat - pos > g.stage.window &&
      this.notice?.grade !== "early" &&
      g.allowedKeys.includes(key) &&
      g.current.action !== "number"
    ) {
      if (!this.notice || pos - this.notice.at > 0.36)
        this.notice = { grade: "early", key, id: ++this.serial, at: pos, until: pos + 0.62 };
    }
    if (pos >= g.endBeat) {
      this.end();
      return;
    }
    if (g.open && this.notice?.grade === "early") this.notice = null;
    const changed = old !== g.index || this.beat !== beat || this.notice !== before || wasOpen !== g.open;
    this.beat = beat;
    this.paint(pos);
    if (changed) this.forceUpdate();
  };
  frame = () => {
    this.frameId = null;
    if (this.state.screen !== "play" || this.state.paused) return;
    const pos = this.music.position();
    this.judge(pos);
    if (pos < this.game.endBeat && this.frameId === null) this.frameId = requestAnimationFrame(this.frame);
  };
  press = (key) => {
    if (this.state.screen !== "play" || this.state.paused || this.state.help) return;
    this.judge(this.music.position(), key);
  };
  resetTab = () => {
    this.tabFocus = false;
  };
  key = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    const code = e.code,
      { paused, help, screen, level } = this.state;
    if (code === "Tab") {
      this.tabFocus = true;
      return;
    }
    const accept = code === "Enter" || code === "Space" || code === "NumpadEnter";
    if (e.repeat) {
      if (accept) e.preventDefault();
      return;
    }
    if (this.tabFocus && accept && e.target instanceof HTMLButtonElement) return;
    this.tabFocus = false;
    if (paused || help) {
      if (accept || code === "KeyP") {
        e.preventDefault();
        this.resume();
      }
      return;
    }
    const slot = ["KeyA", "KeyS", "KeyD", "KeyF"].indexOf(code);
    const num = /^(Digit|Numpad)[1-3]$/.test(code) ? Number(code.slice(-1)) : 0;
    if (code === "KeyM") this.mute();
    else if (screen === "play") {
      if (code === "KeyP" || code === "Escape") this.pause();
      else if (num && this.game.reading) this.press(String(num));
      else if (slot >= 0) this.press(this.game.reading ? String(slot + 1) : ORDERS[slot]);
      else return;
    } else if (screen === "home") {
      if (num) this.choose(num - 1);
      else if (code === "ArrowLeft" || code === "ArrowRight")
        this.choose((level + (code === "ArrowRight" ? 1 : 2)) % 3);
      else if (accept) this.start();
      else if (slot >= 0) this.demo(ORDERS[slot]);
      else return;
    } else if (screen === "reward" && accept) this.draw();
    else if (screen === "result") {
      if (code === "Escape") this.home();
      else if (code === "KeyR") this.start();
      else if (accept) {
        if (this.game.passed && level < 2) this.next();
        else this.start();
      } else return;
    } else return;
    e.preventDefault();
  };

  render() {
    const { level, screen, paused, help, sample } = this.state;
    const g = this.game,
      stage = STAGES[level],
      home = screen === "home",
      play = screen === "play";
    return (
      <div
        ref={this.node}
        className="game"
        data-screen={screen}
        data-level={level}
        data-paused={paused}
        data-bpm={stage.bpm}
        data-index={g?.index}
        data-beat={g?.current?.beat}
        data-action={g?.current?.action}
        data-hits={g?.hits}
        data-total={g?.total}
        data-numbers={g?.numbers}
        style={{ "--quarter": 60 / stage.bpm + "s" }}
      >
        <div className="scene">
          <div className="sun-rays" />
          <div className="vignette" />
        </div>
        {(play || home) && (
          <Top
            state={this.state}
            game={g}
            mute={this.mute}
            choose={this.choose}
            pause={this.pause}
            help={() => {
              this.sound("tap");
              this.setState({ help: true });
            }}
            records={this.prefs.records}
          />
        )}
        {home && (
          <>
            <HomeHero level={level} sample={sample} record={this.prefs.records[level]} />
            <HomeDock stage={stage} press={this.demo} sample={sample} start={() => this.start()} />
          </>
        )}
        {play && (
          <>
            <Cue game={g} beat={this.beat} />
            <div className="play-dock dock">
              <Rail game={g} beat={this.beat} notice={this.notice} />
              <canvas className="flow" aria-hidden="true" />
              <Status game={g} beat={this.beat} />
              <Pad stage={stage} quiz={g.reading} press={this.press} lit={this.notice} />
            </div>
          </>
        )}
        {!home && !play && (
          <Finish
            game={g}
            screen={screen}
            draw={this.draw}
            home={this.home}
            retry={() => this.start()}
            next={this.next}
          />
        )}
        {(help || paused) && (
          <Modal level={level} paused={paused} close={this.resume} retry={() => this.start()} home={this.home} />
        )}
      </div>
    );
  }
}
createRoot(document.getElementById("root")).render(<RhythmApp />);
