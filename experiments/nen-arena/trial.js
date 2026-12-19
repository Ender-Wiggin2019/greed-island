import { byId, LADDER, RAZOR_PHASES } from "./roster.js";
import { EQUIPMENT, PRIZES } from "./progress.js";
import { dealAdministratorHand } from "./administrator.js";
import { reserveLimit } from "./reserve.js";
import { LOOT_IDS, PRACTICE_HAND, drawPocket } from "./spoils.js";
export { POCKETS } from "./spoils.js";
import { Moves, randomFor, Rally } from "./engine.js";

// Only challenges ration the borrowed spells. A practice hand is reset after
// every exchange, independently of the player's Book! inventory.
export const REPLAY_WINDOW = 8;
export const STOCK = { 1007: 2, 1011: 1, 1021: 1, 1003: 1, 1004: 1 };
export const THREATS = { steal: "1007", rob: "1021", break: "1029" };
export const CARD_IDS = [
  ...new Set([
    ...Object.keys(STOCK),
    ...Object.values(THREATS),
    ...LOOT_IDS,
    ...PRACTICE_HAND,
    ...PRIZES,
    ...EQUIPMENT.map((e) => e.id),
  ]),
];

export class Trial {
  constructor(stage, {
    tournament = false, gear = null, seed = Date.now(), encounters = new Set(),
    gmStolen = [], gmRepeats = 0, legacyDeck = false,
  } = {}) {
    this.mode = tournament ? "ladder" : stage.boss ? "boss" : stage.lesson ? "lesson" : "spar";
    this.practice = !legacyDeck && (this.mode === "lesson" || this.mode === "spar");
    this.gear = gear;
    this.armorUsed = false;
    this.hintRoll = randomFor(seed ^ 0x19c5ad4d);
    this.seed = seed;
    this.reserve = reserveLimit(gear);
    this.heist = { gmStolen, gmRepeats };
    this.encounters = encounters;
    this.random = randomFor(seed);
    this.draw = randomFor(seed ^ 0xb5729a41);
    this.stats = { hits: 0, misses: 0, perfect: 0, saved: 0, seen: 0, read: 0 };
    this.stock = { ...STOCK };
    if (this.practice) {
      for (const id of Object.keys(this.stock)) this.stock[id] = Infinity;
    } else if (gear === "087") this.stock["1003"]++;
    this.loot = [];
    this.damage = 0;
    this.dealt = 0;
    this.aura = 0;
    this.wins = 0;
    this.history = [];
    this.done = false;
    this.won = false;
    this.waiting = null;
    this.meet(tournament ? byId(LADDER[0]) : stage.boss ? RAZOR_PHASES[0] : stage);
  }
  meet(stage) {
    this.stage = this.gear === "086" ? { ...stage, combo: stage.combo + 180 } : stage;
    // A rival shows signature moves on first meeting. Repeat challenges use
    // the whole deck from the start, so memorising six presses cannot win the ladder.
    const key = stage.boss ? stage.id + "-" + stage.wave : stage.id;
    this.bag = new Moves(this.stage, this.seed + this.wins, !this.encounters.has(key));
    this.encounters.add(key);
    this.round = 1;
    this.stolenAnnounced = false;
    if (this.practice) this.pocket = PRACTICE_HAND.slice();
    else if (stage.boss) {
      if (!this.pocket) {
        const hand = dealAdministratorHand(this.heist, this.draw);
        this.pocket = hand.pocket;
        this.stolenSlot = hand.slot;
      }
    } else this.pocket = drawPocket(stage.band, this.draw);
  }
  rally(origin = 0, guide = false, legacy = false) {
    const { bag, aura, gear, armorUsed, hintRoll, stage } = this;
    // Teaching cannot spend the armor, deal a hint or extend the timed exercise.
    return new Rally(guide && gear === "086" ? byId(stage.id) : stage, {
      guide,
      origin,
      reserve: this.reserve,
      legacy,
      bag,
      aura,
      gear,
      armorUsed,
      stolenAnnounced: this.stolenAnnounced,
      hintRoll,
    });
  }
  get turn() {
    return this.practice ? this.round : this.history.length + 1;
  }
  // A practice session can outlive any fixed budget of defensive spells.
  // Re-seed at the same boundaries on screen and in a resumed signed match.
  startPracticeWindow(through) {
    this.round = through + 1;
    const seed = (this.seed + Math.imul(through, 0x9e3779b1)) >>> 0;
    this.bag = new Moves(this.stage, seed, false);
    this.hintRoll = randomFor(seed ^ 0x19c5ad4d);
    this.random = randomFor(seed);
  }
  get goal() {
    if (this.mode === "ladder") return LADDER.length;
    if (this.mode === "boss") return RAZOR_PHASES.length;
    return this.mode === "spar" ? 2 : 1;
  }
  get threat() {
    const t = this.stage.threats;
    return t[(this.round - 1) % t.length];
  }
  get options() {
    if (!this.waiting) return [];
    if (this.mode === "boss" && this.waiting.attack) return ["1007"];
    const cards = this.waiting.attack ? ["1007", "1021", "1011"] : ["1003", "1004", "hard"];
    return cards.filter((id) => id === "hard" || this.stock[id] > 0);
  }
  offer(rally) {
    if (
      this.done ||
      this.waiting ||
      rally.guide ||
      rally.phase !== "cards" ||
      rally.stage !== this.stage ||
      rally === this.spent ||
      typeof rally.won !== "boolean"
    )
      return false;
    this.waiting = { attack: rally.won, sneak: rally.won && rally.sneak, threat: this.threat };
    this.spent = rally;
    this.aura = rally.aura;
    this.reserve = rally.nextReserve ?? this.reserve;
    this.dealt += rally.progress ?? rally.hits;
    this.armorUsed ||= !!rally.armorUsed;
    this.stolenAnnounced ||= !!rally.stolenAnnounced;
    for (const key of Object.keys(this.stats)) this.stats[key] += rally[key];
    return true;
  }
  cast(id, target = 0) {
    if (!this.options.includes(id) || !Number.isInteger(target) || target < 0 || target >= this.pocket.length)
      return null;
    if (this.mode === "boss" && target !== 0) return null;
    const { attack, sneak, threat } = this.waiting;
    this.waiting = null;
    if (!this.practice && id !== "hard") this.stock[id]--;
    let gained = null,
      lost = null,
      slot = null;
    const reflects = id === "1004";
    if (attack && this.mode === "boss") {
      this.wins++;
      if (this.wins === this.goal) {
        slot = this.stolenSlot;
        gained = this.pocket.splice(slot, 1)[0];
        this.loot.push(gained);
      }
    } else if (attack || (reflects && this.mode !== "boss")) {
      const aimed = id === "1021" || (sneak && id === "1007");
      slot = aimed ? target : Math.floor(this.random() * this.pocket.length);
      if (!(reflects && threat === "break")) {
        gained = this.pocket[slot];
        if (!this.practice) this.loot.push(gained);
      }
      if (!this.practice && id !== "1011") this.pocket.splice(slot, 1);
      if (attack) this.wins++;
    } else if (id === "hard") {
      this.damage++;
      if (!this.practice && this.mode !== "lesson") lost = this.loot.pop() || null;
    }
    this.won = this.wins === this.goal;
    this.done = this.won || this.damage >= 2;
    const result = {
      id,
      attack,
      sneak,
      threat,
      slot,
      gained,
      lost,
      stage: this.stage,
      round: this.round,
      attempts: this.spent.attempts || [],
      promoted: attack && !this.done && (this.mode === "ladder" || this.mode === "boss"),
    };
    if (this.done && !this.won) this.loot = [];
    this.history.push(result);
    // Leave the current scene intact for the on-beat impact animation.
    return result;
  }
  continue() {
    const last = this.history.at(-1);
    if (this.done || !last || last.stage !== this.stage || last.round !== this.round || this.waiting) return false;
    if (last.promoted) this.meet(this.mode === "boss" ? RAZOR_PHASES[this.wins] : byId(LADDER[this.wins]));
    else if (this.practice && this.round % REPLAY_WINDOW === 0) this.startPracticeWindow(this.round);
    else this.round++;
    return true;
  }
}
