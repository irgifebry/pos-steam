import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { VehicleType } from "@/lib/types";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID());

const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

// ---------------------------------------------------------------------------
// Better Auth tables
// ---------------------------------------------------------------------------

export const outlets = pgTable("outlets", {
  id: id(),
  name: text("name").notNull(),
  address: text("address"),
  phone: text("phone"),
  receiptFooter: text("receipt_footer"),
  taxPercent: numeric("tax_percent", { precision: 5, scale: 2 }).notNull().default("0"),
  ...timestamps(),
});

export const user = pgTable(
  "user",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    role: text("role").notNull().default("admin"),
    phone: text("phone"),
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "set null" }),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (table) => [check("user_role_valid", sql`${table.role} in ('admin')`)],
);

export const session = pgTable("session", {
  id: id(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  ...timestamps(),
});

export const account = pgTable("account", {
  id: id(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  ...timestamps(),
});

export const verification = pgTable("verification", {
  id: id(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ...timestamps(),
});

// ---------------------------------------------------------------------------
// Domain tables
// ---------------------------------------------------------------------------

export const servicePackages = pgTable(
  "service_packages",
  {
    id: id(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    vehicleType: text("vehicle_type").notNull(),
    price: integer("price").notNull(),
    royaltyPrice: integer("royalty_price"),
    ojolPrice: integer("ojol_price"),
    durationMin: integer("duration_min").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (table) => [
    unique("service_packages_outlet_vehicle_name_unique").on(
      table.outletId,
      table.vehicleType,
      table.name,
    ),
    check(
      "service_packages_vehicle_type_valid",
      sql`${table.vehicleType} in ('motor', 'mobil')`,
    ),
  ],
);

export const addons = pgTable(
  "addons",
  {
    id: id(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    price: integer("price").notNull(),
    unitLabel: text("unit_label").notNull().default("pcs"),
    vehicleTypes: jsonb("vehicle_types")
      .$type<VehicleType[]>()
      .notNull()
      .default(["motor", "mobil"]),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (table) => [unique("addons_outlet_name_unique").on(table.outletId, table.name)],
);

export const banks = pgTable("banks", {
  id: id(),
  outletId: text("outlet_id")
    .notNull()
    .references(() => outlets.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  accountNumber: text("account_number").notNull(),
  accountName: text("account_name").notNull(),
  active: boolean("active").notNull().default(true),
  ...timestamps(),
});

export const customers = pgTable("customers", {
  id: id(),
  outletId: text("outlet_id")
    .notNull()
    .references(() => outlets.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  phone: text("phone"),
  notes: text("notes"),
  ...timestamps(),
});

export const vehicles = pgTable(
  "vehicles",
  {
    id: id(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    customerId: text("customer_id").references(() => customers.id, { onDelete: "set null" }),
    plate: text("plate").notNull(),
    vehicleType: text("vehicle_type").notNull(),
    brand: text("brand"),
    color: text("color"),
    ...timestamps(),
  },
  (table) => [
    // Banyak kendaraan tanpa plat boleh ada per outlet; plat yang terisi tetap unik.
    uniqueIndex("vehicles_outlet_plate_unique")
      .on(table.outletId, table.plate)
      .where(sql`${table.plate} <> ''`),
    check("vehicles_vehicle_type_valid", sql`${table.vehicleType} in ('motor', 'mobil')`),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: id(),
    clientId: text("client_id"),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    invoiceNo: text("invoice_no").notNull(),
    businessDate: date("business_date").notNull().defaultNow(),
    vehicleType: text("vehicle_type").notNull(),
    status: text("status").notNull().default("menunggu"),
    queueSeq: integer("queue_seq").notNull(),
    queuePrefix: text("queue_prefix").notNull(),
    customerId: text("customer_id").references(() => customers.id, { onDelete: "set null" }),
    vehicleId: text("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    plate: text("plate"),
    total: integer("total").notNull().default(0),
    tax: integer("tax").notNull().default(0),
    grandTotal: integer("grand_total").notNull().default(0),
    discount: integer("discount").notNull().default(0),
    promoType: text("promo_type"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    cancelledReason: text("cancelled_reason"),
    cancelledBy: text("cancelled_by").references(() => user.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (table) => [
    unique("orders_outlet_client_unique").on(table.outletId, table.clientId),
    check(
      "orders_status_valid",
      sql`${table.status} in ('menunggu', 'proses', 'selesai', 'paid', 'dibatalkan')`,
    ),
    check(
      "orders_vehicle_type_valid",
      sql`${table.vehicleType} in ('motor', 'mobil')`,
    ),
    check(
      "orders_promo_type_valid",
      sql`${table.promoType} is null or ${table.promoType} in ('royalty', 'ojol')`,
    ),
    unique("orders_outlet_invoice_unique").on(table.outletId, table.invoiceNo),
    unique("orders_outlet_date_type_queue_unique").on(
      table.outletId,
      table.businessDate,
      table.vehicleType,
      table.queueSeq,
    ),
    index("orders_outlet_date_status_idx").on(
      table.outletId,
      table.businessDate,
      table.status,
    ),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: id(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    refId: text("ref_id"),
    nameSnapshot: text("name_snapshot").notNull(),
    priceSnapshot: integer("price_snapshot").notNull(),
    qty: integer("qty").notNull().default(1),
    subtotal: integer("subtotal").notNull(),
    ...timestamps(),
  },
  (table) => [index("order_items_order_idx").on(table.orderId)],
);

export const payments = pgTable("payments", {
  id: id(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  shiftId: text("shift_id").references(() => cashShifts.id, { onDelete: "set null" }),
  method: text("method").notNull(),
  amount: integer("amount").notNull(),
  tender: integer("tender"),
  changeAmount: integer("change_amount"),
  bank: text("bank"),
  referenceNo: text("reference_no"),
  proofUrl: text("proof_url"),
  verifiedBy: text("verified_by").references(() => user.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  ...timestamps(),
}, (table) => [
  unique("payments_order_unique").on(table.orderId),
  index("payments_shift_idx").on(table.shiftId),
  check("payments_method_valid", sql`${table.method} in ('tunai', 'transfer')`),
]);

export const cashShifts = pgTable(
  "cash_shifts",
  {
    id: id(),
    outletId: text("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    openedBy: text("opened_by")
      .notNull()
      .references(() => user.id),
    openingCash: integer("opening_cash").notNull().default(0),
    closedBy: text("closed_by").references(() => user.id, { onDelete: "set null" }),
    closingCash: integer("closing_cash"),
    expectedCash: integer("expected_cash"),
    difference: integer("difference"),
    note: text("note"),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("cash_shifts_outlet_open_unique")
      .on(table.outletId)
      .where(sql`${table.closedBy} is null`),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    outletId: text("outlet_id").references(() => outlets.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ...timestamps(),
  },
  (table) => [
    index("audit_logs_outlet_created_idx").on(table.outletId, table.createdAt.desc()),
    index("audit_logs_entity_idx").on(table.entity, table.entityId),
  ],
);

export type AppDatabase = NodePgDatabase<typeof import("./schema")>;
