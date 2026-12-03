import type { SandboxConfig } from './types';
import { RECONNECT_DELAY } from './config';
import { joinManusSession } from './manus/session';
import { startManusSandbox, waitForSandboxStatus } from './manus/sandbox';
import { requestVncOtpWithRetry } from './manus/otp';
import { connectVncGuard } from './vnc';
import { getErrorMessage, log, sleep } from './utils';

export async function runSandboxWorker(sb: SandboxConfig) {
  const tag = sb.name || sb.sessionId.slice(0, 8);
  const token = sb.bearerToken.trim();

  if (!token || token.includes("PASTE_") || token.includes("ISI_TOKEN")) {
    log(
      tag,
      "ERROR",
      "Bearer token belum diatur untuk sandbox ini. Worker dilewati.",
    );
    return;
  }

  log(tag, "START", `Worker aktif untuk sesi ${sb.sessionId}`);

  let consecutiveOtpFailures = 0;

  while (true) {
    try {
      log(tag, "JOIN", "Menghubungkan sesi Manus melalui chat Socket.IO...");
      await joinManusSession(tag, sb.sessionId, token);
      log(tag, "SANDBOX", "Meminta Manus mengaktifkan sandbox...");
      await startManusSandbox(tag, sb.sessionId, sb.host, token);
      await waitForSandboxStatus(tag, sb.sessionId, sb.host, token);
      log(tag, "VNC", "Meminta akses VNC setelah aktivasi sandbox diterima...");
      const otp = await requestVncOtpWithRetry(tag, sb.sessionId, token);
      consecutiveOtpFailures = 0;
      await connectVncGuard(tag, sb.host, otp);
    } catch (err: unknown) {
      const msg = getErrorMessage(err);
      log(tag, "ERROR", msg);
      if (msg.includes("AUTH_EXPIRED")) {
        log(tag, "STOP", "Worker dihentikan karena token expired.");
        return;
      }

      if (
        msg.includes("HTTP 500") ||
        msg.includes("Sandbox connection failed")
      ) {
        consecutiveOtpFailures += 1;
        const cooldownSec = Math.min(300, 30 * consecutiveOtpFailures);
        log(
          tag,
          "COOLDOWN",
          `VNC OTP masih gagal didapatkan. Menunggu ${cooldownSec} detik sebelum mencoba lagi...`,
        );
        await sleep(cooldownSec * 1000);
        continue;
      }
    }

    log(
      tag,
      "RETRY",
      `Menunggu ${RECONNECT_DELAY / 1000} detik sebelum menyambung ulang...`,
    );
    await sleep(RECONNECT_DELAY);
  }
}
