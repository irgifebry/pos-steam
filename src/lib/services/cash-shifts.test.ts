import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "@/lib/db/test-db";
import type { AppDatabase } from "@/lib/db/schema";
import {
  outlets,
  servicePackages,
  addons,
  user as userTable,
  banks,
  cashShifts,
  payments,
} from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import {
  getCashShiftState,
  getCurrentShiftCash,
  listCashShiftsInRange,
  openCashShift,
  closeCashShift,
} from "./cash-shifts";
import { createOrder } from "./orders";
import type { SessionUser } from "@/lib/auth/session";

const actorId = "actor-kasir";
const outletId = "outlet-kas";
const actor: SessionUser = {
  id: actorId,
  name: "Kasir Uji",
  email: "kasir-kas@contoh.id",
  role: "admin",
  outletId,
  phone: "",
  active: true,
};

let pkgId: string;
let addonId: string;
let bankId: string;

function cashInput(overrides: { openingCash: number; note?: string }) {
  return { openingCash: overrides.openingCash, note: overrides.note ?? "" };
}

describe("cash shift service", () => {
  let db: AppDatabase;

  beforeAll(async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/postgres";
    db = await createTestDatabase();

    await db.insert(outlets).values({ id: outletId, name: "Outlet Kas" });
    await db.insert(userTable).values({
      id: actorId,
      name: "Kasir Uji",
      email: "kasir-kas@contoh.id",
      role: "admin",
      outletId,
      active: true,
    });

    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Paket Uji",
        vehicleType: "motor",
        price: 20000,
        durationMin: 20,
        active: true,
      })
      .returning({ id: servicePackages.id });
    pkgId = pkg.id;

    const [addon] = await db
      .insert(addons)
      .values({
        outletId,
        name: "Addon Uji",
        price: 5000,
        unitLabel: "pcs",
        vehicleTypes: ["motor", "mobil"],
        active: true,
      })
      .returning({ id: addons.id });
    addonId = addon.id;

    const [bank] = await db
      .insert(banks)
      .values({
        outletId,
        name: "Bank Uji",
        accountNumber: "123",
        accountName: "Toko",
        active: true,
      })
      .returning({ id: banks.id });
    bankId = bank.id;
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("membuka shift kas dan menolak pembukaan ganda", async () => {
    const state = await openCashShift(db, outletId, actorId, cashInput({ openingCash: 100000, note: "Awal hari" }));
    expect(state.open).not.toBeNull();
    expect(state.open!.openingCash).toBe(100000);
    expect(state.open!.closedBy).toBeNull();

    await expect(
      openCashShift(db, outletId, actorId, cashInput({ openingCash: 50000 })),
    ).rejects.toMatchObject({ status: 409, code: "SHIFT_OPEN" });
  });

  it("menghitung kas seharusnya saat ditutup dari pembayaran tunai sejak shift dibuka", async () => {
    const order1 = await createOrder(db, outletId, actor, {
      addons: [{ addonId, qty: 1 }],
      customerName: "Tunai 1",
      customerPhone: "",
      plate: "",
      vehicleType: "motor",
      packageId: pkgId,
      payment: { method: "tunai", cashReceived: 30000 },
    });
    const order2 = await createOrder(db, outletId, actor, {
      addons: [],
      customerName: "Tunai 2",
      customerPhone: "",
      plate: "",
      vehicleType: "motor",
      packageId: pkgId,
      payment: { method: "tunai", cashReceived: 25000 },
    });

    const stateBefore = await getCashShiftState(db, outletId);
    const shift = stateBefore.open;
    expect(shift).not.toBeNull();

    const closed = await closeCashShift(db, outletId, shift!.id, actorId, { closingCash: 200000 });

    const expected = 100000 + order1.grandTotal + order2.grandTotal;
    expect(closed.open).toBeNull();
    const history = closed.history[0];
    expect(history.closingCash).toBe(200000);
    expect(history.expectedCash).toBe(expected);
    expect(history.difference).toBe(200000 - expected);

    const row = await db
      .select()
      .from(cashShifts)
      .where(eq(cashShifts.id, shift!.id))
      .limit(1);
    expect(row[0].closedBy).toBe(actorId);
    expect(row[0].difference).toBe(200000 - expected);
  });

  it("menolak penutupan shift yang sudah ditutup", async () => {
    const state = await getCashShiftState(db, outletId);
    const closed = state.history.find((item) => item.closedBy);
    expect(closed).toBeDefined();

    await expect(
      closeCashShift(db, outletId, closed!.id, actorId, { closingCash: 1000 }),
    ).rejects.toMatchObject({ status: 409, code: "SHIFT_CLOSED" });
  });

  it("tidak menghitung pembayaran transfer dalam kas seharusnya", async () => {
    await openCashShift(db, outletId, actorId, cashInput({ openingCash: 50000 }));
    const state = await getCashShiftState(db, outletId);
    const shift = state.open!;

    await createOrder(db, outletId, actor, {
      addons: [],
      customerName: "Transfer",
      customerPhone: "",
      plate: "",
      vehicleType: "motor",
      packageId: pkgId,
      payment: { method: "transfer", bankId, proofUrl: "data:image/jpeg;base64,dGVzdA==" },
    });

    const closed = await closeCashShift(db, outletId, shift.id, actorId, { closingCash: 50000 });
    expect(closed.history[0].expectedCash).toBe(50000);
    expect(closed.history[0].difference).toBe(0);
  });

  it("dua request openCashShift paralel menghasilkan satu sukses dan satu 409 SHIFT_OPEN", async () => {
    const raceOutletId = "outlet-kas-race";
    await db.insert(outlets).values({ id: raceOutletId, name: "Outlet Race" });

    const results = await Promise.allSettled([
      openCashShift(db, raceOutletId, actorId, cashInput({ openingCash: 10000 })),
      openCashShift(db, raceOutletId, actorId, cashInput({ openingCash: 20000 })),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ status: 409, code: "SHIFT_OPEN" });
  });

  it("menghubungkan payment ke shift_id dan menghitung kas per shift bukan jendela waktu", async () => {
    const linkOutletId = "outlet-kas-link";
    await db.insert(outlets).values({ id: linkOutletId, name: "Outlet Shift Link" });
    const [linkPkg] = await db
      .insert(servicePackages)
      .values({
        outletId: linkOutletId,
        name: "Paket Link",
        vehicleType: "motor",
        price: 15000,
        durationMin: 15,
        active: true,
      })
      .returning({ id: servicePackages.id });

    const beforeShiftOrder = await createOrder(db, linkOutletId, actor, {
      addons: [],
      customerName: "Sebelum Shift",
      customerPhone: "",
      plate: "",
      vehicleType: "motor",
      packageId: linkPkg.id,
      payment: { method: "tunai", cashReceived: 15000 },
    });

    const [beforePayment] = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, beforeShiftOrder.id))
      .limit(1);
    expect(beforePayment.shiftId).toBeNull();

    const opened = await openCashShift(db, linkOutletId, actorId, cashInput({ openingCash: 50000 }));
    const shiftId = opened.open!.id;

    const inShiftOrder = await createOrder(db, linkOutletId, actor, {
      addons: [],
      customerName: "Dalam Shift",
      customerPhone: "",
      plate: "",
      vehicleType: "motor",
      packageId: linkPkg.id,
      payment: { method: "tunai", cashReceived: 20000 },
    });

    const [inShiftPayment] = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, inShiftOrder.id))
      .limit(1);
    expect(inShiftPayment.shiftId).toBe(shiftId);

    const currentCash = await getCurrentShiftCash(db, linkOutletId, shiftId);
    expect(currentCash).toBe(15000);

    const closed = await closeCashShift(db, linkOutletId, shiftId, actorId, { closingCash: 65000 });
    expect(closed.history[0].expectedCash).toBe(65000);
    expect(closed.history[0].difference).toBe(0);
  });

  it("listCashShiftsInRange mengembalikan semua shift dalam rentang tanpa batas 30", async () => {
    const rangeOutletId = "outlet-kas-rentang";
    await db.insert(outlets).values({ id: rangeOutletId, name: "Outlet Rentang" });

    const rows = Array.from({ length: 35 }, (_, index) => ({
      id: `shift-lama-${index + 1}`,
      outletId: rangeOutletId,
      date: `2026-01-${String((index % 28) + 1).padStart(2, "0")}`,
      openedBy: actorId,
      openingCash: 10000,
      closedBy: actorId,
      closingCash: 10000,
      expectedCash: 10000,
      difference: 0,
    }));
    await db.insert(cashShifts).values(rows);

    const inRange = await listCashShiftsInRange(db, rangeOutletId, "2026-01-01", "2026-01-31");
    expect(inRange).toHaveLength(35);
    expect(inRange.every((shift) => shift.date >= "2026-01-01" && shift.date <= "2026-01-31")).toBe(true);

    const outside = await listCashShiftsInRange(db, rangeOutletId, "2026-02-01", "2026-02-28");
    expect(outside).toHaveLength(0);
  });

  // keep value imports referenced
  it("referensi tabel tersedia", () => {
    expect(typeof cashShifts).toBe("object");
    expect(typeof payments).toBe("object");
  });
});
