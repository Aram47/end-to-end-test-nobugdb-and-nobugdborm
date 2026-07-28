import 'dotenv/config';
import { createConnection } from 'node:net';

const host = process.env.NOBUGDB_HOST ?? '127.0.0.1';
const port = Number(process.env.NOBUGDB_PORT ?? '9000');
const timeoutMs = Number(process.env.DB_WAIT_TIMEOUT_MS ?? '60000');
const intervalMs = 500;

function tryConnect(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
    const done = (ok: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(2000);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.once('timeout', () => done(false));
  });
}

async function main(): Promise<void> {
  const started = Date.now();
  console.log(`Waiting for NoBugDB at ${host}:${port}...`);

  while (Date.now() - started < timeoutMs) {
    if (await tryConnect()) {
      console.log('NoBugDB is ready.');
      return;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  throw new Error(`Timed out waiting for NoBugDB at ${host}:${port}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
