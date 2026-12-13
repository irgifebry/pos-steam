import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase } from "@/lib/db/test-db";
import { auditLogs, outlets, user as userTable } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { createBank, deactivateBank, listBanks, updateBank } from "./banks";

describe("banks", () => {
  let db: AppDatabase;
  let outletId: string;
  let userId: string;

  beforeAll(async () => {
    db = await createTestDatabase();
    const [outlet] = await db
      .insert(outlets)
      .values({ name: "Outlet Uji" })
      .returning({ id: outlets.id });
    outletId = outlet.id;

    const [admin] = await db
      .insert(userTable)
      .values({ name: "Admin Uji", email: "admin-bank@contoh.id", role: "admin", outletId })
      .returning({ id: userTable.id });
    userId = admin.id;
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("menyimpan bank beserta nomor rekening", async () => {
    const bank = await createBank(db, outletId, {
      name: "BCA",
      accountNumber: "1234567890",
      accountName: "Cuci Steam Bersama",
      active: true,
    });

    expect(bank.name).toBe("BCA");
    expect(bank.accountNumber).toBe("1234567890");
    expect(bank.accountName).toBe("Cuci Steam Bersama");
    expect(bank.active).toBe(true);
  });

  it("memperbarui sebagian data bank", async () => {
    const bank = await createBank(db, outletId, {
      name: "BRI",
      accountNumber: "111",
      accountName: "Outlet",
      active: true,
    });

    const updated = await updateBank(db, bank.id, { accountNumber: "222" });
    expect(updated.accountNumber).toBe("222");
    expect(updated.name).toBe("BRI");
  });

  it("hanya menampilkan bank aktif", async () => {
    const bank = await createBank(db, outletId, {
      name: "Mandiri",
      accountNumber: "333",
      accountName: "Outlet",
      active: true,
    });
    await updateBank(db, bank.id, { active: false });

    const rows = await listBanks(db, outletId);
    expect(rows.some((row) => row.id === bank.id)).toBe(false);
    expect(rows.length).toBe(2);
  });

  it("mencatat audit create, update, dan deactivate bank tanpa nomor rekening", async () => {
    const created = await createBank(
      db,
      outletId,
      {
        name: "Audit Bank",
        accountNumber: "999888777",
        accountName: "Outlet Audit",
        active: true,
      },
      userId,
    );

    const updated = await updateBank(db, created.id, { accountName: "Outlet Audit Baru" }, outletId, userId);
    expect(updated.accountName).toBe("Outlet Audit Baru");

    await deactivateBank(db, created.id, outletId, userId);

    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, created.id));
    const byAction = new Map(logs.map((log) => [log.action, log]));
    expect(byAction.get("bank.create")).toMatchObject({
      outletId,
      userId,
      entity: "bank",
      entityId: created.id,
      before: null,
    });
    expect(byAction.get("bank.create")?.after).toMatchObject({ name: "Audit Bank", accountName: "Outlet Audit", active: true });
    expect(byAction.get("bank.update")?.before).toMatchObject({ accountName: "Outlet Audit" });
    expect(byAction.get("bank.update")?.after).toMatchObject({ accountName: "Outlet Audit Baru" });
    expect(byAction.get("bank.deactivate")?.before).toMatchObject({ active: true });
    expect(byAction.get("bank.deactivate")?.after).toMatchObject({ active: false });
    expect(JSON.stringify(logs.map((log) => log.after))).not.toContain("999888777");
  });
});
