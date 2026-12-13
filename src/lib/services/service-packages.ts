import { and, asc, eq } from "drizzle-orm";
import { auditLogs, servicePackages } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { HttpError, isUniqueViolation } from "@/lib/http";
import { servicePackageInputSchema, servicePackageUpdateSchema } from "@/lib/schemas";
import type { ServicePackageInput, ServicePackageUpdate, VehicleType } from "@/lib/types";

export type ServicePackage = {
  id: string;
  outletId: string;
  name: string;
  vehicleType: VehicleType;
  price: number;
  royaltyPrice: number | null;
  ojolPrice: number | null;
  durationMin: number;
  description: string;
  sortOrder: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type ServicePackageRow = typeof servicePackages.$inferSelect;
type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

function toDomain(row: ServicePackageRow): ServicePackage {
  return {
    ...row,
    vehicleType: row.vehicleType as VehicleType,
    description: row.description ?? "",
  };
}

function auditSnapshot(row: ServicePackageRow) {
  return {
    name: row.name,
    vehicleType: row.vehicleType,
    price: row.price,
    royaltyPrice: row.royaltyPrice,
    ojolPrice: row.ojolPrice,
    durationMin: row.durationMin,
    description: row.description ?? "",
    sortOrder: row.sortOrder,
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
    entity: "service_package",
    entityId: entry.entityId,
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
}

export async function listServicePackages(
  db: AppDatabase,
  opts: { outletId?: string; vehicleType?: VehicleType; includeInactive?: boolean } = {},
): Promise<ServicePackage[]> {
  const filters = [
    opts.outletId ? eq(servicePackages.outletId, opts.outletId) : undefined,
    opts.vehicleType ? eq(servicePackages.vehicleType, opts.vehicleType) : undefined,
    opts.includeInactive ? undefined : eq(servicePackages.active, true),
  ].filter((filter) => filter !== undefined);

  const rows = await db
    .select()
    .from(servicePackages)
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(asc(servicePackages.sortOrder), asc(servicePackages.name));

  return rows.map(toDomain);
}

export async function createServicePackage(
  db: AppDatabase,
  outletId: string,
  input: ServicePackageInput,
  actorId?: string,
): Promise<ServicePackage> {
  const data = servicePackageInputSchema.parse(input);
  if (!outletId) {
    throw new HttpError(400, "OUTLET_REQUIRED", "Pengguna belum terhubung ke outlet");
  }

  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(servicePackages)
        .values({ ...data, outletId })
        .returning();
      await recordAudit(tx, {
        outletId,
        userId: actorId ?? null,
        action: "package.create",
        entityId: row.id,
        after: auditSnapshot(row),
      });
      return toDomain(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "DUPLICATE", "Paket dengan nama itu sudah ada");
    }
    throw error;
  }
}

export async function updateServicePackage(
  db: AppDatabase,
  id: string,
  inputOrOutlet: ServicePackageUpdate | string | undefined,
  inputMaybe?: ServicePackageUpdate | string,
  actorIdArg?: string,
): Promise<ServicePackage> {
  // Backward-compatible: (db, id, input[, actorId]) or (db, id, outletId, input[, actorId])
  let outletId: string | undefined;
  let input: ServicePackageUpdate;
  let actorId: string | undefined;
  if (typeof inputMaybe === "string") {
    input = inputOrOutlet as ServicePackageUpdate;
    actorId = inputMaybe;
  } else if (inputMaybe !== undefined) {
    outletId = inputOrOutlet as string | undefined;
    input = inputMaybe;
    actorId = actorIdArg;
  } else {
    input = inputOrOutlet as ServicePackageUpdate;
  }
  const data = servicePackageUpdateSchema.parse(input);

  const values: Partial<typeof servicePackages.$inferInsert> = {};
  if (data.name !== undefined) values.name = data.name;
  if (data.vehicleType !== undefined) values.vehicleType = data.vehicleType;
  if (data.price !== undefined) values.price = data.price;
  if (data.royaltyPrice !== undefined) values.royaltyPrice = data.royaltyPrice;
  if (data.ojolPrice !== undefined) values.ojolPrice = data.ojolPrice;
  if (data.durationMin !== undefined) values.durationMin = data.durationMin;
  if (data.description !== undefined) values.description = data.description;
  if (data.sortOrder !== undefined) values.sortOrder = data.sortOrder;
  if (data.active !== undefined) values.active = data.active;

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(servicePackages)
        .where(
          outletId
            ? and(eq(servicePackages.id, id), eq(servicePackages.outletId, outletId))
            : eq(servicePackages.id, id),
        )
        .limit(1);

      if (!existing) {
        throw new HttpError(404, "NOT_FOUND", "Paket tidak ditemukan");
      }

      if (Object.keys(values).length === 0) {
        return toDomain(existing);
      }

      const [row] = await tx
        .update(servicePackages)
        .set(values)
        .where(
          outletId
            ? and(eq(servicePackages.id, id), eq(servicePackages.outletId, outletId))
            : eq(servicePackages.id, id),
        )
        .returning();
      if (!row) {
        throw new HttpError(404, "NOT_FOUND", "Paket tidak ditemukan");
      }

      await recordAudit(tx, {
        outletId: existing.outletId,
        userId: actorId ?? null,
        action: "package.update",
        entityId: row.id,
        before: auditSnapshot(existing),
        after: auditSnapshot(row),
      });
      return toDomain(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "DUPLICATE", "Paket dengan nama itu sudah ada");
    }
    throw error;
  }
}

export async function deactivateServicePackage(
  db: AppDatabase,
  id: string,
  outletId?: string,
  actorId?: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(servicePackages)
      .where(
        outletId
          ? and(eq(servicePackages.id, id), eq(servicePackages.outletId, outletId))
          : eq(servicePackages.id, id),
      )
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Paket tidak ditemukan");
    }
    if (!existing.active) return;

    const [row] = await tx
      .update(servicePackages)
      .set({ active: false })
      .where(eq(servicePackages.id, id))
      .returning();
    if (!row) {
      throw new HttpError(404, "NOT_FOUND", "Paket tidak ditemukan");
    }

    await recordAudit(tx, {
      outletId: existing.outletId,
      userId: actorId ?? null,
      action: "package.deactivate",
      entityId: row.id,
      before: auditSnapshot(existing),
      after: auditSnapshot(row),
    });
  });
}
