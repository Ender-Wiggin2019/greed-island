import React from "react";
import { BookOpen, Sparkles, Store } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { JourneyCompassGlyph, SpellGroupGlyph } from "./IslandGlyphs";

function RichBold({ text }) {
  return String(text).split(/\*\*([^*]+)\*\*/g).map((part, idx) =>
    idx % 2 === 1 ? <b key={idx}>{part}</b> : <React.Fragment key={idx}>{part}</React.Fragment>,
  );
}

/* 玛莎多拉商店指南 — the five basics of the shop. Lives on the 帮助与联系
 * page (HelpPage `guide` slot) instead of a button on the pack rail. */
export default function ShopGuide() {
  const { t } = useI18n();
  return (
    <div className="guide">
      <article>
        <Store />
        <div>
          <h3>{t("开包")}</h3>
          <p><RichBold text={t("选一款卡包，点卡包或「购买拆封」。越稀有的卡包排得越靠前；挂着**锁**的卡包点一下能看解锁条件，解锁时**送 1 包**。")} /></p>
        </div>
      </article>
      <article>
        <BookOpen />
        <div>
          <h3>{t("Book! 与工作台")}</h3>
          <p><RichBold text={t("把卡放进 **Book!**，商店里的工作台就会出现它的小机关：收金币、孵蛋、掷骰子……")} /></p>
        </div>
      </article>
      <article>
        <Sparkles />
        <div>
          <h3>{t("重复与异画")}</h3>
          <p><RichBold text={t("同一张卡抽到越多张，它就越强。**全幅异画**更稀有，效果也更好。")} /></p>
        </div>
      </article>
      <article>
        <JourneyCompassGlyph size={24} />
        <div>
          <h3>{t("岛屿旅途")}</h3>
          <p><RichBold text={t("拆包和照料秘宝会让玛莎多拉的热气球沿航线前进。气球**抵达小岛**时旅途条会**亮起**，点它出发：奇遇、主线、秘境试炼或猎人对决。")} /></p>
        </div>
      </article>
      <article>
        <SpellGroupGlyph group="tool" size={24} />
        <div>
          <h3>{t("咒语卡")}</h3>
          <p>{t("从咒语包获得，用一次就消失。有的随时可用，有的只能在对决中打出。")}</p>
        </div>
      </article>
    </div>
  );
}
