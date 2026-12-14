// An illustration property of an existing stereo unlock. Never roll or save it.
export const STEREO_ACTIONS = Object.freeze({
  "002": "掀起浪花",
  "008": "泛起涟漪",
  "012": "翻动金页",
  "031": "让明信片起飞",
  "036": "让时间倒流",
  "051": "让飞龙喷火",
  "077": "点亮珍珠链",
  "080": "让碎石散开",
  "081": "召来流星雨",
  "1036": "让神眼眨眼",
});

export function stereoAction(id) {
  return Object.hasOwn(STEREO_ACTIONS, id) ? STEREO_ACTIONS[id] : null;
}

export function stereoFinishName(id) {
  return stereoAction(id) ? "立体动画全幅" : "立体全幅";
}

export function stereoBadge(id, rarity) {
  return rarity.code + " " + stereoFinishName(id);
}
