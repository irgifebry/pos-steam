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

describe("GET /api/orders pagination", () => {
  let db: AppDatabase;
  let outletId: string;
  let adminCookie: string;
  let noOutletCookie: string;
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
      .values({ name: "Outlet Orders Page" })
      .returning({ id: outlets.id });
    outletId = outlet.id;

    const admin = await createTestUser(db, auth, {
      email: "admin-orders-page@contoh.id",
      name: "Admin Orders",
      outletId,
    });
    adminCookie = admin.cookie;

    noOutletCookie = (
      await createTestUser(db, auth, {
        email: "no-outlet-orders@contoh.id",
        name: "No Outlet",
        outletId: null,
      })
    ).cookie;

    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Paket Page",
        vehicleType: "motor",
        price: 20000,
        durationMin: 15,
        active: true,
      })
      .returning({ id: servicePackages.id });

    const actor = {
      id: admin.id,
      name: "Admin Orders",
      email: "admin-orders-page@contoh.id",
      role: "admin" as const,
      outletId,
      phone: "",
      active: true,
    };

    for (let i = 1; i <= 5; i += 1) {
      await createOrder(db, outletId, actor, {
        vehicleType: "motor",
        packageId: pkg.id,
        addons: [],
        customerName: `Pelanggan ${i}`,
        customerPhone: "",
        plate: "",
      });
    }
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("menolak user tanpa outlet dengan 400 OUTLET_REQUIRED", async () => {
    state.headers = new Headers({ cookie: noOutletCookie });
    const response = await GET(new Request(`http://localhost/api/orders?date=${today}`));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("OUTLET_REQUIRED");
  });

  it("menolak tanggal kalender yang tidak ada dengan 400 VALIDATION_ERROR", async () => {
    state.headers = new Headers({ cookie: adminCookie });
    const response = await GET(
      new Request("http://localhost/api/orders?from=2026-02-31&to=2026-02-31"),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
  });

  it("mengembalikan data array dan meta.total dengan limit serta offset", async () => {
    state.headers = new Headers({ cookie: adminCookie });
    const response = await GET(
      new Request(`http://localhost/api/orders?date=${today}&limit=2&offset=1`),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data).toHaveLength(2);
    expect(body.meta).toEqual({ total: 5, limit: 2, offset: 1 });
  });
});
