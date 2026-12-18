/* ============================================================================
 * SELF-HOST AUTHORITATIVE SERVER SHELL (@gi/app-self-host)
 *
 * Mounts the exact same shared @gi/game-ui against @gi/backend-server
 * (Node/SQLite or Cloudflare Worker D1) and @gi/platform-web.
 * ============================================================================ */

globalThis.__GI_CUSTOM_MOUNT__ = true;

import { createWebPlatform } from "@gi/platform-web";
import { createServerBackend } from "@gi/backend-server";
import { mountGreedIslandApp } from "@gi/game-ui";

async function bootstrapSelfHost() {
  const serverUrl = import.meta.env.VITE_SERVER_URL || "";
  const platform = createWebPlatform({
    id: "self-host",
    allowServerModeSwitch: true,
    allowEditionSwitch: false,
    allowServiceWorker: false,
    allowCustomTelemetry: false,
  });
  await platform.init();

  const backend = createServerBackend({ serverUrl });
  await mountGreedIslandApp({ runtime: { platform, backend } });
}

void bootstrapSelfHost();
