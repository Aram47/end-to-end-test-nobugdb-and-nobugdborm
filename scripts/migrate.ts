import 'dotenv/config';
import { createDataSource } from '../src/db.js';
import { runMigrations } from '../src/migrate.js';

async function main(): Promise<void> {
  const ds = createDataSource();
  await ds.initialize();
  try {
    const applied = await runMigrations(ds);
    if (applied.length === 0) {
      console.log('No pending migrations.');
    } else {
      for (const id of applied) {
        console.log(`Applied ${id}`);
      }
    }
  } finally {
    await ds.destroy();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
