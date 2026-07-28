export default {
  host: process.env.NOBUGDB_HOST ?? '127.0.0.1',
  port: Number(process.env.NOBUGDB_PORT ?? '9000'),
  migrationsDir: './migrations',
};
