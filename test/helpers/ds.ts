import {
  Client,
  Connection,
  DataSource,
  Pool,
  type DataSourceOptions,
  type EntityMetadata,
} from 'nobugdb-orm';
import { connectionOptions } from './env.js';

export async function createTestDataSource(
  entities: Array<EntityMetadata<object>> = [],
  overrides: Partial<DataSourceOptions> = {},
): Promise<DataSource> {
  const ds = new DataSource({
    ...connectionOptions(),
    max: 4,
    entities,
    ...overrides,
  });
  await ds.initialize();
  return ds;
}

export async function withDataSource(
  entities: Array<EntityMetadata<object>>,
  fn: (ds: DataSource) => Promise<void>,
): Promise<void> {
  const ds = await createTestDataSource(entities);
  try {
    await fn(ds);
  } finally {
    await ds.destroy().catch(() => undefined);
  }
}

export async function createTestPool(max = 4): Promise<Pool> {
  const pool = new Pool({ ...connectionOptions(), max });
  await pool.connect();
  return pool;
}

export async function createTestClient(): Promise<Client> {
  const client = new Client(connectionOptions());
  await client.connect();
  return client;
}

export async function createTestConnection(): Promise<Connection> {
  return Connection.connect(connectionOptions());
}

export async function dropTable(ds: DataSource, table: string): Promise<void> {
  await ds.manager.query(`DROP TABLE IF EXISTS ${table}`).catch(() => undefined);
}
