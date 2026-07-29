import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Post } from '../entities/post.js';
import { PostStore } from '../post-store.js';

export const postsRouter = Router();

function store(req: Request): PostStore {
  return new PostStore(req.em);
}

postsRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await store(req).findAll());
  } catch (err) {
    next(err);
  }
});

postsRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { title, authorId } = req.body as Partial<Post>;
    if (typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'title is required non-empty string' });
      return;
    }
    if (typeof authorId !== 'string' || !authorId) {
      res.status(400).json({ error: 'authorId is required string' });
      return;
    }

    const post = await store(req).create(title, authorId);
    res.status(201).json(post);
  } catch (err) {
    next(err);
  }
});

postsRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const post = await store(req).findById(req.params.id);
    if (!post) {
      res.status(404).json({ error: 'post not found' });
      return;
    }
    res.json(post);
  } catch (err) {
    next(err);
  }
});

postsRouter.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body as Partial<Pick<Post, 'title'>>;
    const patch: Partial<Pick<Post, 'title'>> = {};
    if (typeof body.title === 'string') {
      if (!body.title.trim()) {
        res.status(400).json({ error: 'title must be non-empty string' });
        return;
      }
      patch.title = body.title;
    }

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'provide title to update' });
      return;
    }

    const updated = await store(req).update(req.params.id, patch);
    if (!updated) {
      res.status(404).json({ error: 'post not found' });
      return;
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

postsRouter.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const deleted = await store(req).delete(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'post not found' });
      return;
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
