import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDatabase } from "@/lib/db/test-db";
import { setDatabase } from "@/lib/db/provider";
import { outlets } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { createAuth } from "@/lib/auth/config";
import { createTestUser } from "@/lib/auth/test-fixtures";
import { setAuth } from "@/lib/auth/provider";
import { GET } from "./route";

const state = vi.hoisted(() => ({ headers: new Headers() }));

vi.mock("next/headers", () => ({
  headers: async () => state.headers,
}));

describe("GET /api/dashboard/today", () => {
  let db: AppDatabase;
  let outletId: string;
  let adminCookie: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/postgres";
    process.env.BETTER_AUTH_SECRET = "x".repeat(40);
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    process.env.WEB_ORIGIN = "http://localhost:3000";

    db = await createTestDatabase();
    const auth = createAuth(db, { nextCookies: false });
    setDatabase(db);
    setAuth(auth);

    const [outlet] = await db
      .insert(outlets)
      .values({ name: "Outlet Uji Dashboard" })
      .returning({ id: outlets.id });
    outletId = outlet.id;

    adminCookie = (
      await createTestUser(db, auth, {
        email: "admin-dash@contoh.id",
        name: "Admin Dash",
        outletId,
      })
    ).cookie;
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("mengembalikan 401 tanpa sesi", async () => {
    state.headers = new Headers();
    const response = await GET();
    expect(response.status).toBe(401);
  });

  it("mengembalikan data dashboard hari ini", async () => {
    state.headers = new Headers({ cookie: adminCookie });
    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toBeDefined();
    expect(body.data.totalTransactions).toBe(0);
    expect(body.data.totalRevenue).toBe(0);
    expect(body.data.averageTicket).toBe(0);
  });
});
