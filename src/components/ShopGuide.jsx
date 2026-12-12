import React from "react";
import { BookOpen, Sparkles, Store } from "lucide-react";
import { JourneyCompassGlyph, SpellGroupGlyph } from "./IslandGlyphs";

/* 玛莎多拉商店指南 — the five basics of the shop. Lives on the 帮助与联系
 * page (HelpPage `guide` slot) instead of a button on the pack rail. */
export default function ShopGuide() {
  return (
    <div className="guide">
      <article>
        <Store />
        <div>
          <h3>开包</h3>
          <p>选一款卡包，点卡包或「购买拆封」。越稀有的卡包排得越靠前；挂着<b>锁</b>的卡包点一下能看解锁条件，解锁时<b>送 1 包</b>。</p>
        </div>
      </article>
      <article>
        <BookOpen />
        <div>
          <h3>Book! 与工作台</h3>
          <p>把卡放进 <b>Book!</b>，商店里的工作台就会出现它的小机关：收金币、孵蛋、掷骰子……</p>
        </div>
      </article>
      <article>
        <Sparkles />
        <div>
          <h3>重复与异画</h3>
          <p>同一张卡抽到越多张，它就越强。<b>全幅异画</b>更稀有，效果也更好。</p>
        </div>
      </article>
      <article>
        <JourneyCompassGlyph size={24} />
        <div>
          <h3>岛屿旅途</h3>
          <p>拆包和照料秘宝会让玛莎多拉的热气球沿航线前进。气球<b>抵达小岛</b>时旅途条会<b>亮起</b>，点它出发：奇遇、主线或猎人对决。</p>
        </div>
      </article>
      <article>
        <SpellGroupGlyph group="tool" size={24} />
        <div>
          <h3>咒语卡</h3>
          <p>从咒语包获得，用一次就消失。有的随时可用，有的只能在对决中打出。</p>
        </div>
      </article>
    </div>
  );
}
