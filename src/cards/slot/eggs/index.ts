/* ============================================================================
 * GREED ISLAND v2 — Incubation Egg Family (037–045 Master Eggs + 007 Stone)
 *
 * Single source of truth for:
 *  - Widget manifests (effectLine, cooldownMs, maxLevel, accent)
 *  - Pre-hatch hazy omens (zero spoilers!)
 *  - Post-hatch Master Egg buffs
 *  - 007 Pregnancy Stone 12h sanctuary loop
 * ============================================================================ */

import type { ActiveBuffAccent } from "../../../domain/types.ts";
import type { CardDefinition } from "../../core/types.ts";

const MIN_MS = 60 * 1000;
const HOUR_MS = 60 * MIN_MS;

function defineMasterEgg(spec: {
  id: string;
  title: string;
  shortTitle: string;
  accent: ActiveBuffAccent;
  maxLevel?: number;
  scalablePrimary?: boolean;
  hazyOmens: readonly [string, string, string];
  awakeBuff: { label: string; detail: string; accent: ActiveBuffAccent };
}): CardDefinition {
  return {
    id: spec.id,
    role: "egg",
    tags: ["egg"],
    scalablePrimary: Boolean(spec.scalablePrimary),
    widget: Object.freeze({
      cardId: spec.id,
      title: spec.title,
      shortTitle: spec.shortTitle,
      category: "egg",
      mode: "half_tile",
      maxLevel: spec.maxLevel ?? 7,
      accent: spec.accent,
      icon: "egg",
      isTimedOutput: true,
      cooldownMs: 3 * MIN_MS,
      actionLabel: "温养",
      effectLine: "温养推进孵化，破壳后解锁专属效果",
    }),
    eggIncubation: {
      isMasterEgg: true,
      hazyOmens: spec.hazyOmens,
      awakeBuff: spec.awakeBuff,
    },
    presentation: {
      instrument: "egg",
      intent: "trigger",
    },
  };
}

export const EGG_CARDS: readonly CardDefinition[] = Object.freeze([
  defineMasterEgg({
    id: "037",
    title: "运动员之蛋",
    shortTitle: "大师蛋·体",
    accent: "coral",
    hazyOmens: ["蛋壳微微发烫", "内里传出律动节拍", "金芒裂纹跃跃欲试"],
    awakeBuff: { label: "极限体魄 · 产速提升", detail: "破壳觉醒：全书定时产出与冷却速度提升（随等级成长）", accent: "coral" },
  }),
  defineMasterEgg({
    id: "038",
    title: "艺术家之蛋",
    shortTitle: "大师蛋·艺",
    accent: "pink",
    hazyOmens: ["壳面浮起淡彩纹", "隐约映出虹色光晕", "星辉纹路遍布蛋壳"],
    awakeBuff: { label: "灵感之眼 · 全幅增幅", detail: "破壳觉醒：全幅异画卡牌的主效果加成提升（随等级成长）", accent: "pink" },
  }),
  defineMasterEgg({
    id: "039",
    title: "政治家之蛋",
    shortTitle: "大师蛋·政",
    accent: "sun",
    maxLevel: 5,
    hazyOmens: ["蛋身沉稳如玉石", "隐隐传来低沉回响", "王冠裂纹正在舒展"],
    awakeBuff: { label: "议会特权 · 书页扩容", detail: "破壳觉醒：Book! 书页容量额外增加（随等级成长）", accent: "sun" },
  }),
  defineMasterEgg({
    id: "040",
    title: "音乐家之蛋",
    shortTitle: "大师蛋·乐",
    accent: "violet",
    scalablePrimary: true,
    hazyOmens: ["轻贴耳畔似有清音", "壳内共鸣愈发清晰", "弦音震颤欲破壳出"],
    awakeBuff: { label: "共鸣乐章 · 右侧增幅", detail: "破壳觉醒：右侧相邻 1 张卡牌的主效果提升（随等级成长）", accent: "violet" },
  }),
  defineMasterEgg({
    id: "041",
    title: "飞行员之蛋",
    shortTitle: "大师蛋·航",
    accent: "sky",
    hazyOmens: ["壳表沾着微凉云气", "蛋身轻盈微微悬浮", "疾风星芒撕开裂缝"],
    awakeBuff: { label: "黄金航线 · 旅途提速", detail: "破壳觉醒：岛屿旅途进度推进速度提升（随等级成长）", accent: "sky" },
  }),
  defineMasterEgg({
    id: "042",
    title: "作家之蛋",
    shortTitle: "大师蛋·文",
    accent: "leaf",
    hazyOmens: ["淡墨纹路悄然蔓延", "纸页沙沙声自内出", "金墨满壳即将破茧"],
    awakeBuff: { label: "畅销连载 · 成长提速", detail: "破壳觉醒：全书卡牌经验与孵蛋效率提升（随等级成长）", accent: "leaf" },
  }),
  defineMasterEgg({
    id: "043",
    title: "赌徒之蛋",
    shortTitle: "大师蛋·运",
    accent: "sun",
    hazyOmens: ["壳内似有清脆骰声", "好运微光时明时灭", "金红星纹骤然亮起"],
    awakeBuff: { label: "天命豪赌 · 概率增幅", detail: "破壳觉醒：全书概率类效果（吉兆、多开、再次触发）触发率倍增（随等级成长）", accent: "sun" },
  }),
  defineMasterEgg({
    id: "044",
    title: "演员之蛋",
    shortTitle: "大师蛋·演",
    accent: "pink",
    hazyOmens: ["蛋影随光线变幻", "隐约传来幕启掌声", "聚光裂隙已然绽开"],
    awakeBuff: { label: "千面奇才 · 多开概率", detail: "破壳觉醒：开包时额外多开 1 张卡牌的概率提升（随等级成长）", accent: "pink" },
  }),
  defineMasterEgg({
    id: "045",
    title: "社长之蛋",
    shortTitle: "大师蛋·商",
    accent: "sun",
    hazyOmens: ["蛋壳镀上一层暖金", "内里传出算珠轻响", "满壳金辉准备现世"],
    awakeBuff: { label: "商业帝国 · 折扣产金", detail: "破壳觉醒：商店买包折扣与全书产金同步提升（随等级成长）", accent: "sun" },
  }),
  {
    id: "007",
    role: "egg",
    tags: ["egg"],
    scalablePrimary: false,
    widget: Object.freeze({
      cardId: "007",
      title: "怀孕之石",
      shortTitle: "怀孕之石",
      category: "egg",
      mode: "half_tile",
      maxLevel: 7,
      accent: "violet",
      icon: "egg",
      isTimedOutput: true,
      cooldownMs: 12 * HOUR_MS,
      actionLabel: "诞下",
      effectLine: "每 12 小时孕育 1 张 A/S 级指定卡牌（满级必定产出 S 级）",
    }),
    eggIncubation: {
      isMasterEgg: false,
      hazyOmens: ["石心泛起温润脉动", "星尘在石纹间流转", "秘宝气息已近满溢"],
    },
    sanctuary: {
      durationMs: 12 * HOUR_MS,
      pauseOnRemove: true,
    },
    presentation: {
      instrument: "egg",
      intent: "claim",
    },
  },
]);
