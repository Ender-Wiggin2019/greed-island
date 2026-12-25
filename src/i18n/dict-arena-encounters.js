import { BISKY_INTRO, ENCOUNTERS } from "../domain/arena-encounters.js";
import { registerDict } from "./index.js";

const copy = (ja, en) => ({ ja, en });

// Bisky's title, choice labels, map labels, and the journey tier are already
// registered by dict-ui-nen. This file owns the scene text and outcomes.
const biskyEnding = copy(
  "「私はビスケ。せっかくの原石を、こんなに粗末にするなんて！本物の敵には、そう幸運は続かないよ。私が特訓してあげる。」彼女は地図に印をつけ、また時間がある時に来るよう誘った。",
  "“I'm Bisky. How can you waste such a fine rough stone? You may not be so lucky against a real enemy. I'll train you.” She marked a spot on the map and invited you to return when you have time.",
);

const biskyBranches = {
  greet: copy(
    "手を差し出すと、彼女は手首をつかんだ。「礼儀は大切。でも少し力を抜けば、体を守る気が散るよ。」",
    "As you reach out, she catches your wrist. “Politeness is good, but relax for a moment and the aura guarding your body scatters.”",
  ),
  ambush: copy(
    "拳が届く前に、彼女は二本の指でそれを挟み、あなたを持ち上げた。「拳を握ると、肩の気が全部そちらへ流れる。誰にでも分かるよ。」",
    "Before your fist reaches her, she pinches it between two fingers and lifts you up. “Clench your fist and all the aura leaves your shoulder. Anyone can see it coming.”",
  ),
  run: copy(
    "三本の石柱を駆け抜けたのに、襟首を軽くつまみ上げられた。「足は速いね。でもずっと気が漏れていた。目を閉じても追えるよ。」",
    "You sprint past three stone pillars, but someone gently lifts you by the collar. “Fast legs. But you leaked aura the whole way. I could track you with my eyes closed.”",
  ),
};

const entries = {
  [BISKY_INTRO.subtitle]: copy("マサドラ山道 · 道に迷った少女", "Masadora Trail · A Lost Girl"),
  [BISKY_INTRO.narration]: copy(
    "マサドラへの道で、金髪の少女が岩のそばに膝を抱えて座っている。涙ぐんだ目で「この荒地から一人では出られないの……連れていってくれる？」あなたはどうする？",
    "On the road to Masadora, a blond girl sits by a rock with her knees hugged tight, eyes brimming with tears. “I can't get out of this wasteland alone… will you take me with you?” What do you do?",
  ),
  [BISKY_INTRO.ending]: biskyEnding,
  "新地点 · 岩石荒地战斗场": copy(
    "新地点 · 岩石荒地バトルアリーナ",
    "New Location · Rocky Wasteland Battle Arena",
  ),
  "师徒之约": copy("師弟の約束", "Teacher–Student Pact"),
  "约好再见": copy("再会の約束", "Until We Meet Again"),
  "先机入手": copy("先手奪取", "Opening Edge"),
};

for (const [id, , narration] of BISKY_INTRO.choices) {
  const branch = biskyBranches[id];
  if (!branch) continue;
  entries[narration] = branch;
  entries[narration + BISKY_INTRO.ending] = copy(
    `${branch.ja} ${biskyEnding.ja}`,
    `${branch.en} ${biskyEnding.en}`,
  );
}

/*
 * The meeting records below intentionally use the source episode fields as
 * dictionary keys. That keeps punctuation and future source edits aligned with
 * the exact strings rendered by buildJourneyEventView/resolveJourneyEventChoice.
 */
const encounterCopy = {
  rookie: {
    displayName: copy("新人プレイヤー", "Rookie Player"),
    name: copy("新人プレイヤー", "Rookie Player"),
    title: copy("逆さまの地図", "The Upside-Down Map"),
    text: copy(
      "分かれ道で、新人が地図を何度も裏返している。あなたを見るとカード帳を隠し、良いカードは一枚もないと言った。",
      "At a fork, a rookie keeps turning his map over. Seeing you, he hides his binder and insists he has no good cards.",
    ),
    options: [
      copy("地図を正す", "Turn his map right-side up"),
      copy("道標を指す", "Point to the signpost"),
      copy("近くの呪文屋の相場を聞く", "Ask about nearby spell shop prices"),
    ],
    outcomes: [
      copy(
        "彼は赤面しながら帰り道を見つけ、今度一緒に練習できるかと尋ねた。",
        "Blushing, he found the way back and asked if you could practice together next time.",
      ),
      copy(
        "彼が見上げると、道標は頭上にあった。二人で笑い、いつか手合わせする約束をした。",
        "He looked up—the sign was right overhead. You laughed together and promised a spar someday.",
      ),
      copy(
        "彼は張り切って余った「透視」を一枚差し出し、今度バトル場で教えてほしいと言った。",
        "Eagerly, he handed over a spare Peek spell and asked to trade notes at the Battle Arena.",
      ),
    ],
  },
  pickpocket: {
    displayName: copy("川辺のスリ", "Riverbank Pickpocket"),
    title: copy("川辺の第三の手", "The Third Hand by the River"),
    text: copy(
      "川面に、あなたのカード袋へ伸びる手が映った。立ち止まると、背後の少年も動かない。",
      "The river reflects a hand sneaking toward your card pouch. You stop; the boy behind you freezes too.",
    ),
    options: [
      copy("水面の影を指す", "Point to the reflection"),
      copy("そっと別の袋へ替える", "Quietly switch pouches"),
      copy("さっきくすねた小銭を返させる", "Make him return the pilfered coins"),
    ],
    outcomes: [
      copy(
        "「影まで見るのか？次は水のない場所を選ぶよ！」少年は手を引き、バトル場の約束を残した。",
        "“You watch reflections too? Next time I'll pick somewhere dry!” The boy withdraws his hand and leaves a Battle Arena appointment.",
      ),
      copy(
        "彼は細かい砂を取り出し、思わず笑った。「やるね。次は正々堂々勝つよ。」",
        "He pulled out a handful of sand and laughed. “Nice. Next time I'll win fair and square.”",
      ),
      copy(
        "少年は口を尖らせて硬貨の袋を投げ返し、奪取戦で倍にして取り返すと宣言した。",
        "The boy scowled, tossed back a pouch of coins, and swore to win it all back in a card-steal clash.",
      ),
    ],
  },
  collector: {
    displayName: copy("傲慢なカードコレクター", "Arrogant Collector"),
    name: copy("傲慢なカードコレクター", "Arrogant Collector"),
    // The old collector title is already registered by the adventure UI dict.
    title: null,
    text: copy(
      "コレクターは珍しい奇獣カードを指で回した。「これを見抜きたいなら、まず念視を覚えることだ。」カードを本に戻し、返事を待つ。",
      "The collector spins a rare creature card. “To see it clearly, learn Clairvoyance first.” He slips it back into his book and waits.",
    ),
    options: [
      copy("念視の使い方を聞く", "Ask how to use Clairvoyance"),
      copy("カードを隠したページを覚える", "Remember the page he hid"),
      copy("珍しい奇獣コレクションを軽く褒める", "Compliment his rare creature collection"),
    ],
    outcomes: [
      copy(
        "「念視でカードを読み、強奪で狙いを奪う。同伴なら逃げ道も作れる。」彼は三手を戦書の裏に書いた。",
        "“Clairvoyance reads the page, Mug takes the target, and Accompany gets you out.” He wrote the three steps on a battle invitation.",
      ),
      copy(
        "彼は本を閉じ、笑って戦書を差し出した。「目が利くね。時間がある時、持っていけるか試してみな。」",
        "He closed the book and offered an invitation with a smile. “Good eyes. When you have time, see if you can take it.”",
      ),
      copy(
        "彼は得意げにチップを弾いた。「目が利くね。今度バトル場で実力を見せてみな。」",
        "Pleased, he flicked a few coins your way. “You know value. Show me what you've got at the Battle Arena.”",
      ),
    ],
  },
  forger: {
    displayName: copy("夜市の贋作師", "Night-Market Forger"),
    title: copy("夜市の二枚の本物", "Two Originals at the Night Market"),
    text: copy(
      "夜市の店主が、同じカードを二枚、灯りの下に並べた。「一枚分の代金でいい。どちらを選ぶ？」折り目まで同じだ。",
      "A night-market stallkeeper sets two identical cards beneath a lamp. “Pay for one. Which will you choose?” Even the creases match.",
    ),
    options: [
      copy("灯りの下の影を見る", "Study the shadow under the lamp"),
      copy("先に選ばせる", "Let him choose first"),
      copy("机の隅の賭けコインを押さえる", "Pin down the coins wagered on his stall"),
    ],
    outcomes: [
      copy(
        "影は一つだけ。店主が指を弾くと、もう一枚は気となって消えた。「また今度、私の技を当てに来な。」",
        "There was only one shadow. With a snap, the other card dissolved into aura. “Come guess my trick another day.”",
      ),
      copy(
        "彼が手を伸ばすと、指先がカードをすり抜けた。「あら、ばれたか。次はバトル場で演じよう。」",
        "He reached out, but his fingers passed through the card. “Oops, exposed. I'll perform it in the Battle Arena next time.”",
      ),
      copy(
        "店主は大笑いして負けを認め、台のチップを押し出しつつバトル場の招待状を渡した。",
        "Laughing, the stallkeeper conceded the bet, pushed the table chips over, and handed you a Battle Arena invite.",
      ),
    ],
  },
  wanderer: {
    displayName: copy("巡回ハンター", "Wandering Hunter"),
    name: copy("巡回ハンター", "Wandering Hunter"),
    title: copy("草の葉の露", "Dew on the Grass"),
    text: copy(
      "草原で露のない草先は一列だけ。遠くの巡回ハンターが帽子のつばを上げ、先へ進めと合図した。",
      "Only one row of grass tips on the plain lacks dew. A wandering hunter lifts his hat in the distance, signaling you onward.",
    ),
    options: [
      copy("草先を観察して止まる", "Stop and study the grass tips"),
      copy("風上から回り込む", "Circle around from upwind"),
      copy("荒野を旅する呪文を一枚交換する", "Trade a travel spell for the plains"),
    ],
    outcomes: [
      copy(
        "朝日が草間の細い糸を照らした。ハンターは糸を回収し、うなずいた。",
        "Morning light revealed a fine thread in the grass. The hunter reeled it in and nodded.",
      ),
      copy(
        "草むらを抜けると、彼はちょうど罠を片づけていた。「せめて転ばせられると思ったのに。」",
        "As you leave the grass, he is packing up a trap. “I thought I'd at least make you trip.”",
      ),
      copy(
        "ハンターは気前よく「再来」を差し出し、またバトル場で腕を比べようと約束した。",
        "The hunter gladly handed over a Return spell and arranged a future match at the Battle Arena.",
      ),
    ],
  },
  bounty: {
    displayName: copy("賞金稼ぎ", "Bounty Hunter"),
    name: copy("賞金稼ぎ", "Bounty Hunter"),
    title: copy("消えない足跡", "The Footprints That Stay"),
    text: copy(
      "市場を三周しても、同じブーツがついてくる。賞金稼ぎが手を広げると、あなたの裾に気の糸がつながっていた。",
      "You circle the market three times, but the same boots follow. The bounty hunter opens his hand: a thread of aura links to your hem.",
    ),
    options: [
      copy("衣の裾を凝で調べる", "Use Gyo on your hem"),
      copy("お茶に誘う", "Offer him tea"),
      copy("逆に追跡の気の糸を貼り返す", "Tag him back with a tracking thread"),
    ],
    outcomes: [
      copy(
        "小さな印を見つけた。彼は賞金札を戦書にして、次は正面から勝負しようと誘った。",
        "You find a tiny mark. He tears down the bounty notice as an invitation and asks for a face-to-face match next time.",
      ),
      copy(
        "茶が冷める前に、彼は探りに来ただけだと認めた。帰り際、バトル場の座標を残した。",
        "Before the tea cooled, he admitted he was only testing you. He left Battle Arena coordinates before departing.",
      ),
      copy(
        "ハンターは眉を上げて笑い、「念視」を返礼に投げてバトル場での決着を誘った。",
        "Raising an eyebrow with a grin, the hunter tossed you a Clairvoyance card and invited a showdown at the arena.",
      ),
    ],
  },
  boss: {
    displayName: copy("カード狩り団の首領", "Card-Hunter Gang Boss"),
    title: copy("カードだけを要求する道", "The Card-Only Roadblock"),
    text: copy(
      "カード狩り団が山口を封鎖し、首領は路上に座っている。「通りたければ、まず腕前を見せろ。」",
      "The Card-Hunter Gang blocks the mountain pass. Its boss sits on the road. “If you want through, show me what you can do.”",
    ),
    options: [
      copy("包囲の隙を探す", "Find a gap in the blockade"),
      copy("別の道を示す", "Point out another path"),
      copy("呪文カードを見せて手下を威嚇する", "Flash a spell card to rattle his crew"),
    ],
    outcomes: [
      copy(
        "あなたは二つの岩の間を抜けた。首領は笑って隊を引き、後日バトル場で会おうと誘った。",
        "You slipped between two rocks. Laughing, the boss withdrew his gang and invited you to meet at the Battle Arena another day.",
      ),
      copy(
        "首領は地図を見下ろし、手下に封鎖を解かせた。「次は別の場所で勝負だ。」",
        "The boss studied the map and had his gang clear the pass. “We'll compete somewhere else next time.”",
      ),
      copy(
        "手下たちが慌てて退くと、首領は興味を示し、「強奪」とバトル場の戦書を投げ渡した。",
        "His crew backed off in a hurry; amused, the boss tossed down a Mug card alongside an arena invitation.",
      ),
    ],
  },
  tsezguerra: {
    displayName: copy("ツェズゲラ", "Tsezguerra"),
    title: copy("壁の刻印", "Marks on the Rock Face"),
    text: copy(
      "ツェズゲラは助走なしで跳び、高い岩壁に新しい刻み跡を残した。「さっき、どこを見ていた？」",
      "Tsezguerra jumps from a standstill, leaving a fresh mark high on the rock face. “Where were you looking just now?”",
    ),
    options: [
      copy("跳ぶ足元を見る", "Watch his feet as he jumps"),
      copy("着地点を見る", "Watch where he lands"),
      copy("一つ星ハンターの実戦退避呪文を教わる", "Ask the Single-Star Hunter for an escape spell"),
    ],
    outcomes: [
      copy(
        "「そう、まず気の流れを見る。」ハンターは高さを手帳に記し、また練習しようと誘った。",
        "“Right—watch where the aura flows first.” The hunter notes the height and invites you to practice again.",
      ),
      copy(
        "足元には土ぼこり一つ立たない。彼は笑った。「着地も学ぶ価値がある。」",
        "Not a speck of dust rises where he lands. He smiles. “Landing is worth learning too.”",
      ),
      copy(
        "ツェズゲラは「同行」を一枚差し出し、不利になったら退くことも覚えろと諭した。",
        "Tsezguerra handed over an Accompany card, reminding you that knowing when to withdraw keeps a hunter alive.",
      ),
    ],
  },
  hisoka: {
    displayName: copy("ヒソカ", "Hisoka"),
    title: copy("戻ってくるトランプ", "The Flying-Back Playing Card"),
    text: copy(
      "木の梢からトランプが舞い、地面に着く前に急上昇した。ヒソカは幹にもたれ、指にカードを挟んでいる。「見えたかい？」",
      "A playing card drifts from the treetop, then flies back before it lands. Hisoka leans against the trunk, card between his fingers. “Did you see it?”",
    ),
    options: [
      copy("凝で糸を探す", "Use Gyo to find the thread"),
      copy("もう片方の手を見張る", "Watch his other hand"),
      copy("投げられたハートのトランプを受け取る", "Catch the heart card he flicks your way"),
    ],
    outcomes: [
      copy(
        "指先に戻るピンクの気が見えた。「いいね。次は糸だけを見ないことだ。」",
        "You see a thread of pink aura retract into his fingers. “Good. Next time, don't watch only the thread.”",
      ),
      copy(
        "掌に隠れた硬貨が光った。ヒソカは笑みを消し、さらに楽しそうに笑う。「ますます面白いね。」",
        "A coin hidden in his palm flashes. His smile fades, then grows wider. “This is getting more interesting.”",
      ),
      copy(
        "カードが微かに熱を帯びる。ヒソカは唇を舐めた。「それを持って次のパックを開けなよ、小さな果実。」",
        "The card hums warmly. Hisoka grins. “Keep it for your next pack, little fruit.”",
      ),
    ],
  },
  chrollo: {
    displayName: copy("団長", "The Leader"),
    name: copy("団長", "The Leader"),
    title: copy("名簿の偽名", "The Alias on the List"),
    text: copy(
      "同行者名簿には「クロロ＝ルシルフル」とある。ビスケはあなたが拾ったトランプを見て、「他人の名を借りたのね。本物の旅団団長の技、試してみる？」",
      "The travel list says “Chrollo Lucilfer.” Bisky glances at the playing card you found. “Borrowing someone else's name? Want to see how the real Phantom Troupe leader moves?”",
    ),
    options: [
      copy("本をめくる動きを再現してもらう", "Ask her to reenact the page turn"),
      copy("本のページに隠れたものを見る", "Look between the pages"),
    ],
    outcomes: [
      copy(
        "ビスケは気で本を抱く影を描いた。「本を持つと、空いた手が一番危険なの。」",
        "Bisky sketches a figure holding a book with aura. “When one hand holds the book, the empty hand is the dangerous one.”",
      ),
      copy(
        "ページの影が閉じ、額に十字の男へ変わった。「情報どおりに作った念影よ。しばらく練習できるでしょう。」",
        "The shadows between the pages close into a man with a cross on his forehead. “A Nen shadow I made from the intel. It should keep you training for a while.”",
      ),
    ],
    appended: copy(
      "バトル場に団長の念影が加わった。",
      "The Leader's Nen shadow has joined the Battle Arena.",
    ),
  },
  bara: {
    displayName: copy("バラ", "Bara"),
    title: copy("砕石の小道", "A Path of Broken Stone"),
    text: copy(
      "道の中央で巨石が二つに割れている。バラは手首を振り、何発で割れたか当ててみろと聞いた。",
      "A boulder in the road lies split in two. Bara shakes his wrist and asks you to guess how many punches it took.",
    ),
    options: [
      copy("拳跡を数える", "Count the punch marks"),
      copy("巨石の裏へ回る", "Circle behind the boulder"),
      copy("岩に残る念圧を確かめる", "Feel the lingering Nen pressure on the rock"),
    ],
    outcomes: [
      copy(
        "重なった二つの拳跡を指す。バラはにやりと笑った。「次は二発目も見落とすな。」",
        "You point to two overlapping marks. Bara grins. “Don't miss the second punch next time.”",
      ),
      copy(
        "裏側にもひびが走っていた。バラは石を叩く。「背後まで見る奴こそ、試す価値がある。」",
        "Another crack runs along the back. Bara pats the stone. “One who checks behind is worth testing.”",
      ),
      copy(
        "バラが豪快に笑うと、拳風から力の込め方を掴めた。去り際に一通の戦書を残した。",
        "Bara roared with laughter as his aura blast taught you how to focus force, leaving a duel invite behind.",
      ),
    ],
  },
  sub: {
    displayName: copy("サブ", "Sub"),
    title: copy("分かれ道の二つの影", "Two Shadows at the Fork"),
    text: copy(
      "サブは分かれ道に立ち、左右二つの影があなたにうなずく。「当てたら、仲間の居場所を教える。」",
      "Sub stands at the fork; two shadows, left and right, nod to you. “Guess right and I'll tell you where your companion is.”",
    ),
    options: [
      copy("地面の細い糸に気づく", "Notice the fine thread on the ground"),
      copy("足元の小石の音を聞く", "Listen to the gravel underfoot"),
      copy("指された方向の補給箱を調べる", "Check the supply crate he pointed toward"),
    ],
    outcomes: [
      copy(
        "その念糸をまたぐと、右の影が消えた。「また会おう。次はもっと上手に隠すよ。」",
        "You step over the Nen thread and the right-hand figure vanishes. “See you again. I'll hide it better next time.”",
      ),
      copy(
        "小石の音は影と逆から聞こえた。サブが岩陰から現れ、地図の一点を指した。",
        "The gravel sounds come from the opposite side of the shadows. Sub steps out from behind a rock and points to a spot on the map.",
      ),
      copy(
        "木の根元から持ち主のないコイン袋を見つけた。サブは口笛を吹き、バトル場の戦書を残した。",
        "You uncover an unclaimed pouch of coins behind the roots; Sub whistles and leaves a Battle Arena challenge.",
      ),
    ],
  },
  genthru: {
    displayName: copy("爆弾魔", "Bomber"),
    title: copy("握手の前", "Before the Handshake"),
    text: copy(
      "眼鏡の男が笑顔で手を差し出し、背後の二人は同時に後ずさる。ビスケの忠告を思い出し、彼の掌に気が集まるのに気づいた。",
      "A bespectacled man smiles and offers his hand while two others step back. Remembering Bisky's warning, you notice aura gathering in his palm.",
    ),
    options: [
      copy("岩の裂け目越しにうなずく", "Nod from across the rock fissure"),
      copy("守っている手を見極める", "Watch the hand he guards"),
      copy("バトル場で決着をつけようと正面から挑む", "Challenge him outright at the Battle Arena"),
    ],
    outcomes: [
      copy(
        "彼が手を下ろすと、裂け目のそばで小さな爆発が起きた。「火薬の距離を知ってるな。」あなたは爆弾魔の動きを覚えた。",
        "He lowers his hand; a small pit erupts beside the fissure. “You know a blast's safe distance.” You memorize the Bomber's move.",
      ),
      copy(
        "「いい目だ。」彼は掌の気を収めた。背後でビスケが低く言う。「爆発を防ぐには、本人もまず手を守るの。」",
        "“Good eyes.” He gathers the aura in his palm. Behind you, Bisky murmurs, “To guard against an explosion, he must protect his own hand first.”",
      ),
      copy(
        "ゲンスルーは眼鏡を押し上げて冷笑し、挑発のチップを放って正式な奪取戦を申し込んだ。",
        "Genthru adjusted his glasses with a cold smirk, tossed down a provocative stake, and issued a formal steal clash.",
      ),
    ],
  },
};

for (const episode of ENCOUNTERS) {
  const scene = encounterCopy[episode.id];
  if (!scene) continue;

  // Names already owned by dict-core/dict-engines-adventure stay there; only
  // these new exact scene labels are registered here.
  if (scene.name) entries[episode.name] = scene.name;
  if (scene.title) entries[episode.title] = scene.title;
  entries[episode.text] = scene.text;
  entries[`旅途相遇 · ${episode.name}`] = copy(
    `旅の出会い · ${scene.displayName.ja}`,
    `Journey Meeting · ${scene.displayName.en}`,
  );
  entries[`战斗场约定 · ${episode.name}`] = copy(
    `バトル場の約束 · ${scene.displayName.ja}`,
    `Battle Arena Appointment · ${scene.displayName.en}`,
  );

  episode.options.forEach(([label, outcome], index) => {
    const option = scene.options[index];
    const result = scene.outcomes[index];
    if (option) entries[label] = option;
    if (result) entries[outcome] = result;
    if (episode.id === "chrollo" && result && scene.appended) {
      entries[outcome + " 战斗场里多了团长的念影。"] = copy(
        `${result.ja} ${scene.appended.ja}`,
        `${result.en} ${scene.appended.en}`,
      );
    }
  });
}

registerDict(entries);
