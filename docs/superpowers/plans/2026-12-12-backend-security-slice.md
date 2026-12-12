# Backend Security Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tutup sign-up publik, amankan seed, dan tolak sesi tanpa outlet pada semua endpoint bertenant tanpa mengubah kontrak response mobile.

**Architecture:** Satu helper produksi `createCredentialUser` dipakai oleh `createUser`, `seed`, dan fixture test. Better Auth sign-up dimatikan; pembuatan akun lewat `POST /api/users`. Guard `requireOutlet` dipanggil di route sebelum service.

**Tech Stack:** Next.js 16 Route Handlers, Better Auth 1.7.12, Drizzle ORM + PGlite, Zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-12-backend-security-slice-design.md`

## Global Constraints

- Format sukses `{ data }`; format error `{ error: { code, message } }`.
- Kode error yang dipakai mobile: `OUTLET_REQUIRED`, `UNAUTHENTICATED`, `VALIDATION_ERROR`, `DUPLICATE`, `NOT_FOUND`.
- `roleSchema = z.enum(["admin"])`; tidak menambah role.
- `user.outlet_id` tetap nullable di irisan ini; constraint NOT NULL menyusul.
- Setiap perubahan wajib `npm test`, `npx tsc --noEmit`, `npm run build` hijau.
- Tidak mengubah response yang dipakai mobile.

## Review Focus

- Password plaintext tidak boleh tersimpan di `user`/`account` → Task 1 test helper.
- Email duplikat saat `createUser` harus 409 `DUPLICATE`, bukan 500 → Task 2 test users service.
- Sign-up publik harus ditolak dan tidak menyisakan baris user → Task 2 test config.
- Seed produksi tanpa flag harus gagal sebelum mengubah data → Task 3 test seed.
- Sesi tanpa outlet pada POST create harus 400 `OUTLET_REQUIRED`, bukan FK error → Task 4 test route.

---

## File Structure

- `src/lib/auth/credential-user.ts` (baru): insert user + account credential.
- `src/lib/auth/test-fixtures.ts` (baru): bungkus helper + sign-in untuk cookie test.
- `src/lib/auth/config.ts`: `disableSignUp: true`.
- `src/lib/auth/session.ts`: `requireOutlet()`.
- `src/lib/schemas.ts`: default `userInputSchema.active` → `false`.
- `src/lib/services/users.ts`: `createUser` pakai helper, tidak `signUpEmail`.
- `src/lib/db/seed.ts`: insert-only + guard produksi + helper.
- Route bertenant: users, outlets, packages, addons, banks.
- Test: config, session, users, seed, 7 route test yang memakai `signUpEmail`.

---

### Task 1: Credential user helper + fixture test

**Files:**
- Create: `src/lib/auth/credential-user.ts`
- Create: `src/lib/auth/test-fixtures.ts`
- Test: `src/lib/auth/credential-user.test.ts`

**Interfaces:**
- Consumes: `AppDatabase` dari `@/lib/db/schema`, `hashPassword` dari `better-auth/crypto`.
- Produces:
  - `createCredentialUser(db, input: { name; email; passwordHash; role?: "admin"; outletId?: string | null; active?: boolean }) => Promise<UserRow>`
  - `createTestUser(db, auth, opts: { email; name; password?; outletId?; active? }) => Promise<{ id: string; cookie: string }>`

- [ ] **Step 1: Tulis test gagal untuk helper dan fixture**

Buat `src/lib/auth/credential-user.test.ts` dengan tiga test:
1. `createCredentialUser` menyimpan user dengan `role` dan `outletId` sesuai input, dan `account.password` bukan plaintext.
2. `createTestUser` mengembalikan `cookie` yang membuat `getSessionUser()` mengembalikan email yang sama.
3. `createTestUser` dengan `active: false` tetap menghasilkan session, tetapi `getSessionUser()` mengembalikan `null`.

Gunakan `createTestDatabase()` dan set env like test lain.

- [ ] **Step 2: Jalankan test sampai gagal**

Run: `npm test -- src/lib/auth/credential-user.test.ts`
Expected: FAIL, modul belum ada.

- [ ] **Step 3: Implementasi helper**

`createCredentialUser`: `randomUUID()` untuk id user dan account; insert ke `user`; insert ke `account` dengan `accountId: id`, `providerId: "credential"`, `userId: id`, `password: input.passwordHash`; return baris user.

`createTestUser`: hash password (default `123456`), panggil `createCredentialUser`, lalu `auth.api.signInEmail({ body: { email, password }, returnHeaders: true })`, kembalikan `{ id, cookie }` dari `set-cookie` pertama.

- [ ] **Step 4: Jalankan test sampai lulus**

Run: `npm test -- src/lib/auth/credential-user.test.ts`
Expected: PASS 3 test.

- [ ] **Step 5: Commit**

```bash
git add src/lib/auth/credential-user.ts src/lib/auth/test-fixtures.ts src/lib/auth/credential-user.test.ts
git commit -m "feat(auth): credential user helper for admin-created accounts"
```

---

### Task 2: B1 — Matikan sign-up publik

**Files:**
- Modify: `src/lib/auth/config.ts`
- Modify: `src/lib/schemas.ts`
- Modify: `src/lib/services/users.ts`
- Modify: `src/lib/auth/config.test.ts`
- Modify: `src/lib/auth/session.test.ts`
- Modify: `src/app/api/packages/route.test.ts`
- Modify: `src/app/api/sync/route.test.ts`
- Modify: `src/app/api/banks/[id]/route.test.ts`
- Modify: `src/app/api/orders/[id]/route.test.ts`
- Modify: `src/app/api/reports/omzet/route.test.ts`
- Modify: `src/app/api/audit-logs/route.test.ts`
- Modify: `src/app/api/dashboard/today/route.test.ts`

**Interfaces:**
- Consumes: `createCredentialUser` dari Task 1, `createTestUser` dari Task 1.
- Produces: `createUser(db, auth, input, actorId?)` tetap sama; `auth.api.signUpEmail` tidak dipakai di produksi.

- [ ] **Step 1: Tulis test gagal di `config.test.ts`**

Tambah test: `auth.api.signUpEmail({ body: { email: "publik@contoh.id", password: "123456", name: "Publik" } })` harus reject, dan query `user` dengan email tersebut mengembalikan 0 baris. Ganti test lama "role default admin" memakai `createTestUser`.

- [ ] **Step 2: Jalankan test sampai gagal**

Run: `npm test -- src/lib/auth/config.test.ts`
Expected: FAIL because sign-up masih succeeds.

- [ ] **Step 3: Implementasi**

- `config.ts`: tambah `disableSignUp: true` di dalam `emailAndPassword`.
- `schemas.ts`: `active: z.boolean().default(false)` pada `userInputSchema`.
- `users.ts::createUser`: cek duplikat email seperti sekarang; panggil `createCredentialUser` dengan `hashPassword(data.password)`, `role`, `phone`, `outletId`, `active`; hapus sesi user tersebut; tulis audit `user.create` seperti sekarang.

- [ ] **Step 4: Ganti fixture test**

Di 8 file test yang tercantum, ganti local function `signUp`/`signUpEmail` dengan `createTestUser(db, auth, { ... })`. Test session lama yang menguji password pendek dipindah ke `users.test.ts` sebagai `createUser` dengan password 5 karakter yang harus reject.

- [ ] **Step 5: Verifikasi**

Run: `npm test`
Expected: semua test lulus, sign-up publik ditolak.
Run: `npx tsc --noEmit`
Expected: bersih.

- [ ] **Step 6: Commit**

```bash
git add src/lib/auth src/lib/schemas.ts src/lib/services/users.ts src/app/api
git commit -m "fix(auth): disable public signup and create users via admin service"
```

---

### Task 3: B4 — Seed aman

**Files:**
- Modify: `src/lib/db/seed.ts`
- Modify: `src/lib/db/seed.test.ts`
- Modify: `package.json` (script `db:seed` unchanged; tambah `db:seed:demo` bila perlu)
- Modify: `README.md`
- Modify: `docs/backend/README.md`

**Interfaces:**
- Consumes: `createCredentialUser` dari Task 1.
- Produces: `seed(db, auth)` insert-only; guard env `SEED_ALLOW_PRODUCTION=1`.

- [ ] **Step 1: Tulis test gagal**

Di `seed.test.ts` tambah:
1. Seed dua kali tidak mengubah `outlets[0].name`, `taxPercent`, atau PIN admin (coba `signInEmail` dengan PIN demo setelah mengubah PIN via `resetPin` tidak mengembalikan sesi lama).
2. Seed dengan `NODE_ENV=production` tanpa `SEED_ALLOW_PRODUCTION` melempar sebelum insert apa pun.
3. Seed dengan `NODE_ENV=production` dan `SEED_ALLOW_PRODUCTION=1` berhasil.

- [ ] **Step 2: Jalankan test sampai gagal**

Run: `npm test -- src/lib/db/seed.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi seed**

- Outlet: `insert(...).onConflictDoNothing({ target: outlets.id })`.
- Admin: jika belum ada, `createCredentialUser` dengan PIN demo, role `admin`, outlet seed. Jika sudah ada, jangan update user/account/session.
- Awal `seed()`: jika `process.env.NODE_ENV === "production"` dan `SEED_ALLOW_PRODUCTION !== "1"`, lempar `Error`.
- Dokumentasikan flag di README root dan `docs/backend/README.md` bagian seed/deploy.

- [ ] **Step 4: Verifikasi**

Run: `npm test -- src/lib/db/seed.test.ts`
Expected: PASS.
Run: `npm test`
Expected: semua lulus.

- [ ] **Step 5: Commit**

```bash
git add src/lib/db/seed.ts src/lib/db/seed.test.ts README.md docs/backend/README.md package.json
git commit -m "fix(db): make seed idempotent and guard production"
```

---

### Task 4: B2 — Guard outlet di semua route bertenant

**Files:**
- Modify: `src/lib/auth/session.ts`
- Modify routes: `src/app/api/users/route.ts`, `src/app/api/users/[id]/route.ts`, `src/app/api/users/[id]/pin/route.ts`, `src/app/api/users/[id]/active/route.ts`, `src/app/api/outlets/route.ts`, `src/app/api/packages/route.ts`, `src/app/api/packages/[id]/route.ts`, `src/app/api/addons/route.ts`, `src/app/api/addons/[id]/route.ts`, `src/app/api/banks/route.ts`, `src/app/api/banks/[id]/route.ts`
- Test: `src/lib/auth/session.test.ts`, `src/app/api/users/route.test.ts`, `src/app/api/packages/route.test.ts`

**Interfaces:**
- Consumes: `SessionUser`, `createTestUser`.
- Produces: `requireOutlet(user: SessionUser): string` melempar `HttpError(400, "OUTLET_REQUIRED", ...)`.

- [ ] **Step 1: Tulis test gagal**

Di `session.test.ts`: test `requireOutlet` dengan `outletId: null` melempar `{ status: 400, code: "OUTLET_REQUIRED" }`, dengan `outletId: "x"` mengembalikan `"x"`.

Di `users/route.test.ts` dan `packages/route.test.ts`: buat cookie user tanpa outlet, panggil GET dan POST, assertions status 400 dan code `OUTLET_REQUIRED`.

- [ ] **Step 2: Jalankan test sampai gagal**

Run: `npm test -- src/lib/auth/session.test.ts src/app/api/users/route.test.ts src/app/api/packages/route.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi guard**

Tambah `requireOutlet` di `session.ts`. Di semua route list di atas, ganti `requireUser()` + `user.outletId ?? undefined` / `?? ""` / ternary menjadi:
```ts
const user = await requireUser();
const outletId = requireOutlet(user);
```
Lalu teruskan `outletId` ke service. Service yang menerima `outletId?: string` boleh tetap overload lama untuk test, tetapi route wajib memakai nilai non-null.

- [ ] **Step 4: Verifikasi**

Run: `npm test`
Expected: semua lulus.
Run: `npm run build`
Expected: sukses.

- [ ] **Step 5: Commit**

```bash
git add src/lib/auth/session.ts src/app/api
git commit -m "fix(auth): reject sessions without outlet on tenant endpoints"
```

- [ ] **Step 6: Tandai status**

Centang B1, B2, B4 di `docs/backend/tugas-desember-2026.md` bagian Status dan commit.
