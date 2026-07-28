export function dbHost(): string {
  return process.env.NOBUGDB_HOST ?? '127.0.0.1';
}

export function dbPort(): number {
  return Number(process.env.NOBUGDB_PORT ?? '9000');
}

export function connectionOptions(): {
  host: string;
  port: number;
  user?: string;
  password?: string;
} {
  const options: {
    host: string;
    port: number;
    user?: string;
    password?: string;
  } = {
    host: dbHost(),
    port: dbPort(),
  };

  if (process.env.NOBUGDB_USER !== undefined) {
    options.user = process.env.NOBUGDB_USER;
    options.password = process.env.NOBUGDB_PASSWORD ?? '';
  }

  return options;
}
