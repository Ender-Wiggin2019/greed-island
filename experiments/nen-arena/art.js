import chrollo from "./art/chrollo.webp";
import razor from "./art/razor.webp";
import lighthouse from "./art/lighthouse.webp";
import farewell from "./art/farewell.webp";
import { folios } from "./progress.js";
import { sharedPortraits, portraitStyle } from "./portrait-sheets.js";
import training from "./art/bisky-training.webp";
import gyo from "./art/bisky-gyo.webp";
import hisokaActions from "./art/hisoka-actions.webp";
import chrolloActions from "./art/chrollo-actions.webp";
import genthruActions from "./art/genthru-actions.webp";
import razorActions from "./art/razor-actions.webp";
import map from "./art/course-map.webp";
import meeting from "./art/meeting.webp";
import stadium from "./art/stadium.webp";
import canyon from "../nen-flow/art/canyon.webp";
import catalog from "../../data/cards.json" with { type: "json" };
import { art, sheets } from "../nen-flow/art.js";
import { hasAssetTable } from "../../shared/pwa/assets.js";

const files = typeof __ARENA_ART__ === "undefined" ? null : __ARENA_ART__;
export const asset = (name) => files?.[name] || (hasAssetTable() ? art(name) : "./art/" + name + ".webp");
export const portraits = {
  ...sharedPortraits,
  razor,
  chrollo,
  ...Object.fromEntries(
    Object.values(sheets).map((id) => [
      { "bounty-hunter": "bounty", "gang-boss": "boss" }[id] || id,
      asset("duel/" + id),
    ]),
  ),
};
export { map, stadium, canyon, meeting, lighthouse, farewell, portraitStyle };
export const pages = folios(catalog);
export const fullArt = (id) => asset("island/" + id + "-full");
export const logo = asset("brand/greed-island-512");
export const back = asset("book/card-back");
export const cardArt = (id) => asset("island-thumbs/" + id + "-normal");
export const card = (id) => catalog.find((c) => c.id === id);
// Slot order stays compatible with the other duel sheets. Describe the acting
// in the gallery and in the accessible name, including a teacher's reactions.
const moodNames = ["从容", "出招", "受击", "破防", "得意", "吃惊", "警觉", "败北"];
const characterMoods = {
  bisky: ["打量", "训话", "鼓腮", "惊喜", "欣慰", "好奇", "督促", "眨眼"],
  hisoka: ["浅笑", "挑衅", "眯眼", "含笑", "得意", "饶有兴致", "审视", "回味"],
  chrollo: ["微笑", "肃然", "侧目", "垂眸", "会心", "玩味", "警觉", "释然"],
  razor: ["笑迎", "发力", "屏息", "赞许", "咧嘴笑", "喝彩", "凝视", "大笑"],
  genthru: ["假笑", "冷笑", "咬牙", "错愕", "得意", "起疑", "戒备", "不甘"],
};
export const moodsFor = (face) => characterMoods[face] ?? moodNames;

// Two 2 × 2 sheets. The fingertip stays fixed across the four Gyo poses.
const biskyPoses = {
  punch: [training, 0, "出拳"],
  track: [training, 1, "追踪"],
  invite: [training, 2, "招手示意反击"],
  charge: [training, 3, "握拳蓄气"],
  point: [gyo, 0, "竖起食指"],
  glance: [gyo, 1, "看向指尖"],
  watch: [gyo, 2, "等待回答"],
  approve: [gyo, 3, "弯眼轻笑"],
};

// The order here is the atlas order, independent of the shuffled move deck.
function actions(sheet, cells) {
  return Object.fromEntries(Object.entries(cells).map(([key, label], slot) => [key, [sheet, slot, label]]));
}
export const poses = {
  bisky: biskyPoses,
  hisoka: actions(hisokaActions, {
    fan: "指间展牌", flick: "甩腕飞牌", coin: "屈指弹币", thread: "指间牵线",
    sling: "拉线弹石", veil: "揭起假象", ponder: "托腮端详", shuffle: "垂眼洗牌",
  }),
  chrollo: actions(chrolloActions, {
    open: "会心展书", turn: "垂眸翻页", knife: "反握短刀", fish: "唤出游鱼",
    ignite: "借火出掌", close: "合书敛目", puppet: "指尖操偶", spine: "书脊横击",
  }),
  genthru: actions(genthruActions, {
    offer: "含笑伸手", palm: "突进掌击", hush: "噤声示意", spark: "掌心蓄火",
    twin: "双掌蓄火", blast: "贴掌引爆", elbow: "转身肘击", adjust: "推镜审视",
  }),
  razor: actions(razorActions, {
    hold: "托球迎战", serve: "挥臂发球", spike: "举球重扣", brace: "并臂接球",
    card: "亮管理员卡", call: "指向场内", focus: "凝视决胜球", salute: "竖拇指喝彩",
  }),
};

export const openingPose = (stage) =>
  stage.face === "razor" && stage.wave === 2 ? "card" :
    ({ hisoka: "fan", chrollo: "open", genthru: "offer", razor: "hold" })[stage.face];

// Ready already paints the opening pose. Warm only the sheets this opponent
// switches to on the clock, and skip inline art in the single-file demo.
export function nextPortraitSheets(stage) {
  const urls = stage.face === "bisky"
    ? (stage.moves.some((move) => move.quiz) ? [training, gyo] : [training])
    : openingPose(stage) ? [portraits[stage.face]] : [];
  return urls.filter((url) => !url.startsWith("data:"));
}

export function portraitFor(face, frame = 0, pose) {
  const action = poses[face]?.[pose];
  const [sheet, slot, label] = action ?? [portraits[face], frame, moodsFor(face)[frame]];
  return {
    label,
    pose: action ? pose : undefined,
    style: portraitStyle(sheet, slot, action && face === "bisky" ? 2 : 4),
  };
}
