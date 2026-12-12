import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDatabase } from "@/lib/db/test-db";
import { setDatabase } from "@/lib/db/provider";
import { outlets, servicePackages } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { createAuth } from "@/lib/auth/config";
import { createTestUser } from "@/lib/auth/test-fixtures";
import { setAuth } from "@/lib/auth/provider";
import { createOrder, jakartaDate } from "@/lib/services/orders";
import { GET } from "./route";

const state = vi.hoisted(() => ({ headers: new Headers() }));

vi.mock("next/headers", () => ({
  headers: async () => state.headers,
}));

describe("GET /api/reports/transactions pagination", () => {
  let db: AppDatabase;
  let outletId: string;
  let adminCookie: string;
  const today = jakartaDate();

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
      .values({ name: "Outlet Report Tx" })
      .returning({ id: outlets.id });
    outletId = outlet.id;

    const admin = await createTestUser(db, auth, {
      email: "admin-report-tx@contoh.id",
      name: "Admin Report",
      outletId,
    });
    adminCookie = admin.cookie;

    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Paket Tx",
        vehicleType: "motor",
        price: 25000,
        durationMin: 15,
        active: true,
      })
      .returning({ id: servicePackages.id });

    const actor = {
      id: admin.id,
      name: "Admin Report",
      email: "admin-report-tx@contoh.id",
      role: "admin" as const,
      outletId,
      phone: "",
      active: true,
    };

    for (let i = 1; i <= 4; i += 1) {
      await createOrder(db, outletId, actor, {
        vehicleType: "motor",
        packageId: pkg.id,
        addons: [],
        customerName: `Lunas ${i}`,
        customerPhone: "",
        plate: "",
        payment: { method: "tunai", cashReceived: 25000 },
      });
    }
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("mendukung limit, offset, dan meta.total sambil menjaga data array", async () => {
    state.headers = new Headers({ cookie: adminCookie });
    const response = await GET(
      new Request(`http://localhost/api/reports/transactions?from=${today}&to=${today}&limit=2&offset=1`),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data).toHaveLength(2);
    expect(body.meta).toEqual({ total: 4, limit: 2, offset: 1 });
  });
});
