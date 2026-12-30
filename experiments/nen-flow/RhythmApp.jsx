import React from "react";
import { ORDERS, RhythmGame, STAGES, stageFor } from "./engine.js";
import { createMusic } from "./music.js";
import { startFlow, paintFlow, castFlight, movePortrait } from "./flow.js";
import { Top, HomeHero, HomeDock, Modal } from "./panels.jsx";
import { Roster, Battle, Finish, ChoicesError } from "./DuelPanels.jsx";
import { BattleReview } from "../../src/components/duel/BattleReview.jsx";

const PREF = "gi.practice.rhythm.v2";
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

export default class RhythmApp extends React.Component {
  constructor(props) {
    super(props);
    this.reviewHistory = Array.isArray(props.battle?.log) ? props.battle.log.slice(-24) : [];
  }
  prefs = readPrefs();
  music = createMusic();
  game = null;
  node = React.createRef();
  frameId = null;
  origin = 0;
  musicRunning = false;
  notice = null;
  serial = 0;
  tabFocus = false;
  beat = -1;
  live = !!this.props.battle;
  state = {
    level: stageFor(this.props.battle?.npcId)?.index ?? 0,
    screen: this.props.battle?.rhythm?.score ? "choice" : "home",
    muted: this.props.initialMuted ?? this.prefs.muted,
    paused: false,
    help: false,
    roster: false,
    sample: null,
    view: this.props.battle || null,
    outcome: null,
    reviewOpen: false,
    pending: false,
    error: null,
  };
  get nen() {
    const r = this.state.view?.rhythm;
    return this.live && (!r || r.rule === "nen-v2") ? this.props.nen : null;
  }
  active = false;
  busy = false;

  appendReview = (reply) => {
    const incoming = Array.isArray(reply?.log) && reply.log.length > 0
      ? reply.log
      : Array.isArray(reply?.battle?.log)
        ? reply.battle.log
        : [];
    if (incoming.length > 0) this.reviewHistory = [...this.reviewHistory, ...incoming].slice(-24);
  };
  openReview = () => this.setState({ reviewOpen: true });
  closeReview = () => this.setState({ reviewOpen: false });

  componentDidMount() {
    this.active = true;
    this.music.setMuted(this.state.muted);
    document.addEventListener("keydown", this.key);
    document.addEventListener("pointerdown", this.resetTab, true);
    document.addEventListener("visibilitychange", this.visibility);
    window.addEventListener("blur", this.pause);
    window.addEventListener("pagehide", this.pause);
  }
  componentWillUnmount() {
    this.active = false;
    document.removeEventListener("keydown", this.key);
    document.removeEventListener("pointerdown", this.resetTab, true);
    document.removeEventListener("visibilitychange", this.visibility);
    window.removeEventListener("blur", this.pause);
    window.removeEventListener("pagehide", this.pause);
    this.stop();
    this.music.destroy();
  }
  getSnapshotBeforeUpdate(_, prev) {
    if (MOTION.matches || prev.screen === this.state.screen) return null;
    return this.node.current?.querySelector(".challenge .cast-art")?.getBoundingClientRect() || null;
  }
  componentDidUpdate(_prevProps, prev, portrait) {
    if (portrait) movePortrait(this.node.current.querySelector(".challenge .cast-art"), portrait);
    const { screen, paused } = this.state;
    if (this.nen && screen === "play") return;
    if (paused || this.busy || !this.musicRunning || !["play", "choice", "impact"].includes(screen)) return;
    const root = this.node.current;
    if (prev.screen !== screen || !this.gate) this.gate = root.querySelector(".card-gate");
    if (prev.screen !== screen) this.nextButton = screen === "impact" ? root.querySelector(".skip") : null;
    if (screen === "play") {
      if (prev.screen !== "play" || !this.rail) {
        this.rail = root.querySelector(".conveyor");
        this.ring = root.querySelector(".target-aura");
        this.readClock = root.querySelector(".read-clock circle");
        this.portrait = root.querySelector(".teacher-card");
      }
      this.paint(this.music.position() - this.origin);
    }
    if (this.frameId === null) this.frameId = requestAnimationFrame(this.frame);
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
    this.musicRunning = false;
    this.gate = null;
    this.music.stop();
  };
  sound = (kind) => {
    this.music.unlock();
    this.music.fx(kind);
  };
  mute = () => {
    const muted = !this.state.muted;
    if (this.props.initialMuted == null) this.prefs.muted = muted;
    this.music.setMuted(muted);
    if (!muted) this.sound("tap");
    this.setState({ muted });
    this.save();
  };
  choose = (level) => {
    clearTimeout(this.sampleTimer);
    this.sound("tap");
    if (!this.live)
      this.setState({ level: (level + STAGES.length) % STAGES.length, sample: null, roster: false, view: null });
  };
  demo = (key) => {
    if (!ORDERS.slice(0, STAGES[this.state.level].tips.length).includes(key)) return;
    clearTimeout(this.sampleTimer);
    this.sound({ attack: "perfect", guard: "good", focus: "focus", ten: "number" }[key]);
    this.setState({ sample: { key } });
    this.sampleTimer = setTimeout(() => this.setState({ sample: null }), 850);
  };
  // An action always addresses the last confirmed battle and phrase. Keep
  // that snapshot until the response arrives, including on the final card.
  send = async (view, action, onSuccess, source) => {
    if (this.busy || !this.active) return;
    this.busy = true;
    this.setState({ pending: true, error: null });
    const payload = { ...action, battleId: view.id, turn: view.turn };
    try {
      const flight =
        action.spellId && !MOTION.matches
          ? castFlight(this.node.current, source, view.rhythm?.phase === "guard", action.targetPouchIndex)
          : null;
      const [reply] = await Promise.all([
        this.live ? this.props.onAction(payload, source) : this.practice.act(payload),
        flight,
      ]);
      if (!this.active) return;
      this.busy = false;
      this.setState({ pending: false });
      this.appendReview(reply);
      onSuccess(reply);
    } catch (error) {
      if (!this.active) return;
      this.busy = false;
      this.stop();
      this.retryAction = error.code === "RHYTHM_MOVED" ? null : () => this.send(view, action, onSuccess);
      this.setState({ pending: false, screen: "error", error: error.message || "对决记录没有同步，请重试。" });
    }
  };
  start = () => {
    if (this.busy) return;
    this.stop();
    this.music.unlock();
    if (!this.live) this.practice = this.props.createPractice(STAGES[this.state.level]);
    const view = this.live ? this.state.view : this.practice.view;
    this.setState({ view, help: false, paused: false, sample: null, error: null, outcome: null });
    if (view.rhythm) this.beginPhrase(view);
    else
      this.send(view, { kind: "rhythm_start", ...(this.nen && { rule: "nen-v2" }) }, (res) =>
        this.beginPhrase(res.battle),
      );
  };
  scoreMusic = (phase, turn) => {
    const stage = this.nen ? this.nen.stage(this.state.view) : STAGES[this.state.level];
    if (!this.musicRunning) {
      this.music.start(stage.bpm, stage.band, Infinity, turn);
      this.musicRunning = true;
    }
    this.music.setPhase(phase, turn);
  };
  beginPhrase = (view) => {
    this.notice = null;
    this.beat = -1;
    this.game = this.nen ? null : new RhythmGame(this.state.level, view.rhythm.seed, view.turn);
    const continuing = this.musicRunning;
    this.scoreMusic("play", view.turn);
    this.origin = continuing ? Math.ceil(this.music.position()) : 0;
    this.flow = null;
    if (this.nen) {
      if (this.frameId !== null) cancelAnimationFrame(this.frameId);
      this.frameId = null;
      this.rally = this.nen.create(view, this.origin);
    }
    const pause = !this.nen && !!document.hidden;
    if (pause) this.music.pause();
    this.setState({ view, screen: "play", paused: pause, help: false, sample: null });
  };
  home = () => {
    if (this.busy) return;
    this.stop();
    if (this.live) {
      this.props.onClose();
      return;
    }
    this.game = this.practice = null;
    this.notice = null;
    this.setState({
      screen: "home",
      paused: false,
      help: false,
      roster: false,
      sample: null,
      view: null,
      outcome: null,
      reviewOpen: false,
      error: null,
    });
  };
  next = () => {
    this.home();
    this.choose(this.state.level + 1);
  };
  visibility = () => {
    if (document.hidden) this.pause();
  };
  pause = () => {
    if (this.nen && this.state.screen === "play") return;
    if (!["play", "choice", "impact"].includes(this.state.screen) || this.state.paused || this.busy) return;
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
  end = (taps = this.game.taps) => {
    if (this.busy) return;
    this.flow = null;
    this.rail = null;
    this.send(this.state.view, { kind: "rhythm_score", taps }, ({ battle }) => {
      this.scoreMusic("cards", battle.turn);
      this.music.fx(battle.rhythm.score.passed ? "flip" : "retry");
      this.setState({ view: battle, screen: "choice" }, () => {
        if (document.hidden) this.pause();
      });
    });
  };
  use = (action, source) => {
    if (this.state.screen !== "choice" || this.busy || this.state.paused) return;
    this.music.unlock();
    const view = this.state.view;
    this.scoreMusic("cards", view.turn);
    if (action.spellId) this.music.fx("flip");
    this.send(
      view,
      { kind: "rhythm_use", ...action },
      ({ battle, outcome, coinDelta }) => {
        const rhythm = outcome?.rhythm || battle.rhythm;
        const event = rhythm.history.at(-1);
        const earned = outcome && Number.isFinite(coinDelta) ? { ...outcome, coins: coinDelta } : outcome;
        this.scoreMusic("impact", view.turn);
        this.impactStart = this.music.position();
        this.impactEnd = Math.ceil(this.impactStart) + 2;
        this.music.fx(
          { take: "steal", reflect: "steal", block: "block", hurt: "miss", strike: "good", spell: "flip" }[
            event.effect
          ],
        );
        this.setState({ view: battle || view, screen: "impact", event, outcome: earned }, () => {
          if (document.hidden) this.pause();
        });
        if (!this.live && outcome) {
          const id = view.npcId;
          const old = this.prefs.records[id];
          const hits = rhythm.history.reduce((n, x) => n + x.score.hits, 0);
          const clear =
            !!old?.clear || (rhythm.history.some((x) => x.score.passed) && outcome.result !== "lost_loot");
          this.prefs.records[id] = { hits: Math.max(old?.hits || 0, hits), clear };
          this.save();
        }
      },
      source,
    );
  };
  fleeBow = (source) => this.tryEscape("bow_arrow", source);
  fleeSoul = (source) => this.tryEscape("soul_escape", source);
  tryEscape = (kind, source) => {
    if (!this.live || this.busy || !this.active) return;
    const view = this.state.view;
    if (!view?.rhythm) return;
    if (kind === "bow_arrow" && !(view.player?.bowArrows > 0)) return;
    if (kind === "soul_escape" && (!(view.player?.soulEscapePct > 0) || view.player.soulAttempted)) return;
    if (!["choice", "play", "impact"].includes(this.state.screen)) return;
    if (this.state.screen === "play" && !this.nen && !this.state.paused) return;
    this.music.unlock();
    this.sound("flip");
    this.send(
      view,
      { kind },
      ({ battle, outcome, coinDelta }) => {
        if (!outcome && battle) {
          this.setState({ view: battle });
          return;
        }
        this.stop();
        const earned = outcome && Number.isFinite(coinDelta) ? { ...outcome, coins: coinDelta } : outcome;
        this.music.fx("win");
        this.setState({ paused: false, help: false, outcome: earned, screen: "result" });
      },
      source,
    );
  };
  continue = () => {
    if (this.state.screen !== "impact" || this.state.paused) return;
    if (this.state.outcome) {
      this.stop();
      this.music.fx(this.state.outcome.result === "lost_loot" ? "retry" : "win");
      this.setState({ screen: "result" });
    } else this.beginPhrase(this.state.view);
  };

  // Move the entire strip by one note-width per quarter. Every display
  // refresh, cue and input uses the same continuous music position.
  paint = (pos) => {
    if (!this.rail) return;
    this.rail.style.transform = "translate3d(" + -pos * 100 + "%,0,0)";
    this.readClock.style.strokeDashoffset = String(100 * (1 - this.game.timeLeft));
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
      wasInRing = g.inRing,
      beat = Math.floor(pos + 1e-7);
    const before = this.notice;
    if (before && pos >= before.until) this.notice = null;
    if (key) g.press(key, pos);
    else g.advance(pos);
    if (g.index !== old) {
      if (g.done) this.scoreMusic("opening", g.round);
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
      this.notice = {
        grade,
        key: choice,
        id: ++this.serial,
        at,
        until: at + (note.action === "number" ? 1.25 : 0.91),
      };
    } else if (
      key &&
      g.current &&
      pos >= 1.7 &&
      !g.open &&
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
    const changed =
      old !== g.index ||
      this.beat !== beat ||
      this.notice !== before ||
      wasOpen !== g.open ||
      wasInRing !== g.inRing;
    this.beat = beat;
    this.paint(pos);
    if (changed) this.forceUpdate();
  };
  frame = () => {
    this.frameId = null;
    const { screen, paused } = this.state;
    if (paused || this.busy || !this.musicRunning) return;
    const position = this.music.position();
    if (this.gate && !MOTION.matches) {
      const bounce = (1 - (Math.max(0, position) % 1)) ** 4;
      this.gate.style.transform = "scale(" + (1 + 0.065 * bounce) + ")";
    }
    if (this.nen && screen === "play") return;
    if (screen === "play") this.judge(position - this.origin);
    else if (screen === "impact") {
      if (position >= this.impactEnd) {
        this.continue();
        return;
      }
      const progress = (position - this.impactStart) / (this.impactEnd - this.impactStart);
      this.nextButton?.style.setProperty("--impact-progress", String(Math.max(0, progress)));
    }
    if (this.musicRunning && !this.busy && this.frameId === null) this.frameId = requestAnimationFrame(this.frame);
  };
  press = (key) => {
    if (this.busy || this.state.screen !== "play" || this.state.paused || this.state.help || this.game.done) return;
    this.judge(this.music.position() - this.origin, key);
  };
  resetTab = () => {
    this.tabFocus = false;
  };
  key = (e) => {
    if (this.nen && this.state.screen === "play") return;
    if (this.busy || this.state.roster || e.defaultPrevented) return;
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
    if (this.tabFocus && accept && e.composedPath()[0] instanceof HTMLButtonElement) return;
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
    else if ((screen === "choice" || screen === "impact") && (code === "Escape" || code === "KeyP")) this.pause();
    else if (screen === "play") {
      if (code === "KeyP" || code === "Escape") this.pause();
      else if (num && this.game.reading) this.press(String(num));
      else if (slot >= 0) this.press(this.game.reading ? String(slot + 1) : ORDERS[slot]);
      else return;
    } else if (screen === "home") {
      if (!this.live && num) this.choose([0, 7, 12][num - 1]);
      else if (!this.live && (code === "ArrowLeft" || code === "ArrowRight"))
        this.choose(level + (code === "ArrowRight" ? 1 : -1));
      else if (accept) this.start();
      else if (slot >= 0 && !this.nen) this.demo(ORDERS[slot]);
      else if (this.live && code === "Escape") this.home();
      else return;
    } else if (screen === "choice") {
      if (num) this.node.current.querySelector('[data-slot="' + num + '"]')?.click();
      else if (code === "ArrowLeft" || code === "ArrowRight")
        this.node.current.querySelector(code === "ArrowLeft" ? ".page-prev" : ".page-next")?.click();
      else if (accept && !this.node.current.querySelector(".spell-card"))
        this.node.current.querySelector(".fallback")?.click();
      else return;
    } else if (screen === "impact" && accept) this.continue();
    else if (screen === "result") {
      if (code === "Escape" || (this.live && accept)) this.home();
      else if (!this.live && code === "KeyR") this.start();
      else if (!this.live && accept) {
        if (this.state.outcome.result !== "lost_loot" && level < STAGES.length - 1) this.next();
        else this.start();
      } else return;
    } else return;
    e.preventDefault();
  };

  render() {
    const { level, screen, paused, help, sample, roster, pending, view, outcome, event, error, reviewOpen } = this.state;
    if (this.nen && (screen === "home" || screen === "play"))
      return (
        <div ref={this.node} data-screen={screen} data-live="true">
          {this.nen.render(this)}
        </div>
      );
    const g = this.game,
      stage = this.nen ? { ...STAGES[level], ...this.nen.stage(view), index: level } : STAGES[level],
      home = screen === "home",
      play = screen === "play",
      inBattle = play || screen === "choice" || screen === "impact";
    return (
      <div
        ref={this.node}
        className="game"
        data-screen={screen}
        data-battle={inBattle}
        data-level={level}
        data-band={stage.band}
        data-live={this.live}
        data-round={screen === "impact" ? event.turn : view?.turn}
        data-open={play && g.open}
        data-closing={play && g.closing}
        data-phase={view?.rhythm?.phase}
        data-paused={paused}
        data-bpm={stage.bpm}
        data-index={g?.index}
        data-beat={g?.current?.beat ?? g?.endBeat}
        data-action={play && g.open ? g.current?.action : undefined}
        data-hits={g?.hits}
        data-total={g?.total}
        data-misses={g?.misses}
        data-need={stage.need}
        data-limit={stage.limit}
        data-numbers={g?.numbers}
        style={{ "--quarter": 60 / stage.bpm + "s" }}
      >
        <div className="scene">
          <div className="sun-rays" />
          <div className="vignette" />
        </div>
        {(inBattle || home) && (
          <Top
            state={this.state}
            game={g}
            overrideStage={stage}
            mute={this.mute}
            choose={this.choose}
            pause={this.pause}
            onOpenReview={this.openReview}
            help={() => {
              this.sound("tap");
              this.setState({ help: true });
            }}
            live={this.live}
            onPractice={this.props.onPractice}
            onExitPractice={this.props.onExitPractice}
            home={this.home}
            roster={() => this.setState({ roster: true })}
          />
        )}
        {home && (
          <>
            <HomeHero level={level} sample={sample} record={!this.live && this.prefs.records[stage.id]} />
            <HomeDock
              stage={stage}
              press={this.demo}
              sample={sample}
              start={this.start}
              pending={pending}
              view={view}
            />
          </>
        )}
        {inBattle && (
          <Battle
            stage={stage}
            view={view}
            screen={screen}
            g={g}
            beat={this.beat}
            press={this.press}
            notice={this.notice}
            use={this.use}
            fleeBow={this.live ? this.fleeBow : null}
            fleeSoul={this.live ? this.fleeSoul : null}
            pending={pending}
            event={event}
            outcome={outcome}
            next={this.continue}
            onOpenReview={this.openReview}
          />
        )}
        {reviewOpen && !(this.nen && screen === "play") && (
          <BattleReview
            lines={this.reviewHistory}
            title="战斗回顾"
            subtitle="按时间顺序查看本场念战战报。"
            labels={{ you: "你", npc: view?.name || "对手", sys: "战报" }}
            onClose={this.closeReview}
          />
        )}
        <div className="cast-overlay" aria-hidden="true" />
        {roster && (
          <Roster
            level={level}
            records={this.prefs.records}
            choose={this.choose}
            close={() => this.setState({ roster: false })}
          />
        )}
        {screen === "result" && (
          <Finish
            stage={stage}
            outcome={outcome}
            home={this.home}
            retry={this.start}
            next={this.next}
            live={this.live}
            onReview={this.openReview}
          />
        )}
        {screen === "error" && (
          <ChoicesError
            error={error}
            home={this.home}
            retry={this.retryAction}
            live={this.live}
            pending={pending}
          />
        )}
        {(help || paused) && this.nen && this.nen.pause(this)}
        {(help || paused) && !this.nen && (
          <Modal
            level={level}
            paused={paused}
            live={this.live}
            view={view}
            fleeBow={this.live ? this.fleeBow : null}
            fleeSoul={this.live ? this.fleeSoul : null}
            pending={pending}
            close={this.resume}
            retry={this.start}
            home={this.home}
          />
        )}
      </div>
    );
  }
}
