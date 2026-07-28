import type { EntityManager } from 'nobugdb-orm';

declare global {
  namespace Express {
    interface Request {
      em: EntityManager;
    }
  }
}

export {};
