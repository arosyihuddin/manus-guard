import { loadSandboxes } from './config';
import { SandboxManager } from './worker';
import { getErrorMessage, log } from './utils';

const CONTROL_PORT = Number(Bun.env.CONTROL_PORT || 47831);
const CONTROL_URL = 'http://127.0.0.1:' + CONTROL_PORT;

async function runCommand(command: string, args: string[]): Promise<void> {
  if (command !== 'status' && command !== 'reconnect') {
    throw new Error(
      'Penggunaan: bun run src/index.ts [start|status|reconnect <nama|--all>]',
    );
  }

  let response: Response;
  if (command === 'status') {
    response = await fetch(CONTROL_URL + '/status');
  } else {
    const target = args[0];
    if (!target) {
      throw new Error(
        'Tentukan nama sandbox atau --all. Contoh: bun run src/index.ts reconnect sandbox-1',
      );
    }
    response = await fetch(CONTROL_URL + '/reconnect', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(
        target === '--all' ? { all: true } : { name: target },
      ),
    });
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String(body.error)
        : 'Control API gagal (HTTP ' + response.status + ').';
    throw new Error(message);
  }

  console.log(JSON.stringify(body, null, 2));
}

async function startGuard(): Promise<void> {
  if (
    !Number.isInteger(CONTROL_PORT) ||
    CONTROL_PORT < 1 ||
    CONTROL_PORT > 65535
  ) {
    throw new Error('CONTROL_PORT harus berupa port TCP valid (1-65535).');
  }

  const sandboxes = await loadSandboxes();
  if (sandboxes.length === 0) {
    throw new Error('Tidak ada sandbox di sandboxes.json.');
  }

  const manager = new SandboxManager(sandboxes);
  const enabledCount = sandboxes.filter(
    (sandbox) => sandbox.enabled !== false,
  ).length;

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: CONTROL_PORT,
    fetch: async (request) => {
      const url = new URL(request.url);
      if (request.method === 'GET' && url.pathname === '/status') {
        return Response.json({ ok: true, sandboxes: manager.getStatuses() });
      }

      if (request.method === 'POST' && url.pathname === '/reconnect') {
        try {
          const body: unknown = await request.json();
          if (!body || typeof body !== 'object') {
            return Response.json(
              { error: 'Request body tidak valid.' },
              { status: 400 },
            );
          }
          const payload = body as { name?: unknown; all?: unknown };
          if (payload.all === true) {
            return Response.json({ ok: true, ...manager.reconnect() });
          }
          if (typeof payload.name !== 'string' || !payload.name.trim()) {
            return Response.json(
              { error: 'Isi name atau all=true.' },
              { status: 400 },
            );
          }
          return Response.json({
            ok: true,
            ...manager.reconnect(payload.name.trim()),
          });
        } catch (error: unknown) {
          return Response.json(
            { error: getErrorMessage(error) },
            { status: 400 },
          );
        }
      }

      return Response.json({ error: 'Not found.' }, { status: 404 });
    },
  });

  log(
    'guard',
    'INIT',
    'Guard aktif (' +
      enabledCount +
      ' sandbox enabled); control API hanya tersedia di 127.0.0.1:' +
      server.port +
      '.',
  );
  manager.start();
}

async function main(): Promise<void> {
  const [command = 'start', ...args] = process.argv.slice(2);
  if (command === 'start') {
    await startGuard();
  } else {
    await runCommand(command, args);
  }
}

main().catch((error: unknown) => {
  console.error('[FATAL] ' + getErrorMessage(error));
  process.exitCode = 1;
});
