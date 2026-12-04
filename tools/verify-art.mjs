import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const root = new URL("../", import.meta.url);
const cards = JSON.parse(await readFile(new URL("data/cards.json", root)));
const locales = JSON.parse(await readFile(new URL("data/card-locales.json", root)));
const originals = new URL("public/art/island/", root);
const thumbnails = new URL("public/art/island-thumbs/", root);
const displays = new URL("public/art/island-display/", root);
const templates = new URL("public/art/templates/", root);
const sourceFiles = new Set(await readdir(originals));
const previewFiles = new Set(await readdir(thumbnails));
const displayFiles = new Set(await readdir(displays));
const missing = [],
  problems = [],
  fingerprints = new Map();

if (!(await readFile(new URL("full-v2.webp", templates)).catch(() => null))) {
  problems.push("missing illustrated full frame full-v2.webp");
}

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
  for (const language of ["zh", "ja", "en"]) {
    const entry = locales[card.id]?.[language];
    if (!entry || !["name", "description"].every((key) => typeof entry[key] === "string" && entry[key].trim())) {
      problems.push(card.id + " missing " + language + " name or description");
    }
  }
  for (const variant of ["normal", "full"]) {
    const file = card.id + "-" + variant + ".webp";
    if (!sourceFiles.has(file)) {
      missing.push(file);
      continue;
    }
    const data = await readFile(new URL(file, originals));
    const dims = dimensions(data);
    const ratio = variant === "normal" ? 4 / 3 : 2048 / 2947;
    if (
      !dims ||
      dims[0] < 700 ||
      Math.abs(dims[0] / dims[1] - ratio) > 0.0015 ||
      (variant === "full" && (dims[0] !== 2048 || dims[1] !== 2947))
    )
      problems.push(file + " invalid size " + dims);
    const digest = createHash("sha256").update(data).digest("hex");
    if (fingerprints.has(digest))
      problems.push(file + " duplicates " + fingerprints.get(digest));
    fingerprints.set(digest, file);
    if (!previewFiles.has(file)) {
      problems.push(file + " missing thumbnail");
    } else {
      const preview = dimensions(await readFile(new URL(file, thumbnails)));
      if (!preview || preview[0] !== 600 || Math.abs(preview[1] - 600 / ratio) > 1.5)
        problems.push(file + " invalid thumbnail size " + preview);
    }
    if (!displayFiles.has(file)) {
      problems.push(file + " missing display derivative");
    } else {
      const display = dimensions(await readFile(new URL(file, displays)));
      if (!display || display[0] !== 1024 || Math.abs(display[1] - 1024 / ratio) > 2)
        problems.push(file + " invalid display size " + display);
    }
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
  displays: displayFiles.size,
  localizedCards: Object.keys(locales).length,
  missing,
  problems,
};
console.log(JSON.stringify(report, null, 2));
if (
  missing.length ||
  problems.length ||
  displayFiles.size !== cards.length * 2 ||
  ids.size !== cards.length ||
  Object.keys(locales).length !== cards.length ||
  counts.slot !== 100 ||
  counts.spell !== 40
)
  process.exitCode = 1;
