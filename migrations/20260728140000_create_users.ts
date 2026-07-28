import type { MigrationContext } from 'nobugdb-orm';

export const id = '20260728140000_create_users';

export async function up(ctx: MigrationContext): Promise<void> {
  await ctx.schema.createTable('users', (t) => {
    t.uuid('id').primary();
    t.string('email').unique().notNull();
    t.string('name').notNull();
  });
}

export async function down(ctx: MigrationContext): Promise<void> {
  await ctx.schema.dropTable('users');
}
