import bisky from "./art/bisky.webp";
import hisoka from "./art/hisoka.webp";
import genthru from "./art/genthru.webp";
import bara from "./art/bara.webp";
import sub from "./art/sub.webp";
import tsezguerra from "./art/tsezguerra.webp";
import map from "./art/course-map.webp";
import meeting from "./art/meeting.webp";
import stadium from "./art/stadium.webp";
import canyon from "../nen-flow/art/canyon.webp";
import catalog from "../../data/cards.json";
import { sheets } from "../nen-flow/art.js";

const files = typeof __ARENA_ART__ === "undefined" ? null : __ARENA_ART__;
export const asset = (name) => files?.[name] || "/art/" + name + ".webp";
export const portraits = {
  bisky,
  hisoka,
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
export { map, stadium, canyon, meeting };
export const logo = asset("brand/greed-island-512");
export const back = asset("book/card-back");
export const cardArt = (id) => asset("island-thumbs/" + id + "-normal");
export const card = (id) => catalog.find((c) => c.id === id);
export const moodNames = ["从容", "出招", "受击", "破防", "得意", "吃惊", "警觉", "败北"];
