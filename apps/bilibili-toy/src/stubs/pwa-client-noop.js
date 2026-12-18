/* No-op PWA client stub for Bilibili Toy (zero SW, zero gi-prefetch.json, zero A2HS prompt). */
export function registerServiceWorker() {}
export function isUpdateReady() { return false; }
export function subscribeUpdateReady() { return () => {}; }
export async function loadPrefetchList() { return []; }
export function requestPersistentStorageOnce() {}
export function canPromptInstall() { return false; }
export function isStandaloneApp() { return true; }
export async function promptInstall() { return false; }
export function subscribeInstallPrompt() { return () => {}; }
export function createPrefetcher() {
  return {
    enqueue: async () => {},
    pause: () => {},
    resume: () => {},
    clear: () => {},
  };
}
