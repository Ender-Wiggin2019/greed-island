import { sha256Hex } from "./crypto-seal.js";

// Store only evidence of a successful sync, never a second copy of a player's
// save, nickname, or account data. A GI2 export can vary on each encoding.
const BASE_KEY = "gi:toy:progress-base:v1";
const summaryFields = ["uniqueCards", "altCards", "stereoCards", "coins", "totalOpenings"];
const family = snap => sha256Hex(snap.profileId);
const localKey = snap => sha256Hex(JSON.stringify([
  snap.profileId, snap.localCommitId, snap.revision, snap.updatedAt,
  ...summaryFields.map(key => snap.summary[key]),
]));
const cloudKey = snap => snap ? sha256Hex(snap.memoryCode) : null;

export function compareProgress(local, result, base = null, checkedAt = Date.now()) {
  if (!local || !["ok", "empty"].includes(result?.status) || (result.status === "ok" && !result.envelope?.memoryCode)) {
    throw new Error("未能核对两端存档，已暂停上传。请稍后重新对比。");
  }
  const remote = result.envelope ?? null;
  const localId = localKey(local);
  const cloudId = cloudKey(remote);
  const related = base?.family === family(local);
  let verdict = "unknown";
  if (result.accountSwitched) {
    verdict = "account_switched";
  } else if (!remote) {
    // A missing, previously known cloud save may indicate an account change.
    verdict = base?.cloud ? "unknown" : "cloud_empty";
  } else if (local.memoryCode === remote.memoryCode) {
    verdict = "same";
  } else if (local.unstarted && !base) {
    verdict = "local_empty";
  } else if (related) {
    const localSame = base.local === localId;
    const cloudSame = base.cloud === cloudId;
    if (localSame && cloudSame) verdict = "same";
    else if (!localSame && !cloudSame) verdict = "diverged";
    else if (cloudSame && local.revision > base.revision) verdict = "local_newer";
    else if (localSame && remote.cloudParents?.includes(base.cloud)) verdict = "cloud_newer";
  } else if (!base && result.lastWrittenHere && remote.profileId === local.profileId.slice(0, 32)) {
    // Migration from the previous Toy, whose last confirmed SDK write was
    // recorded as the complete manifest. Never compare unrelated counters.
    if (local.revision > remote.revision) verdict = "local_newer";
    else if (local.revision === remote.revision && local.updatedAt === remote.updatedAt &&
             summaryFields.every(key => local.summary[key] === remote.summary[key])) verdict = "same";
  }
  return {
    verdict, local, remote, checkedAt, ownerTag: result.ownerTag ?? null,
    lastCommonAt: related && !result.accountSwitched ? base.at : null,
  };
}

export function createCloudProgress({ sync, capture, restore, refresh, startFresh, now = Date.now, storage }) {
  let running = false;
  let ready = false;
  let base = null;
  function store() { return storage ?? globalThis.localStorage; }
  try {
    const parsed = JSON.parse(store()?.getItem(BASE_KEY) ?? "null");
    if (typeof parsed?.local === "string" && typeof parsed.cloud === "string" &&
        typeof parsed.family === "string" && Number.isSafeInteger(parsed.revision) && Number.isFinite(parsed.at)) {
      base = parsed;
    }
  } catch { /* missing history must not authorize replacement */ }

  function checkpoint(local, remote) {
    base = { local: localKey(local), family: family(local), revision: local.revision, cloud: cloudKey(remote), at: now() };
    try { store()?.setItem(BASE_KEY, JSON.stringify(base)); } catch { /* session-only */ }
    ready = true;
  }

  function showConflict(comparison) {
    ready = false;
    sync.setConflict?.({
      local: comparison.local, remote: comparison.remote, comparison,
      reason: comparison.verdict === "account_switched" ? "account_switched" : "diverged",
      detectedAt: comparison.checkedAt,
    });
  }

  async function read() {
    // Capture local progress AFTER network I/O. No local lock is held over the bridge.
    const remote = await sync.pull();
    if (!["ok", "empty"].includes(remote.status)) {
      throw new Error("云端进度暂时无法核对，请保留本机存档，稍后重试。");
    }
    return compareProgress(await capture(), remote, base, now());
  }

  async function upload(comparison, reason) {
    const { local, remote, verdict } = comparison;
    const cloudParents = remote && verdict === "local_newer"
      ? [cloudKey(remote), ...(remote.cloudParents ?? [])].slice(0, 4) : [];
    const result = await sync.push({ ...local, cloudParents }, reason);
    if (result.status === "ok") checkpoint(local, local);
    else if (reason === "manual") {
      throw new Error("云端尚未确认写入，本机进度已保留。请稍后重新核对，暂勿新建存档。");
    }
  }

  async function download(comparison) {
    const { remote, local, ownerTag } = comparison;
    ready = false;
    const imported = await restore(remote.memoryCode, { expectedLocal: local });
    sync.acknowledgeCloudOwner?.(ownerTag);
    const saved = await capture();
    // Import rebuilds the profile and increments the device's own revision.
    // A subsequent mutation must not be marked as already backed up.
    if (!saved || !imported?.savedCommitId || saved.localCommitId !== imported.savedCommitId) {
      throw new Error("载入后本机进度发生变化，请重新核对。");
    }
    checkpoint(saved, remote);
    sync.setConflict?.(null);
    sync.markCompared?.(saved.revision);
    await refresh();
  }

  async function run(kind, isCurrent = () => true) {
    const automatic = ["background", "periodic", "milestone"].includes(kind);
    if (running) {
      if (automatic) return;
      throw new Error("正在核对进度，请稍后重试。");
    }
    if (automatic && !allowed(kind)) return;
    running = true;
    try {
      const shown = sync.getStatus().conflict?.comparison;
      const current = await read();
      if (!isCurrent()) return;
      const { local, remote, verdict } = current;
      if (kind === "recheck") {
        if (verdict === "same") {
          ready = true;
          sync.setConflict?.(null);
          sync.markCompared?.(local.revision);
        } else {
          showConflict(current);
        }
        return current;
      }
      if (kind === "compare") {
        if (verdict === "same") sync.markCompared?.(local.revision);
        return current;
      }
      if (["local", "remote", "fresh"].includes(kind)) {
        // Re-read both sides after the player confirms. A stale dialog is
        // never permission to replace a save that changed in the meantime.
        if (!shown || localKey(shown.local) !== localKey(local) || cloudKey(shown.remote) !== cloudKey(remote) ||
            shown.ownerTag !== current.ownerTag || shown.verdict !== verdict) {
          showConflict(current);
          throw new Error("对比期间进度发生了变化，请核对新数据后再选择。");
        }
        if (kind === "local") return await upload(current, "manual");
        if (kind === "remote" && remote) return await download(current);
        if (kind === "fresh" && verdict === "account_switched" && !remote) {
          await startFresh(local);
          base = null;
          try { store()?.removeItem(BASE_KEY); } catch { /* session-only */ }
          sync.acknowledgeCloudOwner?.(null);
          sync.setConflict?.(null);
          ready = true;
          await refresh();
          return;
        }
        throw new Error("当前选项已变化，请重新核对存档。");
      }
      if (verdict === "same") {
        if (!base || base.cloud !== cloudKey(remote) || base.local !== localKey(local)) checkpoint(local, remote);
        ready = true;
        sync.markCompared?.(local.revision);
        return;
      }
      if (verdict === "local_empty" && kind === "startup") return await download(current);
      if (verdict === "cloud_empty" || verdict === "local_newer") {
        ready = true;
        if (!local.unstarted) await upload(current, kind === "startup" ? "milestone" : kind);
        return;
      }
      // Even a proven cloud descendant must not replace a played local save
      // until the player confirms the diff. Time and balances are display only.
      showConflict(current);
    } finally {
      running = false;
    }
  }

  function allowed(reason) {
    return ready && !running && !sync.getStatus().conflict && (sync.canAutoPush?.(reason) ?? true);
  }
  function pause() {
    if (running) return;
    ready = false;
    sync.setConflict?.(null);
  }
  return { run, allowed, pause };
}
