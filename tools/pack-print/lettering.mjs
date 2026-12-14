/* Original pack-name outlines. Each character uses a 100-unit square. */
const glyph = {
  岛: `M14 9H38L41 2L58 0L53 9H91L88 34Q86 44 74 44H61L56 34H70L73 20H29V48H101L96 87Q95 99 83 99H70L67 87H77Q82 89 82 83L84 59H14Z
    M35 32L47 23L59 32L47 42Z
    M4 68L18 65V80H31V64L45 62V80H58V68L71 65V91H4Z`,
  登: `M5 4H40L48 9L39 25L22 44H6L0 37L17 28L5 20L13 14L25 20L30 14H5Z
    M45 5L59 1L65 11L76 1L85 7L70 19L76 24L90 12L100 19L85 30L102 37L94 47Q62 34 45 5Z
    M26 30H74V40H26Z M16 46H84V76H16Z M30 56V66H70V56Z
    M22 78H37L43 90H28Z M65 78H81L73 91H58Z M2 88H101L94 99H2Z`,
  初: `M7 6L21 0L31 15L18 20Z M0 20H29L35 26Q29 46 4 72L-1 57Q14 42 19 31H0Z
    M13 50L27 36V97L13 101Z M25 53L37 41L44 49L34 58L43 68L36 79L22 62Z
    M41 8H99L95 82Q94 98 81 98H66L61 85H73Q80 85 80 78L83 20H41Z
    M50 17H65Q64 77 37 101L27 92Q50 69 50 17Z`,
  遇: `M3 11L13 2L32 16L22 27Z
    M0 35H24V79Q33 88 55 88L102 86L96 98H54Q27 99 18 90L7 101L-1 89L10 80V47H0Z
    M33 3H92V39H33Z M46 12V17H80V12Z M46 25V30H80V25Z
    M29 45H98V75Q98 84 90 84H78L75 77H84V54H42V84H29Z
    M56 8H68V72H56Z M44 68L79 64L81 74L44 79Z M69 59L78 57L85 76L76 77Z`,
  基: `M6 10H22V3L36 0V10H64V3L78 0V10H98L94 20H78V49H101L96 59H78Q86 67 102 71L95 82Q76 76 62 59H38Q26 75 4 83L-2 72Q13 67 21 59H1V49H22V20H6Z
    M36 20V49H64V20Z M34 24H66V33H34Z M34 37H66V45H34Z
    M43 63H57V88H94L100 99H1L7 88H43Z M24 72H76L82 82H17Z`,
  础: `M0 5H41L37 17H26L20 36H39V92H18V98L6 101V62L1 67L-3 52Q9 37 12 17H0Z M18 47V81H27V47Z
    M44 12L56 9V40H64V3L78 0V40H86V12L98 9V52H44Z
    M64 46H78V83H87V60L100 57V97H43V60L56 57V83H64Z`,
  包: `M23 0L40 3L36 12H94L91 62Q90 77 77 77H66L61 65H70Q76 65 76 59L78 23H30L10 46L-2 36Q15 20 23 0Z
    M18 32H67V64H32V80Q32 86 39 86H79Q86 86 87 73L102 78Q99 99 85 99H32Q16 99 16 84V41Z
    M32 43V53H53V43Z`,
  立: `M38 4L54 0L62 17H97L92 30H4V17H44Z
    M14 40L29 35Q38 55 43 75L27 80Q22 59 14 40Z
    M70 34L87 38Q80 65 69 84H102L96 98H0V84H52Q64 58 70 34Z`,
  体: `M20 0L35 4Q31 17 24 30V98L10 101V50L3 58L-2 41Q13 22 20 0Z
    M58 3L72 0V19H101L97 32H79Q87 53 103 65L96 79Q81 66 72 46V69H86V81H72V98L58 101V81H44V69H58V47Q50 66 34 80L26 68Q43 53 51 32H31V19H58Z`,
  全: `M-2 35Q28 21 44 2L59 0L57 5Q72 22 102 33L94 46Q68 36 50 15Q32 36 6 48Z
    M17 38H83V50H17Z M11 62H90L86 74H11Z M43 45H58V90H43Z
    M1 87H101L95 99H1Z`,
  幅: `M13 3L24 0V17H38V69Q38 77 30 77H26L24 68L28 67V28H24V99L13 102V28H10V78L0 81V17H13Z
    M42 4H101L97 14H42Z M46 19H96V45H46Z M59 28V36H83V28Z
    M41 50H100V97H41Z M53 60V87H88V60Z M64 57H76V92H64Z M49 69H93V78H49Z`,
  咒: `M4 5H47V45H4Z M18 17V33H33V17Z M53 5H96V45H53Z M67 17V33H82V17Z
    M23 51H77V80Q77 86 81 86H85Q89 86 89 71L102 77Q101 99 90 99H74Q62 99 62 87V64H38Q36 91 7 102L-2 89Q22 84 23 60Z`,
  语: `M4 10L15 1L32 17L21 27Z M0 33H25V75L35 68L39 81L17 99L9 91L11 83V46H0Z
    M35 5H100L96 16H66L64 23H92V43H102L97 54H31V43H45L48 34H37V23H51L53 16H35Z
    M61 34L59 43H79V34Z M39 60H96V98H39Z M53 71V87H82V71Z`,
  奇: `M6 10H42L44 2L60 0L58 10H97L92 21H64Q78 29 98 31L91 42Q66 39 50 25Q38 39 10 43L3 32Q29 28 36 21H6Z
    M0 44H102L97 56H87V89Q87 101 75 101H59L54 89H69Q73 89 73 85V56H0Z
    M11 61H60V86H24V92L11 95Z M24 71V77H47V71Z`,
  运: `M3 10L14 1L32 17L21 27Z M0 35H25V77Q33 87 54 87L103 85L97 99H53Q29 99 19 90L6 101L-2 89L11 79V47H0Z
    M37 6H96L91 18H37Z M31 29H101L96 41H65L50 65L79 62L70 50L82 44L102 75L89 82L85 74L37 80L32 68L40 62L49 41H31Z`,
  指: `M12 3L26 0V20H37L34 32H26V46L36 42V55L26 60V88Q26 101 14 101H5L1 88H9Q12 88 12 84V65L1 69L-1 55L12 51V32H1V20H12Z
    M42 3L57 0V14Q77 10 91 2L100 13Q79 22 57 25V28Q57 32 63 32H81Q87 32 87 21L101 25Q101 43 87 43H56Q42 43 42 30Z
    M41 49H97V99H41Z M55 60V69H83V60Z M55 79V88H83V79Z`,
  定: `M4 13H41L38 4L54 0L59 13H96V37H82V25H18V37H4Z
    M16 35H86L81 47H59V59H91L86 71H59V86Q70 88 102 85L96 99H66Q34 99 22 82Q18 93 9 102L-2 93Q13 74 14 55L29 58L27 68Q33 79 44 82V47H16Z`,
  稀: `M-1 9Q17 7 32 0L38 10L25 15V29H37L34 41H25V45L38 58L32 70L25 61V98L13 101V66L3 81L-2 65L12 41H0V29H13V18L3 20Z
    M41 10L49 1L69 9L90 0L98 10L83 16L99 24L91 34L69 23L45 32L37 22L55 16Z
    M36 36H52L56 27L69 30L66 36H102L97 47H60L54 55H64V51L77 49V55H98V82Q98 92 90 92H82L79 81H83Q86 81 86 78V66H77V98L64 101V66H55V93L42 96V69L36 74L29 64L45 47H36Z`,
  有: `M2 13H34L39 1L56 0L51 13H101L96 25H45L39 34H90V89Q90 101 78 101H63L58 89H72Q76 89 76 84V82H36V98L22 101V55L8 67L-2 55Q17 40 27 25H2Z
    M36 45V53H76V45Z M36 63V71H76V63Z`,
  三: `M9 9H95L89 23H9Z M16 43H88L83 57H16Z M0 80H102L96 95H0Z`,
  连: `M3 10L14 1L31 17L20 27Z M0 35H25V77Q33 87 54 87L103 85L97 99H53Q29 99 19 90L6 101L-2 89L11 79V47H0Z
    M31 12H47L52 1L67 3L63 12H101L96 24H57L47 41H62V29L76 26V41H96L92 52H76V60H102L97 72H76V82L62 85V72H30V60H62V52H34L30 42L41 24H31Z`,
  十: `M42 3L58 0V36H102L96 51H58V98L42 102V51H0V36H42Z`,
  二: `M9 14H95L89 29H9Z M0 73H102L96 88H0Z`,
  礼: `M10 8L24 0L36 15L23 23Z M0 23H40L45 29L31 51L49 66L41 79L30 68V98L16 101V68L4 78L-2 63Q18 48 25 35H0Z
    M51 4L67 0V78Q67 85 72 85H80Q86 85 86 62L101 68Q101 99 86 99H65Q51 99 51 83Z`,
  冒: `M6 3H94V42H6Z M20 14V19H80V14Z M20 27V32H80V27Z
    M13 47H87V99H13Z M27 57V62H73V57Z M27 70V75H73V70Z M27 83V89H73V83Z`,
  险: `M2 5H31L36 12L25 40Q37 53 34 69Q33 82 20 82L15 70V98L2 101Z
    M15 17V68Q22 71 22 63Q22 51 14 42L21 17Z
    M30 34Q48 22 60 2L74 0Q81 18 103 32L96 45L87 38L84 48H46V39L37 46Z M50 36H84L67 16Z
    M34 58L46 53L55 79L43 84Z M55 55L67 51L74 75L62 80Z M83 52L97 56L84 86H102L97 98H31V86H70Z`,
};

// The cap height is 100. Keep the word gap open for the four-point compass.
// Custom wedge serifs and the split leg on the R survive the 128px wrapper.
const capitals = {
  G: [87, "M80 5L81 32L64 17Q28 4 25 47Q23 89 58 85V62L47 53H88L81 61V92Q61 102 42 101C-13 98 -12 -3 47 -1L69 3Z"],
  R: [84, "M0 0H44C87 0 90 45 59 55L77 87L89 102L59 97L35 60H30V91L39 100H0L7 91V9ZM30 14V47H39C61 47 61 14 40 14Z"],
  E: [72, "M0 0H68L70 25L56 15H29V41H48L58 34V62L48 55H29V85H56L73 72L68 100H0L7 90V9Z"],
  D: [84, "M0 0H38C101 0 101 100 38 100H0L7 90V10ZM30 15V85H36C68 85 68 15 36 15Z"],
  I: [36, "M0 0H37L30 9V91L37 100H0L7 91V9Z"],
  S: [70, "M63 0L64 28C52 11 27 8 24 22C19 39 68 38 68 70C68 95 44 106 16 99L7 97L1 100L0 72C15 89 44 93 46 77C50 58 2 61 2 29C2 5 25 -5 52 2Z"],
  L: [69, "M0 0H40L30 10V84H53L71 68L66 100H0L7 91V9Z"],
  A: [89, "M-3 100L5 88L34 10L30 0H56L85 89L93 100H54L60 91L55 76H27L22 91L28 100ZM31 62H51L41 29Z"],
  N: [86, "M0 0H29L65 59V10L56 0H88L81 10V101L68 97L23 31V90L32 100H0L7 90V10Z"],
};

function compass() {
  const tips = [0, 90, 180, 270].map(angle => `<g transform="rotate(${angle})">
    <path d="M0 -85L18 -14L0 0L-18 -14Z" fill="#ffde80"/>
    <path d="M0 -85V0L-18 -14Z" fill="#fff4bf"/>
    <path d="M0 -85L18 -14L0 0Z" fill="#d98934"/></g>`).join("");
  return `<g transform="translate(0 50) scale(.85 1)">
    <circle r="51" stroke="#ffce65" stroke-width="9" fill="#131335"/>
    ${tips}
    <path d="M0 -23L23 0L0 23L-23 0Z" fill="#0cbda1" stroke="#141432" stroke-width="5"/>
    <path d="M0 -19V0H-19Z M0 0H19L0 19Z" fill="#9fffe3"/>
  </g>`;
}

// Both surfaces use the same lettering. The tall version is for the HUD.
export function markArt(width, tall = false) {
  let x = 0;
  const letters = [..."GREED ISLAND"].map(ch => {
    if (ch === " ") {
      x += 144;
      return `<g transform="translate(${x - 76} 0)">${compass()}</g>`;
    }
    const [advance, path] = capitals[ch];
    const start = x;
    x += advance + 8;
    return `<path transform="translate(${start} 0)" d="${path}"/>`;
  }).join("");
  const scale = width / (x - 8);
  return `<g aria-label="GREED ISLAND" transform="scale(${scale} ${scale * (tall ? 1.38 : 1.1)}) translate(${-(x - 8) / 2} -50)">
    <defs><linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#fff5c6"/><stop offset=".46" stop-color="#ffdf86"/>
      <stop offset=".5" stop-color="#f7bf56"/><stop offset="1" stop-color="#ffda78"/>
    </linearGradient></defs>
    <g fill="url(#gold)" stroke="#151126" stroke-width="5" paint-order="stroke" stroke-linejoin="round">${letters}</g>
  </g>`;
}

// A single silhouette at each depth keeps the counters open on the smaller shop print.
function cast(paths, finish, raised) {
  return `<g stroke-linejoin="round">
    ${raised ? `<g transform="translate(0 10)" stroke="#07123e" stroke-width="9" fill="#07123e">${paths}</g>
      <g transform="translate(0 8)" stroke="#8c3f26" stroke-width="4" fill="#e49847">${paths}</g>
      <g transform="translate(0 6)" stroke="#ffcc67" stroke-width="3" fill="#ffcc67">${paths}</g>` : ""}
    <g transform="translate(0 2)" stroke="#100d2d" stroke-width="6" fill="#100d2d">${paths}</g>
    <g transform="translate(0 3.6)" fill="#a85422">${paths}</g>
    <g transform="translate(0 -.9)" fill="#fff3c2">${paths}</g>
    <g fill="url(#${finish})">${paths}</g>
  </g>`;
}

export function seriesName(text, width, raised = false, finish = "ivory") {
  const advance = 113;
  const row = [...text].map((ch, i) => {
    if (!glyph[ch]) throw Error("Missing pack lettering for " + ch);
    return `<path d="${glyph[ch]}" transform="translate(${advance*i} 0)"/>`;
  }).join("");
  const units = (text.length-1)*advance+100;
  const gradient = finish === "stereo" ? `
    <linearGradient id="stereo-foil" x1="0" y1="0" x2=".92" y2="1">
      <stop stop-color="#fff3bd"/>
      <stop offset=".12" stop-color="#70f5e7"/>
      <stop offset=".25" stop-color="#9aa8ff"/>
      <stop offset=".39" stop-color="#f39ae9"/>
      <stop offset=".5" stop-color="#fff5ca"/>
      <stop offset=".62" stop-color="#ffc16d"/>
      <stop offset=".76" stop-color="#69e9dc"/>
      <stop offset=".9" stop-color="#b28cff"/>
      <stop offset="1" stop-color="#ffe493"/>
    </linearGradient>` : `
    <linearGradient id="ivory" x1="0" y1="0" x2=".16" y2="1">
      <stop stop-color="#ffda72"/><stop offset=".18" stop-color="#fff2c0"/>
      <stop offset=".39" stop-color="#efffff"/><stop offset=".45" stop-color="#fff9d9"/>
      <stop offset=".49" stop-color="#ffdb91"/><stop offset=".62" stop-color="#ffebbc"/>
      <stop offset=".82" stop-color="#f5c582"/><stop offset="1" stop-color="#ffdf91"/>
    </linearGradient>`;
  const gradientId = finish === "stereo" ? "stereo-foil" : "ivory";
  return `<g transform="scale(${width/units}) translate(${-units/2} 0)" aria-label="${text}">
    <defs>${gradient}</defs>
    ${cast(row, gradientId, raised)}
  </g>`;
}
