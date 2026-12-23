import { captureLocalSnapshot, gameApi, importLocalMemoryCard } from "./game-api.js";
import { sharedCloudProgress } from "./cloud-progress.js";

/** The one cloud lifecycle of this page, or null while the host offers none. */
export function cloudProgressFor(platform) {
  if (!platform?.saveSync || !platform.capabilities.cloudSync) return null;
  return sharedCloudProgress(platform.saveSync, {
    capture: captureLocalSnapshot,
    restore: importLocalMemoryCard,
    startFresh: ({ profileId, revision, localCommitId }) => gameApi("auth/guest", {
      method: "POST", body: { newCloudAccount: true, expectedLocal: { profileId, revision, localCommitId } },
    }),
  });
}
