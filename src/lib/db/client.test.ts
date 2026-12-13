import { describe, expect, it } from "vitest";
import { databaseSslConfig } from "./client";

describe("databaseSslConfig", () => {
  it("tidak memakai TLS untuk database lokal", () => {
    expect(databaseSslConfig("postgresql://user:pass@localhost:5432/postgres")).toBe(false);
    expect(databaseSslConfig("postgresql://user:pass@127.0.0.1:5433/postgres")).toBe(false);
  });

  it("memverifikasi sertifikat database remote dengan Supabase Root CA", () => {
    for (const connectionString of [
      "postgresql://postgres.ref:[PASSWORD]@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres",
      "postgresql://postgres:[PASSWORD]@db.ref.supabase.co:5432/postgres",
    ]) {
      const ssl = databaseSslConfig(connectionString) as { rejectUnauthorized: boolean; ca: string };
      expect(ssl.rejectUnauthorized).toBe(true);
      expect(ssl.ca).toContain("-----BEGIN CERTIFICATE-----");
      expect(ssl.ca).toContain("-----END CERTIFICATE-----");
    }
  });
});
