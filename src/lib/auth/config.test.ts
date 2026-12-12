import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase } from "@/lib/db/test-db";
import { user as userTable } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { createAuth } from "./config";
import { createTestUser } from "./test-fixtures";

describe("Better Auth", () => {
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
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("membuat user lewat fixture dengan role admin dan active true", async () => {
    const created = await createTestUser(db, auth, {
      email: "budi@contoh.id",
      name: "Budi",
    });

    const [row] = await db
      .select()
      .from(userTable)
      .where(eq(userTable.email, "budi@contoh.id"));
    expect(created.id).toBe(row.id);
    expect(row.role).toBe("admin");
    expect(row.active).toBe(true);
  });

  it("menolak sign-up publik", async () => {
    await expect(
      auth.api.signUpEmail({
        body: { email: "publik@contoh.id", password: "123456", name: "Publik" },
      }),
    ).rejects.toBeDefined();

    const rows = await db
      .select()
      .from(userTable)
      .where(eq(userTable.email, "publik@contoh.id"));
    expect(rows).toHaveLength(0);
  });

  it("membuat sesi yang bisa dibaca ulang lewat getSession", async () => {
    const signIn = await auth.api.signInEmail({
      body: { email: "budi@contoh.id", password: "123456" },
      returnHeaders: true,
    });
    expect(signIn.response?.token).toBeTruthy();
    const setCookie = signIn.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("session_token=");
    const cookie = setCookie.split(";")[0];
    const session = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(session?.user.email).toBe("budi@contoh.id");
  });
});
