// Print, cutout and moving layers use the same 1024 × 1536 die. Even at
// maximum tilt, the artwork extends past the sides and both crimped seals.
export const PACK_FACE = [
  [88, 303], [145, 222], [168, 169], [853, 169], [886, 226], [933, 300],
  [933, 1270], [881, 1312], [850, 1376], [171, 1376], [132, 1314], [88, 1270],
];

export const PACK_CLIP = "polygon(" + PACK_FACE.map(([x, y]) =>
  `${x / 1024 * 100}% ${y / 1536 * 100}%`).join(", ") + ")";

// Ordered back to front. Motion is in die units, independent of screen size.
// The lettering has its own plate, so no fixed copy shines through on tilt.
export const STEREO_PACK_PLANES = [
  { name: "far", width: 576, height: 864, travelX: -27, travelY: -20 },
  { name: "mid", width: 576, height: 864, travelX: 22, travelY: 16 },
  { name: "title", width: 704, height: 1056, travelX: 35, travelY: 19 },
  { name: "near", width: 576, height: 864, travelX: 58, travelY: 40 },
];
