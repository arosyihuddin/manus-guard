import { loadSandboxes } from './config';
import { getErrorMessage } from './utils';
import { runSandboxWorker } from './worker';

async function main() {
  const allSandboxes = await loadSandboxes();
  const activeSandboxes = allSandboxes.filter((s) => s.enabled !== false);

  if (activeSandboxes.length === 0) {
    throw new Error("Tidak ada sandbox aktif di sandboxes.json");
  }

  console.log(
    `[INIT] Menjalankan Manus Multi-Sandbox Guard (${activeSandboxes.length} sandbox aktif)...`,
  );

  await Promise.all(activeSandboxes.map((sb) => runSandboxWorker(sb)));
}

main().catch((error: unknown) => {
  console.error(`[FATAL] ${getErrorMessage(error)}`);
  process.exitCode = 1;
});
