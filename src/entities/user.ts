import { defineEntity } from 'nobugdb-orm';

export interface User {
  id: string;
  email: string;
  name: string;
}

export const UserEntity = defineEntity<User>({
  name: 'User',
  tableName: 'users',
  columns: {
    id: { type: 'UUID', primary: true },
    email: { type: 'STRING', unique: true },
    name: { type: 'STRING' },
  },
  relations: {
    posts: {
      type: 'one-to-many',
      target: 'Post',
      inverseSide: 'author',
    },
  },
});
