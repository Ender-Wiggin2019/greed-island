// One shared chart and input judge for training, the live duel, and replay
// on the adventure route. Times are quarter notes, independent of frame rate.
export const SKILLS = {
  attack: { name: "攻", key: "A", icon: "strike", use: "聚气出拳" },
  guard: { name: "坚", key: "S", icon: "guard", use: "护住身体" },
  focus: { name: "凝", key: "D", icon: "focus", use: "聚气双眼" },
  ten: { name: "缠", key: "F", icon: "ten", use: "稳住气息" },
};
export const ORDERS = Object.keys(SKILLS);
export const NUMBER_KEYS = ["1", "2", "3"];
export const ACTION = { A: "attack", G: "guard", D: "focus", Q: "focus", T: "ten" };
export const COUNT_IN = 4;
export const EXCHANGES = 3;
const RESPONSE_BEATS = 4;
const CLOSING_BEATS = 2;

// Each NPC has an attack, an opening and a tell. Steadying the aura
// arrives only after the first few three-key encounters.
const actors = [
  [
    "bisky",
    "比司吉",
    "比司吉的特训",
    72,
    "小杰、奇犽，先接住我的拳！\n我举手时，用「凝」看清手势。",
    ["打过来！", "接我一拳！", "举手"],
    ["target", "glove", "pointer"],
    ["GAQG", "GQAG", "QAGA"],
    ["steal", "steal", "steal"],
  ],
  [
    "rookie",
    "新手玩家",
    "新手的挑战",
    74,
    "别小看我，我也会用念！\n你能看穿我藏起来的牌吗？",
    ["踉跄露出破绽", "直拳！", "藏起手牌"],
    ["target", "glove", "cards"],
    ["GDAG", "ADGA", "DGAD"],
    ["steal", "steal", "steal"],
  ],
  [
    "pickpocket",
    "河滩扒手",
    "河滩的快手",
    76,
    "看好你的口袋。\n猜猜我哪只手里藏着卡？",
    ["扑空了", "伸手抢卡", "袖中藏牌"],
    ["target", "snatch", "cards"],
    ["GADG", "DGAG", "AGDA"],
    ["steal", "steal", "rob"],
  ],
  [
    "arrogant_riverbank_collector",
    "傲慢集卡客",
    "河滩的赌约",
    76,
    "我的卡册里有一只稀有奇兽。\n先破了我的架势再说！",
    ["低头翻书", "甩出卡册", "暗牌显形"],
    ["target", "cards", "thread"],
    ["DAGD", "GDAG", "AGDA"],
    ["steal", "rob", "steal"],
  ],
  [
    "forger",
    "夜市赝品师",
    "赝品师的把戏",
    78,
    "假的卡，真的拳。\n敢来夜市跟我比一场吗？",
    ["换牌空隙", "纸牌飞刃", "真假分身"],
    ["target", "cards", "double"],
    ["DGAD", "GADG", "ADGA"],
    ["steal", "break", "steal"],
  ],
  [
    "wandering_hunter",
    "巡游猎人",
    "荒野的伏击",
    78,
    "风会带走你的气。\n当心，猎物也会反击。",
    ["落地破绽", "飞石袭来", "草中埋伏", "气息散了"],
    ["target", "stone", "thread", "wind"],
    ["GDTAG", "ATGDA", "DGATG"],
    ["steal", "break", "rob"],
  ],
  [
    "bounty_hunter",
    "赏金猎人",
    "磁力追猎",
    80,
    "我追过比你快得多的猎物。\n小心脚下的追踪印记。",
    ["收网空隙", "磁力飞拳", "追踪印记", "气息紊乱"],
    ["target", "glove", "thread", "wind"],
    ["GATDG", "TDGAD", "DAGTA"],
    ["steal", "rob", "steal"],
  ],
  [
    "hisoka",
    "西索",
    "西索的障眼法",
    80,
    "慢慢来，先看清我的手。\n发现藏起来的念线了吗？",
    ["露出破绽", "飞牌！", "隐形念线", "气息乱了"],
    ["target", "cards", "thread", "wind"],
    ["GDATG", "TAGDA", "DATGT"],
    ["steal", "rob", "steal"],
  ],
  [
    "bara",
    "巴拉",
    "巴拉的重拳",
    82,
    "先站稳了。\n重拳过后，还有一记暗拳！",
    ["重拳落空", "正面重击", "暗拳蓄力", "气被震散"],
    ["target", "glove", "thread", "wind"],
    ["GTADG", "DAGTG", "AGTGD"],
    ["break", "rob", "break"],
  ],
  [
    "sub",
    "萨布",
    "萨布的圈套",
    82,
    "这场交换可没那么简单。\n你看见脚边的线了吗？",
    ["换位破绽", "突袭肘击", "地上暗线", "气息外泄"],
    ["target", "glove", "thread", "wind"],
    ["DGATD", "ATDGA", "GTDAG"],
    ["steal", "steal", "rob"],
  ],
  [
    "gang_boss",
    "猎卡团首领",
    "猎卡团的包围",
    84,
    "想带着卡出去？\n那就先闯过这道包围圈！",
    ["包围有缺口", "合围夹击", "藏身暗处", "气息涣散"],
    ["target", "snatch", "double", "wind"],
    ["TGDAG", "GADTG", "DGTGA"],
    ["rob", "steal", "rob"],
  ],
  [
    "tsezguerra",
    "绝兹绝拉",
    "猎人的高跳",
    84,
    "留心我的落点。\n跳得再高，也得回到地面。",
    ["落地空隙", "高空飞踢", "藏匿身形", "气息不稳"],
    ["target", "stone", "double", "wind"],
    ["DGATD", "TGADG", "AGDTA"],
    ["steal", "rob", "steal"],
  ],
  [
    "genthru",
    "炸弹魔",
    "炸弹魔的倒计时",
    86,
    "我的手已经碰到你了。\n看清标记，当心掌心的爆炸。",
    ["收手空隙", "一撮火药", "生命之音", "气被震散"],
    ["target", "bomb", "timer", "wind"],
    ["GADTG", "DGTAD", "TGDAG"],
    ["steal", "break", "rob"],
  ],
];

export const STAGES = actors.map(([id, person, title, bpm, line, tips, icons, patterns, threats], index) => {
  const band = tips.length === 3 ? 0 : bpm <= 80 ? 1 : 2;
  const keys = id === "bisky" ? "AGQ" : "AGDT";
  const calls = Object.fromEntries(tips.map((tip, i) => [keys[i], [tip, icons[i]]]));
  // Tune time from the tell to the deadline in milliseconds. BPM controls
  // the soundtrack and the perfect hit, but must never squeeze reading time.
  const readMs = id === "bisky" ? 2400 : [2300, 2200, 2100][band];
  const graceMs = id === "bisky" ? 700 : [650, 600, 550][band];
  const need = band === 0 ? 4 : 5;
  const limit = id === "bisky" ? 4 : 3;
  return {
    id,
    person,
    title,
    bpm,
    line,
    story: title,
    tips,
    calls,
    patterns,
    threats,
    band,
    index,
    readMs,
    graceMs,
    count: need + limit - 1,
    need,
    limit,
    perfectMs: [175, 155, 145][band],
  };
});
export const stageFor = (id) => STAGES.find((stage) => stage.id === id);
export const THREATS = {
  steal: { name: "窃盗", id: "1007", effect: "抢回一张战利品" },
  rob: { name: "强夺", id: "1021", effect: "最多抢回两张战利品" },
  break: { name: "凶弹", id: "1029", effect: "击落一张战利品" },
};

function numberOrder(seed) {
  const order = [1, 2, 3];
  let n = seed >>> 0;
  for (let i = 2; i > 0; i--) {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((n / 4294967296) * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function makeChart(level = 0, seed = Date.now(), round = 1) {
  const stage = STAGES[level];
  if (!Number.isInteger(level) || !stage) throw new RangeError("Unknown rhythm opponent");
  if (!Number.isInteger(round) || round < 1 || round > EXCHANGES) throw new RangeError("Unknown exchange");
  const chart = [];
  let beat = COUNT_IN;
  const variant = stage.id === "bisky" ? 0 : (seed >>> 0) % 3;
  const row = (variant + round - 1) % EXCHANGES;
  // A rally only needs reserve moves when both sides have landed hits.
  // The optional finger question always arrives before either can break.
  let pattern = stage.patterns[row];
  const reserve = stage.patterns[(row + 1) % EXCHANGES].replace("Q", "");
  for (let i = 0; pattern.length < stage.count; i++) {
    const id = reserve[i % reserve.length];
    if (pattern.at(-1) !== id) pattern += id;
  }
  for (const id of pattern) {
    const [label, icon] = stage.calls[id];
    const opens = beat - (stage.readMs * stage.bpm) / 60000,
      closes = beat + (stage.graceMs * stage.bpm) / 60000;
    chart.push({ beat, opens, closes, action: ACTION[id], label, icon, sign: id === "Q" });
    if (id === "Q") {
      beat += 3;
      chart.push({
        beat,
        closes: beat + 0.92,
        action: "number",
        digit: numberOrder(seed)[round - 1],
        label: "报数",
        icon: "hand",
      });
    }
    beat += RESPONSE_BEATS;
  }
  return chart;
}

export class RhythmGame {
  constructor(level = 0, seed = Date.now(), round = 1) {
    this.chart = makeChart(level, seed, round);
    this.stage = STAGES[level];
    this.level = level;
    this.round = round;
    this.endBeat = Math.ceil(this.chart.at(-1).closes) + CLOSING_BEATS;
    this.breakBeat = null;
    this.index = this.hits = this.misses = this.combo = this.bestCombo = this.perfect = this.numbers = 0;
    this.results = [];
    this.position = -Infinity;
    this.lastTap = -Infinity;
  }
  get current() {
    return this.done ? null : (this.chart[this.index] ?? null);
  }
  get last() {
    return this.results.at(-1);
  }
  get done() {
    return this.breakBeat !== null;
  }
  get total() {
    return this.hits + this.misses;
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
      (this.current != null && this.current.action !== "number" && this.position >= this.current.opens - 1e-8)
    );
  }
  get closing() {
    return this.done;
  }
  get enemyLeft() {
    return this.stage.need - this.hits;
  }
  get guardLeft() {
    return this.stage.limit - this.misses;
  }
  get timeLeft() {
    if (!this.open) return 0;
    const start = this.reading ? this.last.at : this.current.opens;
    return Math.max(0, Math.min(1, (this.current.closes - this.position) / (this.current.closes - start)));
  }
  get inRing() {
    return (
      !!this.current &&
      (this.current.action !== "number" || this.reading) &&
      Math.abs(this.current.beat - this.position) <= 0.45
    );
  }
  get allowedKeys() {
    return this.reading ? NUMBER_KEYS : ORDERS.slice(0, this.stage.tips.length);
  }
  get durationMs() {
    return (this.endBeat * 60000) / this.stage.bpm;
  }
  get taps() {
    return this.results.filter((r) => r.key != null).map(({ key, at }) => ({ key, at }));
  }
  get score() {
    return {
      hits: this.hits,
      total: this.total,
      need: this.stage.need,
      misses: this.misses,
      limit: this.stage.limit,
      perfect: this.perfect,
      numbers: this.numbers,
      passed: this.passed,
    };
  }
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
    } else {
      this.combo = 0;
      this.misses++;
    }
    if (this.enemyLeft === 0 || this.guardLeft === 0) {
      this.breakBeat = at;
      this.endBeat = Math.ceil(at - 1e-8) + CLOSING_BEATS;
    }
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
    if (note.sign && !ok) {
      // Without focus there is no quiz. Close the unused gap so the next
      // tell still arrives on the regular grid, with its full reading window.
      const [quiz] = this.chart.splice(this.index, 1);
      const gap = quiz.beat - note.beat;
      for (const later of this.chart.slice(this.index)) {
        later.beat -= gap;
        later.opens -= gap;
        later.closes -= gap;
      }
      this.endBeat -= gap;
    }
    return result;
  }
  advance(beat) {
    if (!Number.isFinite(beat) || beat < this.position) return;
    this.position = beat;
    while (this.current) {
      const quiz = this.current.action === "number";
      const deadline = this.current.closes;
      if (beat <= deadline + 1e-8) break;
      this.resolve(quiz ? "skip" : "miss", null, deadline);
    }
  }
  press(key, beat) {
    if (!Number.isFinite(beat) || beat < this.position) return null;
    this.advance(beat);
    const note = this.current;
    if (!note || !this.open || beat - this.lastTap < 0.075 || !this.allowedKeys.includes(key)) return null;
    this.lastTap = beat;
    if (note.action === "number")
      return this.resolve(key === String(note.digit) ? "correct" : "wrongNumber", key, beat);
    const exact = (Math.abs(beat - note.beat) * 60000) / this.stage.bpm <= this.stage.perfectMs + 1e-6;
    return this.resolve(key !== note.action ? "wrong" : exact ? "perfect" : "good", key, beat);
  }
}

// Only effective taps cross the API boundary. Reject impossible sequences
// rather than accepting a client-supplied success flag or inventory change.
export function replayPhrase(game, taps) {
  if (!Array.isArray(taps) || taps.length > game.chart.length) return null;
  for (const tap of taps) {
    if (!tap || typeof tap.key !== "string" || !Number.isFinite(tap.at) || tap.at < 0 || tap.at > game.endBeat)
      return null;
    if (!game.press(tap.key, tap.at)) return null;
  }
  game.advance(game.endBeat);
  return game.score;
}
