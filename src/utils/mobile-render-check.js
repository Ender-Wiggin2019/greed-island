import { PRINT_WIDTH } from "./card-print.js";

const tenth = value => Math.round(value * 10) / 10;

// Use local scroll sizes for clipped text and viewport rectangles for the
// printed window. The latter include --print-scale and any stray transforms.
export function inspectCardPrint(root) {
  const result = {ok:false, issues:[], width:0, namePx:0, bodyPx:null, systemFont:false};
  const issue = label => {
    if (!result.issues.includes(label)) result.issues.push(label);
  };
  if (!root?.classList?.contains("gi-card-root") || !root.querySelector(".gi-card-front")) {
    issue("结构缺失");
    return result;
  }
  const bounds = root.getBoundingClientRect();
  result.width = tenth(bounds.width);
  if (!bounds.width || !bounds.height) {
    issue("未显示");
    return result;
  }
  const view = root.ownerDocument.defaultView;
  const style = view.getComputedStyle(root);
  const scale = parseFloat(style.getPropertyValue?.("--print-scale") ?? style["--print-scale"]);
  if (!scale || Math.abs(scale * PRINT_WIDTH - bounds.width) > Math.max(2, bounds.width * 0.02)) issue("宽度异常");
  if (Math.abs(bounds.width / bounds.height * 2947 / 2048 - 1) > 0.04) issue("比例异常");
  if (root.hasAttribute("data-trim-name")) issue("标题裁切");
  if (root.hasAttribute("data-trim-body")) issue("正文裁切");

  const full = root.classList.contains("variant-full");
  const find = selector => root.querySelector(selector);
  const title = find(full ? ".gi-full-name" : ".gi-name-lines");
  const body = full ? null : find(".gi-effect-desc");
  const screenSize = node => {
    const size = parseFloat(view.getComputedStyle(node).fontSize);
    if (!(size > 0)) issue("字号异常");
    return tenth((size || 0) * (scale || bounds.width / PRINT_WIDTH));
  };
  function inspect(node, label) {
    if (!node) {
      issue("结构缺失");
      return;
    }
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) issue("未显示");
    // The title lines have automatic height. Chromium and Firefox include
    // different glyph overhangs in their scrollHeight. Check the line count
    // and the containing cell below, and only use scrollHeight on fixed boxes.
    if (node.scrollWidth > node.clientWidth + 1.5 || (node !== title && node.scrollHeight > node.clientHeight + 2) ||
        rect.left < bounds.left - 1.5 || rect.right > bounds.right + 1.5 ||
        rect.top < bounds.top - 1.5 || rect.bottom > bounds.bottom + 1.5) issue(label);
    return rect;
  }

  const name = inspect(title, "标题溢出");
  const number = inspect(find(full ? ".gi-full-num" : ".gi-c-num"), "编号徽章溢出");
  const rank = inspect(find(full ? ".gi-full-rank" : ".gi-c-rank"), "等级徽章溢出");
  if (number && rank && number.right > rank.left + 1) issue("徽章重叠");
  if (name) {
    const titleStyle = view.getComputedStyle(title);
    result.namePx = screenSize(title);
    result.systemFont = root.hasAttribute("data-print-system") ||
      !/GI (Display|Numeral)|Smiley Sans/i.test(titleStyle.fontFamily);
    if (title.clientHeight > 2 * parseFloat(titleStyle.lineHeight) + 1) issue("标题溢出");
  }
  if (!full) {
    const cell = inspect(find(".gi-c-name"), "标题溢出");
    if (name && cell && (name.top < cell.top - 1 || name.bottom > cell.bottom + 1 ||
        Math.abs(name.left + name.right - cell.left - cell.right) > 3 ||
        Math.abs(cell.left + cell.right - bounds.left - bounds.right) > 4)) issue("标题错位");
    inspect(body, "正文溢出");
    if (body) result.bodyPx = screenSize(body);
  }
  result.ok = result.issues.length === 0;
  return result;
}
