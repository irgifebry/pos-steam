import { afterEach, describe, expect, it } from "vitest";
import { isAllowedOrigin } from "./proxy";

const env = process.env as Record<string, string | undefined>;

describe("proxy CORS", () => {
  const originalWebOrigin = process.env.WEB_ORIGIN;
  const originalAuthUrl = process.env.BETTER_AUTH_URL;
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (originalWebOrigin === undefined) delete env.WEB_ORIGIN;
    else env.WEB_ORIGIN = originalWebOrigin;
    if (originalAuthUrl === undefined) delete env.BETTER_AUTH_URL;
    else env.BETTER_AUTH_URL = originalAuthUrl;
    if (originalNodeEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = originalNodeEnv;
  });

  it("mengizinkan origin development saat NODE_ENV=development", () => {
    env.NODE_ENV = "development";
    expect(isAllowedOrigin("http://localhost:8081")).toBe(true);
    expect(isAllowedOrigin("http://192.168.101.4:8081")).toBe(true);
  });

  it("menolak origin development di production", () => {
    env.NODE_ENV = "production";
    env.WEB_ORIGIN = "https://pos-api.example.com";
    expect(isAllowedOrigin("http://localhost:8081")).toBe(false);
    expect(isAllowedOrigin("http://192.168.101.4:8081")).toBe(false);
    expect(isAllowedOrigin("https://pos-api.example.com")).toBe(true);
  });

  it("menolak origin development saat NODE_ENV tidak diset", () => {
    delete env.NODE_ENV;
    expect(isAllowedOrigin("http://localhost:8081")).toBe(false);
  });

  it("mengizinkan origin produksi dari WEB_ORIGIN", () => {
    env.NODE_ENV = "production";
    env.WEB_ORIGIN = "https://pos-api.example.com";
    expect(isAllowedOrigin("https://pos-api.example.com")).toBe(true);
    expect(isAllowedOrigin("https://tidak-dikenal.example.com")).toBe(false);
  });

  it("mendukung beberapa origin yang dipisah koma", () => {
    env.NODE_ENV = "production";
    env.WEB_ORIGIN = "https://satu.example.com, https://dua.example.com";
    expect(isAllowedOrigin("https://dua.example.com")).toBe(true);
  });

  it("menolak origin tanpa konfigurasi", () => {
    env.NODE_ENV = "production";
    delete env.WEB_ORIGIN;
    delete env.BETTER_AUTH_URL;
    expect(isAllowedOrigin("https://tidak-dikenal.example.com")).toBe(false);
  });
});
