import { hashPassword } from "better-auth/crypto";
import type { AppDatabase } from "@/lib/db/schema";
import type { Auth } from "./config";
import { createCredentialUser } from "./credential-user";

type CreateTestUserOptions = {
  email: string;
  name: string;
  password?: string;
  outletId?: string | null;
  active?: boolean;
};

export async function createTestUser(
  db: AppDatabase,
  auth: Auth,
  opts: CreateTestUserOptions,
): Promise<{ id: string; cookie: string }> {
  const password = opts.password ?? "123456";
  const passwordHash = await hashPassword(password);

  const user = await createCredentialUser(db, {
    name: opts.name,
    email: opts.email,
    passwordHash,
    outletId: opts.outletId,
    active: opts.active,
  });

  const result = await auth.api.signInEmail({
    body: { email: opts.email, password },
    returnHeaders: true,
  });
  const cookie = (result.headers.get("set-cookie") ?? "").split(";")[0];

  return { id: user.id, cookie };
}
