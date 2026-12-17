import React from "react";
import "../../src/styles/tokens.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import ArenaApp from "./ArenaApp.jsx";
const params = new URLSearchParams(location.search);
const stageId = params.get("stage") || "basics";
const page = params.get("entry");
const entry = ["map", "roster", "expressions", "tournament", "brief", "album", "invitation", "farewell"].includes(
  page,
)
  ? page
  : stageId === "arena"
    ? "tournament"
    : params.has("stage")
      ? "brief"
      : "map";
createRoot(document.getElementById("root")).render(
  <ArenaApp
    entry={entry}
    stageId={stageId}
    guide={params.get("guide") !== "0"}
    persist={params.get("persist") !== "0"}
  />,
);
