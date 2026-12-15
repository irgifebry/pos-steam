import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "@/lib/db/test-db";
import type { AppDatabase } from "@/lib/db/schema";
import {
  outlets,
  servicePackages,
  addons,
  user as userTable,
  orders,
  orderItems,
  payments,
  vehicles,
} from "@/lib/db/schema";
import {
  countReportTransactions,
  getAddonReport,
  getCashReportTotal,
  getOmzetReport,
  getPackageReport,
  getPaymentMethodReport,
  getTodayDashboard,
  listReportTransactions,
} from "./reports";
import { createOrder, updateOrderStatus, addOrderPayment, jakartaDate } from "./orders";
import type { SessionUser } from "@/lib/auth/session";

const actorId = "actor-laporan";
const outletId = "outlet-laporan";
const actor: SessionUser = {
  id: actorId,
  name: "Kasir Laporan",
  email: "kasir-laporan@contoh.id",
  role: "admin",
  outletId,
  phone: "",
  active: true,
};

let pkgId: string;
let addonId: string;
const today = jakartaDate();

describe("reports service", () => {
  let db: AppDatabase;

  async function selesakan(orderId: string) {
    await updateOrderStatus(db, orderId, outletId, actor, { status: "proses" });
    await updateOrderStatus(db, orderId, outletId, actor, { status: "selesai" });
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/postgres";
    db = await createTestDatabase();

    await db.insert(outlets).values({ id: outletId, name: "Outlet Laporan" });
    await db.insert(userTable).values({
      id: actorId,
      name: "Kasir Laporan",
      email: "kasir-laporan@contoh.id",
      role: "admin",
      outletId,
      active: true,
    });

    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Paket Laporan",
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
        name: "Addon Laporan",
        price: 5000,
        unitLabel: "pcs",
        vehicleTypes: ["motor", "mobil"],
        active: true,
      })
      .returning({ id: addons.id });
    addonId = addon.id;
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("hanya mengambil transaksi yang sudah dibayar dengan detail add-on", async () => {
    const paid = await createOrder(db, outletId, actor, {
      vehicleType: "motor",
      packageId: pkgId,
      addons: [{ addonId, qty: 2 }],
      customerName: "Lunas",
      customerPhone: "",
      plate: "B 1111 AAA",
      payment: { method: "tunai", cashReceived: 60000 },
    });
    await selesakan(paid.id);

    const belumBayar = await createOrder(db, outletId, actor, {
      vehicleType: "motor",
      packageId: pkgId,
      addons: [],
      customerName: "Belum Bayar",
      customerPhone: "",
      plate: "B 2222 BBB",
    });
    await selesakan(belumBayar.id);

    const dibayarNanti = await createOrder(db, outletId, actor, {
      vehicleType: "motor",
      packageId: pkgId,
      addons: [],
      customerName: "Bayar Nanti",
      customerPhone: "",
      plate: "B 3333 CCC",
    });
    await selesakan(dibayarNanti.id);
    await addOrderPayment(db, dibayarNanti.id, outletId, actor, {
      method: "tunai",
      cashReceived: 20000,
    });

    const rows = await listReportTransactions(db, outletId, today, today);

    const ids = rows.map((row) => row.id);
    expect(ids).toContain(paid.id);
    expect(ids).toContain(dibayarNanti.id);
    expect(ids).not.toContain(belumBayar.id);

    const paidRow = rows.find((row) => row.id === paid.id)!;
    expect(paidRow.paymentMethod).toBe("Tunai");
    expect(paidRow.packageName).toBe("Paket Laporan");
    expect(paidRow.addons).toHaveLength(1);
    expect(paidRow.addons[0].name).toBe("Addon Laporan");
    expect(paidRow.addons[0].qty).toBe(2);
    expect(paidRow.addons[0].subtotal).toBe(10000);
    expect(paidRow.total).toBe(paid.grandTotal);
    expect(paidRow.packageSubtotal).toBe(20000);
    expect(paidRow.admin).toBe("Kasir Laporan");
    expect(paidRow.plate).toBe("B 1111 AAA");
  });

  it("filter rentang tanggal", async () => {
    const rows = await listReportTransactions(db, outletId, today, today);
    expect(rows.length).toBeGreaterThanOrEqual(2);

    const kosong = await listReportTransactions(db, outletId, "2020-01-01", "2020-01-31");
    expect(kosong).toHaveLength(0);
  });

  it("menghitung metrik ringkasan dashboard hari ini secara akurat", async () => {
    const summary = await getTodayDashboard(db, outletId);
    expect(summary.date).toBe(today);
    expect(summary.totalTransactions).toBeGreaterThanOrEqual(2);
    expect(summary.totalRevenue).toBeGreaterThan(0);
    expect(summary.cashRevenue).toBe(summary.totalRevenue); // semua bayar tunai di test ini
    expect(summary.transferRevenue).toBe(0);
    expect(summary.motorCount).toBe(summary.totalTransactions);
    expect(summary.mobilCount).toBe(0);
    expect(summary.averageTicket).toBe(Math.round(summary.totalRevenue / summary.totalTransactions));
  });

  it("mengelompokkan omzet berdasarkan hari atau bulan", async () => {
    const daily = await getOmzetReport(db, outletId, today, today, "day");
    expect(daily.items.length).toBe(1);
    expect(daily.items[0].period).toBe(today);
    expect(daily.totalRevenue).toBeGreaterThan(0);

    const monthly = await getOmzetReport(db, outletId, today, today, "month");
    expect(monthly.items.length).toBe(1);
    expect(monthly.items[0].period).toBe(today.slice(0, 7));
  });

  it("menghitung agregasi SQL akurat di atas 1.000 transaksi tanpa terpotong", async () => {
    const bulkOutletId = "outlet-laporan-bulk";
    await db.insert(outlets).values({ id: bulkOutletId, name: "Outlet Bulk" });

    const totalCount = 1050;
    const dateStamp = today.replaceAll("-", "");
    const orderRows: Array<typeof orders.$inferInsert> = [];
    const itemRows: Array<typeof orderItems.$inferInsert> = [];
    const paymentRows: Array<typeof payments.$inferInsert> = [];

    let expectedTotal = 0;
    let expectedCash = 0;
    let expectedTransfer = 0;
    let expectedMotor = 0;
    let expectedMobil = 0;
    let expectedAddonQty = 0;
    let expectedAddonTotal = 0;

    for (let i = 1; i <= totalCount; i += 1) {
      const id = `bulk-order-${i}`;
      const isMobil = i % 3 === 0;
      const isTransfer = i % 2 === 0;
      const addonQty = i % 5 === 0 ? 2 : 0;
      const pkgPrice = isMobil ? 40000 : 20000;
      const addonSubtotal = addonQty * 5000;
      const grandTotal = pkgPrice + addonSubtotal;

      expectedTotal += grandTotal;
      if (isTransfer) expectedTransfer += grandTotal;
      else expectedCash += grandTotal;
      if (isMobil) expectedMobil += 1;
      else expectedMotor += 1;
      expectedAddonQty += addonQty;
      expectedAddonTotal += addonSubtotal;

      orderRows.push({
        id,
        outletId: bulkOutletId,
        invoiceNo: `S-${dateStamp}-${String(i).padStart(3, "0")}`,
        businessDate: today,
        vehicleType: isMobil ? "mobil" : "motor",
        status: "paid",
        queueSeq: i,
        queuePrefix: isMobil ? "C" : "M",
        customerName: `Pelanggan ${i}`,
        total: grandTotal,
        tax: 0,
        grandTotal,
        discount: 0,
        paidAt: new Date(),
        createdBy: actorId,
      });

      itemRows.push({
        orderId: id,
        kind: "package",
        refId: pkgId,
        nameSnapshot: isMobil ? "Paket Mobil Bulk" : "Paket Motor Bulk",
        priceSnapshot: pkgPrice,
        qty: 1,
        subtotal: pkgPrice,
      });

      if (addonQty > 0) {
        itemRows.push({
          orderId: id,
          kind: "addon",
          refId: addonId,
          nameSnapshot: "Addon Bulk",
          priceSnapshot: 5000,
          qty: addonQty,
          subtotal: addonSubtotal,
        });
      }

      paymentRows.push({
        orderId: id,
        method: isTransfer ? "transfer" : "tunai",
        amount: grandTotal,
        verifiedBy: actorId,
        verifiedAt: new Date(),
      });
    }

    const chunkSize = 350;
    for (let start = 0; start < orderRows.length; start += chunkSize) {
      await db.insert(orders).values(orderRows.slice(start, start + chunkSize));
    }
    for (let start = 0; start < itemRows.length; start += chunkSize) {
      await db.insert(orderItems).values(itemRows.slice(start, start + chunkSize));
    }
    for (let start = 0; start < paymentRows.length; start += chunkSize) {
      await db.insert(payments).values(paymentRows.slice(start, start + chunkSize));
    }

    const dashboard = await getTodayDashboard(db, bulkOutletId);
    expect(dashboard.totalTransactions).toBe(totalCount);
    expect(dashboard.totalRevenue).toBe(expectedTotal);
    expect(dashboard.cashRevenue).toBe(expectedCash);
    expect(dashboard.transferRevenue).toBe(expectedTransfer);
    expect(dashboard.motorCount).toBe(expectedMotor);
    expect(dashboard.mobilCount).toBe(expectedMobil);

    const omzet = await getOmzetReport(db, bulkOutletId, today, today, "day");
    expect(omzet.totalTransactions).toBe(totalCount);
    expect(omzet.totalRevenue).toBe(expectedTotal);
    expect(omzet.items[0].cash).toBe(expectedCash);
    expect(omzet.items[0].transfer).toBe(expectedTransfer);

    const packages = await getPackageReport(db, bulkOutletId, today, today);
    expect(packages.reduce((sum, row) => sum + row.count, 0)).toBe(totalCount);
    expect(packages.reduce((sum, row) => sum + row.total, 0)).toBe(expectedTotal);

    const methods = await getPaymentMethodReport(db, bulkOutletId, today, today);
    expect(methods.reduce((sum, row) => sum + row.count, 0)).toBe(totalCount);
    expect(methods.reduce((sum, row) => sum + row.total, 0)).toBe(expectedTotal);

    const addonRows = await getAddonReport(db, bulkOutletId, today, today);
    expect(addonRows).toEqual([
      {
        addonName: "Addon Bulk",
        qty: expectedAddonQty,
        count: totalCount / 5,
        total: expectedAddonTotal,
      },
    ]);

    const cashTotal = await getCashReportTotal(db, bulkOutletId, today);
    expect(cashTotal).toBe(expectedCash);

    const allTransactions = await listReportTransactions(db, bulkOutletId, today, today);
    expect(allTransactions).toHaveLength(totalCount);

    const page = await listReportTransactions(db, bulkOutletId, today, today, {
      limit: 50,
      offset: 1000,
    });
    expect(page).toHaveLength(50);
    expect(await countReportTransactions(db, bulkOutletId, today, today)).toBe(totalCount);
  });

  it("menyertakan proofUrl transfer pada transaksi laporan", async () => {
    const proofOutletId = "outlet-laporan-bukti";
    await db.insert(outlets).values({ id: proofOutletId, name: "Outlet Bukti" });
    const proofUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";

    await db.insert(vehicles).values({
      id: "vehicle-bukti-1",
      outletId: proofOutletId,
      plate: "B 9000 XYZ",
      vehicleType: "motor",
      brand: "Honda Beat",
    });
    await db.insert(orders).values({
      id: "order-bukti-1",
      outletId: proofOutletId,
      invoiceNo: `S-${today.replaceAll("-", "")}-900`,
      businessDate: today,
      vehicleType: "motor",
      vehicleId: "vehicle-bukti-1",
      status: "paid",
      queueSeq: 900,
      queuePrefix: "M",
      customerName: "Pelanggan Bukti",
      customerPhone: "0812000111",
      total: 20000,
      tax: 500,
      grandTotal: 20000,
      discount: 2000,
      promoType: "royalty",
      paidAt: new Date(),
      createdBy: actorId,
    });
    await db.insert(orderItems).values({
      orderId: "order-bukti-1",
      kind: "package",
      refId: pkgId,
      nameSnapshot: "Paket Laporan",
      priceSnapshot: 20000,
      qty: 1,
      subtotal: 20000,
    });
    await db.insert(payments).values({
      orderId: "order-bukti-1",
      method: "transfer",
      amount: 20000,
      bank: "BCA - 1234567890",
      proofUrl,
      verifiedBy: actorId,
      verifiedAt: new Date(),
    });

    const rows = await listReportTransactions(db, proofOutletId, today, today);
    expect(rows).toHaveLength(1);
    expect(rows[0].paymentMethod).toBe("Transfer");
    expect(rows[0].proofUrl).toBe(proofUrl);
    expect(rows[0].vehicleName).toBe("Honda Beat");
    expect(rows[0].customerPhone).toBe("0812000111");
    expect(rows[0].admin).toBe("Kasir Laporan");
    expect(rows[0].bank).toBe("BCA - 1234567890");
    expect(rows[0].tender).toBeNull();
    expect(rows[0].changeAmount).toBeNull();
    expect(rows[0].discount).toBe(2000);
    expect(rows[0].tax).toBe(500);
    expect(rows[0].promoType).toBe("royalty");
  });

  it("referensi skema tersedia", () => {
    expect(typeof orders).toBe("object");
    expect(typeof payments).toBe("object");
  });
});
