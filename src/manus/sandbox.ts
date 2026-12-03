import { getBrowserHeaders } from './http';
import type { SandboxStatusResponse } from '../types';
import { getErrorMessage, log, sleep } from '../utils';

export async function startManusSandbox(
  tag: string,
  sessionId: string,
  sandboxUrlHost: string,
  token: string,
): Promise<void> {
  const res = await fetch("https://api.manus.im/api/chat/startSandbox", {
    method: "POST",
    headers: getBrowserHeaders(token),
    body: JSON.stringify({ sessionId, sandboxUrlHost }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `AUTH_EXPIRED (HTTP ${res.status}): Bearer token kedaluwarsa.`,
    );
  }

  const body = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Error(`startSandbox gagal (HTTP ${res.status}): ${body}`);
  }

  let json: { data?: { ok?: boolean } };
  try {
    json = JSON.parse(body);
  } catch {
    throw new Error(
      `Response startSandbox bukan JSON valid: ${body.slice(0, 300)}`,
    );
  }

  if (json?.data?.ok !== true) {
    throw new Error(
      `startSandbox tidak mengonfirmasi aktivasi: ${body.slice(0, 500)}`,
    );
  }

  log(
    tag,
    "SANDBOX",
    "Server menerima startSandbox (ok=true). Menunggu sandbox menyiapkan koneksi...",
  );
  await sleep(Number(Bun.env.MANUS_SANDBOX_START_WAIT_SEC || 5) * 1000);
}

export async function getManusSandboxStatus(
  tag: string,
  sessionId: string,
  sandboxHost: string,
  token: string,
): Promise<string> {
  const url = new URL("https://api.manus.im/api/chat/getSandboxStatus");
  url.searchParams.set("sandboxUrl", `https://${sandboxHost}`);
  url.searchParams.set("sessionId", sessionId);

  const res = await fetch(url, {
    method: "GET",
    headers: getBrowserHeaders(token),
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `AUTH_EXPIRED (HTTP ${res.status}): Bearer token kedaluwarsa.`,
    );
  }

  const body = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Error(
      `getSandboxStatus gagal (HTTP ${res.status}): ${body.slice(0, 300)}`,
    );
  }

  let json: SandboxStatusResponse;
  try {
    json = JSON.parse(body);
  } catch {
    throw new Error(
      `Response getSandboxStatus bukan JSON valid: ${body.slice(0, 300)}`,
    );
  }

  const status = json?.data?.status;
  if (!status) {
    throw new Error(
      `Status sandbox tidak ditemukan pada response: ${body.slice(0, 300)}`,
    );
  }

  const devServerCode = json.data?.devServerResCode;
  log(
    tag,
    "SANDBOX-STATUS",
    `status=${status}${typeof devServerCode === "number" ? `, devServerResCode=${devServerCode}` : ""}`,
  );
  return status;
}

export async function waitForSandboxStatus(
  tag: string,
  sessionId: string,
  sandboxHost: string,
  token: string,
): Promise<void> {
  const maxAttempts = 6;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const status = await getManusSandboxStatus(
        tag,
        sessionId,
        sandboxHost,
        token,
      );
      if (status === "running") return;
      if (
        status !== null &&
        ["paused", "failed", "reset_failed", "deleted", "deleting"].includes(
          status,
        )
      ) {
        log(
          tag,
          "SANDBOX-STATUS",
          `Status ${status} tidak menunjukkan sandbox siap; tetap mencoba request OTP untuk memverifikasi koneksi.`,
        );
        return;
      }
    } catch (err: unknown) {
      const message = getErrorMessage(err);
      if (message.includes("AUTH_EXPIRED")) throw err;
      log(tag, "SANDBOX-STATUS-WARN", `Pemeriksaan status gagal: ${message}`);
      return;
    }

    if (attempt < maxAttempts) {
      log(
        tag,
        "SANDBOX-STATUS",
        `Sandbox belum running; polling ${attempt}/${maxAttempts} dalam 3 detik...`,
      );
      await sleep(3000);
    }
  }
  log(
    tag,
    "SANDBOX-STATUS-WARN",
    "Sandbox belum terkonfirmasi running setelah polling; lanjut memeriksa OTP.",
  );
}
