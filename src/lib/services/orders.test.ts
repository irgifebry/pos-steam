import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase } from "@/lib/db/test-db";
import type { AppDatabase } from "@/lib/db/schema";
import {
  outlets,
  servicePackages,
  addons,
  user as userTable,
  banks,
  customers,
  orderItems,
  orders,
  payments,
  vehicles,
} from "@/lib/db/schema";
import { createOrder, updateOrderStatus, addOrderPayment, cancelOrder, getReceipt, listOrders, updateOrder } from "./orders";
import { jakartaDate } from "./orders";
import type { SessionUser } from "@/lib/auth/session";
import type { OrderCreate } from "@/lib/types";
import { and, eq, inArray } from "drizzle-orm";

const actorId = "actor-kasir";
const outletId = "outlet-uji";
const actor: SessionUser = {
  id: actorId,
  name: "Kasir Uji",
  email: "kasir-uji@contoh.id",
  role: "admin",
  outletId,
  phone: "",
  active: true,
};

let pkgMotorId: string;
let addonId: string;
let bankId: string;

function orderInput(overrides: Partial<OrderCreate>): OrderCreate {
  return {
    vehicleType: "motor",
    packageId: pkgMotorId!,
    addons: [],
    customerName: "Pelanggan Uji",
    customerPhone: "",
    plate: "",
    ...overrides,
  };
}

describe("order service", () => {
  let db: AppDatabase;

  async function seedOutlet() {
    const [outlet] = await db
      .insert(outlets)
      .values({ id: outletId, name: "Outlet Uji", taxPercent: "10" })
      .returning({ id: outlets.id });
    return outlet.id;
  }

  async function seedCatalog(outletId: string) {
    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Cuci Reguler Motor",
        vehicleType: "motor",
        price: 25000,
        durationMin: 20,
        active: true,
      })
      .returning({ id: servicePackages.id });
    pkgMotorId = pkg.id;

    const [addon] = await db
      .insert(addons)
      .values({
        outletId,
        name: "Semprot Wax",
        price: 5000,
        unitLabel: "pcs",
        vehicleTypes: ["motor", "mobil"],
        active: true,
      })
      .returning({ id: addons.id });
    addonId = addon.id;

    const [bank] = await db.insert(banks).values({
      outletId,
      name: "Bank Contoh",
      accountNumber: "123456",
      accountName: "Toko Cuci",
      active: true,
    }).returning({ id: banks.id });
    bankId = bank.id;

    await db.insert(userTable).values({
      id: actor.id,
      name: actor.name,
      email: actor.email,
      role: "admin",
      outletId,
      active: true,
    });
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/postgres";
    db = await createTestDatabase();
    const id = await seedOutlet();
    await seedCatalog(id);
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("membuat order tunai dengan paket dan add-on, tetap status menunggu tapi sudah dibayar", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({
      addons: [{ addonId, qty: 1 }],
      customerName: "Budi",
      plate: "B 1234 ABC",
      payment: { method: "tunai", cashReceived: 33000 },
    }));

    expect(order.status).toBe("menunggu");
    expect(order.paid).toBe(true);
    expect(order.grandTotal).toBe(25000 + 5000 + Math.round((30000 * 10) / 100));
    expect(order.packageName).toBe("Cuci Reguler Motor");
    expect(order.addons).toHaveLength(1);
    expect(order.queueNo).toMatch(/^M-\d{3}$/);
    expect(order.invoiceNo).toMatch(/^S-\d{8}-\d{3}$/);
    expect(order.businessDate).toBe(jakartaDate());

    const [payment] = await db.select().from(payments).where(eq(payments.orderId, order.id));
    expect(payment.method).toBe("tunai");
    expect(payment.changeAmount).toBe(33000 - order.grandTotal);
  });

  it("membuat order tanpa pembayaran, belum lunas", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({ customerName: "Sari" }));

    expect(order.paid).toBe(false);
    expect(order.payment).toBeNull();
    expect(order.status).toBe("menunggu");
  });

  it("terima paket mobil, tolak add-on yang tidak cocok jenis kendaraan", async () => {
    const [mobilPkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Cuci Reguler Mobil",
        vehicleType: "mobil",
        price: 50000,
        durationMin: 30,
        active: true,
      })
      .returning({ id: servicePackages.id });

    await expect(
      createOrder(db, outletId, actor, orderInput({ vehicleType: "mobil", packageId: mobilPkg.id })),
    ).resolves.toBeDefined();

    const [mobilAddon] = await db
      .insert(addons)
      .values({
        outletId,
        name: "Pembersih Interior Mobil",
        price: 50000,
        unitLabel: "pcs",
        vehicleTypes: ["mobil"],
        active: true,
      })
      .returning({ id: addons.id });

    await expect(
      createOrder(db, outletId, actor, orderInput({ vehicleType: "motor", addons: [{ addonId: mobilAddon.id, qty: 1 }] })),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
  });

  it("idempotent dengan clientId yang sama", async () => {
    const clientId = "11111111-1111-4111-8111-111111111111";
    const first = await createOrder(db, outletId, actor, orderInput({ clientId, customerName: "Idempotensi" }));
    const second = await createOrder(db, outletId, actor, orderInput({ clientId, customerName: "Diabaikan" }));
    expect(second.id).toBe(first.id);
  });

  it("menyimpan promoType sesuai flag: royalty menang atas ojol, tanpa flag null", async () => {
    const normal = await createOrder(db, outletId, actor, orderInput({ customerName: "Promo Normal" }));
    expect(normal.promoType).toBeNull();

    const ojol = await createOrder(db, outletId, actor, orderInput({ customerName: "Promo Ojol", ojol: true }));
    expect(ojol.promoType).toBe("ojol");

    const royalty = await createOrder(db, outletId, actor, orderInput({ customerName: "Promo Royalty", royalty: true }));
    expect(royalty.promoType).toBe("royalty");

    const both = await createOrder(db, outletId, actor, orderInput({ customerName: "Promo Keduanya", royalty: true, ojol: true }));
    expect(both.promoType).toBe("royalty");
  });

  it("clientId yang sama di outlet lain membuat order terpisah", async () => {
    const clientId = "22222222-2222-4222-8222-222222222222";
    const first = await createOrder(db, outletId, actor, orderInput({ clientId, customerName: "Outlet Satu" }));

    const outlet2Id = "outlet-clientid-2";
    await db.insert(outlets).values({ id: outlet2Id, name: "Outlet Dua", taxPercent: "0" });
    const actor2: SessionUser = { ...actor, id: "actor-clientid-2", outletId: outlet2Id };
    await db.insert(userTable).values({
      id: actor2.id,
      name: actor2.name,
      email: "kasir-clientid-2@contoh.id",
      role: "admin",
      outletId: outlet2Id,
      active: true,
    });
    const [pkg2] = await db
      .insert(servicePackages)
      .values({ outletId: outlet2Id, name: "Paket Outlet Dua", vehicleType: "motor", price: 20000, durationMin: 20, active: true })
      .returning({ id: servicePackages.id });

    const second = await createOrder(db, outlet2Id, actor2, {
      vehicleType: "motor",
      packageId: pkg2.id,
      addons: [],
      customerName: "Outlet Dua",
      customerPhone: "",
      plate: "",
      clientId,
    });
    expect(second.id).not.toBe(first.id);

    const again = await createOrder(db, outlet2Id, actor2, {
      vehicleType: "motor",
      packageId: pkg2.id,
      addons: [],
      customerName: "Diabaikan",
      customerPhone: "",
      plate: "",
      clientId,
    });
    expect(again.id).toBe(second.id);
  });

  it("plat yang sama di outlet lain membuat kendaraan dan pelanggan terpisah", async () => {
    const plate = "B 7777 TST";
    async function customerVehicleOf(orderId: string) {
      const [row] = await db
        .select({ vehicleId: orders.vehicleId, customerId: orders.customerId })
        .from(orders)
        .where(eq(orders.id, orderId));
      return row;
    }
    const first = await createOrder(db, outletId, actor, orderInput({ plate, customerName: "Satu" }));
    const firstIds = await customerVehicleOf(first.id);
    expect(firstIds.vehicleId).toBeTruthy();
    expect(firstIds.customerId).toBeTruthy();

    const outlet2Id = "outlet-plat-2";
    await db.insert(outlets).values({ id: outlet2Id, name: "Outlet Plat Dua", taxPercent: "0" });
    const actor2: SessionUser = { ...actor, id: "actor-plat-2", outletId: outlet2Id };
    await db.insert(userTable).values({
      id: actor2.id,
      name: actor2.name,
      email: "kasir-plat-2@contoh.id",
      role: "admin",
      outletId: outlet2Id,
      active: true,
    });
    const [pkg2] = await db
      .insert(servicePackages)
      .values({ outletId: outlet2Id, name: "Paket Plat Dua", vehicleType: "motor", price: 20000, durationMin: 20, active: true })
      .returning({ id: servicePackages.id });

    const second = await createOrder(db, outlet2Id, actor2, {
      vehicleType: "motor",
      packageId: pkg2.id,
      addons: [],
      customerName: "Dua",
      customerPhone: "",
      plate,
    });
    const secondIds = await customerVehicleOf(second.id);
    expect(secondIds.vehicleId).toBeTruthy();
    expect(secondIds.vehicleId).not.toBe(firstIds.vehicleId);
    expect(secondIds.customerId).not.toBe(firstIds.customerId);

    const again = await createOrder(db, outletId, actor, orderInput({ plate, customerName: "Satu Lagi" }));
    const againIds = await customerVehicleOf(again.id);
    expect(againIds.vehicleId).toBe(firstIds.vehicleId);
    expect(againIds.customerId).toBe(firstIds.customerId);
  });

  it("tanpa plat: pelanggan berbeda tidak bentrok, pelanggan sama memakai kendaraan yang sama", async () => {
    async function customerVehicleOf(orderId: string) {
      const [row] = await db
        .select({ vehicleId: orders.vehicleId, customerId: orders.customerId })
        .from(orders)
        .where(eq(orders.id, orderId));
      return row;
    }
    const budi1 = await createOrder(db, outletId, actor, orderInput({ plate: "", customerName: "Budi", customerPhone: "0811", vehicleName: "Avanza" }));
    const budi2 = await createOrder(db, outletId, actor, orderInput({ plate: "", customerName: "Budi", customerPhone: "0811", vehicleName: "Avanza" }));
    const sinta = await createOrder(db, outletId, actor, orderInput({ plate: "", customerName: "Sinta", customerPhone: "0822", vehicleName: "Avanza" }));

    const budi1Ids = await customerVehicleOf(budi1.id);
    const budi2Ids = await customerVehicleOf(budi2.id);
    const sintaIds = await customerVehicleOf(sinta.id);

    expect(budi1Ids.vehicleId).toBeTruthy();
    expect(budi2Ids.vehicleId).toBe(budi1Ids.vehicleId);
    expect(budi2Ids.customerId).toBe(budi1Ids.customerId);
    expect(sintaIds.vehicleId).toBeTruthy();
    expect(sintaIds.vehicleId).not.toBe(budi1Ids.vehicleId);
    expect(sintaIds.customerId).not.toBe(budi1Ids.customerId);

    const platless = await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .innerJoin(customers, eq(vehicles.customerId, customers.id))
      .where(
        and(
          eq(vehicles.outletId, outletId),
          eq(vehicles.plate, ""),
          inArray(customers.name, ["Budi", "Sinta"]),
        ),
      );
    expect(platless.length).toBe(2);
  });

  it("tanpa plat: nama kendaraan berbeda membuat record kendaraan terpisah", async () => {
    async function vehicleOf(orderId: string) {
      const [row] = await db.select({ vehicleId: orders.vehicleId }).from(orders).where(eq(orders.id, orderId));
      return row.vehicleId;
    }
    const avanza = await createOrder(db, outletId, actor, orderInput({ plate: "", customerName: "Rina", customerPhone: "0833", vehicleName: "Avanza" }));
    const brio = await createOrder(db, outletId, actor, orderInput({ plate: "", customerName: "Rina", customerPhone: "0833", vehicleName: "Brio" }));
    expect(await vehicleOf(avanza.id)).toBeTruthy();
    expect(await vehicleOf(brio.id)).toBeTruthy();
    expect(await vehicleOf(brio.id)).not.toBe(await vehicleOf(avanza.id));
  });

  it("tanpa plat dan tanpa nama pelanggan tidak membuat record kendaraan", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({ plate: "", customerName: "", customerPhone: "", vehicleName: "Avanza" }));
    const [row] = await db
      .select({ vehicleId: orders.vehicleId, customerId: orders.customerId })
      .from(orders)
      .where(eq(orders.id, order.id));
    expect(row.vehicleId).toBeNull();
    expect(row.customerId).toBeNull();
  });

  it("mengubah status menunggu → proses → selesai, otomatis paid jika sudah bayar", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({
      customerName: "Alur Status",
      payment: { method: "tunai", cashReceived: 27500 },
    }));

    const proses = await updateOrderStatus(db, order.id, outletId, actor, { status: "proses" });
    expect(proses.status).toBe("proses");

    const selesai = await updateOrderStatus(db, order.id, outletId, actor, { status: "selesai" });
    expect(selesai.status).toBe("paid");
  });

  it("menambah pembayaran pada order selesai tanpa pembayaran, menjadi paid", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({ customerName: "Bayar Nanti" }));
    await updateOrderStatus(db, order.id, outletId, actor, { status: "proses" });
    const selesai = await updateOrderStatus(db, order.id, outletId, actor, { status: "selesai" });
    expect(selesai.status).toBe("selesai");
    expect(selesai.paid).toBe(false);

    const dibayar = await addOrderPayment(db, order.id, outletId, actor, {
      method: "tunai",
      cashReceived: selesai.grandTotal,
    });
    expect(dibayar.status).toBe("paid");
    expect(dibayar.paid).toBe(true);
  });

  it("membayar saat Mulai Cuci (status menunggu) tanpa mengubah status, lalu otomatis paid saat selesai", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({ customerName: "Bayar di Awal" }));

    const dibayar = await addOrderPayment(db, order.id, outletId, actor, {
      method: "tunai",
      cashReceived: order.grandTotal,
    });
    expect(dibayar.status).toBe("menunggu");
    expect(dibayar.paid).toBe(true);

    const proses = await updateOrderStatus(db, order.id, outletId, actor, { status: "proses" });
    expect(proses.status).toBe("proses");

    const selesai = await updateOrderStatus(db, order.id, outletId, actor, { status: "selesai" });
    expect(selesai.status).toBe("paid");
    expect(selesai.paid).toBe(true);
  });

  it("menolak pembayaran ganda", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({ customerName: "Bayar Dua Kali" }));
    await addOrderPayment(db, order.id, outletId, actor, {
      method: "tunai",
      cashReceived: order.grandTotal,
    });
    await expect(
      addOrderPayment(db, order.id, outletId, actor, { method: "tunai", cashReceived: order.grandTotal }),
    ).rejects.toMatchObject({ status: 409, code: "ALREADY_PAID" });
  });

  it("membatalkan order menunggu", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({ customerName: "Dibatalkan" }));
    const canceled = await cancelOrder(db, order.id, outletId, actor, { reason: "Pelanggan tidak datang" });
    expect(canceled.status).toBe("dibatalkan");
  });

  it("membatalkan order sudah dibayar ditolak", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({
      customerName: "Lunas",
      payment: { method: "tunai", cashReceived: 30000 },
    }));
    await updateOrderStatus(db, order.id, outletId, actor, { status: "proses" });
    await updateOrderStatus(db, order.id, outletId, actor, { status: "selesai" });
    await expect(
      cancelOrder(db, order.id, outletId, actor, { reason: "coba" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("mengambil struk publik berdasarkan UUID order (token)", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({ customerName: "Struk" }));
    const receipt = await getReceipt(db, order.id);
    expect(receipt.order.id).toBe(order.id);
    expect(receipt.order.invoiceNo).toBe(order.invoiceNo);
    expect(receipt.outlet.name).toBe("Outlet Uji");
    expect(receipt.cashierName).toBe("Kasir Uji");
  });

  it("payment transfer menampilkan proofUrl di order, tapi struk publik tidak membocorkannya", async () => {
    const proofUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
    const order = await createOrder(db, outletId, actor, orderInput({
      customerName: "Transfer Bukti",
      payment: { method: "transfer", bankId, proofUrl },
    }));

    expect(order.payment?.method).toBe("transfer");
    expect(order.payment?.proofUrl).toBe(proofUrl);

    const receipt = await getReceipt(db, order.id);
    expect(receipt.order.payment?.method).toBe("transfer");
    expect(receipt.order.payment).not.toHaveProperty("proofUrl");
  });

  it("menolak struk dengan token yang tidak dikenal", async () => {
    await expect(getReceipt(db, "00000000-0000-0000-0000-000000000000")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("mengambil daftar order outlet hari ini", async () => {
    const today = jakartaDate();
    const list = await listOrders(db, {
      outletId,
      from: today,
      to: today,
      includePaid: true,
      limit: 50,
    });
    expect(list.length).toBeGreaterThan(0);
    expect(list.some((o) => o.paid)).toBe(true);
  });

  it("memperbarui item dan info pelanggan pada order status menunggu", async () => {
    const created = await createOrder(db, outletId, actor, orderInput({ customerName: "Awal" }));
    expect(created.status).toBe("menunggu");
    expect(created.addons.length).toBe(0);

    const updated = await updateOrder(db, created.id, outletId, actor, {
      customerName: "Pelanggan Revisi",
      addons: [{ addonId, qty: 2 }],
    });

    expect(updated.customerName).toBe("Pelanggan Revisi");
    expect(updated.addons.length).toBe(1);
    expect(updated.addons[0].qty).toBe(2);
    // subtotal = 25000 (paket) + 10000 (2x5000 addon) = 35000
    // tax 10% = 3500, grandTotal = 38500
    expect(updated.total).toBe(35000);
    expect(updated.tax).toBe(3500);
    expect(updated.grandTotal).toBe(38500);
  });

  it("menolak updateOrder jika status bukan menunggu", async () => {
    const created = await createOrder(db, outletId, actor, orderInput({}));
    await updateOrderStatus(db, created.id, outletId, actor, { status: "proses" });

    await expect(
      updateOrder(db, created.id, outletId, actor, {
        customerName: "Gagal Update",
      }),
    ).rejects.toMatchObject({
      code: "INVALID_STATUS",
    });
  });

  it("OJOL memakai ojolPrice yang diatur admin per paket", async () => {
    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Ojol Spesial Motor",
        vehicleType: "motor",
        price: 30000,
        ojolPrice: 18000,
        durationMin: 20,
        active: true,
      })
      .returning({ id: servicePackages.id });

    const order = await createOrder(
      db,
      outletId,
      actor,
      orderInput({ packageId: pkg.id, ojol: true, customerName: "Ojol A" }),
    );

    // 18000 paket + 10% pajak = 19800; diskon = 30000 - 18000 = 12000
    expect(order.packagePrice).toBe(18000);
    expect(order.total).toBe(18000);
    expect(order.discount).toBe(12000);
    expect(order.grandTotal).toBe(19800);
  });

  it("OJOL fallback ke harga normal saat ojolPrice null (tanpa gratis Reguler otomatis)", async () => {
    // pkgMotorId adalah "Cuci Reguler Motor" dengan ojolPrice null.
    const order = await createOrder(
      db,
      outletId,
      actor,
      orderInput({ ojol: true, customerName: "Ojol Reguler" }),
    );

    expect(order.packageName).toBe("Cuci Reguler Motor");
    expect(order.packagePrice).toBe(25000);
    expect(order.total).toBe(25000);
    expect(order.discount).toBe(0);
    expect(order.grandTotal).toBe(27500);
  });

  it("ROYALTY menang atas OJOL saat kedua flag aktif", async () => {
    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Paket Royalty Ojol Motor",
        vehicleType: "motor",
        price: 40000,
        royaltyPrice: 20000,
        ojolPrice: 15000,
        durationMin: 20,
        active: true,
      })
      .returning({ id: servicePackages.id });

    const order = await createOrder(
      db,
      outletId,
      actor,
      orderInput({
        packageId: pkg.id,
        royalty: true,
        ojol: true,
        customerName: "Royalty Ojol",
      }),
    );

    // royaltyPrice 20000 dipakai, bukan ojolPrice 15000
    expect(order.packagePrice).toBe(20000);
    expect(order.total).toBe(20000);
    expect(order.discount).toBe(20000);
    expect(order.grandTotal).toBe(22000);
  });

  it("ROYALTY tetap membuat paket Reguler gratis walau flag ojol aktif", async () => {
    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Cuci Reguler Royalty Motor",
        vehicleType: "motor",
        price: 25000,
        royaltyPrice: 10000,
        ojolPrice: 5000,
        durationMin: 20,
        active: true,
      })
      .returning({ id: servicePackages.id });

    const order = await createOrder(
      db,
      outletId,
      actor,
      orderInput({
        packageId: pkg.id,
        royalty: true,
        ojol: true,
        customerName: "Royalty Reguler",
      }),
    );

    expect(order.packagePrice).toBe(0);
    expect(order.total).toBe(0);
    expect(order.discount).toBe(25000);
    expect(order.grandTotal).toBe(0);
  });

  it("OJOL bisa memakai ojolPrice 0 secara eksplisit", async () => {
    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Ojol Gratis Eksplisit Motor",
        vehicleType: "motor",
        price: 20000,
        ojolPrice: 0,
        durationMin: 20,
        active: true,
      })
      .returning({ id: servicePackages.id });

    const order = await createOrder(
      db,
      outletId,
      actor,
      orderInput({ packageId: pkg.id, ojol: true, customerName: "Ojol Gratis" }),
    );

    expect(order.packagePrice).toBe(0);
    expect(order.discount).toBe(20000);
  });

  it("menolak cancelOrder saat order sudah dibayar di status menunggu atau proses", async () => {
    const waitingPaid = await createOrder(
      db,
      outletId,
      actor,
      orderInput({
        customerName: "Batal Setelah Bayar",
        payment: { method: "tunai", cashReceived: 30000 },
      }),
    );

    await expect(
      cancelOrder(db, waitingPaid.id, outletId, actor, { reason: "Salah pencet" }),
    ).rejects.toMatchObject({ status: 409, code: "ALREADY_PAID" });

    await updateOrderStatus(db, waitingPaid.id, outletId, actor, { status: "proses" });
    await expect(
      cancelOrder(db, waitingPaid.id, outletId, actor, { reason: "Batal pas cuci" }),
    ).rejects.toMatchObject({ status: 409, code: "ALREADY_PAID" });
  });

  it("menolak updateOrder saat order sudah dibayar di status menunggu", async () => {
    const paidOrder = await createOrder(
      db,
      outletId,
      actor,
      orderInput({
        customerName: "Edit Setelah Bayar",
        payment: { method: "tunai", cashReceived: 30000 },
      }),
    );

    await expect(
      updateOrder(db, paidOrder.id, outletId, actor, {
        addons: [{ addonId, qty: 1 }],
      }),
    ).rejects.toMatchObject({ status: 409, code: "ALREADY_PAID" });
  });

  it("menghitung ulang discount saat updateOrder pada order belum dibayar", async () => {
    const [royaltyPkg] = await db
      .insert(servicePackages)
      .values({
        outletId,
        name: "Paket Royalty Update",
        vehicleType: "motor",
        price: 40000,
        royaltyPrice: 20000,
        durationMin: 20,
        active: true,
      })
      .returning({ id: servicePackages.id });

    const created = await createOrder(
      db,
      outletId,
      actor,
      orderInput({
        packageId: royaltyPkg.id,
        royalty: true,
        customerName: "Update Royalty",
      }),
    );
    expect(created.discount).toBe(20000);

    const withAddon = await updateOrder(db, created.id, outletId, actor, {
      addons: [{ addonId, qty: 1 }],
    });
    expect(withAddon.packagePrice).toBe(20000);
    expect(withAddon.discount).toBe(20000);
    expect(withAddon.total).toBe(25000);
    expect(withAddon.grandTotal).toBe(27500);

    const switchedNormal = await updateOrder(db, created.id, outletId, actor, {
      packageId: pkgMotorId,
      addons: [],
    });
    expect(switchedNormal.packagePrice).toBe(25000);
    expect(switchedNormal.discount).toBe(0);
    expect(switchedNormal.total).toBe(25000);
    expect(switchedNormal.grandTotal).toBe(27500);
  });

  it("addOrderPayment dengan startProcess langsung mengubah status ke proses dan mengisi paidAt", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({ customerName: "Bayar + Mulai" }));
    expect(order.paidAt).toBeNull();

    const paidAndStarted = await addOrderPayment(db, order.id, outletId, actor, {
      method: "tunai",
      cashReceived: order.grandTotal,
      startProcess: true,
    });

    expect(paidAndStarted.status).toBe("proses");
    expect(paidAndStarted.paid).toBe(true);
    expect(paidAndStarted.startedAt).not.toBeNull();
    expect(paidAndStarted.paidAt).not.toBeNull();

    const alreadyStarted = await createOrder(db, outletId, actor, orderInput({ customerName: "Sudah Proses" }));
    await updateOrderStatus(db, alreadyStarted.id, outletId, actor, { status: "proses" });
    await expect(
      addOrderPayment(db, alreadyStarted.id, outletId, actor, {
        method: "tunai",
        cashReceived: alreadyStarted.grandTotal,
        startProcess: true,
      }),
    ).rejects.toMatchObject({ status: 409, code: "INVALID_STATUS" });
  });

  it("menolak pembayaran ganda paralel dengan 409 ALREADY_PAID", async () => {
    const order = await createOrder(db, outletId, actor, orderInput({ customerName: "Race Bayar" }));
    const results = await Promise.allSettled([
      addOrderPayment(db, order.id, outletId, actor, {
        method: "tunai",
        cashReceived: order.grandTotal,
      }),
      addOrderPayment(db, order.id, outletId, actor, {
        method: "tunai",
        cashReceived: order.grandTotal,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ status: 409, code: "ALREADY_PAID" });
  });

  it("menghasilkan nomor invoice unik melewati batas 999 ke 1000 dan 1001", async () => {
    const [overflowOutlet] = await db
      .insert(outlets)
      .values({ name: "Outlet Overflow", taxPercent: "0" })
      .returning({ id: outlets.id });

    const [pkg] = await db
      .insert(servicePackages)
      .values({
        outletId: overflowOutlet.id,
        name: "Paket Overflow Motor",
        vehicleType: "motor",
        price: 20000,
        durationMin: 15,
        active: true,
      })
      .returning({ id: servicePackages.id });

    const today = jakartaDate();
    const dateStamp = today.replaceAll("-", "");

    await db.insert(orders).values({
      outletId: overflowOutlet.id,
      invoiceNo: `S-${dateStamp}-999`,
      businessDate: today,
      vehicleType: "motor",
      status: "menunggu",
      queueSeq: 999,
      queuePrefix: "M",
      createdBy: actorId,
    });

    const inv1000 = await createOrder(
      db,
      overflowOutlet.id,
      actor,
      orderInput({ packageId: pkg.id, customerName: "Seribu" }),
    );
    expect(inv1000.invoiceNo).toBe(`S-${dateStamp}-1000`);

    const inv1001 = await createOrder(
      db,
      overflowOutlet.id,
      actor,
      orderInput({ packageId: pkg.id, customerName: "Seribu Satu" }),
    );
    expect(inv1001.invoiceNo).toBe(`S-${dateStamp}-1001`);
  });

  // type references keep imports used
  it("referensi skema tersedia", () => {
    expect(typeof orderItems).toBe("object");
    expect(typeof payments).toBe("object");
  });
});
