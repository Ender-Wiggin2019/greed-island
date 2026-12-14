import { canInvite, chooseEdition, invitationKey, readCards } from "./routing.js";

const LAST = "gi:edition:current";
const NEXT = "gi:edition:switch";

function read(key, session = false) {
  try { return (session ? sessionStorage : localStorage).getItem(key); } catch { return null; }
}

function remember(key, value) {
  try { localStorage.setItem(key, value); } catch { /* a blocked preference never affects the save */ }
}

function serverMode(id) {
  try { return JSON.parse(read(`greed-island:game-config:${id}`))?.mode === "server"; }
  catch { return false; }
}

function clearRequest() {
  try { sessionStorage.removeItem(NEXT); } catch { /* no request */ }
}

function requestedSwitch() {
  try {
    const value = JSON.parse(read(NEXT, true));
    if (value?.to === "v1" || value?.to === "v2") return value;
  } catch { /* fall back to the last confirmed selection */ }
  return null;
}

function switchGame(request) {
  // Only this tab changes game. Remember the device preference once the
  // destination loads successfully. Never redirect another running tab.
  try { sessionStorage.setItem(NEXT, JSON.stringify(request)); }
  catch { throw new Error("浏览器无法记录切换请求，请检查站点存储权限或可用空间。"); }
  history.replaceState(null, "", "/#shop");
  location.reload();
}

function pause(message, cards) {
  const root = document.getElementById("root");
  root.removeAttribute("data-gi-launcher");
  const panel = document.createElement("main");
  panel.style.cssText = "margin:15vh auto;max-width:28rem;padding:24px;font:16px/1.65 system-ui;color:CanvasText;background:Canvas;color-scheme:dark;border-radius:16px";
  panel.setAttribute("role", "alert");
  const title = document.createElement("h2");
  title.textContent = "暂时无法进入游戏";
  const note = document.createElement("p");
  note.textContent = message;
  panel.append(title, note);
  const button = (label, fn) => {
    const el = document.createElement("button");
    el.style.cssText = "padding:10px 16px;margin:4px;font:inherit;cursor:pointer";
    el.textContent = label;
    el.onclick = () => { try { fn(); } catch (err) { note.textContent = err.message; } };
    panel.append(el);
  };
  button("重新读取", () => location.reload());
  for (const id of ["v1", "v2"]) {
    if (cards?.[id].kind === "saved") button(`继续 ${id.toUpperCase()} 存档`, () => switchGame({ to: id, savedId: cards[id].id }));
  }
  root.replaceChildren(panel);
}

function loadLink(rel, href) {
  const link = document.createElement("link");
  link.rel = rel;
  link.href = href;
  link.crossOrigin = "anonymous";
  const ready = new Promise((resolve, reject) => {
    link.onload = resolve;
    link.onerror = reject;
  });
  document.head.append(link);
  return ready;
}

export async function start(entries) {
  const root = document.getElementById("root");
  root.textContent = "正在读取记忆卡…";
  const probe = readCards();
  const inspect = async () => {
    const cards = await probe();
    for (const id of ["v1", "v2"]) cards[id].server = serverMode(id);
    if (cards.v1.server || cards.v2.server) cards.legacy = null;
    return cards;
  };
  let cards;
  try { cards = await inspect(); }
  catch { return pause("浏览器未能读取本机记忆卡。已暂停新建存档，请检查站点存储权限后重试。"); }
  const pending = requestedSwitch();
  const selected = read(LAST);
  const preview = read("gi:from-preview", true) === "1";
  try { sessionStorage.removeItem("gi:from-preview"); } catch { /* optional hint */ }
  const current = chooseEdition(cards, { selected, preview, switchTo: pending?.to, savedId: pending?.savedId });
  if (!current) {
    clearRequest();
    return pause("未能确认原存档，已暂停新建。请检查浏览器的站点数据权限，或关闭其他游戏页面后重试。", cards);
  }
  const entry = entries[current];
  // A refresh can interrupt the handoff after the grant commits but before
  // ready() removes the request. Resume the verified save without crediting it again.
  const grant = current === "v2" && pending?.grant?.fingerprint !== cards.v2.joinedFrom ? pending?.grant : null;
  window.giEditions = {
    current, inspect, pending: grant,
    shouldInvite: (id) => Boolean(id && canInvite(cards, current, pending) && !read(invitationKey(id))),
    dismissInvite: (id) => { if (id) remember(invitationKey(id), "1"); },
    ready() {
      clearRequest();
      remember(LAST, current);
    },
    failed(message) {
      clearRequest();
      pause(message, cards);
    },
    async change(shown) {
      const next = current === "v1" ? "v2" : "v1";
      const fresh = await inspect();
      const target = fresh[next];
      if (!target.server && !["saved", "empty"].includes(target.kind)) {
        throw new Error("暂时无法读取目标记忆卡，已暂停切换。请稍后重试。");
      }
      if (target.kind !== shown[next].kind || target.id !== shown[next].id || target.unstarted !== shown[next].unstarted ||
          target.server !== shown[next].server || fresh[current].id !== shown[current].id ||
          (next === "v2" && (fresh.legacy?.fingerprint !== shown.legacy?.fingerprint ||
            fresh.legacy?.grant.total !== shown.legacy?.grant.total))) {
        throw new Error("存档刚刚发生了变化，请核对最新进度后再切换。");
      }
      const grant = next === "v2" && (target.kind === "empty" || target.unstarted) && fresh.legacy
        ? { fingerprint: fresh.legacy.fingerprint, total: fresh.legacy.grant.total, guestId: target.id } : null;
      switchGame({ to: next, grant, savedId: target.id });
    },
  };
  document.documentElement.dataset.edition = current;
  if (current === "v2") document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#1a1247");
  try {
    for (const href of [...entry.preloads, entry.entry]) void loadLink("modulepreload", href).catch(() => {});
    await Promise.all(entry.styles.map((href) => loadLink("stylesheet", href)));
    root.removeAttribute("data-gi-launcher");
    await import(entry.entry);
  } catch {
    pause("游戏资源加载失败，请检查网络后重试。你的记忆卡依然保留。", cards);
  }
}
