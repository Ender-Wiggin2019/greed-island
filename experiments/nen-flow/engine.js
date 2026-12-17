// A short musical phrase is the entire game. Time is measured in quarter
// notes, never frame count or key delays. Audio and controls read one clock.
export const SKILLS = {
  attack: { name: "攻", key: "A", icon: "strike", use: "聚气出拳" },
  guard: { name: "坚", key: "S", icon: "guard", use: "护住身体" },
  focus: { name: "凝", key: "D", icon: "focus", use: "聚气双眼" },
  ten: { name: "缠", key: "F", icon: "ten", use: "稳住气息" },
};
export const ORDERS = Object.keys(SKILLS);
export const STAGES = [
  {
    person: "比司吉",
    title: "比司吉的特训",
    bpm: 96,
    need: 8,
    perfectMs: 100,
    window: 0.44,
    story: "小杰和奇犽在峡谷遇到了比司吉。",
    line: "小杰、奇犽，跟上我的拍子！\n我举手时，用「凝」看清手势。",
    tips: ["打过来", "接我一拳", "举手"],
    calls: { G: ["接我一拳！", "glove"], A: ["打过来！", "target"], Q: ["举手", "pointer"] },
    bars: ["G A Q # ", "G A A G ", "Q # A G ", "A Q # G "],
    reward: { id: "051", name: "掌上飞龙", rank: "S" },
  },
  {
    person: "西索",
    title: "西索的障眼法",
    bpm: 108,
    need: 12,
    perfectMs: 90,
    window: 0.395,
    story: "刚离开峡谷，一张扑克牌擦身飞过。",
    line: "我的念线，你看得见吗？\n气息乱了，记得用「缠」稳住。",
    tips: ["露出破绽", "飞牌", "隐形念线", "气息乱了"],
    calls: { A: ["露出破绽", "target"], G: ["飞牌！", "cards"], D: ["隐形念线", "thread"], T: ["气息乱了", "ten"] },
    bars: ["G D T A ", "D G AA  ", "G A DG T", "T D GA G"],
    reward: { id: "081", name: "蓝色行星", rank: "SS" },
  },
  {
    person: "炸弹魔",
    title: "炸弹魔的倒计时",
    bpm: 120,
    need: 14,
    perfectMs: 80,
    window: 0.36,
    story: "炸弹魔甘舒拦住了去路。注意他的手。",
    line: "用「坚」防一撮火药，\n用「凝」看清生命之音的标记。",
    tips: ["收手空隙", "一撮火药", "生命之音", "气被震散"],
    calls: {
      A: ["收手空隙", "target"],
      G: ["一撮火药", "bomb"],
      D: ["生命之音", "timer"],
      T: ["气被震散", "wind"],
    },
    bars: ["G A D TG", "D GA T A", "G T DG A", "TD G AA "],
    reward: { id: "017", name: "大天使的气息", rank: "SS" },
  },
];
export const ACTION = { A: "attack", G: "guard", D: "focus", Q: "focus", T: "ten", "#": "number" };
export const COUNT_IN = 4;
export const NUMBER_KEYS = ["1", "2", "3"];
export function makeChart(level = 0, seed = Date.now()) {
  const stage = STAGES[level];
  if (!Number.isInteger(level) || !stage) throw new RangeError("Unknown rhythm stage");
  // The instructor's numbers vary independently of the music. Each occurs
  // once. Later stages alternate two middle phrases on their bar boundaries.
  let state = seed >>> 0;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const digits = [1, 2, 3];
  for (let k = digits.length - 1; k > 0; k--) {
    const j = Math.floor(random() * (k + 1));
    [digits[k], digits[j]] = [digits[j], digits[k]];
  }
  const phrases = stage.bars.slice();
  if (level && random() < 0.5) [phrases[1], phrases[2]] = [phrases[2], phrases[1]];
  return Array.from(phrases.join(""), (id, i) => {
    if (id === " ") return null;
    const beat = i + COUNT_IN;
    if (id === "#") return { beat, action: "number", label: "报出数字", icon: "number", digit: digits.pop() };
    const [label, icon] = stage.calls[id];
    return { beat, action: ACTION[id], label, icon, sign: id === "Q" };
  }).filter(Boolean);
}

export class RhythmGame {
  constructor(level = 0, seed = Date.now()) {
    this.chart = makeChart(level, seed);
    this.stage = STAGES[level];
    this.level = level;
    this.endBeat = COUNT_IN + this.stage.bars.join("").length;
    this.index = this.hits = this.combo = this.bestCombo = this.perfect = this.numbers = 0;
    this.total = this.chart.filter((n) => n.action !== "number").length;
    this.results = [];
    this.position = -Infinity;
    this.lastTap = -Infinity;
  }
  get current() {
    return this.chart[this.index] ?? null;
  }
  get last() {
    return this.results.at(-1);
  }
  get done() {
    return this.index === this.chart.length;
  }
  get passed() {
    return this.done && this.hits >= this.stage.need;
  }
  get reading() {
    return this.current?.action === "number" && this.last?.ok === true;
  }
  get open() {
    return (
      this.reading ||
      (this.current != null &&
        this.current.action !== "number" &&
        Math.abs(this.position - this.current.beat) <= this.stage.window + 1e-8)
    );
  }
  get allowedKeys() {
    return this.reading ? NUMBER_KEYS : ORDERS.slice(0, this.stage.tips.length);
  }

  // Report every note exactly once, including numbers that could not be
  // revealed. A number does not start, extend or break a scoring streak.
  resolve(grade, key, at) {
    const note = this.current;
    const ok = grade === "perfect" || grade === "good" || grade === "correct";
    if (note.action === "number") {
      if (ok) this.numbers++;
    } else if (ok) {
      this.hits++;
      this.combo++;
      if (grade === "perfect") this.perfect++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
    } else this.combo = 0;
    const result = {
      note,
      key,
      at,
      grade,
      ok,
      offsetMs: Math.round(((at - note.beat) * 60000) / this.stage.bpm),
      index: this.index++,
    };
    this.results.push(result);
    return result;
  }
  advance(beat) {
    if (!Number.isFinite(beat) || beat < this.position) return;
    this.position = beat;
    while (this.current) {
      const quiz = this.current.action === "number";
      const deadline = this.current.beat + (quiz ? 0.56 : this.stage.window);
      if (beat <= deadline + 1e-8) break;
      this.resolve(quiz ? "skip" : "miss", null, deadline);
    }
  }
  press(key, beat) {
    if (!Number.isFinite(beat) || beat < this.position) return null;
    this.advance(beat);
    const note = this.current;
    if (!note || beat - this.lastTap < 0.075 || !this.allowedKeys.includes(key)) return null;
    if (note.action === "number") {
      if (!this.reading) return null;
      this.lastTap = beat;
      return this.resolve(key === String(note.digit) ? "correct" : "wrongNumber", key, beat);
    }
    const offset = beat - note.beat;
    // Pressing while a note approaches gives a gentle timing reminder.
    // It never erases the opportunity to respond on the beat.
    if (offset < -this.stage.window - 1e-8) return null;
    this.lastTap = beat;
    const exact = (Math.abs(offset) * 60000) / this.stage.bpm <= this.stage.perfectMs + 1e-6;
    return this.resolve(key !== note.action ? "wrong" : exact ? "perfect" : "good", key, beat);
  }
}
