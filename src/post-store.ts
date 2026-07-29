import { randomUUID } from 'node:crypto';
import { QueryBuilder } from 'nobugdb-orm';
import type { QueryResult } from 'nobugdb-orm';
import type { Post } from './entities/post.js';
import { AppError } from './errors.js';
import type { SqlExecutor } from './user-store.js';

/**
 * CRUD via QueryBuilder.toSql() + raw QUERY (same workaround as UserStore).
 */
export class PostStore {
  readonly #executor: SqlExecutor;

  constructor(executor: SqlExecutor) {
    this.#executor = executor;
  }

  #qb(): QueryBuilder {
    return new QueryBuilder(this.#executor);
  }

  async findAll(): Promise<Post[]> {
    const { sql } = this.#qb()
      .select('id', 'title', 'authorId')
      .from('posts')
      .orderBy('title', 'ASC')
      .toSql();
    return this.#mapPosts(await this.#executor.query(sql));
  }

  async findById(id: string): Promise<Post | null> {
    const { sql } = this.#qb()
      .select('id', 'title', 'authorId')
      .from('posts')
      .where({ id })
      .limit(1)
      .toSql();
    const posts = this.#mapPosts(await this.#executor.query(sql));
    return posts[0] ?? null;
  }

  async findByAuthor(authorId: string): Promise<Post[]> {
    const { sql } = this.#qb()
      .select('id', 'title', 'authorId')
      .from('posts')
      .where({ authorId })
      .orderBy('title', 'ASC')
      .toSql();
    return this.#mapPosts(await this.#executor.query(sql));
  }

  async authorExists(authorId: string): Promise<boolean> {
    const { sql } = this.#qb()
      .select('id')
      .from('users')
      .where({ id: authorId })
      .limit(1)
      .toSql();
    const result = await this.#executor.query(sql);
    if (!result.success) {
      throw new Error(result.message || 'author lookup failed');
    }
    return result.rows.length > 0;
  }

  async create(title: string, authorId: string): Promise<Post> {
    if (!(await this.authorExists(authorId))) {
      throw new AppError(404, 'author not found');
    }

    const post: Post = { id: randomUUID(), title, authorId };
    const { sql } = this.#qb().insertInto('posts').values(post).toSql();
    const result = await this.#executor.query(sql);
    if (!result.success) {
      throw new Error(result.message || 'insert failed');
    }
    return post;
  }

  async update(
    id: string,
    patch: Partial<Pick<Post, 'title'>>,
  ): Promise<Post | null> {
    const existing = await this.findById(id);
    if (!existing) {
      return null;
    }

    const next: Post = {
      ...existing,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
    };

    const { sql } = this.#qb()
      .update('posts')
      .set({ title: next.title })
      .where({ id })
      .toSql();
    const result = await this.#executor.query(sql);
    if (!result.success) {
      throw new Error(result.message || 'update failed');
    }
    return next;
  }

  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) {
      return false;
    }

    const { sql } = this.#qb().deleteFrom('posts').where({ id }).toSql();
    const result = await this.#executor.query(sql);
    if (!result.success) {
      throw new Error(result.message || 'delete failed');
    }
    return true;
  }

  #mapPosts(result: QueryResult): Post[] {
    if (!result.success) {
      throw new Error(result.message || 'query failed');
    }

    const idIdx = result.columns.indexOf('id');
    const titleIdx = result.columns.indexOf('title');
    const authorIdx = result.columns.indexOf('authorId');
    if (idIdx < 0 || titleIdx < 0 || authorIdx < 0) {
      return [];
    }

    return result.rows.map((row) => ({
      id: row[idIdx] ?? '',
      title: row[titleIdx] ?? '',
      authorId: row[authorIdx] ?? '',
    }));
  }
}
