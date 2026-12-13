import { asc, eq } from "drizzle-orm";
import { auditLogs, outlets } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { HttpError } from "@/lib/http";
import { outletUpdateSchema } from "@/lib/schemas";
import type { OutletUpdate } from "@/lib/types";

export type Outlet = {
  id: string;
  name: string;
  address: string;
  phone: string;
  receiptFooter: string;
  taxPercent: number;
  createdAt: Date;
  updatedAt: Date;
};

type OutletRow = typeof outlets.$inferSelect;
type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

function toDomain(row: OutletRow): Outlet {
  return {
    ...row,
    address: row.address ?? "",
    phone: row.phone ?? "",
    receiptFooter: row.receiptFooter ?? "",
    taxPercent: Number(row.taxPercent),
  };
}

function auditSnapshot(row: OutletRow) {
  return {
    name: row.name,
    address: row.address ?? "",
    phone: row.phone ?? "",
    receiptFooter: row.receiptFooter ?? "",
    taxPercent: Number(row.taxPercent),
  };
}

async function recordAudit(
  tx: Tx,
  entry: {
    outletId: string;
    userId: string | null;
    action: string;
    entityId: string;
    before?: unknown;
    after?: unknown;
  },
): Promise<void> {
  await tx.insert(auditLogs).values({
    outletId: entry.outletId,
    userId: entry.userId,
    action: entry.action,
    entity: "outlet",
    entityId: entry.entityId,
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
}

export async function listOutlets(db: AppDatabase, outletId?: string): Promise<Outlet[]> {
  const rows = outletId
    ? await db.select().from(outlets).where(eq(outlets.id, outletId)).orderBy(asc(outlets.name))
    : await db.select().from(outlets).orderBy(asc(outlets.name));
  return rows.map(toDomain);
}

export async function getOutlet(db: AppDatabase, id: string): Promise<Outlet | null> {
  const [row] = await db.select().from(outlets).where(eq(outlets.id, id)).limit(1);
  return row ? toDomain(row) : null;
}

export async function updateOutlet(
  db: AppDatabase,
  id: string,
  input: OutletUpdate,
  actorId?: string,
): Promise<Outlet> {
  const data = outletUpdateSchema.parse(input);

  const values: Partial<typeof outlets.$inferInsert> = {};
  if (data.name !== undefined) values.name = data.name;
  if (data.address !== undefined) values.address = data.address;
  if (data.phone !== undefined) values.phone = data.phone;
  if (data.receiptFooter !== undefined) values.receiptFooter = data.receiptFooter;
  if (data.taxPercent !== undefined) values.taxPercent = String(data.taxPercent);

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(outlets).where(eq(outlets.id, id)).limit(1);
    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Outlet tidak ditemukan");
    }
    if (Object.keys(values).length === 0) {
      return toDomain(existing);
    }

    const [row] = await tx.update(outlets).set(values).where(eq(outlets.id, id)).returning();

    await recordAudit(tx, {
      outletId: id,
      userId: actorId ?? null,
      action: "outlet.update",
      entityId: row.id,
      before: auditSnapshot(existing),
      after: auditSnapshot(row),
    });
    return toDomain(row);
  });
}
