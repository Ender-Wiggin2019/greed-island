import chrollo from "./art/chrollo.webp";
import razor from "./art/razor.webp";
import lighthouse from "./art/lighthouse.webp";
import farewell from "./art/farewell.webp";
import { folios } from "./progress.js";
import bisky from "./art/bisky.webp";
import training from "./art/bisky-training.webp";
import gyo from "./art/bisky-gyo.webp";
import hisoka from "./art/hisoka.webp";
import genthru from "./art/genthru.webp";
import bara from "./art/bara.webp";
import sub from "./art/sub.webp";
import tsezguerra from "./art/tsezguerra.webp";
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
  bisky,
  razor,
  hisoka,
  chrollo,
  genthru,
  bara,
  sub,
  tsezguerra,
  ...Object.fromEntries(
    Object.values(sheets).map((id) => [
      { "bounty-hunter": "bounty", "gang-boss": "boss" }[id] || id,
      asset("duel/" + id),
    ]),
  ),
};
export { map, stadium, canyon, meeting, lighthouse, farewell };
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
export const biskyPoses = {
  punch: [training, 0, "出拳"],
  track: [training, 1, "追踪"],
  invite: [training, 2, "招手示意反击"],
  charge: [training, 3, "握拳蓄气"],
  point: [gyo, 0, "竖起食指"],
  glance: [gyo, 1, "看向指尖"],
  watch: [gyo, 2, "等待回答"],
  wink: [gyo, 3, "眨眼称赞"],
};
