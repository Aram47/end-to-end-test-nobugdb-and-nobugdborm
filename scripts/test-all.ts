import 'dotenv/config';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { resetBugCollector, getBugCollectorState } from '../test/helpers/bugs.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cleanup = process.env.TEST_CLEANUP === '1';

async function run(
  command: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv } = {},
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, ...options.env },
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

async function main(): Promise<void> {
  console.log('==> Starting NoBugDB (docker compose)');
  if ((await run('docker', ['compose', 'up', '-d'])) !== 0) {
    throw new Error('docker compose up failed');
  }

  console.log('==> Waiting for DB');
  if ((await run('npx', ['tsx', 'scripts/wait-for-db.ts'])) !== 0) {
    throw new Error('db wait failed');
  }

  console.log('==> Resetting bug collector');
  resetBugCollector();

  console.log('==> Running vitest integration suites');
  const vitestCode = await run('npx', ['vitest', 'run']);

  console.log('==> Writing BUGS.md / TEST_MATRIX.md');
  await run('npx', ['tsx', 'scripts/write-bug-report.ts']);

  if (cleanup) {
    console.log('==> TEST_CLEANUP=1 — docker compose down -v');
    await run('docker', ['compose', 'down', '-v']);
  }

  const state = getBugCollectorState();
  const mustFail = state.cases.filter(
    (c) => c.kind === 'must-pass' && c.status === 'fail',
  );
  const bugs = state.bugs.length;

  console.log('');
  console.log(
    `Summary: vitest exit=${vitestCode}, must-pass failures=${mustFail.length}, bugs=${bugs}`,
  );

  // Exit non-zero only when must-pass cases fail (vitest hard fails) or collector recorded must-pass fails.
  if (vitestCode !== 0 || mustFail.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
