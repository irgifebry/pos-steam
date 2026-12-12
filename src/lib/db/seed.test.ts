import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase } from "./test-db";
import { addons, banks, outlets, servicePackages, user as userTable } from "./schema";
import type { AppDatabase } from "./schema";
import { createAuth } from "@/lib/auth/config";
import { resetPin } from "@/lib/services/users";
import { seed } from "./seed";

describe("seed", () => {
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

  it("menjalankan seed dua kali tanpa menduplikasi data", async () => {
    await seed(db, auth);
    await seed(db, auth);

    const outletRows = await db.select().from(outlets);
    expect(outletRows).toHaveLength(1);

    // Tidak ada data contoh: master data diisi admin lewat UI.
    expect(await db.select().from(servicePackages)).toHaveLength(0);
    expect(await db.select().from(addons)).toHaveLength(0);
    expect(await db.select().from(banks)).toHaveLength(0);

    // Hanya satu akun demo yang dibuat seed.
    const users = await db.select().from(userTable);
    expect(users).toHaveLength(1);
    expect(users[0].email).toBe("admin@pos.test");
    expect(users[0].role).toBe("admin");
  });

  it("admin hasil seed bisa login dengan PIN demo", async () => {
    const result = await auth.api.signInEmail({
      body: { email: "admin@pos.test", password: "123456" },
    });
    expect(result.token).toBeTruthy();
  });

  it("seed ulang tidak menimpa setting outlet atau PIN admin yang sudah diubah", async () => {
    const [outlet] = await db.select().from(outlets).limit(1);
    await db
      .update(outlets)
      .set({ name: "Outlet Produksi", taxPercent: "11" })
      .where(eq(outlets.id, outlet.id));

    const [admin] = await db
      .select()
      .from(userTable)
      .where(eq(userTable.email, "admin@pos.test"))
      .limit(1);
    await resetPin(db, auth, admin.id, "654321", admin.id, outlet.id);

    await seed(db, auth);

    const [afterOutlet] = await db
      .select()
      .from(outlets)
      .where(eq(outlets.id, outlet.id))
      .limit(1);
    expect(afterOutlet.name).toBe("Outlet Produksi");
    expect(Number(afterOutlet.taxPercent)).toBe(11);

    await expect(
      auth.api.signInEmail({
        body: { email: "admin@pos.test", password: "123456" },
      }),
    ).rejects.toBeDefined();

    const loginNew = await auth.api.signInEmail({
      body: { email: "admin@pos.test", password: "654321" },
    });
    expect(loginNew.token).toBeTruthy();
  });

  async function withProductionEnv(
    allowProduction: boolean,
    run: (prodDb: AppDatabase, prodAuth: ReturnType<typeof createAuth>) => Promise<void>,
  ): Promise<void> {
    const prodDb = await createTestDatabase();
    const prodAuth = createAuth(prodDb, { nextCookies: false });
    const prevNodeEnv = process.env.NODE_ENV;
    const prevAllow = process.env.SEED_ALLOW_PRODUCTION;

    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      if (allowProduction) {
        process.env.SEED_ALLOW_PRODUCTION = "1";
      } else {
        delete process.env.SEED_ALLOW_PRODUCTION;
      }

      await run(prodDb, prodAuth);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      if (prevAllow === undefined) {
        delete process.env.SEED_ALLOW_PRODUCTION;
      } else {
        process.env.SEED_ALLOW_PRODUCTION = prevAllow;
      }
      await (prodDb as unknown as { $client: { close: () => Promise<void> } }).$client.close();
    }
  }

  it("menolak seed di NODE_ENV=production tanpa SEED_ALLOW_PRODUCTION", async () => {
    await withProductionEnv(false, async (prodDb, prodAuth) => {
      await expect(seed(prodDb, prodAuth)).rejects.toThrow();
      expect(await prodDb.select().from(outlets)).toHaveLength(0);
      expect(await prodDb.select().from(userTable)).toHaveLength(0);
    });
  });

  it("mengizinkan seed di NODE_ENV=production bila SEED_ALLOW_PRODUCTION=1", async () => {
    await withProductionEnv(true, async (prodDb, prodAuth) => {
      await seed(prodDb, prodAuth);
      expect(await prodDb.select().from(outlets)).toHaveLength(1);
      expect(await prodDb.select().from(userTable)).toHaveLength(1);
    });
  });
});
