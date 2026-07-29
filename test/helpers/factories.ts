import { randomUUID } from 'node:crypto';

export function uniqueEmail(prefix = 'user'): string {
  return `${prefix}-${randomUUID().slice(0, 8)}@example.com`;
}

export function makeUserInput(overrides: { email?: string; name?: string } = {}): {
  email: string;
  name: string;
} {
  return {
    email: overrides.email ?? uniqueEmail(),
    name: overrides.name ?? `User ${randomUUID().slice(0, 4)}`,
  };
}

export function makePostInput(
  authorId: string,
  overrides: { title?: string } = {},
): { title: string; authorId: string } {
  return {
    title: overrides.title ?? `Post ${randomUUID().slice(0, 6)}`,
    authorId,
  };
}
