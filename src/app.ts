import express, {
  type Express,
  type Request,
  type Response,
  type NextFunction,
} from 'express';
import type { DataSource } from 'nobugdb-orm';
import { nobugdbMiddleware } from 'nobugdb-orm/express';
import { usersRouter } from './routes/users.js';

export function createApp(ds: DataSource): Express {
  const app = express();
  app.use(express.json());
  app.use(nobugdbMiddleware({ dataSource: ds }));

  app.get('/health', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      // NoBugDB requires FROM on SELECT (bare `SELECT 1` is rejected).
      const result = await ds.pool.query('SELECT id FROM orm_migrations LIMIT 1');
      if (!result.success) {
        res.status(503).json({ ok: false, error: result.message });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.use('/users', usersRouter);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'internal error';
    console.error(err);
    res.status(500).json({ error: message });
  });

  return app;
}
