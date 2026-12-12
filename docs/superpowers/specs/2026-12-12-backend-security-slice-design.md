# Backend Security Slice — Desember 2026

Tanggal: 2026-12-12

## Intent

Menutup tiga lubang keamanan P0 dari `docs/backend/tugas-desember-2026.md` sekaligus: B1 (sign-up publik), B4 (seed destruktif), dan B2 (sesi tanpa outlet melewati filter tenant). Ketiganya menyentuh area yang sama — pembuatan user, seed, dan guard tenant — sehingga dikerjakan sebagai satu irisan.

## Goals

- `POST /api/auth/sign-up/email` tidak bisa dipakai oleh publik.
- Akun baru hanya bisa dibuat lewat `POST /api/users` oleh admin yang sudah login.
- Seed tidak menimpa setting outlet atau PIN admin yang sudah ada, dan menolak berjalan di produksi tanpa flag eksplisit.
- Setiap endpoint bertenant menolak sesi dengan `outletId = null` sebelum memanggil service.
- Test backend tetap hijau; kontrak response `{ data }` dan `{ error: { code, message } }` tidak berubah.

## Non-goals

- B3 (state machine pembayaran), B5–B10, dan B11 tidak dikerjakan di irisan ini.
- Tidak mengubah bentuk response yang dipakai mobile.
- Tidak menambah role baru ke kontrak tanpa koordinasi frontend.

## Constraints

- Better Auth 1.7.12. `emailAndPassword.disableSignUp: true` tersedia dan memblokir `signUpEmail` (sumber: Context7 `/better-auth/better-auth`, email-password docs).
- `createUser()` dan `seed()` saat ini memakai `auth.api.signUpEmail()`. Keduanya akan rusak jika sign-up dimatikan tanpa ditulis ulang.
- `roleSchema` saat ini hanya `z.enum(["admin"])`. Tidak ada role non-privileged di kontrak mobile.
- `user.outlet_id` nullable dengan `onDelete: set null`.
- Error yang dikenal mobile: `OUTLET_REQUIRED`, `UNAUTHENTICATED`, `VALIDATION_ERROR`.

## Approaches

1. **Security slice B1+B4+B2 (dipilih).** Satu perubahan koheren pada auth config, pembuatan user, seed, helper guard, dan route bertenant. Trade-off: area tersentuh luas, tapi mencegah eksploitasi lintas-tenant dan tidak perlu koordinasi kontrak mobile.
2. **B1 saja.** Paling kecil, tapi `createUser` dan seed rusak; tidak benar-benar aman.
3. **B1+B4, B2 menyusul.** Lebih bertahap, tapi sesi tanpa outlet tetap bisa membaca/mengubah data tenant lain sampai task berikutnya.

## Design

### B1 — Matikan sign-up publik

- Tambah helper produksi `src/lib/auth/credential-user.ts` dengan `createCredentialUser(db, input)` yang menginsert baris `user` dan `account` (`providerId: "credential"`, password sudah di-hash). Helper ini dipakai `createUser`, `seed`, dan fixture test.
- Tambah `emailAndPassword.disableSignUp: true` di `src/lib/auth/config.ts`.
- `src/lib/services/users.ts::createUser` ditulis ulang memakai `createCredentialUser`, bukan `auth.api.signUpEmail()`.
- `userInputSchema.active` default diubah menjadi `false`; endpoint admin tetap boleh mengirim `active: true` secara eksplisit (mobile sudah mengirimnya).
- Test `src/lib/auth/config.test.ts` diganti: sign-up publik ditolak; sign-in user yang sudah ada tetap berhasil. Test `users.test.ts` diverifikasi ulang untuk jalur `createUser` baru.

### B4 — Seed aman

- `src/lib/db/seed.ts`: insert-only untuk outlet dan user. Jika outlet sudah ada, jangan update nama/alamat/telepon/footer/pajak. Jika admin sudah ada, jangan reset PIN dan jangan hapus sesi.
- User admin dibuat langsung via Drizzle + `hashPassword`, bukan `signUpEmail`.
- Tolak seed saat `NODE_ENV=production` kecuali `SEED_ALLOW_PRODUCTION=1` (atau setara). Jalankan seed demo tetap lewat script yang sama di lokal. (Lihat Open Question 2.)
- `seed.test.ts` ditambah test: seed dua kali tidak mengubah setting outlet/PIN; seed dengan user existing tidak menghapus session.

### B2 — Guard outlet

- Tambah helper `requireOutlet(user: SessionUser): { outletId: string }` di `src/lib/auth/session.ts` yang melempar `HttpError(400, "OUTLET_REQUIRED", ...)` bila `outletId` null.
- Seluruh route bertenant memanggil helper dan meneruskan `outletId` non-null ke service; tidak ada lagi `user.outletId ?? undefined`.
- Service `listUsers`, `listUserSummaries`, `updateUser`, `resetPin`, `setUserActive`, `listOutlets`, `listServicePackages`, `updateServicePackage`, `deactivateServicePackage`, `listAddons`, `updateAddon`, `deactivateAddon` menerima `outletId: string` wajib (bukan opsional) untuk jalur route. Overload backward-compatible boleh tetap untuk test lama, tetapi route tidak boleh memakainya.
- Constraint DB `user.outlet_id NOT NULL` **tidak** termasuk irisan ini; dibahas terpisah karena butuh backfill data produksi dan keputusan `onDelete`. (Lihat Open Question 3.)
- Test route baru: sesi dengan `outletId = null` menerima 400 `OUTLET_REQUIRED` pada endpoint users, outlets, packages, addons.

## Builder Decisions

- Fixture test tidak memakai bypass `signUpEmail`; dibuat helper bersama yang menginsert `user`, `account`, dan `session` langsung. Tidak ada flag test yang bisa membuka kembali sign-up publik.
- B2 berlaku untuk **semua** endpoint bertenant, termasuk `banks`, dan jalur create `packages`/`addons`. Tidak ada lagi `user.outletId ?? undefined` atau `user.outletId ? ... : []` di route.
- Guard seed memakai `SEED_ALLOW_PRODUCTION=1` kecuali jawaban bootstrap produksi menentukan mekanisme lain.

## Resolved Decisions

1. **Bootstrap admin produksi:** seed produksi diizinkan sekali lewat `SEED_ALLOW_PRODUCTION=1`; dokumentasi deploy diperbarui. Setelah admin dibuat, flag tidak diperlukan.
2. **User baru:** role tetap `admin`, `active = false` default bila tidak dikirim; endpoint admin boleh mengirim `active: true` secara eksplisit (mobile sudah demikian). Kontrak mobile tidak berubah; tidak ada role baru. `requireAdmin()` tidak ditambahkan karena satu-satunya role yang bisa login sudah `admin` dan pembuatan user hanya lewat endpoint terautentikasi; penambahannya akan menjadi no-op.
3. **Akun lama:** irisan ini hanya menutup sign-up publik. Akun existing tidak dinonaktifkan/dihapus; audit akun menyusul terpisah.
4. **Constraint outlet:** `user.outlet_id NOT NULL` dan backfill menyusul sebagai migrasi terpisah. Irisan ini hanya guard aplikasi `400 OUTLET_REQUIRED`.

## Verification

```bash
npm test
npx tsc --noEmit
npm run build
```

Status perubahan kontrak dicatat di `docs/backend/tugas-desember-2026.md` bagian Status.
