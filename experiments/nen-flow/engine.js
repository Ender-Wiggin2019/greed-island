// Time is in active milliseconds. The simulation has no DOM, timers, audio or save access.
export const LEVELS = [
  { name: "入门", window: 1800, settle: 600, beats: 4, need: 3, digit: 1900, note: "跟着提示出手，熟悉攻、防、凝。" },
  {
    name: "进阶",
    window: 1360,
    settle: 540,
    beats: 5,
    need: 3,
    digit: 1600,
    note: "读懂对手的动作，遇到虚晃就收手。",
  },
  { name: "高手", window: 1080, settle: 420, beats: 6, need: 5, digit: 1400, note: "绯焰掌聚气就防，气散了别出手。" },
];
export const ROUNDS = 3;
export const PRIZES = [
  { id: "051", name: "掌上飞龙", rank: "S" },
  { id: "081", name: "蓝色行星", rank: "SS" },
  { id: "017", name: "大天使的气息", rank: "SS" },
];
export const ACTIONS = ["strike", "guard", "focus"];
export const VERBS = { strike: "攻", guard: "防", focus: "凝", feint: "坚", sign: "凝" };
export const SPELLS = [
  { id: "1021", name: "强夺", rank: "S" },
  { id: "1015", name: "念视", rank: "A" },
  { id: "1004", name: "反射", rank: "A" },
  { id: "1039", name: "同行", rank: "A" },
];

function randomStream(seed) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}
function shuffle(a, rand) {
  for (let i = a.length - 1; i; --i) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Separate deck / quiz streams: a digit cannot predict or select a combat move.
export function makeChart(level, seed) {
  const rand = randomStream(seed);
  const quiz = randomStream(seed ^ 0x524955);
  return Array.from({ length: ROUNDS }, (_, index) => {
    const kinds = ["strike", "guard", "focus", index % 2 ? "strike" : "guard"];
    if (level >= 1) kinds.push("feint");
    if (level === 2) kinds.push(index === 1 ? "feint" : "guard");
    if (index || level) {
      for (let n = 0; n < 12; n++) {
        shuffle(kinds, rand);
        if (!kinds.some((kind, i) => kinds[i - 1] === kind)) break;
      }
    }
    let low = rand() < 0.5;
    const moves = kinds.map((kind) => {
      if (kind === "guard") low = !low;
      return { kind, low: kind === "guard" && low };
    });
    moves.splice(1 + Math.floor(quiz() * (moves.length - 1)), 0, {
      kind: "sign",
      digit: 1 + Math.floor(quiz() * 3),
    });
    return moves;
  });
}

export class Duel {
  constructor(level = 0, seed = Date.now(), emit = () => {}) {
    if (!Number.isInteger(level) || !LEVELS[level]) throw new RangeError("Unknown duel level");
    this.level = level;
    this.config = LEVELS[level];
    this.chart = makeChart(level, seed);
    this.emit = emit;
    this.time = 0;
    this.paused = false;
    this.round = this.hits = this.attempts = this.numbers = this.quizzes = 0;
    this.combo = this.bestCombo = 0;
    this.loot = [];
    this.ledger = [];
    this.reflected = this.sight = this.escaped = false;
    this.beginRound();
  }

  get elapsed() {
    return this.time - this.start;
  }
  get remaining() {
    return this.duration - this.elapsed;
  }
  get progress() {
    return Math.min(1, this.elapsed / this.duration);
  }
  get moves() {
    return this.chart[this.round - 1];
  }
  get move() {
    return this.moves[this.index];
  }
  get ready() {
    return this.roundHits >= this.config.need;
  }
  get showHelp() {
    return this.level === 0 || this.sight;
  }
  get masked() {
    return (
      this.phase === "cue" &&
      !this.sight &&
      this.level === 2 &&
      (this.move.kind === "feint" || this.move.kind === "guard") &&
      this.progress < 0.34
    );
  }
  get timed() {
    return this.phase !== "book" && this.phase !== "end";
  }

  enter(phase, duration = Infinity) {
    this.phase = phase;
    this.start = this.time;
    this.duration = duration;
    this.emit(phase, this);
  }
  beginRound() {
    this.round++;
    this.index = this.roundHits = this.activeHits = 0;
    this.results = [];
    this.pressed = this.answer = this.ok = null;
    this.enter("count", this.round === 1 ? 1800 : 1200);
  }
  beginCue() {
    this.pressed = this.answer = this.ok = null;
    this.at = null;
    this.cuedAt = this.time;
    this.enter("cue", this.config.window + (this.sight && this.move.kind !== "sign" ? 350 : 0));
  }
  step(ms) {
    if (this.paused || !this.timed || !Number.isFinite(ms) || ms <= 0) return;
    const target = this.time + ms;
    // Keep exact boundaries, including across uneven frame intervals. Never carry
    // overshoot into BOOK or a completed score screen.
    while (this.timed && !this.paused && target >= this.start + this.duration) {
      this.time = this.start + this.duration;
      this.advance();
    }
    if (this.timed && !this.paused) this.time = target;
  }
  advance() {
    switch (this.phase) {
      case "count":
        this.beginCue();
        break;
      case "cue":
      case "digit":
        this.finishMove();
        break;
      case "resolve":
        if (this.index + 1 === this.moves.length) this.enter("book");
        else {
          this.index++;
          this.beginCue();
        }
        break;
      case "cast":
        if (this.round === ROUNDS || this.escaped || this.loot.length === PRIZES.length) {
          this.enter("end");
        } else this.beginRound();
        break;
    }
  }
  pause() {
    if (!this.timed || this.paused) return;
    this.paused = true;
    this.emit("pause", this);
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.emit("resume", this);
  }
  press(key) {
    if (this.paused) return false;
    if (this.phase === "digit" && ["1", "2", "3"].includes(key)) {
      this.answer = Number(key);
      this.finishMove();
      return true;
    }
    if (this.phase !== "cue" || this.pressed || !ACTIONS.includes(key)) return false;
    this.pressed = key;
    this.at = this.time;
    this.emit("press", this);
    if (this.move.kind === "sign" && key === "focus") {
      this.enter("digit", this.config.digit);
    }
    return true;
  }
  finishMove() {
    const { kind, digit } = this.move;
    if (kind === "sign") {
      this.ok = this.answer === digit;
      this.quizzes++;
      if (this.ok) this.numbers++;
    } else {
      this.ok = kind === "feint" ? !this.pressed : this.pressed === kind;
      this.attempts++;
      if (this.ok) {
        this.hits++;
        this.roundHits++;
        if (kind !== "feint") this.activeHits++;
        this.combo++;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
      } else this.combo = 0;
    }
    this.results.push({ kind, ok: this.ok });
    this.enter("resolve", kind === "sign" ? 810 : this.config.settle);
  }

  // Always show the exact effect before confirmation. This is also the single
  // source of truth for availability and actual settlement of each spell.
  offers() {
    const count = Math.min(this.sight ? 2 : 1, PRIZES.length - this.loot.length);
    const last = this.round === ROUNDS;
    const risk = this.loot.length ? "对方会反抢一张战利品" : "会被对方挡下";
    return SPELLS.map((card) => {
      let effect,
        blocked = "",
        take = 0;
      switch (card.id) {
        case "1021":
          take = this.ready ? count : this.loot.length ? -1 : 0;
          effect = this.ready ? "趁破绽夺走 " + count + " 张卡" : "强夺失手，" + risk;
          break;
        case "1015":
          if (last) blocked = "已是最后一轮";
          effect = "下轮提前看穿招式，多 0.35 秒反应，强夺可拿两张";
          break;
        case "1004":
          if (this.reflected) blocked = "本场已用过";
          else if (this.ready) blocked = "对手没有反抢";
          else if (!this.activeHits) blocked = "至少主动接对一招才可反射";
          take = 1;
          effect = "反弹这次反抢，夺走一张卡。每场限一次";
          break;
        case "1039":
          if (!this.loot.length) blocked = "尚无战利品";
          effect = "带走已有的 " + this.loot.length + " 张卡，立即结束对练";
          break;
      }
      return { ...card, effect, blocked, take };
    });
  }
  cast(id) {
    if (this.phase !== "book" || this.paused) return false;
    const choice = this.offers().find((card) => card.id === id);
    if (!choice || choice.blocked) return false;
    const gained = PRIZES.slice(this.loot.length, this.loot.length + Math.max(0, choice.take));
    const lost = choice.take < 0 ? this.loot.pop() : null;
    this.loot.push(...gained);
    this.escaped = id === "1039";
    this.sight = id === "1015";
    if (id === "1004") this.reflected = true;
    this.lastCast = { ...choice, gained, lost };
    this.ledger.push({ hits: this.roundHits, spell: id, delta: choice.take });
    this.enter("cast", 1450);
    return true;
  }
}
