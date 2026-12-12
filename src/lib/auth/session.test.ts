import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase } from "@/lib/db/test-db";
import { setDatabase } from "@/lib/db/provider";
import { user as userTable } from "@/lib/db/schema";
import type { AppDatabase } from "@/lib/db/schema";
import { createAuth } from "./config";
import { createTestUser } from "./test-fixtures";
import { setAuth } from "./provider";
import { getSessionUser, requireOutlet, requireUser } from "./session";

const state = vi.hoisted(() => ({ headers: new Headers() }));

vi.mock("next/headers", () => ({
  headers: async () => state.headers,
}));

describe("session guard", () => {
  let db: AppDatabase;
  let auth: ReturnType<typeof createAuth>;
  let kasirCookie: string;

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

    const created = await createTestUser(db, auth, {
      email: "budi@contoh.id",
      name: "Budi",
    });
    kasirCookie = created.cookie;
  });

  afterAll(async () => {
    await (db as unknown as { $client: { close: () => Promise<void> } }).$client.close();
  });

  it("mengembalikan null saat tidak ada sesi", async () => {
    state.headers = new Headers();
    expect(await getSessionUser()).toBeNull();
  });

  it("melempar 401 UNAUTHENTICATED dari requireUser tanpa sesi", async () => {
    state.headers = new Headers();
    await expect(requireUser()).rejects.toMatchObject({ status: 401, code: "UNAUTHENTICATED" });
  });

  it("mengembalikan user yang sedang login", async () => {
    state.headers = new Headers({ cookie: kasirCookie });
    const sessionUser = await getSessionUser();
    expect(sessionUser?.email).toBe("budi@contoh.id");
    expect(sessionUser?.role).toBe("admin");
    expect(sessionUser?.active).toBe(true);
  });

  it("mengembalikan null bila user.active bernilai false", async () => {
    state.headers = new Headers({ cookie: kasirCookie });
    await db.update(userTable).set({ active: false }).where(eq(userTable.email, "budi@contoh.id"));
    expect(await getSessionUser()).toBeNull();
    await db.update(userTable).set({ active: true }).where(eq(userTable.email, "budi@contoh.id"));
  });

  it("requireOutlet melempar 400 OUTLET_REQUIRED bila outletId null", () => {
    expect(() =>
      requireOutlet({
        id: "u1",
        name: "Budi",
        email: "budi@contoh.id",
        role: "admin",
        outletId: null,
        phone: "",
        active: true,
      }),
    ).toThrowError(expect.objectContaining({ status: 400, code: "OUTLET_REQUIRED" }));
  });

  it("requireOutlet mengembalikan outletId bila tersedia", () => {
    expect(
      requireOutlet({
        id: "u1",
        name: "Budi",
        email: "budi@contoh.id",
        role: "admin",
        outletId: "x",
        phone: "",
        active: true,
      }),
    ).toBe("x");
  });
});
