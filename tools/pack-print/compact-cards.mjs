// Regenerate the mobile depth planes with libwebp. The full RGBA masters
// remain the source of truth, independent of the screen's pixel density.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PARALLAX_CARD_ASSETS } from "../../src/utils/parallax-cards.ts";

const root = fileURLToPath(new URL("../../public", import.meta.url));
const dir = join(root, "art/parallax/compact");
mkdirSync(dir, { recursive: true });
for (const asset of PARALLAX_CARD_ASSETS) {
  for (const [plane, source] of Object.entries(asset.layers)) {
    execFileSync("cwebp", [
      "-quiet", "-q", "76", "-alpha_q", "92", "-alpha_method", "1", "-alpha_filter", "best",
      "-sharp_yuv", "-m", "6", "-resize", "640", "921",
      join(root, source), "-o", join(dir, asset.cardId + "-" + plane + ".webp"),
    ]);
  }
}
