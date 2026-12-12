import { randomUUID } from "node:crypto";
import { account, user as userTable } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";

export type UserRow = typeof userTable.$inferSelect;

type CreateCredentialUserInput = {
  name: string;
  email: string;
  passwordHash: string;
  role?: "admin";
  outletId?: string | null;
  active?: boolean;
};

export async function createCredentialUser(
  db: AppDatabase,
  input: CreateCredentialUserInput,
): Promise<UserRow> {
  const userId = randomUUID();

  const [row] = await db
    .insert(userTable)
    .values({
      id: userId,
      name: input.name,
      email: input.email,
      role: input.role ?? "admin",
      outletId: input.outletId ?? null,
      active: input.active ?? true,
    })
    .returning();

  await db.insert(account).values({
    id: randomUUID(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: input.passwordHash,
  });

  return row;
}
