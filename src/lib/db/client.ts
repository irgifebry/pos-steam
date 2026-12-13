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
  // Pooler Supabase memakai rantai sertifikat self-signed khusus project,
  // jadi verifikasi CA publik (rejectUnauthorized: true) gagal dengan
  // SELF_SIGNED_CERT_IN_CHAIN di production. Perbaikan yang benar butuh
  // CA certificate project (lihat B11 di tugas Desember 2026).
  return isLocal ? false : { rejectUnauthorized: false };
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
