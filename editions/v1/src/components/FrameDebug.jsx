import React, { useState } from "react";
import catalog from "../../data/cards.json" with { type: "json" };
import { frameOptions, useCardFrame } from "../card-frame";
import { localizeCard, readCardLanguage, writeCardLanguage } from "../card-language";
import { typeName } from "../game";
import CardFace from "./CardFace";
import CardLanguagePicker, { CardLanguageContext } from "./CardLanguagePicker";
import "../styles/frame-debug.css";

// Use the bundled archive so this visual comparison also works on static hosting.
const groups = Object.entries(typeName).map(([type, title]) => ({
  title,
  cards: catalog.filter((card) => card.type === type),
}));

export default function FrameDebug() {
  const { frame, chooseFrame } = useCardFrame();
  const [cardId, setCardId] = useState("003");
  const [variant, setVariant] = useState("normal");
  const [language, setLanguage] = useState(readCardLanguage);
  function selectLanguage(value) {
    writeCardLanguage(value);
    setLanguage(value);
  }
  const card = localizeCard(catalog.find((item) => item.id === cardId) ?? catalog[0], language);

  return (
    <main className="frame-debug">
      <header className="frame-debug-header">
        <a href="#shop">← 魔法商店</a>
        <h1>卡牌边框调试</h1>
        <p>选择游戏使用的边框。你的选择会保存在当前浏览器。</p>
      </header>
      <div className="frame-debug-tools">
        <CardLanguageContext.Provider value={{ language, selectLanguage }}>
          <CardLanguagePicker />
        </CardLanguageContext.Provider>
        <label>预览卡牌
          <select value={cardId} onChange={(event) => setCardId(event.target.value)}>
            {groups.map((group) => (
              <optgroup key={group.title} label={group.title}>
                {group.cards.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.number} · {localizeCard(item, language).name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>卡图版本
          <select value={variant} onChange={(event) => setVariant(event.target.value)}>
            <option value="normal">通常版</option>
            <option value="alt">全幅异画</option>
          </select>
        </label>
      </div>
      <fieldset className="frame-debug-pair">
        <legend>游戏使用的边框</legend>
        {frameOptions.map(({ id, label }) => (
          <div className="frame-debug-sample" key={id} data-selected={frame === id}>
            <label className="frame-debug-choice">
              <input type="radio" name="frame" value={id} checked={frame === id}
                onChange={() => chooseFrame(id)} />
              <strong>{label}</strong>
            </label>
            <div className="frame-debug-card">
              <CardFace card={card} variant={variant} previewFrame={id} tilt />
            </div>
          </div>
        ))}
      </fieldset>
    </main>
  );
}
