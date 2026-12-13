import { and, asc, eq } from "drizzle-orm";
import { auditLogs, banks } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { HttpError } from "@/lib/http";
import { bankInputSchema, bankUpdateSchema } from "@/lib/schemas";
import type { BankInput, BankUpdate } from "@/lib/types";

export type Bank = {
  id: string;
  outletId: string;
  name: string;
  accountNumber: string;
  accountName: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type BankRow = typeof banks.$inferSelect;
type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

function toDomain(row: BankRow): Bank {
  return row;
}

function auditSnapshot(row: BankRow) {
  // accountNumber sengaja tidak ikut snapshot audit.
  return {
    name: row.name,
    accountName: row.accountName,
    active: row.active,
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
    entity: "bank",
    entityId: entry.entityId,
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
}

export async function listBanks(
  db: AppDatabase,
  outletId: string,
  opts: { includeInactive?: boolean } = {},
): Promise<Bank[]> {
  const filters = [
    eq(banks.outletId, outletId),
    opts.includeInactive ? undefined : eq(banks.active, true),
  ].filter((filter) => filter !== undefined);

  const rows = await db
    .select()
    .from(banks)
    .where(and(...filters))
    .orderBy(asc(banks.name));
  return rows.map(toDomain);
}

export async function createBank(
  db: AppDatabase,
  outletId: string,
  input: BankInput,
  actorId?: string,
): Promise<Bank> {
  const data = bankInputSchema.parse(input);
  if (!outletId) {
    throw new HttpError(400, "OUTLET_REQUIRED", "Pengguna belum terhubung ke outlet");
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(banks)
      .values({ ...data, outletId })
      .returning();
    await recordAudit(tx, {
      outletId,
      userId: actorId ?? null,
      action: "bank.create",
      entityId: row.id,
      after: auditSnapshot(row),
    });
    return toDomain(row);
  });
}

export async function updateBank(
  db: AppDatabase,
  id: string,
  input: BankUpdate,
  outletId?: string,
  actorId?: string,
): Promise<Bank> {
  const data = bankUpdateSchema.parse(input);

  const values: Partial<typeof banks.$inferInsert> = {};
  if (data.name !== undefined) values.name = data.name;
  if (data.accountNumber !== undefined) values.accountNumber = data.accountNumber;
  if (data.accountName !== undefined) values.accountName = data.accountName;
  if (data.active !== undefined) values.active = data.active;

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(banks)
      .where(
        outletId
          ? and(eq(banks.id, id), eq(banks.outletId, outletId))
          : eq(banks.id, id),
      )
      .limit(1);
    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Bank tidak ditemukan");
    }
    if (Object.keys(values).length === 0) {
      return toDomain(existing);
    }

    const [row] = await tx
      .update(banks)
      .set(values)
      .where(
        outletId
          ? and(eq(banks.id, id), eq(banks.outletId, outletId))
          : eq(banks.id, id),
      )
      .returning();
    if (!row) {
      throw new HttpError(404, "NOT_FOUND", "Bank tidak ditemukan");
    }

    await recordAudit(tx, {
      outletId: existing.outletId,
      userId: actorId ?? null,
      action: "bank.update",
      entityId: row.id,
      before: auditSnapshot(existing),
      after: auditSnapshot(row),
    });
    return toDomain(row);
  });
}

export async function deactivateBank(
  db: AppDatabase,
  id: string,
  outletId?: string,
  actorId?: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(banks)
      .where(
        outletId
          ? and(eq(banks.id, id), eq(banks.outletId, outletId))
          : eq(banks.id, id),
      )
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Bank tidak ditemukan");
    }
    if (!existing.active) return;

    const [row] = await tx
      .update(banks)
      .set({ active: false })
      .where(eq(banks.id, id))
      .returning();
    if (!row) {
      throw new HttpError(404, "NOT_FOUND", "Bank tidak ditemukan");
    }

    await recordAudit(tx, {
      outletId: existing.outletId,
      userId: actorId ?? null,
      action: "bank.deactivate",
      entityId: row.id,
      before: auditSnapshot(existing),
      after: auditSnapshot(row),
    });
  });
}
