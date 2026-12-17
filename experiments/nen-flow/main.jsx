import React from "react";
import { createRoot } from "react-dom/client";
import RhythmApp from "./RhythmApp.jsx";
import { createPractice } from "./practice.js";
import allCards from "../../data/cards.json";
import "../../src/styles/tokens.css";
import "./style.css";

const byId = new Map(allCards.map((card) => [card.id, card]));
createRoot(document.getElementById("root")).render(
  <RhythmApp createPractice={(stage) => createPractice(stage, byId)} />,
);
