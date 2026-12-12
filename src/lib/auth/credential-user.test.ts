import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { createTestDatabase } from "@/lib/db/test-db";
import { setDatabase } from "@/lib/db/provider";
import { account, outlets, user as userTable } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { createAuth } from "./config";
import { setAuth } from "./provider";
import { getSessionUser } from "./session";
import { createCredentialUser } from "./credential-user";
import { createTestUser } from "./test-fixtures";

const state = vi.hoisted(() => ({ headers: new Headers() }));

vi.mock("next/headers", () => ({
  headers: async () => state.headers,
}));

describe("credential user helper + fixture", () => {
  let db: AppDatabase;
  let auth: ReturnType<typeof createAuth>;

  beforeAll(async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/postgres";
    process.env.BETTER_AUTH_SECRET = "x".repeat(40);
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    process.env.WEB_ORIGIN = "http://localhost:3000";
    process.env.GOOGLE_CLIENT_ID = "google-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-secret";
    db = await createTestDatabase();
    auth = createAuth(db, { nextCookies: false });
    setDatabase(db);
    setAuth(auth);
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("createCredentialUser menyimpan role, outletId, dan password hash (bukan plaintext)", async () => {
    const [outlet] = await db
      .insert(outlets)
      .values({ name: "Outlet Uji Credential" })
      .returning({ id: outlets.id });

    const plaintext = "123456";
    const passwordHash = await hashPassword(plaintext);
    const user = await createCredentialUser(db, {
      name: "Admin Uji",
      email: "admin-cred@contoh.id",
      passwordHash,
      role: "admin",
      outletId: outlet.id,
      active: true,
    });

    expect(user.name).toBe("Admin Uji");
    expect(user.email).toBe("admin-cred@contoh.id");
    expect(user.role).toBe("admin");
    expect(user.outletId).toBe(outlet.id);
    expect(user.active).toBe(true);

    const accounts = await db.select().from(account).where(eq(account.userId, user.id));
    expect(accounts).toHaveLength(1);
    expect(accounts[0].providerId).toBe("credential");
    expect(accounts[0].accountId).toBe(user.id);
    expect(accounts[0].password).toBe(passwordHash);
    expect(accounts[0].password).not.toBe(plaintext);
  });

  it("createTestUser mengembalikan cookie yang membuat getSessionUser mengembalikan email yang sama", async () => {
    const email = "fixture-aktif@contoh.id";
    const created = await createTestUser(db, auth, { email, name: "Fixture Aktif" });

    state.headers = new Headers({ cookie: created.cookie });
    expect((await getSessionUser())?.email).toBe(email);
  });

  it("createTestUser dengan active: false tetap menghasilkan session, tetapi getSessionUser null", async () => {
    const email = "fixture-nonaktif@contoh.id";
    const created = await createTestUser(db, auth, {
      email,
      name: "Fixture Nonaktif",
      active: false,
    });

    const headers = new Headers({ cookie: created.cookie });
    const rawSession = await auth.api.getSession({ headers });
    expect(rawSession?.user.email).toBe(email);

    state.headers = headers;
    expect(await getSessionUser()).toBeNull();
  });
});
