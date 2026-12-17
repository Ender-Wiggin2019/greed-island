import { byId, LADDER } from "./roster.js";
import { Moves, randomFor } from "./engine.js";

// One disposable spellbook per outing. Nothing here reads a player ID, makes
// requests or writes the island card inventory.
export const STOCK = { 1007: 2, 1011: 1, 1021: 1, 1003: 1, 1004: 1 };
export const THREATS = { steal: "1007", rob: "1021", break: "1029" };
export const POCKETS = [
  ["049", "051", "099"],
  ["096", "081", "092"],
  ["050", "099", "017"],
];
export const PRIZE = "083";
export const CARD_IDS = [...new Set([...Object.keys(STOCK), ...Object.values(THREATS), ...POCKETS.flat(), PRIZE])];

export class Trial {
  constructor(stage, { tournament = false, seed = Date.now(), encounters = new Set() } = {}) {
    this.mode = tournament ? "ladder" : stage.lesson ? "lesson" : "spar";
    this.seed = seed;
    this.encounters = encounters;
    this.random = randomFor(seed);
    this.stats = { hits: 0, misses: 0, perfect: 0, saved: 0, seen: 0, read: 0 };
    this.stock = { ...STOCK };
    this.loot = [];
    this.damage = 0;
    this.aura = 0;
    this.wins = 0;
    this.history = [];
    this.done = false;
    this.won = false;
    this.waiting = null;
    this.meet(tournament ? byId(LADDER[0]) : stage);
  }
  meet(stage) {
    this.stage = stage;
    // A rival shows signature moves on first meeting. Repeat challenges use
    // the whole deck from the start, so memorising six presses cannot win the ladder.
    this.bag = new Moves(stage, this.seed + this.wins, !this.encounters.has(stage.id));
    this.encounters.add(stage.id);
    this.round = 1;
    const tier = this.mode === "ladder" ? this.wins : stage.band;
    this.pocket = POCKETS[tier].slice();
  }
  get goal() {
    return this.mode === "lesson" ? 1 : this.mode === "ladder" ? LADDER.length : 2;
  }
  get threat() {
    const t = this.stage.threats;
    return t[(this.round - 1) % t.length];
  }
  get options() {
    if (!this.waiting) return [];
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
    for (const key of Object.keys(this.stats)) this.stats[key] += rally[key];
    return true;
  }
  cast(id, target = 0) {
    if (!this.options.includes(id) || !Number.isInteger(target) || target < 0 || target >= this.pocket.length)
      return null;
    const { attack, sneak, threat } = this.waiting;
    this.waiting = null;
    if (id !== "hard") this.stock[id]--;
    let gained = null,
      lost = null,
      slot = null;
    const reflects = id === "1004";
    if (attack || reflects) {
      const aimed = id === "1021" || (sneak && id === "1007");
      slot = aimed ? target : Math.floor(this.random() * this.pocket.length);
      if (!(reflects && threat === "break")) {
        gained = this.pocket[slot];
        this.loot.push(gained);
      }
      if (id !== "1011") this.pocket.splice(slot, 1);
      if (attack) this.wins++;
    } else if (id === "hard") {
      this.damage++;
      lost = this.loot.pop() || null;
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
      promoted: attack && !this.done && this.mode === "ladder",
    };
    if (this.won && this.mode === "ladder") this.loot.push(PRIZE);
    if (this.done && !this.won) this.loot = [];
    this.history.push(result);
    // Leave the current scene intact for the on-beat impact animation.
    return result;
  }
  continue() {
    const last = this.history.at(-1);
    if (this.done || !last || last.stage !== this.stage || last.round !== this.round || this.waiting) return false;
    if (last.promoted) this.meet(byId(LADDER[this.wins]));
    else this.round++;
    return true;
  }
}
