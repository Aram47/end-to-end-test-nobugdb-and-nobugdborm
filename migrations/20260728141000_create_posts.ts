import type { MigrationContext } from 'nobugdb-orm';

export const id = '20260728141000_create_posts';

export async function up(ctx: MigrationContext): Promise<void> {
  await ctx.schema.createTable('posts', (t) => {
    t.uuid('id').primary();
    t.string('title').notNull();
    t.uuid('authorId').notNull();
  });
}

export async function down(ctx: MigrationContext): Promise<void> {
  await ctx.schema.dropTable('posts');
}
