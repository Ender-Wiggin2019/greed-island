import React, { useEffect, useState } from "react";
import type { MockToyController } from "./mock-toy-sdk.ts";

/**
 * Floating DEV-ONLY Bilibili Toy SDK Simulator.
 * Only mounted in `apps/bilibili-toy` when `import.meta.env.DEV` is true and
 * running outside real Bilibili host. Completely tree-shaken from production Toy zips.
 */
export function ToyDevSimulator({
  controller,
  defaultBvid = "",
  onRefreshEntitlements,
  onKillApp,
}: {
  controller: MockToyController;
  defaultBvid?: string;
  onRefreshEntitlements?: () => void;
  /** Wipes this page's own storage and reloads, as iOS does after a force quit. */
  onKillApp?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    const off = controller.subscribe(() => setTick((n) => n + 1));
    return () => {
      off();
    };
  }, [controller]);

  const snap = {
    safeTop: controller.state.safeArea.top,
    safeBottom: controller.state.safeArea.bottom,
    loggedIn: controller.state.loggedIn,
    chargeLevelFen: controller.state.chargeLevelFen,
    triple: Boolean(
      controller.state.videoActions.get(defaultBvid)?.liked &&
      (controller.state.videoActions.get(defaultBvid)?.coinCount ?? 0) > 0 &&
      controller.state.videoActions.get(defaultBvid)?.favorited,
    ),
    rateLimit: controller.state.injectRateLimit,
    following: controller.state.isFollowing,
    cloudKeys: Object.keys(controller.state.cloudStorage).length,
    lastChargePrice: controller.state.lastChargePanelPrice,
  };

  const capsule = snap.safeTop > 0
    ? <AppTopBar top={snap.safeTop} following={snap.following} onFollow={() => controller.setFollowing(!snap.following)} />
    : null;

  if (!open) {
    return (
      <>
      {capsule}
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          position: "fixed",
          right: 12,
          bottom: 84,
          zIndex: 99999,
          padding: "6px 10px",
          borderRadius: 999,
          border: "1px solid rgba(255,216,61,.65)",
          background: "rgba(18, 12, 46, 0.92)",
          color: "#ffe79b",
          fontSize: 12,
          fontWeight: 700,
          cursor: "pointer",
          boxShadow: "0 6px 20px rgba(0,0,0,.45)",
        }}
      >
        Toy 模拟器 ({snap.cloudKeys}k)
      </button>
      </>
    );
  }

  return (
    <>
    {capsule}
    <aside
      style={{
        position: "fixed",
        right: 12,
        bottom: 84,
        zIndex: 99999,
        width: 280,
        padding: 12,
        borderRadius: 12,
        border: "1px solid rgba(255,216,61,.55)",
        background: "rgba(14, 10, 38, 0.96)",
        color: "#f6efe0",
        fontSize: 12,
        lineHeight: 1.5,
        boxShadow: "0 12px 32px rgba(0,0,0,.6)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <strong>Bilibili Toy DEV 模拟器</strong>
        <button
          type="button"
          onClick={() => setOpen(false)}
          style={{ background: "none", border: "none", color: "#ffe79b", cursor: "pointer" }}
        >
          收起
        </button>
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        <label style={{ display: "flex", justifyContent: "space-between" }}>
          <span>胶囊安全区 Top: {snap.safeTop}px</span>
          <input
            type="range"
            min={0}
            max={120}
            value={snap.safeTop}
            onChange={(e) => controller.setSafeArea({ ...controller.state.safeArea, top: Number(e.target.value) })}
          />
        </label>
        <label style={{ display: "flex", justifyContent: "space-between" }}>
          <span>底栏安全区 Bottom: {snap.safeBottom}px</span>
          <input
            type="range"
            min={0}
            max={64}
            value={snap.safeBottom}
            onChange={(e) => controller.setSafeArea({ ...controller.state.safeArea, bottom: Number(e.target.value) })}
          />
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={snap.loggedIn}
            onChange={(e) => {
              controller.setLoggedIn(e.target.checked);
              onRefreshEntitlements?.();
            }}
          />
          已登录 B站账号
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={snap.following}
            onChange={(e) => {
              controller.setFollowing(e.target.checked);
              onRefreshEntitlements?.();
            }}
          />
          已关注 UP 主
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={snap.triple}
            disabled={!defaultBvid}
            onChange={(e) => {
              controller.setTripleLike(defaultBvid, e.target.checked);
              onRefreshEntitlements?.();
            }}
          />
          {defaultBvid ? `已完成一键三连 (${defaultBvid})` : "三连预告中，暂未配置 BV 号"}
        </label>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span>充电档位:</span>
          {[0, 600, 1200, 1800].map((fen) => (
            <button
              key={fen}
              type="button"
              onClick={() => {
                controller.simulateChargeCheckout(fen);
                onRefreshEntitlements?.();
              }}
              style={{
                padding: "2px 6px",
                borderRadius: 6,
                border: "1px solid rgba(255,216,61,.45)",
                background: snap.chargeLevelFen === fen ? "#ffd83d" : "transparent",
                color: snap.chargeLevelFen === fen ? "#1a1247" : "#f6efe0",
                cursor: "pointer",
              }}
            >
              {fen === 0 ? "未充" : `${fen / 100}元`}
            </button>
          ))}
        </div>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={snap.rateLimit}
            onChange={(e) => controller.setRateLimit(e.target.checked)}
          />
          注入 307044 限流错误
        </label>
        {onKillApp && (
          <button type="button" onClick={onKillApp}
            style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid rgba(255,216,61,.45)", background: "transparent", color: "#f6efe0", cursor: "pointer" }}>
            模拟 iOS 杀进程（清本机、留云端）
          </button>
        )}
        <div style={{ opacity: 0.78, fontSize: 11 }}>
          云存储 Keys: {snap.cloudKeys}/128 · 最近收银台: {snap.lastChargePrice ? `${snap.lastChargePrice / 100}元` : "无"}
        </div>
      </div>
    </aside>
    </>
  );
}

const PILL = {
  position: "fixed",
  zIndex: 99998,
  height: 32,
  borderRadius: 16,
  display: "flex",
  alignItems: "center",
  background: "rgba(0, 0, 0, .38)",
  color: "#fff",
  fontSize: 12,
} as const;

/** The two pills the App draws over a Toy, at the sizes of the official preview. */
function AppTopBar({ top, following, onFollow }: { top: number; following: boolean; onFollow: () => void }) {
  return (
    <>
      <button type="button" onClick={onFollow}
        style={{ ...PILL, top: top - 37, left: 12, width: 83, padding: "0 8px 0 4px", gap: 5, border: 0 }}>
        <i style={{ width: 24, height: 24, borderRadius: 12, background: "#fb7299" }} />
        {following ? "已关注" : "+ 关注"}
      </button>
      <div style={{ ...PILL, top: top - 37, right: 12 }}>
        {["充电", "分享", "关闭"].map((label, i) => (
          <span key={label} style={{ width: 43, textAlign: "center", borderLeft: i ? "1px solid #fff5" : 0 }}>{label}</span>
        ))}
      </div>
    </>
  );
}
