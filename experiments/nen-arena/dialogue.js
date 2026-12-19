// Character combat banter, ability callouts and closing lines.
// Selection is strictly deterministic from rally state so React renders never flicker.
export const STOLEN_DEBUT_LINE = "看看这个我偷来的能力效果怎么样。";

export const BOSS_ACCENTS = {
  hisoka: "hisoka",
  genthru: "genthru",
  chrollo: "chrollo",
  razor: "razor",
  bisky: "bisky",
};

const DIALOGUE = {
  bisky: {
    open: [
      "光有蛮力可不行！先把「缠、绝、发」刻进身体里！",
      "看清对手藏起来的气，是猎人的必修课。盯紧我！",
      "实战里谁都不会等你反应！攻防的节奏，给我跟上！",
    ],
    hit: [
      "干得漂亮！你们果然是闪闪发光的原石！",
      "哼哼，领悟得挺快嘛！继续保持这个节奏！",
      "不错！念气的流动比刚才顺畅多了！",
    ],
    readRight: "答对了！看来你们的「凝」已经像模像样了嘛！",
    lowHp: "就差最后一招了，可别在终点线前大意啊！",
    miss: [
      "喂！集中精神！这点动作都漏掉的话，我就把你们打飞哦！",
      "太慢了！念的修行可没有捷径，再来！",
    ],
    broken: "漂亮！破开防守的瞬间，就是打出咒语的最好时机！",
    press: "破绽太大啦！实战里这一下可是会丢掉重要卡片的！",
    win: [
      "「干得不错嘛，未经雕琢的原石们！下一课，可别只相信肉眼看到的东西哦！」",
      "「已经能用『凝』看清隐藏的气了！接下来，该教你们攻防的真正次序了。」",
      "「能看、能防、还能潜行——你们已经够格出师了！去安多奇拔大闹一场吧！」",
    ],
    lose: "「修行哪有一次就顺风顺水的！拍拍土站起来，我们随时重练！」",
  },
  hisoka: {
    open: [
      "青涩的果实总是令人垂涎三尺呢～♥ 让我看看你成长了多少吧～♠",
      "嗯哼～♦ 可别让我太快就觉得无聊了哦～♣",
      "珍贵的东西往往都是易碎的……可要好好护住自己哦～♠",
    ],
    hit: [
      "唔哼……青涩的果实真是令人垂涎三尺～♥",
      "不错不错～♦ 眼神越来越像真正的猎人了呢～♠",
      "哦呀～♣ 连这招都看穿了？越来越让人兴奋了呢～♥",
    ],
    lowHp: "啊啊……太棒了！让我再多兴奋一点吧～♥",
    miss: [
      "珍贵的东西往往都是易碎的……♠",
      "魔术师可是无所不能的哦～♣ 视线被我的手骗走了吧？",
      "哎呀呀～♦ 这么大意的话，果实可是会提前烂掉的哦～♠",
    ],
    broken: "呵呵……真是漂亮的一手～♥ 拿走你想看的牌吧～♦",
    press: "魔术的高潮时间到了哦～♠ 接下来该选哪张牌呢～♣",
    win: "「呵呵……等你完全成熟的那一天，我再来亲手摘下这颗果实吧～♥」",
    lose: "「珍贵的东西往往都是易碎的……现在摘下来，还是太早了点呢～♠」",
  },
  genthru: {
    open: [
      "把指定卡乖乖交出来，我就饶你一命！",
      "想跟我比念的攻防？小心双手先被炸烂！",
    ],
    hit: [
      "嘁……居然硬生生接下了？！",
      "别得意太早，下一击可不会这么轻松！",
    ],
    lowHp: "可恶……怎么可能被你逼到这种地步！",
    miss: [
      "哈哈哈哈！躲不开的，这就是绝对的火力差！",
      "太慢了！只要碰到你，胜负就定了！",
    ],
    broken: "呃……！掌心的气被震散了？！",
    press: "抓到破绽了！把你怀里的卡全吐出来！",
    win: "「可恶……居然连『一撮火药』都被你看穿了……！」",
    lose: "「哼，就这点本事也想通关贪婪之岛？滚回去再练练吧！」",
  },
  chrollo: {
    open: [
      "『盗贼的极意』已经翻开了。让我们开始这场收藏吧。",
      "想要的东西，就亲手夺过来——这是旅团的规矩。",
    ],
    hit: [
      "嗯……反应很敏锐啊，值得写进我的收藏里。",
      "居然看穿了书页切换的瞬间？有趣。",
    ],
    lowHp: "合上书之前，让我再多看你一招吧。",
    miss: [
      "视线被书页牵着走了啊。",
      "面对未知的念能力，犹豫一拍就足以分出胜负。",
    ],
    broken: "这一手很干净。那么，你想从我这里拿走什么？",
    press: "空隙露出来了。你的牌，我收下了。",
    win: "「漂亮的判断。看来这一页『盗贼的极意』，今天只能先合上了。」",
    lose: "「盗贼的极意，你才只见识了其中几页而已。下次再来吧。」",
  },
  razor: {
    open: [
      "别眨眼，放出系的发球可不会手下留情！",
      "好身手！接下来，见识一下真正的管理员卡吧！",
    ],
    hit: [
      "好接球！再来一记更重的！",
      "哼，果然是集齐 166 张卡的实力！",
    ],
    lowHp: "只剩最后一击了——拿稳架势打回来！",
    miss: [
      "光靠这点气量，可顶不住我的全力！",
      "脚步乱了！管理员的卡牌可不会等你站稳！",
    ],
    broken: "漂亮！这一局算你赢了，来抽走管理员卡吧！",
    press: "防线破了！接招吧！",
  },
};

function pick(list, index) {
  if (!list) return null;
  return Array.isArray(list) ? list[Math.abs(index) % list.length] : list;
}

export function combatSpeech(r, trial, impact) {
  if (!r || r.guide || impact) return null;
  const { stage, phase, move, last } = r;
  const script = DIALOGUE[stage.face];

  if (phase === "cue" || phase === "combo") {
    if (r.stolenDebut) return { text: STOLEN_DEBUT_LINE, tone: "stolen" };
    if (move?.callout) return { text: move.callout, tone: "ability" };
    return null;
  }
  if (!script) return null;

  if (phase === "ready") {
    const idx = stage.lesson ? stage.lesson - 1 : stage.boss ? (stage.wave || 1) - 1 : (trial?.round || 1) - 1;
    return { text: pick(script.open, idx), tone: "open" };
  }
  if (phase === "echo" && last) {
    if (!last.ok && !last.absorbed) {
      return { text: pick(script.miss, Math.max(0, r.misses - 1)), tone: "miss" };
    }
    if (last.ok) {
      // Gyo still scored the hit. Only praise a number the player actually read.
      if (last.number) {
        return last.number === "right" && script.readRight ? { text: script.readRight, tone: "hit" } : null;
      }
      if (stage.need - r.progress === 1 && script.lowHp) {
        return { text: script.lowHp, tone: "warning" };
      }
      if (r.hits === 1 || r.streak % 2 === 0) {
        return { text: pick(script.hit, Math.floor(r.hits / 2)), tone: "hit" };
      }
    }
    return null;
  }
  if (phase === "deal" || phase === "cards") {
    const text = r.won ? script.broken : script.press;
    return text ? { text, tone: "turn" } : null;
  }
  return null;
}

export function resultQuote(stage, won) {
  const script = DIALOGUE[stage?.face];
  if (!script) return null;
  const pool = won ? script.win : script.lose;
  if (!pool) return null;
  return stage.lesson ? pick(pool, stage.lesson - 1) : pick(pool, 0);
}
