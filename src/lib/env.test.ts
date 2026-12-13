import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getEnv } from "./env";

const KEYS = [
  "DATABASE_URL",
  "DIRECT_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "WEB_ORIGIN",
  "NODE_ENV",
] as const;

describe("getEnv WEB_ORIGIN", () => {
  const original: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of KEYS) original[key] = process.env[key];
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/postgres";
    process.env.BETTER_AUTH_SECRET = "x".repeat(40);
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
  });

  afterEach(() => {
    const env = process.env as Record<string, string | undefined>;
    for (const key of KEYS) {
      if (original[key] === undefined) delete env[key];
      else env[key] = original[key];
    }
  });

  it("menerima satu URL origin", () => {
    process.env.WEB_ORIGIN = "https://pos-cuci-steam.vercel.app";
    expect(getEnv().WEB_ORIGIN).toBe("https://pos-cuci-steam.vercel.app");
  });

  it("menerima daftar origin comma-separated dengan spasi", () => {
    process.env.WEB_ORIGIN = "https://satu.example.com, https://dua.example.com";
    expect(getEnv().WEB_ORIGIN).toBe("https://satu.example.com, https://dua.example.com");
  });

  it("menolak daftar origin bila salah satu entri bukan URL", () => {
    process.env.WEB_ORIGIN = "https://satu.example.com, bukan-url";
    expect(() => getEnv()).toThrow(/WEB_ORIGIN/);
  });

  it("menolak WEB_ORIGIN kosong", () => {
    process.env.WEB_ORIGIN = "";
    expect(() => getEnv()).toThrow(/WEB_ORIGIN/);
  });
});
