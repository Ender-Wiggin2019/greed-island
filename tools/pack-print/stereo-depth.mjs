// The whole pouch, including the bleed behind the folded corners. All four
// plates share the print coordinates, so a static proof needs no second crop.
const star = (x, y, size, fill) =>
  `<path fill="${fill}" transform="translate(${x} ${y}) scale(${size})" d="M0-1Q.08-.11.72 0Q.08.1 0 1Q-.08.11-.72 0Q-.08-.1 0-1Z"/>`;

export function stereoDepth({ ocean, whale, title }) {
  const far = `
    <defs>
      <linearGradient id="sea-depth" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="#080d33"/><stop offset=".195" stop-color="#091449" stop-opacity=".08"/>
        <stop offset=".25" stop-color="#21267d" stop-opacity="0"/>
        <stop offset=".59" stop-color="#132270" stop-opacity="0"/>
        <stop offset=".76" stop-color="#0a164a" stop-opacity=".34"/>
        <stop offset="1" stop-color="#081333" stop-opacity=".08"/>
      </linearGradient>
      <linearGradient id="dissolve" x1="0" x2="0" y1="0" y2="1">
        <stop offset=".46" stop-color="white"/><stop offset=".81" stop-color="white" stop-opacity="0"/>
      </linearGradient>
      <mask id="trail"><rect x="218" y="280" width="620" height="570" fill="url(#dissolve)"/></mask>
      <linearGradient id="arc" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="#fff7c6"/><stop offset=".48" stop-color="#ffe698"/>
        <stop offset=".94" stop-color="#ffbc83" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect width="1024" height="1536" fill="#070f52"/>
    <image href="${ocean}" y="64" width="1024" height="1536"/>
    <rect width="1024" height="1536" fill="url(#sea-depth)"/>
    <g mask="url(#trail)" transform="translate(0 38) rotate(-9 504 568)" fill="none" stroke-linejoin="round">
      <path d="M277 811V367Q277 342 302 342H758Q783 342 783 367V712" stroke="#ff81a6" stroke-width="8" opacity=".82"/>
      <path d="M263 800V353Q263 328 288 328H744Q769 328 769 353V737" stroke="#6bfff0" stroke-width="7"/>
      <path d="M249 841V339Q249 314 274 314H730Q755 314 755 339V813" stroke="url(#arc)" stroke-width="10"/>
    </g>`;

  const mid = `
    <image href="${whale}" x="109" y="316" width="806" height="582" preserveAspectRatio="xMidYMid meet"/>
    ${star(342, 431, 19, "#fffde1")}${star(744, 514, 15, "#fff8b5")}`;

  // Curves run out into the bleed, never ending in a straight edge in the
  // visible print. The tips frame the title without crossing the glyphs.
  const near = `
    <path fill="#0a5298" d="M-42 922C177 774 326 1033 565 901Q669 844 747 876C590 869 556 1010 285 955Q67 890-42 1000Z"/>
    <path fill="#46dfdf" d="M-52 903C165 766 303 1032 572 888Q664 838 749 878C646 853 596 934 444 947C217 970 178 842-52 962Z"/>
    <path fill="#fff6d1" d="M-35 903C155 785 305 1008 533 903C597 874 657 822 746 877C695 853 670 878 708 884C623 904 643 862 668 861C504 904 494 984 206 903Q87 858-35 922Z"/>
    <path fill="#54ece5" d="M1050 785C841 731 856 973 582 959C804 991 885 782 1050 839Z"/>
    <path fill="#fff2b7" d="M1050 775C843 719 834 955 581 959C865 955 836 762 1050 814Z"/>
    <path fill="#fff8d6" d="M119 795C134 753 195 798 214 842C165 802 111 831 119 795ZM234 806Q182 736 213 745Q246 752 234 806ZM796 796Q802 736 844 731Q844 764 796 796Z"/>
    <path fill="#70f9ee" d="M542 866Q536 807 590 795Q579 842 542 866ZM367 875Q306 826 301 858Q303 886 367 875Z"/>
    <path fill="#0e87bb" d="M-45 1168C147 1117 215 1232 182 1288Q134 1362 3 1378C182 1276 130 1199-45 1244Z"/>
    <path fill="#59e7db" d="M-45 1165C85 1123 152 1176 178 1214C122 1174 117 1235 151 1211C140 1260 81 1231 96 1192Q46 1161-45 1200Z"/>
    <path fill="#fff0b5" d="M-33 1168Q122 1117 180 1215Q141 1179 120 1207C108 1223 130 1232 151 1211Q112 1262 96 1206Q106 1173 65 1166Q24 1159-33 1180Z"/>
    <path fill="#199cc6" d="M1065 1165C850 1110 897 1323 614 1375C870 1366 890 1163 1065 1233Z"/>
    <path fill="#66ecdc" d="M1060 1152C827 1114 884 1347 573 1377C862 1373 895 1160 1060 1204Z"/>
    <path fill="#fff0bd" d="M1072 1148C824 1113 887 1334 561 1378C734 1373 835 1257 873 1214C840 1261 945 1225 892 1202Q971 1148 1072 1170Z"/>
    <path fill="none" stroke="#ffdb8b" stroke-width="3" stroke-linecap="round" d="M-40 1243C139 1240 183 1376 466 1383M739 1376Q841 1333 920 1241"/>
    ${[[146,431,31],[472,328,28],[825,618,31],[392,808,18],[665,373,16],[250,691,24],[165,665,13],[731,747,20],[890,527,16],[386,885,22],[820,969,22],[187,990,13],[229,1259,27],[801,1180,22],[757,1276,13],[336,1328,16]].map(
      ([x, y, size], i) => star(x, y, size, i % 3 ? "#fff6bf" : "#89fff1"),
    ).join("")}`;
  return { far, mid, title, near };
}
