// An illustration property of an existing stereo unlock. Never roll or save it.
export const STEREO_ACTIONS = Object.freeze({
  "000": "让羽笔签下祝福",
  "001": "让露珠落入水潭",
  "002": "掀起浪花",
  "005": "卷起枫叶",
  "007": "唤醒金色麦浪",
  "008": "泛起涟漪",
  "009": "让苹果落入水面",
  "012": "翻动金页",
  "015": "唤出神灯烟雾",
  "016": "展开妖精光环",
  "017": "点亮祈愿光环",
  "031": "让明信片起飞",
  "033": "抛起糖霜饼干",
  "035": "让龙猫变色",
  "036": "让时间倒流",
  "051": "让飞龙喷火",
  "065": "滴下回春药",
  "077": "点亮珍珠链",
  "080": "让碎石散开",
  "081": "召来流星雨",
  "083": "斩裂虚假幻影",
  "085": "展开铠甲护环",
  "087": "点亮盾心护纹",
  "092": "交换两张票根",
  "094": "牵动紫晶吊灯",
  "098": "让金币跳起来",
  "099": "吹动晾衣绳",
  "102": "盖上星印",
  "110": "寄出邀请函",
  "1007": "让金币飞入柜台",
  "1010": "让蜥蜴拟态",
  "1011": "扫描复制苹果",
  "1014": "开启传送门",
  "1018": "召回散落的卡牌",
  "1021": "抽出包裹中的卡牌",
  "1035": "激发念力光环",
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
