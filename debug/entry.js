// Two pages with their own styles: the three-card self-check, and one real
// opening. Loading only one keeps page.css away from the game's own stage.
const pack = new URLSearchParams(location.search).get("open");
if (pack === "full_art" || pack === "stereo_art") {
  import("./stage.jsx").then(({ openStage }) => openStage(pack));
} else {
  import("./main.jsx");
}
