import 'dotenv/config';
import type { Server } from 'node:http';
import { gracefulShutdown } from 'nobugdb-orm/express';
import { createApp } from './app.js';
import { createDataSource } from './db.js';
import { runMigrations } from './migrate.js';

const port = Number(process.env.PORT ?? '3000');

async function main(): Promise<void> {
  const ds = createDataSource();
  await ds.initialize();
  await runMigrations(ds);

  const app = createApp(ds);
  const server: Server = app.listen(port, () => {
    console.log(`API listening on http://127.0.0.1:${port}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    try {
      await gracefulShutdown(ds, server);
    } catch (err) {
      console.error(err);
      process.exitCode = 1;
    }
    process.exit();
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
