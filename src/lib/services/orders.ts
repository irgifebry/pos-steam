import { and, asc, desc, eq, gte, inArray, isNull, lte, notInArray, sql } from "drizzle-orm";
import {
  addons,
  auditLogs,
  banks,
  cashShifts,
  customers,
  orderItems,
  orders,
  outlets,
  payments,
  servicePackages,
  user as userTable,
  vehicles,
} from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { HttpError, isUniqueViolation } from "@/lib/http";
import {
  orderCancelSchema,
  orderCreateSchema,
  orderPaymentInputSchema,
  orderStatusSchema,
  orderUpdateSchema,
} from "@/lib/schemas";
import type {
  OrderCancel,
  OrderCreate,
  OrderPaymentInput,
  OrderStatusUpdate,
  OrderUpdate,
  VehicleType,
} from "@/lib/types";
import type { SessionUser } from "@/lib/auth/session";

export type OrderItemView = {
  id: string;
  kind: string;
  refId: string | null;
  name: string;
  price: number;
  qty: number;
  subtotal: number;
};

export type OrderPaymentView = {
  id: string;
  method: string;
  amount: number;
  tender: number | null;
  changeAmount: number | null;
  bank: string | null;
  referenceNo: string | null;
  proofUrl: string | null;
  verifiedAt: Date | null;
};

export type ReceiptPaymentView = Omit<OrderPaymentView, "proofUrl">;

export type PromoType = "royalty" | "ojol";

export type OrderView = {
  id: string;
  invoiceNo: string;
  businessDate: string;
  queueNo: string;
  queueSeq: number;
  queuePrefix: string;
  vehicleType: VehicleType;
  status: string;
  customerName: string;
  customerPhone: string;
  plate: string;
  total: number;
  tax: number;
  grandTotal: number;
  discount: number;
  promoType: PromoType | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  paidAt: Date | null;
  cancelledReason: string | null;
  packageName: string;
  packagePrice: number;
  estimatedMin: number;
  addons: OrderItemView[];
  payment: OrderPaymentView | null;
  paid: boolean;
  createdBy: string;
  createdByName: string;
};

export type ReceiptOrderView = {
  id: string;
  invoiceNo: string;
  queueNo: string;
  businessDate: string;
  customerName: string;
  plate: string;
  vehicleType: VehicleType;
  status: string;
  grandTotal: number;
  tax: number;
  promoType: PromoType | null;
  packageName: string;
  packagePrice: number;
  addons: { id: string; name: string; qty: number; price: number; subtotal: number }[];
  payment: ReceiptPaymentView | null;
  paid: boolean;
  createdByName: string;
};

export type ReceiptView = {
  order: ReceiptOrderView;
  outlet: {
    id: string;
    name: string;
    address: string;
    phone: string;
    receiptFooter: string;
    taxPercent: number;
  };
  cashierName: string;
};

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

export function jakartaDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export async function getMaxInvoiceSeq(
  db: AppDatabase | Tx,
  outletId: string,
  businessDate: string,
): Promise<number> {
  const [row] = await db
    .select({
      maxSeq: sql<number>`coalesce(max(case when split_part(${orders.invoiceNo}, '-', 3) ~ '^[0-9]+$' then split_part(${orders.invoiceNo}, '-', 3)::int else 0 end), 0)`,
    })
    .from(orders)
    .where(and(eq(orders.outletId, outletId), eq(orders.businessDate, businessDate)));
  return Number(row?.maxSeq ?? 0);
}

function normalizePlate(value: string): string {
  return value.trim().replace(/\s+/g, " ").toUpperCase();
}

function toQueuePrefix(vehicleType: string): string {
  return vehicleType === "mobil" ? "C" : "M";
}

function resolvePackagePrice(
  pkg: {
    name: string;
    price: number;
    royaltyPrice: number | null;
    ojolPrice: number | null;
  },
  opts: { royalty?: boolean; ojol?: boolean },
): number {
  // Schema order menolak royalty + ojol aktif bersamaan (saling eksklusif).
  // Prioritas ROYALTY tetap dipertahankan sebagai pengaman untuk pemanggil
  // internal yang melewati validasi schema.
  const isReguler = /reguler/i.test(pkg.name);
  if (opts.royalty) {
    return isReguler ? 0 : (pkg.royaltyPrice ?? pkg.price);
  }
  if (opts.ojol) {
    return pkg.ojolPrice ?? pkg.price;
  }
  return pkg.price;
}

function resolvePromoType(opts: { royalty?: boolean; ojol?: boolean }): PromoType | null {
  // Sama seperti resolvePackagePrice: ROYALTY didahulukan sebagai pengaman,
  // walau kombinasi keduanya sudah ditolak di schema.
  if (opts.royalty) return "royalty";
  if (opts.ojol) return "ojol";
  return null;
}

async function hasOrderPayment(tx: Tx, orderId: string, paidAt: Date | null): Promise<boolean> {
  if (paidAt) return true;
  const [payment] = await tx
    .select({ id: payments.id })
    .from(payments)
    .where(eq(payments.orderId, orderId))
    .limit(1);
  return Boolean(payment);
}

async function resolvePayment(
  db: AppDatabase | Tx,
  outletId: string,
  grandTotal: number,
  input: OrderPaymentInput,
  userId: string,
) {
  const data = orderPaymentInputSchema.parse(input);
  const [openShift] = await db
    .select({ id: cashShifts.id })
    .from(cashShifts)
    .where(and(eq(cashShifts.outletId, outletId), isNull(cashShifts.closedBy)))
    .limit(1);
  const shiftId = openShift?.id ?? null;

  if (data.method === "tunai") {
    const tender = data.cashReceived ?? grandTotal;
    if (tender < grandTotal) {
      throw new HttpError(400, "VALIDATION_ERROR", "Uang diterima kurang dari total");
    }
    return {
      shiftId,
      method: "tunai",
      amount: grandTotal,
      tender,
      changeAmount: tender - grandTotal,
      bank: null,
      referenceNo: null,
      proofUrl: null,
      verifiedBy: userId,
      verifiedAt: new Date(),
    };
  }

  if (!data.bankId) {
    throw new HttpError(400, "VALIDATION_ERROR", "Bank tujuan transfer wajib dipilih");
  }
  if (!data.proofUrl?.trim()) {
    throw new HttpError(400, "VALIDATION_ERROR", "Bukti pembayaran wajib diunggah");
  }

  const [bank] = await db
    .select()
    .from(banks)
    .where(
      and(
        eq(banks.id, data.bankId),
        eq(banks.outletId, outletId),
        eq(banks.active, true),
      ),
    )
    .limit(1);

  if (!bank) {
    throw new HttpError(400, "VALIDATION_ERROR", "Bank tujuan tidak ditemukan");
  }

  return {
    shiftId,
    method: "transfer",
    amount: grandTotal,
    tender: null,
    changeAmount: null,
    bank: `${bank.name} - ${bank.accountNumber}`,
    referenceNo: data.referenceNo?.trim() ?? null,
    proofUrl: data.proofUrl.trim(),
    verifiedBy: userId,
    verifiedAt: new Date(),
  };
}

async function saveCustomerAndVehicle(
  tx: Tx,
  outletId: string,
  input: OrderCreate,
): Promise<{
  customerId: string | null;
  vehicleId: string | null;
  customerName: string;
  customerPhone: string;
  vehicleName: string;
  plate: string;
}> {
  const plate = normalizePlate(input.plate);
  const vehicleName = input.vehicleName?.trim() ?? "";
  let customerName = input.customerName.trim();
  let customerPhone = input.customerPhone.trim();
  let customerId: string | null = null;
  let vehicleId: string | null = null;

  if (plate) {
    const [vehicle] = await tx
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.plate, plate), eq(vehicles.outletId, outletId)))
      .limit(1);

    if (vehicle) {
      vehicleId = vehicle.id;
      customerId = vehicle.customerId;

      if (customerId) {
        const [customer] = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.outletId, outletId)))
          .limit(1);

        if (customer) {
          customerName = customerName || customer.name;
          customerPhone = customerPhone || (customer.phone ?? "");
          if (
            (input.customerName.trim() && input.customerName.trim() !== customer.name) ||
            (input.customerPhone.trim() && input.customerPhone.trim() !== (customer.phone ?? ""))
          ) {
            await tx
              .update(customers)
              .set({
                name: customerName || customer.name,
                phone: customerPhone || null,
              })
              .where(and(eq(customers.id, customer.id), eq(customers.outletId, outletId)));
          }
        }
      }

      if (vehicle.vehicleType !== input.vehicleType || (vehicleName && vehicle.brand !== vehicleName)) {
        await tx
          .update(vehicles)
          .set({ vehicleType: input.vehicleType, ...(vehicleName ? { brand: vehicleName } : {}) })
          .where(and(eq(vehicles.id, vehicle.id), eq(vehicles.outletId, outletId)));
      }
    } else {
      if (!customerName) customerName = "Pelanggan";
      const [customer] = await tx
        .insert(customers)
        .values({ outletId, name: customerName, phone: customerPhone || null })
        .returning();
      customerId = customer.id;

      const [createdVehicle] = await tx
        .insert(vehicles)
        .values({
          outletId,
          customerId,
          plate,
          vehicleType: input.vehicleType,
          ...(vehicleName ? { brand: vehicleName } : {}),
        })
        .returning();
      vehicleId = createdVehicle.id;
    }
  } else if (customerName) {
    // Tanpa plat: identitas pelanggan dari nama+telepon, lalu kendaraan
    // dikunci (outlet, customer, plat kosong, nama kendaraan) agar riwayat
    // kunjungan per kendaraan tetap terlacak tanpa mencampur pelanggan lain.
    const [existingCustomer] = await tx
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.outletId, outletId),
          eq(customers.name, customerName),
          customerPhone ? eq(customers.phone, customerPhone) : isNull(customers.phone),
        ),
      )
      .limit(1);

    if (existingCustomer) {
      customerId = existingCustomer.id;
      if (customerPhone && !existingCustomer.phone) {
        await tx
          .update(customers)
          .set({ phone: customerPhone })
          .where(and(eq(customers.id, existingCustomer.id), eq(customers.outletId, outletId)));
      }
    } else {
      const [customer] = await tx
        .insert(customers)
        .values({ outletId, name: customerName, phone: customerPhone || null })
        .returning();
      customerId = customer.id;
    }

    const [existingVehicle] = await tx
      .select()
      .from(vehicles)
      .where(
        and(
          eq(vehicles.outletId, outletId),
          eq(vehicles.customerId, customerId),
          eq(vehicles.plate, ""),
          vehicleName ? eq(vehicles.brand, vehicleName) : isNull(vehicles.brand),
        ),
      )
      .limit(1);

    if (existingVehicle) {
      vehicleId = existingVehicle.id;
      if (existingVehicle.vehicleType !== input.vehicleType) {
        await tx
          .update(vehicles)
          .set({ vehicleType: input.vehicleType })
          .where(and(eq(vehicles.id, existingVehicle.id), eq(vehicles.outletId, outletId)));
      }
    } else {
      const [createdVehicle] = await tx
        .insert(vehicles)
        .values({
          outletId,
          customerId,
          plate: "",
          vehicleType: input.vehicleType,
          ...(vehicleName ? { brand: vehicleName } : {}),
        })
        .returning();
      vehicleId = createdVehicle.id;
    }
  } else if (customerPhone) {
    // Tanpa plat dan tanpa nama pelanggan: perilaku lama dipertahankan
    // (hanya membuat baris pelanggan, tanpa record kendaraan).
    const [customer] = await tx
      .insert(customers)
      .values({ outletId, name: "Pelanggan", phone: customerPhone })
      .returning();
    customerId = customer.id;
  }

  return {
    customerId,
    vehicleId,
    customerName: customerName || "Pelanggan",
    customerPhone,
    vehicleName,
    plate,
  };
}

type OrderListFilterOpts = {
  outletId: string;
  from?: string;
  to?: string;
  includePaid?: boolean;
};

function buildOrderListFilters(opts: OrderListFilterOpts) {
  return [
    eq(orders.outletId, opts.outletId),
    opts.from ? gte(orders.businessDate, opts.from) : undefined,
    opts.to ? lte(orders.businessDate, opts.to) : undefined,
    opts.includePaid ? undefined : notInArray(orders.status, ["paid", "dibatalkan"]),
  ].filter((filter) => filter !== undefined);
}

export async function countOrders(
  db: AppDatabase,
  opts: OrderListFilterOpts,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(...buildOrderListFilters(opts)));
  return Number(row?.count ?? 0);
}

export async function listOrders(
  db: AppDatabase,
  opts: OrderListFilterOpts & {
    limit?: number;
    offset?: number;
  },
): Promise<OrderView[]> {
  const rows = await db
    .select()
    .from(orders)
    .where(and(...buildOrderListFilters(opts)))
    .orderBy(desc(orders.createdAt), desc(orders.invoiceNo))
    .limit(opts.limit ?? 200)
    .offset(opts.offset ?? 0);

  return hydrateOrders(db, rows);
}

async function hydrateOrders(
  db: AppDatabase,
  rows: (typeof orders.$inferSelect)[],
): Promise<OrderView[]> {
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const creatorIds = [...new Set(rows.map((row) => row.createdBy))];

  const [items, paymentRows, creators] = await Promise.all([
    db
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, ids))
      .orderBy(asc(orderItems.createdAt)),
    db.select().from(payments).where(inArray(payments.orderId, ids)),
    db
      .select({ id: userTable.id, name: userTable.name })
      .from(userTable)
      .where(inArray(userTable.id, creatorIds)),
  ]);

  const packageIds = [
    ...new Set(
      items
        .filter((item) => item.kind === "package" && item.refId)
        .map((item) => item.refId as string),
    ),
  ];
  const packageRows =
    packageIds.length === 0
      ? []
      : await db
          .select({ id: servicePackages.id, durationMin: servicePackages.durationMin })
          .from(servicePackages)
          .where(inArray(servicePackages.id, packageIds));
  const durationById = new Map(packageRows.map((row) => [row.id, row.durationMin]));

  const itemsByOrder = new Map<string, typeof items>();
  for (const item of items) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }

  const paymentByOrder = new Map(paymentRows.map((row) => [row.orderId, row]));
  const nameById = new Map(creators.map((row) => [row.id, row.name]));

  return rows.map((row) => {
    const orderItemRows = itemsByOrder.get(row.id) ?? [];
    const packageItem = orderItemRows.find((item) => item.kind === "package");
    const payment = paymentByOrder.get(row.id);

    return {
      id: row.id,
      invoiceNo: row.invoiceNo,
      businessDate: row.businessDate,
      queueNo: `${row.queuePrefix}-${String(row.queueSeq).padStart(3, "0")}`,
      queueSeq: row.queueSeq,
      queuePrefix: row.queuePrefix,
      vehicleType: row.vehicleType as VehicleType,
      status: row.status,
      customerName: row.customerName ?? "Pelanggan",
      customerPhone: row.customerPhone ?? "",
      plate: row.plate ?? "",
      total: row.total,
      tax: row.tax,
      grandTotal: row.grandTotal,
      discount: row.discount,
      promoType: (row.promoType as PromoType | null) ?? null,
      createdAt: row.createdAt,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      paidAt: row.paidAt ?? payment?.verifiedAt ?? null,
      cancelledReason: row.cancelledReason,
      packageName: packageItem?.nameSnapshot ?? "Paket",
      packagePrice: packageItem?.priceSnapshot ?? 0,
      estimatedMin: packageItem?.refId ? (durationById.get(packageItem.refId) ?? 0) : 0,
      addons: orderItemRows
        .filter((item) => item.kind === "addon")
        .map((item) => ({
          id: item.id,
          kind: item.kind,
          refId: item.refId,
          name: item.nameSnapshot,
          price: item.priceSnapshot,
          qty: item.qty,
          subtotal: item.subtotal,
        })),
      payment: payment
        ? {
            id: payment.id,
            method: payment.method,
            amount: payment.amount,
            tender: payment.tender,
            changeAmount: payment.changeAmount,
            bank: payment.bank,
            referenceNo: payment.referenceNo,
            proofUrl: payment.proofUrl ?? null,
            verifiedAt: payment.verifiedAt,
          }
        : null,
      paid: Boolean(payment || row.paidAt),
      createdBy: row.createdBy,
      createdByName: nameById.get(row.createdBy) ?? "Kasir",
    };
  });
}

export async function getOrder(
  db: AppDatabase,
  orderId: string,
  outletId: string,
): Promise<OrderView> {
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.outletId, outletId)))
    .limit(1);

  if (!row) {
    throw new HttpError(404, "NOT_FOUND", "Transaksi tidak ditemukan");
  }

  const [view] = await hydrateOrders(db, [row]);
  return view;
}

export async function createOrder(
  db: AppDatabase,
  outletId: string,
  actor: SessionUser,
  input: OrderCreate,
): Promise<OrderView> {
  if (!outletId) {
    throw new HttpError(400, "OUTLET_REQUIRED", "Pengguna belum terhubung ke outlet");
  }

  const data = orderCreateSchema.parse(input);

  if (data.clientId) {
    const [existing] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.clientId, data.clientId), eq(orders.outletId, outletId)))
      .limit(1);
    if (existing) return getOrder(db, existing.id, outletId);
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const orderId = await db.transaction(async (tx) => {
        const [outlet] = await tx
          .select()
          .from(outlets)
          .where(eq(outlets.id, outletId))
          .limit(1);
        if (!outlet) {
          throw new HttpError(404, "NOT_FOUND", "Outlet tidak ditemukan");
        }

        const [pkg] = await tx
          .select()
          .from(servicePackages)
          .where(
            and(
              eq(servicePackages.id, data.packageId),
              eq(servicePackages.outletId, outletId),
              eq(servicePackages.active, true),
            ),
          )
          .limit(1);

        if (!pkg || pkg.vehicleType !== data.vehicleType) {
          throw new HttpError(400, "VALIDATION_ERROR", "Paket tidak tersedia untuk kendaraan ini");
        }

        const addonRows =
          data.addons.length === 0
            ? []
            : await tx
                .select()
                .from(addons)
                .where(
                  and(
                    inArray(
                      addons.id,
                      data.addons.map((item) => item.addonId),
                    ),
                    eq(addons.outletId, outletId),
                    eq(addons.active, true),
                  ),
                );

        const addonById = new Map(addonRows.map((row) => [row.id, row]));
        for (const line of data.addons) {
          const addon = addonById.get(line.addonId);
          if (!addon) {
            throw new HttpError(400, "VALIDATION_ERROR", "Add-on tidak ditemukan");
          }
          if (!addon.vehicleTypes.includes(data.vehicleType)) {
            throw new HttpError(400, "VALIDATION_ERROR", "Add-on tidak tersedia untuk kendaraan ini");
          }
        }

        const businessDate = jakartaDate();
        const queuePrefix = toQueuePrefix(data.vehicleType);
        const [queueRow] = await tx
          .select({ maxQueue: sql<number | null>`max(${orders.queueSeq})` })
          .from(orders)
          .where(
            and(
              eq(orders.outletId, outletId),
              eq(orders.businessDate, businessDate),
              eq(orders.vehicleType, data.vehicleType),
            ),
          );
        const queueSeq = Number(queueRow?.maxQueue ?? 0) + 1;

        const invoiceSeq = (await getMaxInvoiceSeq(tx, outletId, businessDate)) + 1;
        const invoiceNo = `S-${businessDate.replaceAll("-", "")}-${String(invoiceSeq).padStart(3, "0")}`;

        const customer = await saveCustomerAndVehicle(tx, outletId, data);

        const addonSubtotal = data.addons.reduce((sum, line) => {
          const addon = addonById.get(line.addonId);
          return sum + (addon ? addon.price * line.qty : 0);
        }, 0);
        const packagePrice = resolvePackagePrice(pkg, data);
        const subtotal = packagePrice + addonSubtotal;
        const tax = Math.round((subtotal * Number(outlet.taxPercent)) / 100);
        const discount = Math.max(0, pkg.price - packagePrice);
        const grandTotal = subtotal + tax;

        const payment = data.payment
          ? await resolvePayment(tx, outletId, grandTotal, data.payment, actor.id)
          : null;

        const [order] = await tx
          .insert(orders)
          .values({
            clientId: data.clientId ?? null,
            outletId,
            invoiceNo,
            businessDate,
            vehicleType: data.vehicleType,
            status: "menunggu",
            queueSeq,
            queuePrefix,
            customerId: customer.customerId,
            vehicleId: customer.vehicleId,
            customerName: customer.customerName,
            customerPhone: customer.customerPhone,
            plate: customer.plate,
            total: subtotal,
            tax,
            discount,
            promoType: resolvePromoType(data),
            grandTotal,
            paidAt: payment ? payment.verifiedAt : null,
            createdBy: actor.id,
          })
          .returning();

        await tx.insert(orderItems).values([
          {
            orderId: order.id,
            kind: "package",
            refId: pkg.id,
            nameSnapshot: pkg.name,
            priceSnapshot: packagePrice,
            qty: 1,
            subtotal: packagePrice,
          },
          ...data.addons.map((line) => {
            const addon = addonById.get(line.addonId)!;
            return {
              orderId: order.id,
              kind: "addon",
              refId: addon.id,
              nameSnapshot: addon.name,
              priceSnapshot: addon.price,
              qty: line.qty,
              subtotal: addon.price * line.qty,
            };
          }),
        ]);

        if (payment) {
          await tx.insert(payments).values({ orderId: order.id, ...payment });
        }

        await tx.insert(auditLogs).values({
          outletId,
          userId: actor.id,
          action: "order.create",
          entity: "order",
          entityId: order.id,
          after: {
            invoiceNo,
            queueNo: `${queuePrefix}-${String(queueSeq).padStart(3, "0")}`,
            grandTotal,
            paid: Boolean(payment),
          },
        });

        return order.id;
      });

      return getOrder(db, orderId, outletId);
    } catch (error) {
      if (data.clientId) {
        const [existing] = await db
          .select({ id: orders.id })
          .from(orders)
          .where(and(eq(orders.clientId, data.clientId), eq(orders.outletId, outletId)))
          .limit(1);
        if (existing) return getOrder(db, existing.id, outletId);
      }
      if (isUniqueViolation(error) && attempt < 2) continue;
      throw error;
    }
  }

  throw new HttpError(500, "INTERNAL_ERROR", "Gagal membuat nomor antrean");
}

export async function updateOrder(
  db: AppDatabase,
  orderId: string,
  outletId: string,
  actor: SessionUser,
  input: OrderUpdate,
): Promise<OrderView> {
  const data = orderUpdateSchema.parse(input);

  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.outletId, outletId)))
      .limit(1);

    if (!order) {
      throw new HttpError(404, "NOT_FOUND", "Transaksi tidak ditemukan");
    }

    if (order.status !== "menunggu") {
      throw new HttpError(
        409,
        "INVALID_STATUS",
        "Perubahan pesanan hanya bisa dilakukan saat status menunggu",
      );
    }

    if (await hasOrderPayment(tx, orderId, order.paidAt)) {
      throw new HttpError(409, "ALREADY_PAID", "Pesanan yang sudah dibayar tidak dapat diubah");
    }

    const [outlet] = await tx
      .select()
      .from(outlets)
      .where(eq(outlets.id, outletId))
      .limit(1);

    const oldItems = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId));

    const currentPackageItem = oldItems.find((item) => item.kind === "package");
    const targetPackageId = data.packageId ?? currentPackageItem?.refId;

    let pkg = null;
    if (targetPackageId) {
      const [foundPkg] = await tx
        .select()
        .from(servicePackages)
        .where(
          and(
            eq(servicePackages.id, targetPackageId),
            eq(servicePackages.outletId, outletId),
            eq(servicePackages.active, true),
          ),
        )
        .limit(1);
      pkg = foundPkg;
    }

    if (!pkg) {
      throw new HttpError(400, "VALIDATION_ERROR", "Paket tidak valid atau tidak ditemukan");
    }

    const currentAddonItems = oldItems.filter((item) => item.kind === "addon");
    const targetAddons =
      data.addons !== undefined
        ? data.addons
        : currentAddonItems.map((item) => ({
            addonId: item.refId!,
            qty: item.qty,
          }));

    const addonRows =
      targetAddons.length === 0
        ? []
        : await tx
            .select()
            .from(addons)
            .where(
              and(
                inArray(
                  addons.id,
                  targetAddons.map((item) => item.addonId),
                ),
                eq(addons.outletId, outletId),
                eq(addons.active, true),
              ),
            );

    const addonById = new Map(addonRows.map((row) => [row.id, row]));
    for (const line of targetAddons) {
      const addon = addonById.get(line.addonId);
      if (!addon) {
        throw new HttpError(400, "VALIDATION_ERROR", "Add-on tidak ditemukan");
      }
      if (!addon.vehicleTypes.includes(order.vehicleType as VehicleType)) {
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "Add-on tidak tersedia untuk kendaraan ini",
        );
      }
    }

    const addonSubtotal = targetAddons.reduce((sum, line) => {
      const addon = addonById.get(line.addonId);
      return sum + (addon ? addon.price * line.qty : 0);
    }, 0);

    const hasPricingOverride = data.royalty !== undefined || data.ojol !== undefined;
    const samePackageWithDiscount =
      targetPackageId === currentPackageItem?.refId &&
      currentPackageItem !== undefined &&
      order.discount > 0;
    const packagePrice = hasPricingOverride
      ? resolvePackagePrice(pkg, { royalty: data.royalty, ojol: data.ojol })
      : samePackageWithDiscount
        ? currentPackageItem.priceSnapshot
        : pkg.price;

    const subtotal = packagePrice + addonSubtotal;
    const tax = Math.round((subtotal * Number(outlet?.taxPercent ?? 0)) / 100);
    const discount = Math.max(0, pkg.price - packagePrice);
    const grandTotal = subtotal + tax;

    await tx.delete(orderItems).where(eq(orderItems.orderId, orderId));

    await tx.insert(orderItems).values([
      {
        orderId,
        kind: "package",
        refId: pkg.id,
        nameSnapshot: pkg.name,
        priceSnapshot: packagePrice,
        qty: 1,
        subtotal: packagePrice,
      },
      ...targetAddons.map((line) => {
        const addon = addonById.get(line.addonId)!;
        return {
          orderId,
          kind: "addon",
          refId: addon.id,
          nameSnapshot: addon.name,
          priceSnapshot: addon.price,
          qty: line.qty,
          subtotal: addon.price * line.qty,
        };
      }),
    ]);

    const promoType = hasPricingOverride
      ? resolvePromoType({ royalty: data.royalty, ojol: data.ojol })
      : samePackageWithDiscount
        ? ((order.promoType as PromoType | null) ?? null)
        : null;

    const updateFields: Partial<typeof orders.$inferInsert> = {
      total: subtotal,
      tax,
      discount,
      promoType,
      grandTotal,
    };
    if (data.customerName !== undefined) updateFields.customerName = data.customerName.trim();
    if (data.customerPhone !== undefined) updateFields.customerPhone = data.customerPhone.trim();
    if (data.plate !== undefined) updateFields.plate = normalizePlate(data.plate);

    await tx.update(orders).set(updateFields).where(eq(orders.id, orderId));

    await tx.insert(auditLogs).values({
      outletId,
      userId: actor.id,
      action: "order.update",
      entity: "order",
      entityId: orderId,
      before: {
        total: order.total,
        discount: order.discount,
        promoType: order.promoType ?? null,
        grandTotal: order.grandTotal,
      },
      after: {
        total: subtotal,
        discount,
        promoType,
        grandTotal,
      },
    });
  });

  return getOrder(db, orderId, outletId);
}

export async function updateOrderStatus(
  db: AppDatabase,
  orderId: string,
  outletId: string,
  actor: SessionUser,
  input: OrderStatusUpdate,
): Promise<OrderView> {
  const data = orderStatusSchema.parse(input);

  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.outletId, outletId)))
      .limit(1);

    if (!order) {
      throw new HttpError(404, "NOT_FOUND", "Transaksi tidak ditemukan");
    }
    if (order.status === "paid" || order.status === "dibatalkan") {
      throw new HttpError(409, "INVALID_STATUS", "Transaksi ini sudah selesai");
    }

    const allowed =
      (order.status === "menunggu" && data.status === "proses") ||
      (order.status === "proses" && data.status === "selesai");
    if (!allowed) {
      throw new HttpError(409, "INVALID_STATUS", "Perubahan status tidak valid");
    }

    const paid = await hasOrderPayment(tx, orderId, order.paidAt);
    const nextStatus = data.status === "selesai" && paid ? "paid" : data.status;

    await tx
      .update(orders)
      .set({
        status: nextStatus,
        startedAt: data.status === "proses" ? new Date() : order.startedAt,
        finishedAt: data.status === "selesai" ? new Date() : order.finishedAt,
      })
      .where(eq(orders.id, orderId));

    await tx.insert(auditLogs).values({
      outletId,
      userId: actor.id,
      action: "order.status",
      entity: "order",
      entityId: orderId,
      before: { status: order.status },
      after: { status: nextStatus },
    });
  });

  return getOrder(db, orderId, outletId);
}

export async function addOrderPayment(
  db: AppDatabase,
  orderId: string,
  outletId: string,
  actor: SessionUser,
  input: OrderPaymentInput,
): Promise<OrderView> {
  const parsed = orderPaymentInputSchema.parse(input);

  try {
    await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.outletId, outletId)))
        .limit(1);

      if (!order) {
        throw new HttpError(404, "NOT_FOUND", "Transaksi tidak ditemukan");
      }
      if (order.status === "dibatalkan") {
        throw new HttpError(409, "INVALID_STATUS", "Transaksi sudah dibatalkan");
      }
      if (order.status === "paid") {
        throw new HttpError(409, "ALREADY_PAID", "Transaksi sudah dibayar");
      }
      if (await hasOrderPayment(tx, orderId, order.paidAt)) {
        throw new HttpError(409, "ALREADY_PAID", "Transaksi sudah dibayar");
      }
      if (parsed.startProcess && order.status !== "menunggu") {
        throw new HttpError(
          409,
          "INVALID_STATUS",
          "Transaksi harus berstatus menunggu untuk mulai diproses",
        );
      }

      const payment = await resolvePayment(tx, outletId, order.grandTotal, parsed, actor.id);
      await tx.insert(payments).values({ orderId, ...payment });

      const nextStatus = parsed.startProcess
        ? "proses"
        : order.status === "selesai"
          ? "paid"
          : order.status;

      await tx
        .update(orders)
        .set({
          status: nextStatus,
          paidAt: payment.verifiedAt,
          startedAt: parsed.startProcess ? new Date() : order.startedAt,
        })
        .where(eq(orders.id, orderId));

      await tx.insert(auditLogs).values({
        outletId,
        userId: actor.id,
        action: "order.payment",
        entity: "order",
        entityId: orderId,
        after: {
          method: payment.method,
          amount: payment.amount,
          status: nextStatus,
          started: Boolean(parsed.startProcess),
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "ALREADY_PAID", "Transaksi sudah dibayar");
    }
    throw error;
  }

  return getOrder(db, orderId, outletId);
}

export async function cancelOrder(
  db: AppDatabase,
  orderId: string,
  outletId: string,
  actor: SessionUser,
  input: OrderCancel,
): Promise<OrderView> {
  const data = orderCancelSchema.parse(input);

  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.outletId, outletId)))
      .limit(1);

    if (!order) {
      throw new HttpError(404, "NOT_FOUND", "Transaksi tidak ditemukan");
    }
    if (order.status === "paid" || order.status === "dibatalkan") {
      throw new HttpError(409, "INVALID_STATUS", "Transaksi tidak dapat dibatalkan");
    }
    if (await hasOrderPayment(tx, orderId, order.paidAt)) {
      throw new HttpError(
        409,
        "ALREADY_PAID",
        "Transaksi yang sudah dibayar tidak dapat dibatalkan",
      );
    }

    await tx
      .update(orders)
      .set({
        status: "dibatalkan",
        cancelledReason: data.reason,
        cancelledBy: actor.id,
      })
      .where(eq(orders.id, orderId));

    await tx.insert(auditLogs).values({
      outletId,
      userId: actor.id,
      action: "order.cancel",
      entity: "order",
      entityId: orderId,
      before: { status: order.status },
      after: { status: "dibatalkan", reason: data.reason },
    });
  });

  return getOrder(db, orderId, outletId);
}

export async function getReceipt(db: AppDatabase, token: string): Promise<ReceiptView> {
  // Validasi token UUID sebelum query
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
    throw new HttpError(404, "NOT_FOUND", "Struk tidak ditemukan");
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, token))
    .limit(1);

  if (!order) {
    throw new HttpError(404, "NOT_FOUND", "Struk tidak ditemukan");
  }

  const [View] = await hydrateOrders(db, [order]);
  const [outlet] = await db
    .select()
    .from(outlets)
    .where(eq(outlets.id, order.outletId))
    .limit(1);

  if (!outlet) {
    throw new HttpError(404, "NOT_FOUND", "Outlet tidak ditemukan");
  }

  return {
    order: {
      id: View.id,
      invoiceNo: View.invoiceNo,
      queueNo: View.queueNo,
      businessDate: View.businessDate,
      customerName: View.customerName,
      plate: View.plate,
      vehicleType: View.vehicleType,
      status: View.status,
      grandTotal: View.grandTotal,
      tax: View.tax,
      promoType: View.promoType,
      packageName: View.packageName,
      packagePrice: View.packagePrice,
      addons: View.addons.map((a) => ({
        id: a.id,
        name: a.name,
        qty: a.qty,
        price: a.price,
        subtotal: a.subtotal,
      })),
      payment: View.payment
        ? {
            id: View.payment.id,
            method: View.payment.method,
            amount: View.payment.amount,
            tender: View.payment.tender,
            changeAmount: View.payment.changeAmount,
            bank: View.payment.bank,
            referenceNo: View.payment.referenceNo,
            verifiedAt: View.payment.verifiedAt,
          }
        : null,
      paid: View.paid,
      createdByName: View.createdByName,
    },
    outlet: {
      id: outlet.id,
      name: outlet.name,
      address: outlet.address ?? "",
      phone: outlet.phone ?? "",
      receiptFooter: outlet.receiptFooter ?? "",
      taxPercent: Number(outlet.taxPercent),
    },
    cashierName: View.createdByName,
  };
}
