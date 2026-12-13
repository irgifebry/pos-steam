import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";
import type { AppDatabase } from "./schema";

export function databaseSslConfig(
  connectionString: string,
): PoolConfig["ssl"] {
  const isLocal =
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1");
  return isLocal ? false : { rejectUnauthorized: true };
}

export function createDatabase(connectionString: string): AppDatabase {
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: databaseSslConfig(connectionString),
  });
  return drizzle(pool, { schema });
}
