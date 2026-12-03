import type { SandboxConfig } from './types';
import { joinManusSession } from './manus/session';
import {
  getManusSandboxStatus,
  startManusSandbox,
  waitForSandboxStatus,
} from './manus/sandbox';
import { requestVncOtpWithRetry } from './manus/otp';
import { connectVncGuard } from './vnc';
import { getErrorMessage, log } from './utils';

type ConnectionState =
  | 'disabled'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

interface SandboxEntry {
  config: SandboxConfig;
  state: ConnectionState;
  connectedAt?: string;
  disconnectedAt?: string;
  lastError?: string;
  operation?: Promise<void>;
}

export interface SandboxSnapshot {
  name: string;
  state: ConnectionState;
  connectedAt?: string;
  disconnectedAt?: string;
  lastError?: string;
}

export class SandboxManager {
  private readonly entries = new Map<string, SandboxEntry>();

  constructor(sandboxes: SandboxConfig[]) {
    for (const config of sandboxes) {
      this.entries.set(config.name, {
        config,
        state: config.enabled === false ? 'disabled' : 'disconnected',
      });
    }
  }

  start(): void {
    for (const entry of this.entries.values()) {
      if (entry.config.enabled !== false) this.connect(entry);
    }
  }

  getStatuses(): SandboxSnapshot[] {
    return [...this.entries.values()].map((entry) => ({
      name: entry.config.name,
      state: entry.state,
      ...(entry.connectedAt ? { connectedAt: entry.connectedAt } : {}),
      ...(entry.disconnectedAt ? { disconnectedAt: entry.disconnectedAt } : {}),
      ...(entry.lastError ? { lastError: entry.lastError } : {}),
    }));
  }

  reconnect(name?: string): { requested: string[]; skipped: string[] } {
    const targets = name
      ? [this.entries.get(name)].filter(
          (entry): entry is SandboxEntry => entry !== undefined,
        )
      : [...this.entries.values()];

    if (name && targets.length === 0) {
      throw new Error("Sandbox '" + name + "' tidak ditemukan.");
    }

    const requested: string[] = [];
    const skipped: string[] = [];

    for (const entry of targets) {
      const tag = entry.config.name;
      if (entry.config.enabled === false) {
        skipped.push(tag + ': disabled');
      } else if (entry.operation) {
        skipped.push(tag + ': connection attempt sedang berjalan');
      } else if (entry.state === 'connected') {
        skipped.push(tag + ': masih connected');
      } else {
        requested.push(tag);
        this.connect(entry);
      }
    }

    return { requested, skipped };
  }

  private connect(entry: SandboxEntry): void {
    if (entry.operation) return;

    const operation = this.connectOnce(entry);
    entry.operation = operation;
    void operation.then(
      () => {
        if (entry.operation === operation) entry.operation = undefined;
      },
      () => {
        if (entry.operation === operation) entry.operation = undefined;
      },
    );
  }

  private async connectOnce(entry: SandboxEntry): Promise<void> {
    const sb = entry.config;
    const tag = sb.name;
    const token = sb.bearerToken.trim();

    if (!token || token.includes('PASTE_') || token.includes('ISI_TOKEN')) {
      entry.state = 'error';
      entry.lastError = 'Bearer token belum diatur.';
      log(tag, 'ERROR', entry.lastError);
      return;
    }

    entry.state = 'connecting';
    entry.lastError = undefined;
    log(tag, 'CONNECT', 'Memulai koneksi sandbox...');

    try {
      await joinManusSession(tag, sb.sessionId, token);

      const sandboxStatus = await getManusSandboxStatus(
        tag,
        sb.sessionId,
        sb.host,
        token,
      );

      if (sandboxStatus !== 'running') {
        log(
          tag,
          'SANDBOX',
          'Sandbox berstatus ' + sandboxStatus + '; meminta aktivasi...',
        );
        await startManusSandbox(tag, sb.sessionId, sb.host, token);
        await waitForSandboxStatus(tag, sb.sessionId, sb.host, token);
      } else {
        log(tag, 'SANDBOX', 'Sandbox masih running; aktivasi ulang dilewati.');
      }

      log(tag, 'VNC', 'Meminta VNC OTP...');
      const otp = await requestVncOtpWithRetry(tag, sb.sessionId, token);

      await connectVncGuard(tag, sb.host, otp, () => {
        entry.state = 'connected';
        entry.connectedAt = new Date().toISOString();
        entry.disconnectedAt = undefined;
        entry.lastError = undefined;
        log(tag, 'STATE', 'Status sandbox: connected.');
      });

      entry.state = 'disconnected';
      entry.disconnectedAt = new Date().toISOString();
      log(
        tag,
        'STATE',
        'Koneksi terputus. Guard tetap aktif dan menunggu perintah reconnect manual.',
      );
    } catch (error: unknown) {
      entry.state = 'error';
      entry.lastError = getErrorMessage(error);
      log(tag, 'ERROR', entry.lastError);
      if (entry.lastError.includes('AUTH_EXPIRED')) {
        log(tag, 'STOP', 'Token expired. Perbarui token lalu restart Guard.');
      }
    }
  }
}
