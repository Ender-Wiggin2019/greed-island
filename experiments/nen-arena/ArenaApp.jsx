import React from "react";
import { createMusic } from "../nen-flow/music.js";
import { castFlight } from "../nen-flow/flow.js";
import { sendAura, paintAura } from "./aura.js";
import { KEYS, byId } from "./roster.js";
import {
  allowed,
  canChallengeRazor,
  canEnterLadder,
  collected,
  gearFor,
  locations,
  normalize,
  loadProfile,
  mergeProfiles,
  saveProfile,
  settle,
} from "./progress.js";
import { Album, Farewell, Invitation, GearPanel } from "./Finale.jsx";
import { Trial } from "./trial.js";
import { Nav, Journey, Brief, Tournament, Roster, Expressions, Results } from "./Views.jsx";
import { Combat } from "./Combat.jsx";
import { Panel } from "./Shared.jsx";
import { encodeRally } from "./replay.js";

function recommended(p) {
  const places = locations(p);
  const next = places.findIndex((g) => !p.done.includes(g.id));
  return next < 0 ? places.length - 1 : next;
}
function route(page, p, stage) {
  if (page === "brief" && stage.boss) return canChallengeRazor(p) ? "invitation" : "map";
  if (page === "brief" && !allowed(p, stage)) return "roster";
  if (page === "invitation" && !canChallengeRazor(p)) return "map";
  if (page === "farewell" && !collected(p)) return "album";
  return page;
}

// The trial and its clock belong only to this mounted screen. React redraws
// when the judgement changes, not for individual notes or frames.
export default class ArenaApp extends React.Component {
  root = React.createRef();
  encounters = new Set();
  constructor(props) {
    super(props);
    const { entry = "map", stageId = "basics", persist = false } = props;
    this.match = props.host?.match || null;
    this.persistent = persist && !props.initialProfile;
    const base = props.initialProfile || loadProfile(this.persistent);
    const dreamMirror = base?.journey ? Boolean(base.dreamMirror) : true;
    const profile = { ...normalize({ ...base, islandProgress: props.islandProgress }), ...(base?.journey ? { dreamMirror } : {}) };
    const selected = locations(profile).findIndex((g) => g.id === stageId);
    const stage = byId(stageId);
    this.state = {
      page: route(entry === "brief" && stageId === "arena" ? "tournament" : entry, profile, stage),
      selected: selected > 0 ? selected : recommended(profile),
      stage,
      profile,
      equipment: !!props.showLoadout,
      storageFailed: false,
      muted: Boolean(props.initialMuted),
      pending: false,
      syncError: null,
      paused: false,
      impact: null,
      target: 0,
    };
  }
  componentDidMount() {
    this.mounted = true;
    this.music = this.props.duel?.music || createMusic();
    this.music.setMuted(this.state.muted);
    if (this.persistent && this.props.islandProgress) this.save(this.state.profile);
    this.noMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.touchRoot = this.root.current;
    this.touchRoot.addEventListener("touchstart", this.touch, { passive: false });
    document.addEventListener("keydown", this.key);
    document.addEventListener("visibilitychange", this.visibility);
    window.addEventListener("pagehide", this.away);
    if (this.props.duel) this.beginLive();
  }
  componentDidUpdate(previous) {
    // A host may finish loading its read-only snapshot after this page opens.
    const { islandProgress } = this.props;
    if (islandProgress && islandProgress !== previous.islandProgress) {
      this.save(normalize({ ...this.state.profile, islandProgress }));
    }
  }
  componentWillUnmount() {
    this.mounted = false;
    this.touchRoot.removeEventListener("touchstart", this.touch);
    document.removeEventListener("keydown", this.key);
    document.removeEventListener("visibilitychange", this.visibility);
    window.removeEventListener("pagehide", this.away);
    this.endClock();
    if (!this.props.duel) this.music.destroy();
  }
  endClock = () => {
    cancelAnimationFrame(this.frame);
    if (!this.props.duel) this.music.stop();
    this.trails = [];
    this.flight = null;
  };
  go = (page, changes = {}) => {
    if (this.syncing) return;
    if (this.props.duel) return this.props.duel.home();
    this.endClock();
    this.rally = null;
    const profile = changes.profile || this.state.profile;
    const destination = route(page, profile, changes.stage || this.state.stage);
    if (destination === "invitation" || destination === "farewell") {
      this.music.unlock();
      this.music.fx(destination === "invitation" ? "flip" : "win");
    }
    this.setState(
      { page: destination, equipment: false, paused: false, impact: null, target: 0, ...changes },
      () => {
        this.root.current.scrollTop = 0;
      },
    );
  };
  sync = async (route, body, accepted) => {
    if (this.syncing) return;
    this.syncing = true;
    this.setState({ pending: true, syncError: null });
    try {
      const reply = await this.props.host.call("arena/" + route, body);
      if (!this.mounted) return;
      this.syncing = false;
      this.match = reply.match;
      this.setState({ profile: reply.profile, pending: false }, () => accepted?.(reply));
    } catch (error) {
      if (!this.mounted) return;
      this.syncing = false;
      this.retry = ["ARENA_STALE", "SESSION_CHANGED", "ARENA_LOCKED"].includes(error.code)
        ? null
        : () => this.sync(route, body, accepted);
      this.setState({ syncError: error.message || "修行记录没有同步，请重试。", pending: false });
    }
  };
  save = (incoming) => {
    if (this.props.host) {
      const gearChanged = this.state.profile.gear !== incoming.gear;
      return this.sync("settings", gearChanged ? { gear: incoming.gear } : { read: true });
    }
    const profile = this.persistent ? mergeProfiles(loadProfile(true), incoming) : incoming;
    const saved = saveProfile(this.persistent, profile);
    this.setState({ profile, storageFailed: this.persistent && !saved });
  };
  equipment = () => this.setState({ equipment: !this.state.equipment });
  equip = (gear) => {
    const { profile } = this.state;
    if (gear !== null && !gearFor(profile).some((e) => e.id === gear)) return;
    this.save({ ...profile, gear });
    this.setState({ equipment: false });
  };
  choose = (i) => {
    this.setState({ selected: i });
  };
  brief = (stage) => this.go("brief", { stage, ...(stage.lesson ? { selected: stage.lesson - 1 } : {}) });
  start = (stage, { guide = false, tournament = false } = {}) => {
    const { profile } = this.state;
    if (!tournament && stage && !stage.lesson && !stage.boss && profile.journey && !profile.dreamMirror) return;
    if (tournament ? !canEnterLadder(profile) : !allowed(profile, stage)) return;
    this.endClock();
    this.before = profile;
    this.session = { stage, guide, tournament };
    if (this.props.host) {
      this.music.unlock();
      return this.sync("start", { stageId: tournament ? "arena" : stage.id }, () => this.resumeMatch(guide));
    }
    this.trial = new Trial(stage, {
      tournament, gear: profile.gear, encounters: this.encounters,
      gmStolen: profile.gmStolen, gmRepeats: profile.gmRepeats,
    });
    if (tournament && !profile.seen) this.save(settle(profile, this.trial));
    this.music.unlock();
    this.openRally(guide, true);
  };
  resumeMatch = (guide = false) => {
    this.music.unlock();
    try {
      this.trial = this.props.host.resume(this.match);
      const tournament = this.match.stageId === "arena";
      this.session = { stage: this.trial.stage, tournament, guide };
      this.before = this.state.profile;
      this.openRally(guide, true);
    } catch {
      this.retry = null;
      this.setState({ syncError: "上次的修行记录无法继续，请返回小岛重新开始。" });
    }
  };
  beginLive = () => {
    const { view, rally } = this.props.duel;
    const { rhythm } = view;
    this.rally = rally;
    this.trial = {
      mode: "live",
      stage: rally.stage,
      round: view.turn,
      damage: rhythm.damage,
      wins: view.turn,
      goal: view.maxTurns,
      threat: rhythm.threat,
      loot: view.loot?.cards || [],
      options: [],
    };
    this.trails = [];
    this.impactEnd = null;
    this.setState({ page: "combat", stage: rally.stage }, () => {
      if (document.hidden) this.pause();
      else this.frame = requestAnimationFrame(this.tick);
    });
  };
  restart = () => this.start(this.session.stage, this.session);
  openRally = (guide = false, fresh = false) => {
    const { stage, round } = this.trial;
    if (fresh) this.music.start(stage.bpm, stage.band, Infinity, round);
    else this.music.setPhase("play", round);
    const origin = fresh ? 0 : this.music.position();
    this.rally = this.trial.rally(origin, guide);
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
    if (this.props.duel) this.props.duel.mute();
    this.setState({ muted: this.music.setMuted(!this.state.muted) });
  };
  visibility = () => {
    if (document.hidden) this.away();
  };
  away = () => {
    if (this.rally && !this.state.paused) this.pause();
  };
  pause = () => {
    if (!this.rally || this.syncing || this.state.syncError || (this.props.duel && this.rally.phase === "cards"))
      return;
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
    if (!r || this.state.paused || this.state.syncError || this.syncing) return;
    const at = this.music.position();
    if (this.flight && at >= this.flight.land) {
      this.resolveSpell(at);
      if (this.syncing) return;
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
    if (r.phase === "number" && this.state.profile.firstDigit == null) {
      // A keepsake for the last page. It never affects judgement or rewards.
      const profile = { ...this.state.profile, firstDigit: r.quiz.digit };
      if (this.props.host || this.props.duel) this.setState({ profile });
      else this.save(profile);
    }
    if (r.phase === "deal") this.music.setPhase("opening", this.trial.round);
    if (r.phase === "cards") {
      if (this.props.duel) {
        this.props.duel.score(encodeRally(r));
        this.forceUpdate();
        return;
      }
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
    if (
      this.syncing ||
      this.state.syncError ||
      this.props.duel ||
      this.state.paused ||
      this.impactEnd !== null ||
      this.rally?.phase !== "cards"
    )
      return;
    if (this.flight || !this.trial.options.includes(id)) return;
    const at = this.music.position();
    const target = this.state.target;
    const aimed = !this.trial.stage.boss && (id === "1021" || (id === "1007" && this.rally.sneak));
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
    if (this.props.host) {
      cancelAnimationFrame(this.frame);
      return this.sync(
        "turn",
        {
          matchId: this.match.id,
          turn: this.trial.turn,
          taps: encodeRally(this.rally),
          card: id,
          target,
          firstDigit: this.state.profile.firstDigit,
        },
        () => {
          this.impact(id, target, this.music.position());
          this.frame = requestAnimationFrame(this.tick);
        },
      );
    }
    this.impact(id, target, at);
  };
  impact = (id, target, at) => {
    const result = this.trial.cast(id, target);
    if (!result) return;
    if (!this.props.host && (this.trial.done || result.promoted)) this.save(settle(this.state.profile, this.trial));
    this.music.setPhase("impact", this.trial.round);
    this.music.fx(result.attack ? "steal" : id === "hard" ? "miss" : "block");
    this.impactEnd = Math.ceil(at) + (result.promoted ? 3 : 2);
    this.setState({ impact: result });
  };
  complete = () => {
    const t = this.trial;
    this.go("result", { selected: recommended(this.state.profile) });
    this.music.fx(t.won ? "win" : "retry");
  };
  key = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return;
    if (this.state.equipment || this.syncing || this.state.syncError) return;
    const target = e.composedPath()[0];
    if (target?.closest?.("input, textarea, select, [contenteditable=true]")) return;
    if (this.props.host && !this.rally && e.code === "Escape" && !this.root.current.querySelector("dialog[open]")) {
      e.preventDefault();
      this.props.host.exit();
      return;
    }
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
      !target?.closest?.("button")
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
      } else if (r.won && !r.stage.boss && ["ArrowLeft", "ArrowRight"].includes(k)) {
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
        {this.state.syncError && (
          <Panel label="修行记录尚未同步" close={this.props.host.exit}>
            <p>{this.state.syncError}</p>
            {this.retry && (
              <button className="na-primary" onClick={this.retry}>
                重试
              </button>
            )}
            <button className="na-link" onClick={this.props.host.exit}>
              返回小岛
            </button>
          </Panel>
        )}
        {this.state.pending && (
          <div role="status" className="na-saving">
            正在记录修行…
          </div>
        )}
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
              ) : page === "album" ? (
                <Album app={this} />
              ) : page === "invitation" ? (
                <Invitation app={this} />
              ) : page === "farewell" ? (
                <Farewell app={this} />
              ) : page === "tournament" ? (
                <Tournament app={this} />
              ) : (
                <Results app={this} />
              )}
            </div>
            <div className="na-footer">
              {this.props.host
                ? "练习咒语不限次数 · 挑战按场借牌，均不扣库存"
                : this.state.storageFailed
                  ? "本地存储不可用 · 进度只保留到本页关闭"
                  : this.persistent
                    ? "修行试玩 · 练习咒语不限次数，卡册与成就只保存在本机"
                    : "修行试玩 · 本页独立体验，不写入存档"}
            </div>
            {this.state.equipment && <GearPanel app={this} />}
          </div>
        )}
      </main>
    );
  }
}
