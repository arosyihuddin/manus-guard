import { getBrowserHeaders } from './http';
import { getErrorMessage, log, sleep } from '../utils';

async function requestVncOtpOnce(
  sessionId: string,
  token: string,
): Promise<string> {
  const res = await fetch("https://api.manus.im/api/chat/requestVncOtp", {
    method: "POST",
    headers: getBrowserHeaders(token),
    body: JSON.stringify({ sessionId }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `AUTH_EXPIRED (HTTP ${res.status}): Bearer token kedaluwarsa.`,
    );
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${body}`);
  }

  const json = await res.json();
  const otp = json?.data?.otp;
  if (!otp) {
    throw new Error(
      `OTP tidak ditemukan pada response: ${JSON.stringify(json)}`,
    );
  }

  return otp;
}

export async function requestVncOtpWithRetry(
  tag: string,
  sessionId: string,
  token: string,
): Promise<string> {
  const maxOtpAttempts = 5;

  for (let attempt = 1; attempt <= maxOtpAttempts; attempt++) {
    try {
      return await requestVncOtpOnce(sessionId, token);
    } catch (err: unknown) {
      const msg = getErrorMessage(err);
      if (msg.includes("AUTH_EXPIRED")) {
        throw err;
      }

      const isOtpUnavailable =
        msg.includes("HTTP 500") || msg.includes("Sandbox connection failed");
      if (!isOtpUnavailable || attempt === maxOtpAttempts) {
        throw err;
      }

      const waitSec = attempt * 3;
      log(
        tag,
        "RETRY",
        `VNC OTP belum tersedia (${msg}). Coba lagi dalam ${waitSec}s (percobaan ${attempt}/${maxOtpAttempts}); request ini tidak membangunkan sandbox.`,
      );
      await sleep(waitSec * 1000);
    }
  }

  throw new Error("Gagal mendapatkan VNC OTP setelah beberapa kali percobaan.");
}
