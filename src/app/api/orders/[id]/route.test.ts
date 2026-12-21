import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase } from "@/lib/db/test-db";
import { setDatabase } from "@/lib/db/provider";
import { banks, outlets, payments, servicePackages } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { createAuth } from "@/lib/auth/config";
import { createTestUser } from "@/lib/auth/test-fixtures";
import { setAuth } from "@/lib/auth/provider";
import { createOrder } from "@/lib/services/orders";
import { GET, PATCH } from "./route";
import { POST as payOrder } from "./payments/route";
import { POST as cancelOrder } from "./cancel/route";

const state = vi.hoisted(() => ({ headers: new Headers() }));

vi.mock("next/headers", () => ({
  headers: async () => state.headers,
}));

describe("/api/orders/[id]", () => {
  let db: AppDatabase;
  let outletId: string;
  let pkgId: string;
  let adminId: string;
  let adminCookie: string;
  let orderId: string;
  let bankId: string;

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
      .values({ name: "Outlet Uji Order" })
      .returning({ id: outlets.id });
    outletId = outlet.id;

    const admin = await createTestUser(db, auth, {
      email: "admin-order@contoh.id",
      name: "Admin Order",
      outletId,
    });
    adminCookie = admin.cookie;
    adminId = admin.id;

    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Paket Motor Basic",
        vehicleType: "motor",
        price: 20000,
        durationMin: 15,
        active: true,
      })
      .returning();
    pkgId = pkg.id;

    const [bank] = await db
      .insert(banks)
      .values({
        outletId,
        name: "Bank Uji",
        accountNumber: "1234567890",
        accountName: "Outlet Uji",
        active: true,
      })
      .returning({ id: banks.id });
    bankId = bank.id;

    const created = await createOrder(
      db,
      outletId,
      {
        id: adminId,
        name: "Admin Order",
        email: "admin-order@contoh.id",
        role: "admin",
        outletId,
        phone: "",
        active: true,
      },
      {
        vehicleType: "motor",
        packageId: pkg.id,
        customerName: "Budi",
        addons: [],
        customerPhone: "",
        plate: "",
      },
    );
    orderId = created.id;
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("GET mengembalikan detail order", async () => {
    state.headers = new Headers({ cookie: adminCookie });
    const response = await GET(new Request(`http://localhost/api/orders/${orderId}`), {
      params: Promise.resolve({ id: orderId }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.id).toBe(orderId);
    expect(body.data.customerName).toBe("Budi");
  });

  it("PATCH memperbarui data order", async () => {
    state.headers = new Headers({ cookie: adminCookie });
    const request = new Request(`http://localhost/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ customerName: "Budi Santoso" }),
    });
    const response = await PATCH(request, {
      params: Promise.resolve({ id: orderId }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.customerName).toBe("Budi Santoso");
  });

  it("menerima pembayaran transfer tanpa referenceNo jika bank dan bukti tersedia", async () => {
    state.headers = new Headers({ cookie: adminCookie });
    const transferOrder = await createOrder(
      db,
      outletId,
      {
        id: adminId,
        name: "Admin Order",
        email: "admin-order@contoh.id",
        role: "admin",
        outletId,
        phone: "",
        active: true,
      },
      {
        vehicleType: "motor",
        packageId: pkgId,
        addons: [],
        customerName: "Uji Transfer Tanpa Referensi",
        customerPhone: "",
        plate: "",
      },
    );
    const proofUrl = "data:image/png;base64,dGVzdA==";

    const response = await payOrder(
      new Request(`http://localhost/api/orders/${transferOrder.id}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "transfer", bankId, proofUrl }),
      }),
      { params: Promise.resolve({ id: transferOrder.id }) },
    );

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.payment).toMatchObject({
      method: "transfer",
      bank: "Bank Uji - 1234567890",
      referenceNo: null,
      proofUrl,
    });
    expect(body.data.status).toBe("menunggu");

    const [savedPayment] = await db
      .select({ referenceNo: payments.referenceNo, proofUrl: payments.proofUrl })
      .from(payments)
      .where(eq(payments.orderId, transferOrder.id));
    expect(savedPayment).toEqual({ referenceNo: null, proofUrl });
  });

  it("menolak PATCH dan cancel dengan 409 ALREADY_PAID setelah dibayar serta mendukung startProcess", async () => {
    state.headers = new Headers({ cookie: adminCookie });

    const payResponse = await payOrder(
      new Request(`http://localhost/api/orders/${orderId}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "tunai", cashReceived: 20000 }),
      }),
      { params: Promise.resolve({ id: orderId }) },
    );
    expect(payResponse.status).toBe(201);
    const payBody = await payResponse.json();
    expect(payBody.data.status).toBe("menunggu");
    expect(payBody.data.paid).toBe(true);
    expect(payBody.data.paidAt).toBeTruthy();

    const patchResponse = await PATCH(
      new Request(`http://localhost/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ customerName: "Ubah Setelah Bayar" }),
      }),
      { params: Promise.resolve({ id: orderId }) },
    );
    expect(patchResponse.status).toBe(409);
    expect((await patchResponse.json()).error.code).toBe("ALREADY_PAID");

    const cancelResponse = await cancelOrder(
      new Request(`http://localhost/api/orders/${orderId}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: "Batal setelah bayar" }),
      }),
      { params: Promise.resolve({ id: orderId }) },
    );
    expect(cancelResponse.status).toBe(409);
    expect((await cancelResponse.json()).error.code).toBe("ALREADY_PAID");

    const second = await createOrder(
      db,
      outletId,
      {
        id: adminId,
        name: "Admin Order",
        email: "admin-order@contoh.id",
        role: "admin",
        outletId,
        phone: "",
        active: true,
      },
      {
        vehicleType: "motor",
        packageId: pkgId,
        customerName: "Cici",
        addons: [],
        customerPhone: "",
        plate: "",
      },
    );

    const startPayResponse = await payOrder(
      new Request(`http://localhost/api/orders/${second.id}/payments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "tunai", cashReceived: 20000, startProcess: true }),
      }),
      { params: Promise.resolve({ id: second.id }) },
    );
    expect(startPayResponse.status).toBe(201);
    const startPayBody = await startPayResponse.json();
    expect(startPayBody.data.status).toBe("proses");
    expect(startPayBody.data.paid).toBe(true);
    expect(startPayBody.data.startedAt).toBeTruthy();
    expect(startPayBody.data.paidAt).toBeTruthy();

    const cancelStartedResponse = await cancelOrder(
      new Request(`http://localhost/api/orders/${second.id}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: "Batal setelah mulai" }),
      }),
      { params: Promise.resolve({ id: second.id }) },
    );
    expect(cancelStartedResponse.status).toBe(409);
    expect((await cancelStartedResponse.json()).error.code).toBe("ALREADY_PAID");
  });
});
