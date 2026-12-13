import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { orderItems, orders, payments, user as userTable, vehicles } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import type { VehicleType } from "@/lib/types";
import { jakartaDate, type PromoType } from "./orders";

export type ReportTransaction = {
  id: string;
  invoiceNo: string;
  date: string;
  queueNo: string;
  vehicleType: VehicleType;
  vehicleName: string;
  paymentMethod: "Tunai" | "Transfer";
  proofUrl: string | null;
  bank: string | null;
  tender: number | null;
  changeAmount: number | null;
  discount: number;
  tax: number;
  promoType: PromoType | null;
  packageSubtotal: number;
  packageName: string;
  addons: { name: string; price: number; qty: number; subtotal: number }[];
  admin: string;
  total: number;
  customerName: string;
  customerPhone: string;
  plate: string;
};

export type TodayDashboardView = {
  date: string;
  totalRevenue: number;
  totalTransactions: number;
  averageTicket: number;
  cashRevenue: number;
  transferRevenue: number;
  motorCount: number;
  mobilCount: number;
};

export type OmzetReportItem = {
  period: string;
  revenue: number;
  count: number;
  cash: number;
  transfer: number;
};

export type OmzetReport = {
  totalRevenue: number;
  totalTransactions: number;
  items: OmzetReportItem[];
};

export type PackageReportRow = {
  packageName: string;
  count: number;
  total: number;
};

export type PaymentMethodReportRow = {
  paymentMethod: "Tunai" | "Transfer";
  count: number;
  total: number;
};

export type AddonReportRow = {
  addonName: string;
  qty: number;
  count: number;
  total: number;
};

type ReportFilterOpts = {
  vehicleType?: VehicleType;
  paymentMethod?: "Tunai" | "Transfer";
};

function paidReportFilters(
  outletId: string,
  from: string,
  to: string,
  opts: ReportFilterOpts = {},
) {
  return [
    eq(orders.outletId, outletId),
    gte(orders.businessDate, from),
    lte(orders.businessDate, to),
    ne(orders.status, "dibatalkan"),
    opts.vehicleType ? eq(orders.vehicleType, opts.vehicleType) : undefined,
    opts.paymentMethod === "Transfer"
      ? eq(payments.method, "transfer")
      : opts.paymentMethod === "Tunai"
        ? ne(payments.method, "transfer")
        : undefined,
  ].filter((filter) => filter !== undefined);
}

export async function countReportTransactions(
  db: AppDatabase,
  outletId: string,
  from: string,
  to: string,
  opts: ReportFilterOpts = {},
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .innerJoin(payments, eq(payments.orderId, orders.id))
    .where(and(...paidReportFilters(outletId, from, to, opts)));
  return Number(row?.count ?? 0);
}

export async function listReportTransactions(
  db: AppDatabase,
  outletId: string,
  from: string,
  to: string,
  opts: ReportFilterOpts & { limit?: number; offset?: number } = {},
): Promise<ReportTransaction[]> {
  const baseQuery = db
    .select({
      id: orders.id,
      invoiceNo: orders.invoiceNo,
      businessDate: orders.businessDate,
      queuePrefix: orders.queuePrefix,
      queueSeq: orders.queueSeq,
      vehicleType: orders.vehicleType,
      grandTotal: orders.grandTotal,
      discount: orders.discount,
      tax: orders.tax,
      promoType: orders.promoType,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      plate: orders.plate,
      vehicleBrand: vehicles.brand,
      paymentMethod: payments.method,
      proofUrl: payments.proofUrl,
      bank: payments.bank,
      tender: payments.tender,
      changeAmount: payments.changeAmount,
      adminName: userTable.name,
    })
    .from(orders)
    .innerJoin(payments, eq(payments.orderId, orders.id))
    .leftJoin(vehicles, eq(vehicles.id, orders.vehicleId))
    .leftJoin(userTable, eq(userTable.id, orders.createdBy))
    .where(and(...paidReportFilters(outletId, from, to, opts)))
    .orderBy(
      desc(orders.businessDate),
      sql`(case when split_part(${orders.invoiceNo}, '-', 3) ~ '^[0-9]+$' then split_part(${orders.invoiceNo}, '-', 3)::int else 0 end) desc`,
      desc(orders.invoiceNo),
    );

  const rows =
    opts.limit !== undefined
      ? await baseQuery.limit(opts.limit).offset(opts.offset ?? 0)
      : await baseQuery;

  if (rows.length === 0) return [];

  const orderIds = rows.map((row) => row.id);
  const itemRows: Array<typeof orderItems.$inferSelect> = [];
  const chunkSize = 1000;
  for (let start = 0; start < orderIds.length; start += chunkSize) {
    const chunk = await db
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, orderIds.slice(start, start + chunkSize)))
      .orderBy(asc(orderItems.createdAt));
    itemRows.push(...chunk);
  }

  const itemsByOrder = new Map<string, Array<typeof orderItems.$inferSelect>>();
  for (const item of itemRows) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }

  return rows.map((row) => {
    const orderItemRows = itemsByOrder.get(row.id) ?? [];
    const packageItem = orderItemRows.find((item) => item.kind === "package");
    const paymentMethod: "Tunai" | "Transfer" =
      row.paymentMethod === "transfer" ? "Transfer" : "Tunai";

    return {
      id: row.id,
      invoiceNo: row.invoiceNo,
      date: row.businessDate,
      queueNo: `${row.queuePrefix}-${String(row.queueSeq).padStart(3, "0")}`,
      vehicleType: row.vehicleType as VehicleType,
      vehicleName: row.vehicleBrand ?? "",
      paymentMethod,
      proofUrl: row.proofUrl ?? null,
      bank: row.bank ?? null,
      tender: row.tender ?? null,
      changeAmount: row.changeAmount ?? null,
      discount: row.discount ?? 0,
      tax: row.tax ?? 0,
      promoType: (row.promoType as PromoType | null) ?? null,
      packageSubtotal: packageItem?.subtotal ?? 0,
      packageName: packageItem?.nameSnapshot ?? "Paket",
      addons: orderItemRows
        .filter((item) => item.kind === "addon")
        .map((addon) => ({
          name: addon.nameSnapshot,
          price: addon.priceSnapshot,
          qty: addon.qty,
          subtotal: addon.subtotal,
        })),
      admin: row.adminName ?? "Kasir",
      total: row.grandTotal,
      customerName: row.customerName ?? "Pelanggan",
      customerPhone: row.customerPhone ?? "",
      plate: row.plate ?? "",
    };
  });
}

export async function getTodayDashboard(
  db: AppDatabase,
  outletId: string,
): Promise<TodayDashboardView> {
  const today = jakartaDate();
  const [row] = await db
    .select({
      totalTransactions: sql<number>`count(*)::int`,
      totalRevenue: sql<number>`coalesce(sum(${orders.grandTotal}), 0)`,
      cashRevenue: sql<number>`coalesce(sum(case when ${payments.method} <> 'transfer' then ${orders.grandTotal} else 0 end), 0)`,
      transferRevenue: sql<number>`coalesce(sum(case when ${payments.method} = 'transfer' then ${orders.grandTotal} else 0 end), 0)`,
      motorCount: sql<number>`coalesce(sum(case when ${orders.vehicleType} <> 'mobil' then 1 else 0 end), 0)::int`,
      mobilCount: sql<number>`coalesce(sum(case when ${orders.vehicleType} = 'mobil' then 1 else 0 end), 0)::int`,
    })
    .from(orders)
    .innerJoin(payments, eq(payments.orderId, orders.id))
    .where(and(...paidReportFilters(outletId, today, today)));

  const totalTransactions = Number(row?.totalTransactions ?? 0);
  const totalRevenue = Number(row?.totalRevenue ?? 0);

  return {
    date: today,
    totalRevenue,
    totalTransactions,
    averageTicket: totalTransactions > 0 ? Math.round(totalRevenue / totalTransactions) : 0,
    cashRevenue: Number(row?.cashRevenue ?? 0),
    transferRevenue: Number(row?.transferRevenue ?? 0),
    motorCount: Number(row?.motorCount ?? 0),
    mobilCount: Number(row?.mobilCount ?? 0),
  };
}

export async function getOmzetReport(
  db: AppDatabase,
  outletId: string,
  from: string,
  to: string,
  groupBy: "day" | "week" | "month" = "day",
): Promise<OmzetReport> {
  const periodExpr =
    groupBy === "month"
      ? sql<string>`left(${orders.businessDate}::text, 7)`
      : groupBy === "week"
        ? sql<string>`date_trunc('week', ${orders.businessDate}::timestamp)::date::text`
        : sql<string>`${orders.businessDate}::text`;

  const rows = await db
    .select({
      period: periodExpr,
      revenue: sql<number>`coalesce(sum(${orders.grandTotal}), 0)`,
      count: sql<number>`count(*)::int`,
      cash: sql<number>`coalesce(sum(case when ${payments.method} <> 'transfer' then ${orders.grandTotal} else 0 end), 0)`,
      transfer: sql<number>`coalesce(sum(case when ${payments.method} = 'transfer' then ${orders.grandTotal} else 0 end), 0)`,
    })
    .from(orders)
    .innerJoin(payments, eq(payments.orderId, orders.id))
    .where(and(...paidReportFilters(outletId, from, to)))
    .groupBy(periodExpr)
    .orderBy(asc(periodExpr));

  const items: OmzetReportItem[] = rows.map((row) => ({
    period: row.period,
    revenue: Number(row.revenue ?? 0),
    count: Number(row.count ?? 0),
    cash: Number(row.cash ?? 0),
    transfer: Number(row.transfer ?? 0),
  }));

  return {
    totalRevenue: items.reduce((sum, item) => sum + item.revenue, 0),
    totalTransactions: items.reduce((sum, item) => sum + item.count, 0),
    items,
  };
}

export async function getPackageReport(
  db: AppDatabase,
  outletId: string,
  from: string,
  to: string,
): Promise<PackageReportRow[]> {
  const packageNameExpr = sql<string>`coalesce(${orderItems.nameSnapshot}, 'Paket')`;
  const totalExpr = sql<number>`coalesce(sum(${orders.grandTotal}), 0)`;

  const rows = await db
    .select({
      packageName: packageNameExpr,
      count: sql<number>`count(*)::int`,
      total: totalExpr,
    })
    .from(orders)
    .innerJoin(payments, eq(payments.orderId, orders.id))
    .leftJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.kind, "package")),
    )
    .where(and(...paidReportFilters(outletId, from, to)))
    .groupBy(packageNameExpr)
    .orderBy(desc(totalExpr));

  return rows.map((row) => ({
    packageName: row.packageName,
    count: Number(row.count ?? 0),
    total: Number(row.total ?? 0),
  }));
}

export async function getPaymentMethodReport(
  db: AppDatabase,
  outletId: string,
  from: string,
  to: string,
): Promise<PaymentMethodReportRow[]> {
  const methodExpr = sql<"Tunai" | "Transfer">`case when ${payments.method} = 'transfer' then 'Transfer' else 'Tunai' end`;
  const totalExpr = sql<number>`coalesce(sum(${orders.grandTotal}), 0)`;

  const rows = await db
    .select({
      paymentMethod: methodExpr,
      count: sql<number>`count(*)::int`,
      total: totalExpr,
    })
    .from(orders)
    .innerJoin(payments, eq(payments.orderId, orders.id))
    .where(and(...paidReportFilters(outletId, from, to)))
    .groupBy(methodExpr)
    .orderBy(desc(totalExpr));

  return rows.map((row) => ({
    paymentMethod: row.paymentMethod,
    count: Number(row.count ?? 0),
    total: Number(row.total ?? 0),
  }));
}

export async function getAddonReport(
  db: AppDatabase,
  outletId: string,
  from: string,
  to: string,
): Promise<AddonReportRow[]> {
  const totalExpr = sql<number>`coalesce(sum(${orderItems.subtotal}), 0)`;

  const rows = await db
    .select({
      addonName: orderItems.nameSnapshot,
      qty: sql<number>`coalesce(sum(${orderItems.qty}), 0)::int`,
      count: sql<number>`count(*)::int`,
      total: totalExpr,
    })
    .from(orders)
    .innerJoin(payments, eq(payments.orderId, orders.id))
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.kind, "addon")),
    )
    .where(and(...paidReportFilters(outletId, from, to)))
    .groupBy(orderItems.nameSnapshot)
    .orderBy(desc(totalExpr));

  return rows.map((row) => ({
    addonName: row.addonName,
    qty: Number(row.qty ?? 0),
    count: Number(row.count ?? 0),
    total: Number(row.total ?? 0),
  }));
}

export async function getCashReportTotal(
  db: AppDatabase,
  outletId: string,
  date: string,
): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${orders.grandTotal}), 0)` })
    .from(orders)
    .innerJoin(payments, eq(payments.orderId, orders.id))
    .where(and(...paidReportFilters(outletId, date, date, { paymentMethod: "Tunai" })));

  return Number(row?.total ?? 0);
}
