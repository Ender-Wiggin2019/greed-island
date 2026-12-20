import { SEQUENCES, buttonsFor } from "./roster.js";
import { attackPower, reserveLimit, reserveAtStart, responseCost } from "./reserve.js";

// One absolute music clock. All public time arguments are quarter-note positions.
// The rules know nothing about DOM events, audio contexts, or the production save.
export function randomFor(seed) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let z = Math.imul(x ^ (x >>> 15), 1 | x);
    z ^= z + Math.imul(z ^ (z >>> 7), 61 | z);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(items, rng) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function makeQuiz(rng) {
  const options = shuffled([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], rng).slice(0, 3);
  return { digit: options[Math.floor(rng() * 3)], options };
}

// A shared draw bag survives successive exchanges. The opening introduces the
// actor's signature tells; all remaining tells appear before a fresh shuffle.
export class Moves {
  constructor(stage, seed = Date.now(), signature = true) {
    this.stage = stage;
    this.random = randomFor(seed);
    this.queue = [];
    this.last = null;
    this.first = signature;
  }
  next() {
    if (!this.queue.length) {
      const { moves, order, lesson } = this.stage;
      const intro = lesson || this.first ? (order || []).map((i) => moves[i]) : [];
      const rest = shuffled(
        moves.filter((m) => !intro.includes(m)),
        this.random,
      );
      this.queue = [...intro, ...rest];
      this.first = false;
      if (!lesson && this.queue[0] === this.last && this.queue.length > 1)
        [this.queue[0], this.queue[1]] = [this.queue[1], this.queue[0]];
    }
    return (this.last = this.queue.shift());
  }
}

export const livePhases = ["cue", "combo", "number"];
const snapUp = (beat) => Math.ceil(beat - 1e-7);
export class Rally {
  constructor(
    stage,
    {
      guide = false,
      origin = 0,
      bag = new Moves(stage),
      aura = 0,
      reserve,
      legacy = false,
      gear = null,
      armorUsed = false,
      stolenAnnounced = false,
      hintRoll = Math.random,
      quizSeed = Date.now(),
    } = {},
  ) {
    this.stage = stage;
    this.guide = Boolean(guide && stage.teach);
    this.bag = bag;
    this.gear = this.guide ? null : gear;
    this.hintRoll = hintRoll;
    this.armorUsed = armorUsed;
    this.stolenAnnounced = Boolean(stolenAnnounced);
    this.stolenDebut = false;
    this.bonus = 0;
    this.hint = false;
    this.roll = randomFor(quizSeed);
    this.beatMs = 60000 / stage.bpm;
    this.phase = "ready";
    this.begin = origin;
    this.until = snapUp(origin) + (this.guide ? 1 : 2);
    this.serial = 0;
    this.step = 0;
    this.hits = 0;
    this.misses = 0;
    this.saved = 0;
    this.aura = aura;
    this.legacy = legacy;
    this.guardLoss = 0;
    this.capacity = reserveLimit(this.gear);
    this.reserve = reserveAtStart(reserve, this.gear);
    this.recovered = 0;
    this.waste = 0;
    this.sneak = false;
    this.targetedBySword = false;
    this.streak = 0;
    this.swordBonusUsed = false;
    this.hammerBonusUsed = false;
    this.judgmentHits = 0;
    this.judgmentBonuses = 0;
    this.perfect = 0;
    this.seen = 0;
    this.read = 0;
    this.attempts = [];
    this.lastInput = -Infinity;
    this.won = null;
    this.last = null;
    this.move = null;
    this.presses = [];
    this.quiz = null;
    this.sound = null;
  }
  get progress() {
    return this.hits + this.bonus;
  }
  get guardLeft() {
    return Math.max(0, this.stage.limit - this.guardLoss);
  }
  get nextReserve() {
    return Math.min(this.capacity, this.reserve + 1);
  }
  get canReinforce() {
    return this.phase === "echo" && !this.legacy && !this.guide && !this.stage.three &&
      this.move?.skill === "ten" && this.last.ok && this.presses.length === 1;
  }
  set(phase, at, until, sound = null) {
    this.phase = phase;
    this.begin = at;
    this.until = until;
    this.sound = sound;
    this.serial++;
  }
  open(at) {
    // One point between prompts. The cloak supplies one extra point on the
    // fifth prompt only, even in a long rally. No timer can farm a recharge.
    this.recovered = 0;
    if (!this.guide && this.attempts.length) {
      const extra = this.gear === "095" && this.attempts.length === 4 ? 1 : 0;
      const next = Math.min(this.capacity, this.nextReserve + extra);
      this.recovered = next - this.reserve;
      this.reserve = next;
    }
    const deciding = this.stage.finisher && this.progress === this.stage.need - 1;
    this.move = this.guide ? this.stage.teach[this.step] : deciding ? this.stage.finisher : this.bag.next();
    this.stolenDebut = Boolean(this.move?.stolen && !this.stolenAnnounced);
    if (this.stolenDebut) this.stolenAnnounced = true;
    // One roll per new tell, independent of the deck and the digit draw.
    this.hint = this.gear === "090" && this.hintRoll() < 0.2;
    this.quiz = null;
    this.last = null;
    this.opened = at;
    this.presses = [];
    this.anchor = Math.round(at);
    this.set("cue", at, this.guide ? Infinity : at + this.stage.read / this.beatMs, "tap");
  }
  update(at) {
    if (!Number.isFinite(at) || at < this.until) return;
    // Start the actual decision window when the sign first becomes visible.
    switch (this.phase) {
      case "ready":
      case "breath":
        this.open(at);
        break;
      case "cue":
      case "combo":
        this.finish(at, false, "late");
        break;
      case "number":
        this.answer(null, at);
        break;
      case "echo":
        if (this.won !== null) {
          this.set("deal", at, snapUp(at) + 2, "flip");
        } else if (at >= this.next) {
          this.open(at);
        } else this.set("breath", at, this.next);
        break;
      case "deal":
        this.set("cards", at, Infinity, "flip");
        break;
    }
  }
  // A tutor holds the first prompt and explanation until the player is ready.
  advance(at) {
    if (!this.guide || this.phase !== "explain") return false;
    if (this.last.ok) this.step++;
    if (this.step === this.stage.teach.length) {
      this.set("trained", at, Infinity, "win");
    } else {
      this.set("ready", at, snapUp(at) + 1, "tap");
    }
    return true;
  }
  input(key, at) {
    if (!Number.isFinite(at) || at < this.begin) return false;
    // A late key cannot answer the next prompt on the frame which opens it.
    const before = this.serial;
    this.update(at);
    if (before !== this.serial || (at - this.lastInput) * this.beatMs < 42) return false;
    if (this.canReinforce && key === "ren") return this.reinforce(at);
    if (!livePhases.includes(this.phase)) return false;
    if (this.phase === "number") {
      if (!Number.isInteger(key) || !this.quiz.options.includes(key)) return false;
      this.lastInput = at;
      this.answer(key, at);
      return true;
    }
    if (!buttonsFor(this.stage).includes(key)) return false;
    this.lastInput = at;
    this.presses.push({ key, at });
    const required = SEQUENCES[this.move.skill];
    const step = this.presses.length - 1;
    if (key !== required[step]) {
      this.finish(at, false, "wrong");
    } else if (step + 1 < required.length) {
      // Every link gets its own full window, including the final return.
      this.set("combo", at, at + this.stage.combo / this.beatMs, "focus");
    } else {
      this.finish(at, true);
    }
    return true;
  }
  // A light guard must feel immediate. Let a real second press thicken it
  // during the initial feedback without granting a second hit or gear proc.
  reinforce(at) {
    const follow = (at - this.presses[0].at) * this.beatMs;
    if (follow >= this.stage.combo) return false;
    this.presses.push({ key: "ren", at });
    this.lastInput = at;
    const short = this.reserve < 1;
    if (!short) {
      this.reserve--;
      this.waste++;
    }
    const changes = { used: short ? "ten" : "ken", waste: !short, cost: short ? 1 : 2, short, combo: true };
    Object.assign(this.last, changes);
    Object.assign(this.attempts.at(-1), changes, {
      keys: ["ten", "ren"], follow: Math.round(follow), remaining: this.reserve,
    });
    // The follow-up may land in the last frame of the combo window.
    // Leave its cost readable and keep the next tell aligned to a downbeat.
    this.until = Math.max(this.until, at + 0.78);
    this.next = Math.max(this.next, snapUp(this.until));
    this.serial++;
    this.sound = short ? "block" : "focus";
    return true;
  }
  finish(at, ok, reason = null) {
    const { skill, weak, quiz } = this.move;
    const defense = responseCost(this.move, this.presses, ok, this.reserve);
    const { cost, partial, short, refund, power, guarded } = defense;
    if (short) {
      ok = false;
      reason = "empty";
    }
    const perfect = ok && Math.abs(at - Math.round(at)) * this.beatMs <= 155;
    const armor = !ok && this.gear === "085" && !this.armorUsed;
    if (!this.guide && !this.legacy && !armor)
      this.reserve = Math.max(0, Math.min(this.capacity, this.reserve - cost + refund));
    const absorbed = !this.guide && !ok && (armor || this.aura === 2);
    const guardDamage = ok || absorbed || this.guide ? 0
      : this.legacy ? 1 : Math.max(1, power - guarded);
    this.guardLoss += guardDamage;
    let extra = 0;
    let effect = armor ? "085" : null;
    if (ok) {
      if (skill === "ren") this.aura = Math.min(this.aura + 1, 2);
      if (weak && skill === "zetsu") {
        this.sneak = true;
        this.targetedBySword = false;
      }
      this.hits++;
      this.streak++;
      if (!this.stage.boss && this.gear === "094" && skill === "hatsu" && !this.sneak) {
        this.sneak = true;
        this.targetedBySword = true;
        effect = "094";
      }
      let power = 0;
      if (this.gear === "083" && this.streak === 4 && !this.swordBonusUsed) {
        this.swordBonusUsed = true;
        power = 1;
      } else if (this.gear === "088" && skill === "hatsu" && !this.hammerBonusUsed) {
        this.hammerBonusUsed = true;
        power = 1;
      } else if (this.gear === "082" && ["gyo", "ken", "en"].includes(skill)) {
        this.judgmentHits++;
        if (this.judgmentHits % 3 === 0 && this.judgmentBonuses < 2) power = 1;
      }
      // Bonus damage is capped at remaining HP. Razor reserves one point
      // for a successful return, including if a boosted combo would overkill.
      const ceiling = this.stage.need - (this.stage.finisher ? 1 : 0);
      extra = Math.max(0, Math.min(power, ceiling - this.progress));
      if (extra > 0) {
        this.bonus += extra;
        if (this.gear === "082" && this.judgmentHits % 3 === 0) this.judgmentBonuses++;
        effect = this.gear;
      }
      if (perfect) this.perfect++;
    } else if (!this.guide) {
      if (absorbed) {
        if (armor) this.armorUsed = true;
        else this.aura = 0;
        this.saved++;
      } else {
        this.misses++;
        this.streak = 0;
      }
    }
    this.last = {
      skill,
      used: partial ? "ten" : skill,
      power, guarded, guardDamage, partial, short, cost, refund, waste: false,
      ok,
      perfect,
      reason,
      absorbed,
      effect,
      damage: ok && !this.guide ? 1 + extra : 0,
      weak: !!weak,
      number: null,
      combo: this.phase === "combo",
    };
    if (!this.guide) {
      // Record only this outing's tells and relative timings. Neither the
      // musical gap before a tell nor the optional quiz belongs to reaction time.
      const [first, second, third] = this.presses;
      this.attempts.push({
        label: this.move.label,
        skill,
        used: this.last.used,
        power, guarded, guardDamage, partial, short, cost, refund, waste: false, remaining: this.reserve,
        ok,
        absorbed,
        reason,
        effect,
        damage: this.last.damage,
        hinted: this.hint,
        keys: this.presses.map((p) => p.key),
        reaction: first ? Math.round((first.at - this.opened) * this.beatMs) : null,
        follow: second ? Math.round((second.at - first.at) * this.beatMs) : null,
        third: third ? Math.round((third.at - second.at) * this.beatMs) : null,
      });
      if (this.progress >= this.stage.need) this.won = true;
      else if (this.guardLoss >= (this.legacy ? this.stage.previousLimit ?? this.stage.limit : this.stage.limit)) this.won = false;
    }
    if (ok && quiz) {
      this.quiz = makeQuiz(this.roll);
      this.seen++;
      this.set("number", at, this.guide ? Infinity : at + 3100 / this.beatMs, "number");
      return;
    }
    this.feedback(at, ok ? (perfect ? "perfect" : "good") : absorbed ? "block" : "miss");
  }
  answer(key, at) {
    const correct = key === this.quiz.digit;
    this.last.number = correct ? "right" : key == null ? "skip" : "wrong";
    if (correct) this.read++;
    // Reading out the figure is playful. Gyo has already earned the hit.
    this.feedback(at, correct ? "perfect" : "good");
  }
  feedback(at, sound) {
    if (this.guide) {
      this.set("explain", at, Infinity, sound);
      return;
    }
    const window = attackPower(this.move) === 1 && !this.stage.three && this.last.ok ? this.stage.combo / this.beatMs : 0;
    const end = at + Math.max(this.won === null ? 1.27 : 1.1, window);
    this.next = Math.max(this.anchor + 4, snapUp(end));
    this.set("echo", at, end, sound);
  }
}
