import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const root = new URL("../", import.meta.url);
const cards = JSON.parse(await readFile(new URL("data/cards.json", root)));
const originals = new URL("public/art/island/", root);
const thumbnails = new URL("public/art/island-thumbs/", root);
const sourceFiles = new Set(await readdir(originals));
const previewFiles = new Set(await readdir(thumbnails));
const missing = [],
  problems = [],
  fingerprints = new Map();

function dimensions(data) {
  if (
    data.toString("ascii", 0, 4) !== "RIFF" ||
    data.toString("ascii", 8, 12) !== "WEBP"
  )
    return null;
  switch (data.toString("ascii", 12, 16)) {
    case "VP8 ":
      return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
    case "VP8X":
      return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
    case "VP8L": {
      const bits = data.readUInt32LE(21);
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
    }
    default:
      return null;
  }
}

for (const card of cards) {
  for (const variant of ["normal", "full"]) {
    const file = card.id + "-" + variant + ".webp";
    if (!sourceFiles.has(file)) {
      missing.push(file);
      continue;
    }
    const data = await readFile(new URL(file, originals));
    const dims = dimensions(data);
    const ratio = variant === "normal" ? 4 / 3 : 2048 / 2947;
    if (!dims || dims[0] < 700 || Math.abs(dims[0] / dims[1] - ratio) > 0.0015)
      problems.push(file + " invalid size " + dims);
    const digest = createHash("sha256").update(data).digest("hex");
    if (fingerprints.has(digest))
      problems.push(file + " duplicates " + fingerprints.get(digest));
    fingerprints.set(digest, file);
    if (!previewFiles.has(file)) problems.push(file + " missing thumbnail");
  }
}
const ids = new Set(cards.map((c) => c.id));
const counts = Object.fromEntries(
  ["slot", "spell", "item", "gm"].map((type) => [
    type,
    cards.filter((c) => c.type === type).length,
  ]),
);
const report = {
  cards: cards.length,
  types: counts,
  expected: cards.length * 2,
  art: cards.length * 2 - missing.length,
  thumbnails: previewFiles.size,
  missing,
  problems,
};
console.log(JSON.stringify(report, null, 2));
if (
  missing.length ||
  problems.length ||
  ids.size !== cards.length ||
  counts.slot !== 100 ||
  counts.spell !== 40
)
  process.exitCode = 1;
