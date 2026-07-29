import express, {
  type Express,
  type Request,
  type Response,
  type NextFunction,
} from 'express';
import type { DataSource } from 'nobugdb-orm';
import { nobugdbMiddleware } from 'nobugdb-orm/express';
import { AppError } from './errors.js';
import { postsRouter } from './routes/posts.js';
import { createTxRouter } from './routes/tx.js';
import { usersRouter } from './routes/users.js';

export function createApp(ds: DataSource): Express {
  const app = express();
  app.use(
    express.json({
      limit: '1mb',
      verify: (_req, _res, buf) => {
        // allow empty body; express.json will still fail on truly malformed JSON
        void buf;
      },
    }),
  );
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
  app.use('/posts', postsRouter);
  app.use('/tx', createTxRouter(ds));

  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      _next: NextFunction,
    ) => {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }

      if (
        err instanceof SyntaxError &&
        'status' in err &&
        (err as { status?: number }).status === 400
      ) {
        res.status(400).json({ error: 'malformed JSON' });
        return;
      }

      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.too.large'
      ) {
        res.status(413).json({ error: 'payload too large' });
        return;
      }

      const message = err instanceof Error ? err.message : 'internal error';
      console.error(err);
      res.status(500).json({ error: message });
    },
  );

  return app;
}
