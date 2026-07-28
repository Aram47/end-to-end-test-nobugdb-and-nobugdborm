import { randomUUID } from 'node:crypto';

/** Unique SQL identifier safe for table names. */
export function uniqueTable(prefix: string): string {
  const suffix = randomUUID().replace(/-/g, '_').slice(0, 12);
  return `${prefix}_${suffix}`;
}
