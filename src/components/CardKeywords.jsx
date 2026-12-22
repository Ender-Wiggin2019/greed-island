import React from "react";
import { splitCardKeywords } from "../utils/card-keywords.js";
import "../styles/card-keywords.css";

export function CardKeywords({ text, flavorCardId = undefined }) {
  return splitCardKeywords(text, flavorCardId).map((part, i) => typeof part === "string"
    ? part
    : <mark key={i} className="gi-keyword" data-kind={part.kind}>{part.text}</mark>);
}

export function CardAttribute({ tag, label }) {
  return <span className="gi-card-attribute" data-kind={tag.id}>{label}</span>;
}
