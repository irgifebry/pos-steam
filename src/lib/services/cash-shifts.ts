import { and, desc, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { auditLogs, cashShifts, orders, payments, user as userTable } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { HttpError, isUniqueViolation } from "@/lib/http";
import { cashShiftCloseSchema, cashShiftOpenSchema } from "@/lib/schemas";
import type { CashShiftClose, CashShiftOpen } from "@/lib/types";
import { jakartaDate } from "./orders";

export type CashShiftView = {
  id: string;
  date: string;
  openedBy: string;
  openedByName: string;
  openingCash: number;
  closedBy: string | null;
  closedByName: string | null;
  closingCash: number | null;
  expectedCash: number | null;
  difference: number | null;
  note: string;
  openedAt: Date;
  closedAt: Date | null;
};

export type CashShiftState = {
  open: CashShiftView | null;
  history: CashShiftView[];
};

async function hydrate(
  db: AppDatabase,
  rows: (typeof cashShifts.$inferSelect)[],
): Promise<CashShiftView[]> {
  if (rows.length === 0) return [];

  const userIds = [
    ...new Set(
      rows.flatMap((row) => [row.openedBy, row.closedBy]).filter((id): id is string => Boolean(id)),
    ),
  ];
  const users =
    userIds.length === 0
      ? []
      : await db
          .select({ id: userTable.id, name: userTable.name })
          .from(userTable)
          .where(inArray(userTable.id, userIds));
  const names = new Map(users.map((row) => [row.id, row.name]));

  return rows.map((row) => ({
    id: row.id,
    date: row.date,
    openedBy: row.openedBy,
    openedByName: names.get(row.openedBy) ?? "Kasir",
    openingCash: row.openingCash,
    closedBy: row.closedBy,
    closedByName: row.closedBy ? (names.get(row.closedBy) ?? "Kasir") : null,
    closingCash: row.closingCash,
    expectedCash: row.expectedCash,
    difference: row.difference,
    note: row.note ?? "",
    openedAt: row.createdAt,
    closedAt: row.closedBy ? row.updatedAt : null,
  }));
}

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

async function sumShiftCash(
  db: AppDatabase | Tx,
  outletId: string,
  shiftId: string,
): Promise<number> {
  const [cashRow] = await db
    .select({ total: sql<number>`coalesce(sum(${payments.amount}), 0)` })
    .from(payments)
    .innerJoin(orders, eq(payments.orderId, orders.id))
    .where(
      and(
        eq(orders.outletId, outletId),
        eq(payments.shiftId, shiftId),
        eq(payments.method, "tunai"),
        ne(orders.status, "dibatalkan"),
      ),
    );
  return Number(cashRow?.total ?? 0);
}

export async function getCurrentShiftCash(
  db: AppDatabase,
  outletId: string,
  shiftId: string,
): Promise<number> {
  return sumShiftCash(db, outletId, shiftId);
}

export async function getCashShiftState(
  db: AppDatabase,
  outletId: string,
): Promise<CashShiftState> {
  const rows = await db
    .select()
    .from(cashShifts)
    .where(eq(cashShifts.outletId, outletId))
    .orderBy(desc(cashShifts.createdAt))
    .limit(30);

  const history = await hydrate(db, rows);
  return {
    open: history.find((shift) => shift.closedBy === null) ?? null,
    history,
  };
}

export async function listCashShiftsInRange(
  db: AppDatabase,
  outletId: string,
  from: string,
  to: string,
): Promise<CashShiftView[]> {
  const rows = await db
    .select()
    .from(cashShifts)
    .where(
      and(
        eq(cashShifts.outletId, outletId),
        gte(cashShifts.date, from),
        lte(cashShifts.date, to),
      ),
    )
    .orderBy(desc(cashShifts.date), desc(cashShifts.createdAt));
  return hydrate(db, rows);
}

export async function openCashShift(
  db: AppDatabase,
  outletId: string,
  actorId: string,
  input: CashShiftOpen,
): Promise<CashShiftState> {
  const data = cashShiftOpenSchema.parse(input);

  try {
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: cashShifts.id })
        .from(cashShifts)
        .where(and(eq(cashShifts.outletId, outletId), isNull(cashShifts.closedBy)))
        .limit(1);

      if (existing) {
        throw new HttpError(409, "SHIFT_OPEN", "Masih ada shift kas yang terbuka");
      }

      const [shift] = await tx
        .insert(cashShifts)
        .values({
          outletId,
          date: jakartaDate(),
          openedBy: actorId,
          openingCash: data.openingCash,
          note: data.note,
        })
        .returning({ id: cashShifts.id });

      await tx.insert(auditLogs).values({
        outletId,
        userId: actorId,
        action: "cash_shift.open",
        entity: "cash_shift",
        entityId: shift.id,
        after: { openingCash: data.openingCash },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "SHIFT_OPEN", "Masih ada shift kas yang terbuka");
    }
    throw error;
  }

  return getCashShiftState(db, outletId);
}

export async function closeCashShift(
  db: AppDatabase,
  outletId: string,
  shiftId: string,
  actorId: string,
  input: CashShiftClose,
): Promise<CashShiftState> {
  const data = cashShiftCloseSchema.parse(input);

  await db.transaction(async (tx) => {
    const [shift] = await tx
      .select()
      .from(cashShifts)
      .where(and(eq(cashShifts.id, shiftId), eq(cashShifts.outletId, outletId)))
      .limit(1);

    if (!shift) {
      throw new HttpError(404, "NOT_FOUND", "Shift kas tidak ditemukan");
    }
    if (shift.closedBy) {
      throw new HttpError(409, "SHIFT_CLOSED", "Shift kas sudah ditutup");
    }

    const cashIn = await sumShiftCash(tx, outletId, shift.id);
    const expectedCash = shift.openingCash + cashIn;
    const difference = data.closingCash - expectedCash;

    await tx
      .update(cashShifts)
      .set({
        closedBy: actorId,
        closingCash: data.closingCash,
        expectedCash,
        difference,
        updatedAt: new Date(),
      })
      .where(eq(cashShifts.id, shift.id));

    await tx.insert(auditLogs).values({
      outletId,
      userId: actorId,
      action: "cash_shift.close",
      entity: "cash_shift",
      entityId: shift.id,
      before: { openingCash: shift.openingCash },
      after: { closingCash: data.closingCash, expectedCash, difference },
    });
  });

  return getCashShiftState(db, outletId);
}
