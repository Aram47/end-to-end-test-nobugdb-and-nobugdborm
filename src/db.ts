import 'dotenv/config';
import { DataSource } from 'nobugdb-orm';
import { PostEntity } from './entities/post.js';
import { UserEntity } from './entities/user.js';

export function createDataSource(): DataSource {
  return new DataSource({
    host: process.env.NOBUGDB_HOST ?? '127.0.0.1',
    port: Number(process.env.NOBUGDB_PORT ?? '9000'),
    entities: [UserEntity, PostEntity],
    max: 4,
  });
}
