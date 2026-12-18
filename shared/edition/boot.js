import { canInvite, chooseEdition, invitationKey, readCards } from "./routing.js";
import { BOOT_COPY, HTML_LANG, resolveInitialLanguage } from "../i18n/locale.js";

const LAST = "gi:edition:current";
const NEXT = "gi:edition:switch";

function bootLocale() {
  const lang = resolveInitialLanguage();
  return { lang, copy: BOOT_COPY[lang] || BOOT_COPY.zh };
}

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
  const { copy } = bootLocale();
  // Only this tab changes game. Remember the device preference once the
  // destination loads successfully. Never redirect another running tab.
  try { sessionStorage.setItem(NEXT, JSON.stringify(request)); }
  catch { throw new Error(copy.switchStorageError); }
  const targetPath = request?.to === "v2" && /^\/(?:zh|ja|en)\/?$/i.test(location.pathname)
    ? `${location.pathname.replace(/\/+$/, "")}/#shop`
    : "/#shop";
  history.replaceState(null, "", targetPath);
  location.reload();
}

function pause(message, cards) {
  try {
    if (typeof navigator?.sendBeacon === "function") {
      const did = read("gi:t:did") || "d_boot_unknown";
      const payload = JSON.stringify({
        v: 1,
        deviceId: did,
        profileId: "boot",
        edition: "v2",
        sessionId: "s_boot",
        clientMeta: { lang: bootLocale().lang, storageHealth: "tampered" },
        events: [{
          type: "storage",
          action: "boot_paused",
          ts: Date.now(),
          data: {
            message: String(message || "").slice(0, 180),
            v1Kind: cards?.v1?.kind ?? null,
            v2Kind: cards?.v2?.kind ?? null,
          },
        }],
      });
      navigator.sendBeacon("/api/t/beacon", new Blob([payload], { type: "text/plain;charset=UTF-8" }));
    }
  } catch { /* silent */ }
  const { copy } = bootLocale();
  const root = document.getElementById("root");
  root.removeAttribute("data-gi-launcher");
  const panel = document.createElement("main");
  panel.style.cssText = "margin:15vh auto;max-width:28rem;padding:24px;font:16px/1.65 system-ui;color:CanvasText;background:Canvas;color-scheme:dark;border-radius:16px";
  panel.setAttribute("role", "alert");
  const title = document.createElement("h2");
  title.textContent = copy.cannotEnter;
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
  button(copy.reload, () => location.reload());
  for (const id of ["v1", "v2"]) {
    if (cards?.[id].kind === "saved") button(copy.continueSave(id), () => switchGame({ to: id, savedId: cards[id].id }));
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
  const { lang, copy } = bootLocale();
  document.documentElement.lang = HTML_LANG[lang] || "zh-CN";
  const root = document.getElementById("root");
  root.textContent = copy.loading;
  const probe = readCards();
  const inspect = async () => {
    const cards = await probe();
    for (const id of ["v1", "v2"]) cards[id].server = serverMode(id);
    if (cards.v1.server || cards.v2.server) cards.legacy = null;
    return cards;
  };
  let cards;
  try { cards = await inspect(); }
  catch { return pause(copy.readCardError); }
  const pending = requestedSwitch();
  const selected = read(LAST);
  const preview = read("gi:from-preview", true) === "1";
  try { sessionStorage.removeItem("gi:from-preview"); } catch { /* optional hint */ }
  const current = chooseEdition(cards, { selected, preview, switchTo: pending?.to, savedId: pending?.savedId });
  if (!current) {
    clearRequest();
    return pause(copy.confirmSaveError, cards);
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
        throw new Error(copy.targetUnreadable);
      }
      if (target.kind !== shown[next].kind || target.id !== shown[next].id || target.unstarted !== shown[next].unstarted ||
          target.server !== shown[next].server || fresh[current].id !== shown[current].id ||
          (next === "v2" && (fresh.legacy?.fingerprint !== shown.legacy?.fingerprint ||
            fresh.legacy?.grant.total !== shown.legacy?.grant.total))) {
        throw new Error(copy.saveChanged);
      }
      const grant = next === "v2" && (target.kind === "empty" || target.unstarted) && fresh.legacy
        ? { fingerprint: fresh.legacy.fingerprint, total: fresh.legacy.grant.total, guestId: target.id } : null;
      switchGame({ to: next, grant, savedId: target.id });
    },
  };
  document.documentElement.dataset.edition = current;
  document.documentElement.dataset.hasSaved = cards?.[current]?.kind === "saved" ? "1" : "0";
  if (current === "v1") document.documentElement.lang = "zh-CN";
  if (current === "v2") document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#1a1247");
  try {
    for (const href of [...entry.preloads, entry.entry]) void loadLink("modulepreload", href).catch(() => {});
    await Promise.all(entry.styles.map((href) => loadLink("stylesheet", href)));
    root.removeAttribute("data-gi-launcher");
    await import(entry.entry);
  } catch {
    pause(copy.loadAssetsError, cards);
  }
}
