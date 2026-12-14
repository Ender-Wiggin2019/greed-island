// Coordinates are local to the 844 × 704 illustration window on the die.
// Only the moon scene needs overscan. The whale and spray have alpha margins.
export const windowSize = { width: 844, height: 704 };
const star = (x, y, size, fill) =>
  `<path fill="${fill}" transform="translate(${x} ${y}) scale(${size})" d="M0-1Q.08-.11.72 0Q.08.1 0 1Q-.08.11-.72 0Q-.08-.1 0-1Z"/>`;

export function stereoDepth({ moon, whale }) {
  const far = `
    <image href="${moon}" width="844" height="704" preserveAspectRatio="xMidYMid slice"/>
    <g transform="rotate(-9 422 350)" fill="none" stroke-linejoin="round">
      <rect x="177" y="78" width="507" height="529" rx="24" stroke="#ff72a0" stroke-width="9"/>
      <rect x="163" y="69" width="507" height="529" rx="24" stroke="#56ebdc" stroke-width="9"/>
      <rect x="148" y="55" width="507" height="529" rx="24" stroke="#fff3ba" stroke-width="10"/>
      <rect x="162" y="69" width="479" height="501" rx="14" stroke="#ffe89e" stroke-width="2"/>
      <path d="M170 144V98L195 78H242M560 559H607L632 532V487" stroke="#ffda6e" stroke-width="5"/>
    </g>`;
  const mid = `<image href="${whale}" x="38" y="48" width="768" height="568" preserveAspectRatio="xMidYMid meet"/>`;
  const near = `
    <path d="M-68 657C126 522 282 747 463 588C524 536 589 536 641 563C564 546 540 592 600 599C534 630 511 584 540 571C441 599 458 675 197 683L-68 750Z" fill="#05397c"/>
    <path d="M-54 636C110 522 210 697 412 602C478 572 521 494 600 534Q518 518 513 571Q528 556 571 563C476 579 490 652 297 652S72 569-54 670Z" fill="#57e6e7"/>
    <path d="M-50 624C82 539 145 662 344 620C457 596 505 482 601 534Q566 521 541 540C553 490 434 633 341 637C152 653 88 567-50 658Z" fill="#fff6d1"/>
    <path d="M904 600C790 517 765 687 533 657C739 641 801 507 904 562Z" fill="#59e0cd"/>
    <path d="M936 568C746 492 759 663 474 654C736 647 756 470 936 541Z" fill="#fff1af"/>
    <path d="M84 522C92 490 135 511 158 557C125 525 85 549 84 522ZM146 476Q173 478 170 518Q124 478 146 476ZM709 512Q710 471 744 461Q748 491 709 512Z" fill="#fff6dc"/>
    <path d="M425 541Q423 501 466 490Q454 523 425 541ZM271 581Q225 538 216 567Q211 594 271 581Z" fill="#62fff3"/>
    ${[[69,178,35],[365,65,24],[734,359,37],[378,520,18],[601,144,17],[218,452,24],[121,414,13],[663,494,17],[776,312,14],[302,573,21]].map(
      ([x, y, size], i) => star(x, y, size, i % 3 ? "#fff6bf" : "#89fff1"),
    ).join("")}`;
  return { far, mid, near };
}

export function stereoPlate({ far, mid, near }) {
  // Match the resting CSS crop for the printed wrapper and static rail.
  return `<svg x="89" y="296" width="844" height="704" overflow="hidden">
    <g transform="translate(422 352) scale(1.08) translate(-422 -352)">${far}</g>
    ${mid}${near}
  </svg>`;
}
