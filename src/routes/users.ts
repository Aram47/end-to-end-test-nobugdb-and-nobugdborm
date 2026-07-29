import { Router, type Request, type Response, type NextFunction } from 'express';
import type { User } from '../entities/user.js';
import { PostStore } from '../post-store.js';
import { UserStore } from '../user-store.js';

export const usersRouter = Router();

function userStore(req: Request): UserStore {
  return new UserStore(req.em);
}

function postStore(req: Request): PostStore {
  return new PostStore(req.em);
}

usersRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await userStore(req).findAll());
  } catch (err) {
    next(err);
  }
});

usersRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, name } = req.body as Partial<User>;
    if (typeof email !== 'string' || typeof name !== 'string' || !email || !name) {
      res.status(400).json({ error: 'email and name are required strings' });
      return;
    }

    const user = await userStore(req).create(email, name);
    res.status(201).json(user);
  } catch (err) {
    next(err);
  }
});

usersRouter.get(
  '/:id/posts',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await userStore(req).findById(req.params.id);
      if (!user) {
        res.status(404).json({ error: 'user not found' });
        return;
      }
      res.json(await postStore(req).findByAuthor(req.params.id));
    } catch (err) {
      next(err);
    }
  },
);

usersRouter.post(
  '/:id/posts',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await userStore(req).findById(req.params.id);
      if (!user) {
        res.status(404).json({ error: 'user not found' });
        return;
      }

      const { title } = req.body as { title?: unknown };
      if (typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'title is required non-empty string' });
        return;
      }

      const post = await postStore(req).create(title, req.params.id);
      res.status(201).json(post);
    } catch (err) {
      next(err);
    }
  },
);

usersRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await userStore(req).findById(req.params.id);
    if (!user) {
      res.status(404).json({ error: 'user not found' });
      return;
    }
    res.json(user);
  } catch (err) {
    next(err);
  }
});

usersRouter.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body as Partial<Pick<User, 'email' | 'name'>>;
    const patch: Partial<Pick<User, 'email' | 'name'>> = {};
    if (typeof body.email === 'string') {
      patch.email = body.email;
    }
    if (typeof body.name === 'string') {
      patch.name = body.name;
    }

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'provide email and/or name to update' });
      return;
    }

    const updated = await userStore(req).update(req.params.id, patch);
    if (!updated) {
      res.status(404).json({ error: 'user not found' });
      return;
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

usersRouter.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const deleted = await userStore(req).delete(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'user not found' });
      return;
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
