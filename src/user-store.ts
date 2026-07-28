import { randomUUID } from 'node:crypto';
import { QueryBuilder } from 'nobugdb-orm';
import type { QueryResult } from 'nobugdb-orm';
import type { User } from './entities/user.js';

export interface SqlExecutor {
  query(sql: string): Promise<QueryResult>;
}

/**
 * CRUD via QueryBuilder.toSql() + raw QUERY.
 * The published Docker NoBugDB image rejects PREPARE/$n placeholders used by Repository.execute*.
 */
export class UserStore {
  readonly #executor: SqlExecutor;

  constructor(executor: SqlExecutor) {
    this.#executor = executor;
  }

  #qb(): QueryBuilder {
    return new QueryBuilder(this.#executor);
  }

  async findAll(): Promise<User[]> {
    const { sql } = this.#qb()
      .select('id', 'email', 'name')
      .from('users')
      .orderBy('email', 'ASC')
      .toSql();
    return this.#mapUsers(await this.#executor.query(sql));
  }

  async findById(id: string): Promise<User | null> {
    const { sql } = this.#qb()
      .select('id', 'email', 'name')
      .from('users')
      .where({ id })
      .limit(1)
      .toSql();
    const users = this.#mapUsers(await this.#executor.query(sql));
    return users[0] ?? null;
  }

  async create(email: string, name: string): Promise<User> {
    const user: User = { id: randomUUID(), email, name };
    const { sql } = this.#qb().insertInto('users').values(user).toSql();
    const result = await this.#executor.query(sql);
    if (!result.success) {
      throw new Error(result.message || 'insert failed');
    }
    return user;
  }

  async update(
    id: string,
    patch: Partial<Pick<User, 'email' | 'name'>>,
  ): Promise<User | null> {
    const existing = await this.findById(id);
    if (!existing) {
      return null;
    }

    const next: User = {
      ...existing,
      ...(patch.email !== undefined ? { email: patch.email } : {}),
      ...(patch.name !== undefined ? { name: patch.name } : {}),
    };

    const { sql } = this.#qb()
      .update('users')
      .set({ email: next.email, name: next.name })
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

    const { sql } = this.#qb().deleteFrom('users').where({ id }).toSql();
    const result = await this.#executor.query(sql);
    if (!result.success) {
      throw new Error(result.message || 'delete failed');
    }
    return true;
  }

  #mapUsers(result: QueryResult): User[] {
    if (!result.success) {
      throw new Error(result.message || 'query failed');
    }

    const idIdx = result.columns.indexOf('id');
    const emailIdx = result.columns.indexOf('email');
    const nameIdx = result.columns.indexOf('name');
    if (idIdx < 0 || emailIdx < 0 || nameIdx < 0) {
      return [];
    }

    return result.rows.map((row) => ({
      id: row[idIdx] ?? '',
      email: row[emailIdx] ?? '',
      name: row[nameIdx] ?? '',
    }));
  }
}
