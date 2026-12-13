import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase } from "@/lib/db/test-db";
import { auditLogs, outlets, user as userTable } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { getOutlet, listOutlets, updateOutlet } from "./outlets";

describe("outlets", () => {
  let db: AppDatabase;
  let outletId: string;
  let userId: string;

  beforeAll(async () => {
    db = await createTestDatabase();
    const [outlet] = await db
      .insert(outlets)
      .values({ name: "Outlet Awal", address: "Jl. Awal", taxPercent: "0" })
      .returning({ id: outlets.id });
    outletId = outlet.id;

    const [admin] = await db
      .insert(userTable)
      .values({ name: "Admin Uji", email: "admin-outlet@contoh.id", role: "admin", outletId })
      .returning({ id: userTable.id });
    userId = admin.id;
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("memperbarui nama dan pajak outlet", async () => {
    const updated = await updateOutlet(db, outletId, {
      name: "Outlet Baru",
      taxPercent: 11,
    });

    expect(updated.name).toBe("Outlet Baru");
    expect(updated.taxPercent).toBe(11);
    expect(updated.address).toBe("Jl. Awal");
  });

  it("mengembalikan outlet berdasarkan id", async () => {
    const outlet = await getOutlet(db, outletId);
    expect(outlet?.id).toBe(outletId);
    expect(outlet?.taxPercent).toBe(11);
  });

  it("mengembalikan null untuk outlet yang tidak ada", async () => {
    expect(await getOutlet(db, "00000000-0000-0000-0000-000000000000")).toBeNull();
  });

  it("menolak update outlet yang tidak ada", async () => {
    await expect(
      updateOutlet(db, "00000000-0000-0000-0000-000000000000", { name: "X" }),
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("mendaftar seluruh outlet", async () => {
    const rows = await listOutlets(db);
    expect(rows).toHaveLength(1);
  });

  it("mencatat audit outlet.update dengan before dan after", async () => {
    await updateOutlet(db, outletId, { name: "Outlet Audit", taxPercent: 3 }, userId);

    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, outletId));
    const log = logs.find((entry) => entry.action === "outlet.update" && entry.userId === userId);
    expect(log).toMatchObject({
      outletId,
      userId,
      entity: "outlet",
      entityId: outletId,
    });
    expect(log?.before).toMatchObject({ name: "Outlet Baru", taxPercent: 11 });
    expect(log?.after).toMatchObject({ name: "Outlet Audit", taxPercent: 3, address: "Jl. Awal" });
  });
});
