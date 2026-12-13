import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDatabase } from "./test-db";
import { outlets, servicePackages, user as userTable } from "./schema";
import type { AppDatabase } from "./schema";

describe("migrasi skema", () => {
  let db: AppDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("membuat seluruh 15 tabel yang diharapkan", async () => {
    const result = await db.execute<{ table_name: string }>(
      sql`select table_name from information_schema.tables where table_schema = 'public'`,
    );
    const names = result.rows.map((row) => row.table_name).sort();
    expect(names).toEqual(
      [
        "account",
        "addons",
        "audit_logs",
        "banks",
        "cash_shifts",
        "customers",
        "order_items",
        "orders",
        "outlets",
        "payments",
        "service_packages",
        "session",
        "user",
        "verification",
        "vehicles",
      ].sort(),
    );
  });

  it("membuat unique constraint komposit pada service_packages", async () => {
    const result = await db.execute(
      sql`select constraint_name from information_schema.table_constraints where table_name = 'service_packages' and constraint_type = 'UNIQUE'`,
    );
    expect(result.rows.length).toBeGreaterThan(0);
  });

  it("menolak nilai teks di luar daftar valid lewat CHECK constraint", async () => {
    await expect(
      db.insert(userTable).values({ name: "X", email: "x@check.id", role: "kasir" }),
    ).rejects.toThrow();

    const [outlet] = await db
      .insert(outlets)
      .values({ name: "Outlet Check" })
      .returning({ id: outlets.id });
    await expect(
      db.insert(servicePackages).values({
        outletId: outlet.id,
        name: "Paket Aneh",
        vehicleType: "truk",
        price: 1000,
        durationMin: 0,
      }),
    ).rejects.toThrow();
  });

  it("membuat index jalur panas dan EXPLAIN memakainya", async () => {
    const idxResult = await db.execute<{ indexname: string }>(
      sql`select indexname from pg_indexes where schemaname = 'public'`,
    );
    const names = idxResult.rows.map((row) => row.indexname);
    expect(names).toEqual(
      expect.arrayContaining([
        "order_items_order_idx",
        "audit_logs_outlet_created_idx",
        "audit_logs_entity_idx",
        "orders_outlet_date_status_idx",
      ]),
    );

    const plans = await db.transaction(async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      const itemPlan = await tx.execute<{ "QUERY PLAN": string }>(
        sql`explain select * from order_items where order_id = 'ord-1'`,
      );
      const auditOutletPlan = await tx.execute<{ "QUERY PLAN": string }>(
        sql`explain select * from audit_logs where outlet_id = 'out-1' order by created_at desc limit 50`,
      );
      const auditEntityPlan = await tx.execute<{ "QUERY PLAN": string }>(
        sql`explain select * from audit_logs where entity = 'order' and entity_id = 'ord-1'`,
      );
      const ordersPlan = await tx.execute<{ "QUERY PLAN": string }>(
        sql`explain select * from orders where outlet_id = 'out-1' and business_date = '2026-12-13' and status = 'menunggu'`,
      );

      return {
        item: itemPlan.rows.map((r) => r["QUERY PLAN"]).join("\n"),
        auditOutlet: auditOutletPlan.rows.map((r) => r["QUERY PLAN"]).join("\n"),
        auditEntity: auditEntityPlan.rows.map((r) => r["QUERY PLAN"]).join("\n"),
        orders: ordersPlan.rows.map((r) => r["QUERY PLAN"]).join("\n"),
      };
    });

    expect(plans.item).toContain("order_items_order_idx");
    expect(plans.auditOutlet).toContain("audit_logs_outlet_created_idx");
    expect(plans.auditEntity).toContain("audit_logs_entity_idx");
    // Planner boleh memakai index khusus tanggal/status atau unique index
    // (outlet_id, client_id); keduanya sama-sama index berawalan outlet_id.
    expect(
      plans.orders.includes("orders_outlet_date_status_idx") ||
        plans.orders.includes("orders_outlet_client_unique"),
    ).toBe(true);
  });
});
