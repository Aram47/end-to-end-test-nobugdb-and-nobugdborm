import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { QueryBuilder, type DataSource } from 'nobugdb-orm';

export function createTxRouter(ds: DataSource): Router {
  const router = Router();

  router.post(
    '/create-user-with-post',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { email, name, title } = req.body as {
          email?: unknown;
          name?: unknown;
          title?: unknown;
        };
        if (typeof email !== 'string' || !email) {
          res.status(400).json({ error: 'email is required string' });
          return;
        }
        if (typeof name !== 'string' || !name) {
          res.status(400).json({ error: 'name is required string' });
          return;
        }
        if (typeof title !== 'string' || !title.trim()) {
          res.status(400).json({ error: 'title is required non-empty string' });
          return;
        }

        const userId = randomUUID();
        const postId = randomUUID();

        await ds.transaction(async (em) => {
          const qb = new QueryBuilder(em);
          const userSql = qb
            .insertInto('users')
            .values({ id: userId, email, name })
            .toSql();
          const userResult = await em.query(userSql.sql);
          if (!userResult.success) {
            throw new Error(userResult.message || 'user insert failed');
          }

          const postSql = new QueryBuilder(em)
            .insertInto('posts')
            .values({ id: postId, title, authorId: userId })
            .toSql();
          const postResult = await em.query(postSql.sql);
          if (!postResult.success) {
            throw new Error(postResult.message || 'post insert failed');
          }
        });

        res.status(201).json({
          user: { id: userId, email, name },
          post: { id: postId, title, authorId: userId },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/fail-midway',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { email, name } = req.body as {
          email?: unknown;
          name?: unknown;
        };
        if (typeof email !== 'string' || !email) {
          res.status(400).json({ error: 'email is required string' });
          return;
        }
        if (typeof name !== 'string' || !name) {
          res.status(400).json({ error: 'name is required string' });
          return;
        }

        const userId = randomUUID();

        try {
          await ds.transaction(async (em) => {
            const { sql } = new QueryBuilder(em)
              .insertInto('users')
              .values({ id: userId, email, name })
              .toSql();
            const userResult = await em.query(sql);
            if (!userResult.success) {
              throw new Error(userResult.message || 'user insert failed');
            }
            throw new Error('intentional midway failure');
          });
          res.status(500).json({ error: 'expected transaction to fail' });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (!message.includes('intentional midway failure')) {
            next(err);
            return;
          }
          res.status(200).json({
            rolledBack: true,
            userId,
            message: 'transaction rolled back after midway failure',
          });
        }
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
