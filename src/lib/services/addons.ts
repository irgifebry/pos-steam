import { and, asc, eq } from "drizzle-orm";
import { addons, auditLogs } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { HttpError, isUniqueViolation } from "@/lib/http";
import { addonInputSchema, addonUpdateSchema } from "@/lib/schemas";
import type { AddonInput, AddonUpdate, VehicleType } from "@/lib/types";

export type Addon = {
  id: string;
  outletId: string;
  name: string;
  price: number;
  unitLabel: string;
  vehicleTypes: VehicleType[];
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type AddonRow = typeof addons.$inferSelect;
type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

function toDomain(row: AddonRow): Addon {
  return {
    ...row,
    vehicleTypes: row.vehicleTypes as VehicleType[],
  };
}

function auditSnapshot(row: AddonRow) {
  return {
    name: row.name,
    price: row.price,
    unitLabel: row.unitLabel,
    vehicleTypes: row.vehicleTypes,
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
    entity: "addon",
    entityId: entry.entityId,
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
}

export async function listAddons(
  db: AppDatabase,
  opts: { outletId?: string; vehicleType?: VehicleType; includeInactive?: boolean } = {},
): Promise<Addon[]> {
  const filters = [
    opts.outletId ? eq(addons.outletId, opts.outletId) : undefined,
    opts.includeInactive ? undefined : eq(addons.active, true),
  ].filter((filter) => filter !== undefined);

  const rows = await db
    .select()
    .from(addons)
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(asc(addons.name));

  const mapped = rows.map(toDomain);
  if (!opts.vehicleType) return mapped;
  return mapped.filter((row) => row.vehicleTypes.includes(opts.vehicleType as VehicleType));
}

export async function createAddon(
  db: AppDatabase,
  outletId: string,
  input: AddonInput,
  actorId?: string,
): Promise<Addon> {
  const data = addonInputSchema.parse(input);
  if (!outletId) {
    throw new HttpError(400, "OUTLET_REQUIRED", "Pengguna belum terhubung ke outlet");
  }

  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(addons)
        .values({ ...data, outletId })
        .returning();
      await recordAudit(tx, {
        outletId,
        userId: actorId ?? null,
        action: "addon.create",
        entityId: row.id,
        after: auditSnapshot(row),
      });
      return toDomain(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "DUPLICATE", "Add-on dengan nama itu sudah ada");
    }
    throw error;
  }
}

export async function updateAddon(
  db: AppDatabase,
  id: string,
  inputOrOutlet: AddonUpdate | string | undefined,
  inputMaybe?: AddonUpdate | string,
  actorIdArg?: string,
): Promise<Addon> {
  // Backward-compatible: (db, id, input[, actorId]) or (db, id, outletId, input[, actorId])
  let outletId: string | undefined;
  let input: AddonUpdate;
  let actorId: string | undefined;
  if (typeof inputMaybe === "string") {
    input = inputOrOutlet as AddonUpdate;
    actorId = inputMaybe;
  } else if (inputMaybe !== undefined) {
    outletId = inputOrOutlet as string | undefined;
    input = inputMaybe;
    actorId = actorIdArg;
  } else {
    input = inputOrOutlet as AddonUpdate;
  }
  const data = addonUpdateSchema.parse(input);

  const values: Partial<typeof addons.$inferInsert> = {};
  if (data.name !== undefined) values.name = data.name;
  if (data.price !== undefined) values.price = data.price;
  if (data.unitLabel !== undefined) values.unitLabel = data.unitLabel;
  if (data.vehicleTypes !== undefined) values.vehicleTypes = data.vehicleTypes;
  if (data.active !== undefined) values.active = data.active;

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(addons)
        .where(
          outletId
            ? and(eq(addons.id, id), eq(addons.outletId, outletId))
            : eq(addons.id, id),
        )
        .limit(1);
      if (!existing) {
        throw new HttpError(404, "NOT_FOUND", "Add-on tidak ditemukan");
      }
      if (Object.keys(values).length === 0) {
        return toDomain(existing);
      }

      const [row] = await tx
        .update(addons)
        .set(values)
        .where(
          outletId
            ? and(eq(addons.id, id), eq(addons.outletId, outletId))
            : eq(addons.id, id),
        )
        .returning();

      await recordAudit(tx, {
        outletId: existing.outletId,
        userId: actorId ?? null,
        action: "addon.update",
        entityId: row.id,
        before: auditSnapshot(existing),
        after: auditSnapshot(row),
      });
      return toDomain(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "DUPLICATE", "Add-on dengan nama itu sudah ada");
    }
    throw error;
  }
}

export async function deactivateAddon(
  db: AppDatabase,
  id: string,
  outletId?: string,
  actorId?: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(addons)
      .where(
        outletId
          ? and(eq(addons.id, id), eq(addons.outletId, outletId))
          : eq(addons.id, id),
      )
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Add-on tidak ditemukan");
    }
    if (!existing.active) return;

    const [row] = await tx
      .update(addons)
      .set({ active: false })
      .where(eq(addons.id, id))
      .returning();
    if (!row) {
      throw new HttpError(404, "NOT_FOUND", "Add-on tidak ditemukan");
    }

    await recordAudit(tx, {
      outletId: existing.outletId,
      userId: actorId ?? null,
      action: "addon.deactivate",
      entityId: row.id,
      before: auditSnapshot(existing),
      after: auditSnapshot(row),
    });
  });
}
