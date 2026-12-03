import type { SandboxConfig } from './types';
import { getErrorMessage } from './utils';

export const SANDBOXES_FILE =
  Bun.env.SANDBOXES_FILE || `${process.cwd()}/sandboxes.json`;
export const KEEPALIVE_INTERVAL = Number(Bun.env.KEEPALIVE_INTERVAL_SEC || 25) * 1000;
export const CLIENT_ID = Bun.env.MANUS_CLIENT_ID || "nJhYSexlDN7NlxHEzNqR3k";
export const USER_AGENT =
  Bun.env.MANUS_USER_AGENT ||
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

export async function loadSandboxes(): Promise<SandboxConfig[]> {
  try {
    const parsed: unknown = await Bun.file(SANDBOXES_FILE).json();
    if (!Array.isArray(parsed)) {
      throw new Error("Isi sandboxes.json harus berupa JSON array");
    }

    const sandboxes = parsed as SandboxConfig[];
    const names = new Set<string>();
    for (const [index, sandbox] of sandboxes.entries()) {
      if (
        !sandbox ||
        typeof sandbox !== "object" ||
        typeof sandbox.name !== "string" ||
        typeof sandbox.sessionId !== "string" ||
        typeof sandbox.host !== "string"
      ) {
        throw new Error(`Konfigurasi sandbox pada index ${index} tidak valid`);
      }
      if (names.has(sandbox.name)) {
        throw new Error("Nama sandbox duplikat: " + sandbox.name);
      }
      names.add(sandbox.name);
      if (
        typeof sandbox.bearerToken !== "string" ||
        !sandbox.bearerToken.trim()
      ) {
        throw new Error(`bearerToken belum diisi untuk ${sandbox.name}`);
      }
    }

    return sandboxes;
  } catch (err) {
    throw new Error(
      `Gagal membaca konfigurasi ${SANDBOXES_FILE}: ${getErrorMessage(err)}`,
      { cause: err },
    );
  }
}
