# Backend — POS Cuci Steam

Dokumen ini khusus untuk **backend**: apa yang sudah dibangun, kontrak API, cara menjalankan, batasan, dan jobdesk backend developer. Untuk spesifikasi produk, tetap mengacu ke [`prd.md`](../../prd.md). Untuk aturan kontribusi umum, lihat [`CONTRIBUTING.md`](../../CONTRIBUTING.md).

> **Tugas terbuka backend (Desember 2026):** lihat [`tugas-desember-2026.md`](./tugas-desember-2026.md) — **B1–B11 selesai** (sign-up publik, guard outlet, state machine pembayaran, seed aman, invoice > 999, laporan tanpa potongan, index database, race shift kas, deploy backend terbaru, `proofUrl` di API/Excel, dan pengerasan lain). Agent AI yang mengerjakan backend wajib membaca dokumen itu.

| | |
|---|---|
| **Fase** | F1–F6 + Penguatan P0/P1 (B1–B8) — Fondasi backend, kasir inti, papan antrean, laporan SQL, offline sync, dan penguatan keamanan/transaksi |
| **Status** | Selesai dan terverifikasi untuk B1–B11; repo berisi **backend API saja** (tanpa UI web) |
| **PIC Backend** | [Najwan48](https://github.com/Najwan48) |
| **Branch** | `main` |
| **Terakhir diperbarui** | 13 Desember 2026 |

---

## 1. Ringkasan

Backend menyediakan fondasi aplikasi Next.js 16 sebagai **backend API saja** — frontend web sudah dihapus, satu-satunya klien adalah aplikasi Expo di `mobile/`:

- Database PostgreSQL via Drizzle ORM: **15 tabel**, 9 migrasi (`0000`–`0008`), lengkap dengan index jalur panas (`order_items`, `audit_logs`, `orders`, `payments`) dan partial unique index shift terbuka.
- Autentikasi **Better Auth**: email/PIN dengan sign-up publik dimatikan (`disableSignUp: true`); pembuatan akun hanya lewat `POST /api/users`.
- Otorisasi berbasis sesi di Route Handler (`requireUser` + `requireOutlet` untuk menolak sesi tanpa outlet). Satu-satunya peran: `admin` (`roleSchema = z.enum(["admin"])`).
- API master data: paket, add-on, outlet, bank, settings.
- API manajemen pengguna: tambah, ubah, reset PIN, aktif/nonaktif (default `active: false`).
- API transaksi & operasional: order (nomor invoice numerik > 999, `paid_at`, blokir edit/batal setelah bayar, `startProcess` atomik), antrean, pembayaran, pembatalan, struk publik, shift kas (tahan race & terhubung ke `payments.shift_id`), laporan agregasi SQL + pagination.
- Harga ROYALTY per paket (`service_packages.royalty_price`) dan harga OJOL per paket (`service_packages.ojol_price`) dengan aturan khusus di `services/orders.ts`.
- Route `GET /` mengembalikan JSON status; health check di `GET /api/health`.
- Dukungan klien Expo: `EXPO_PUBLIC_API_BASE_URL` untuk produksi dan CORS via `src/proxy.ts` (origin dev lokal + origin dari `WEB_ORIGIN`/`BETTER_AUTH_URL`).
- Validasi Zod sebagai sumber tunggal (`src/lib/schemas.ts`).
- Format error konsisten `{ error: { code, message } }`.
- Audit log untuk perubahan pengguna, master data, order, dan shift kas.
- Seed **insert-only** dan minimal: satu outlet kosong dan satu akun demo admin, ditolak saat `NODE_ENV=production` tanpa `SEED_ALLOW_PRODUCTION=1`.
- Test backend dengan **PGlite** tanpa database eksternal.

**Hasil verifikasi terakhir (13 Desember 2026):**

| Pemeriksaan | Hasil |
|---|---|
| `npm test` | 30 file, **148 test lulus** (termasuk CORS `src/proxy.test.ts`, B1–B8) |
| `npm run lint` | Bersih pada `src/` (0 error, 3 warning unused-vars) |
| `npx tsc --noEmit` | Bersih (0 error) |
| `npm run build` | Sukses (`next build --webpack`, semua route API terdeteksi, 24/24 halaman statis) |

> Tidak ada halaman web di repo ini. Klien tunggal adalah aplikasi Expo di `mobile/`; root `/` mengembalikan JSON status dan `GET /api/health` dipakai sebagai health check. Mode demo, dummy data, dan fallback localStorage telah dihapus.

---

## 2. Stack backend

| Bagian | Pilihan | Versi |
|---|---|---|
| Framework | Next.js App Router | 16.4.6 |
| Bahasa | TypeScript (strict) | 5.9.3 |
| Database | PostgreSQL / Supabase | — |
| ORM | Drizzle ORM + drizzle-kit | 0.45.4 / 0.31.11 |
| Auth | Better Auth + Drizzle adapter | 1.7.12 |
| Validasi | Zod | 4.6.7 |
| Driver | `pg` | 8.23.1 |
| Test | Vitest + PGlite | 5.0.5 / 0.5.10 |
| Runtime seed | `tsx` | 4.23.15 |

Semua dependency di-`pin` tanpa `^` atau `~` sesuai aturan repo.

---

## 3. Struktur folder backend

```text
src/
  app/
    route.ts                           # GET / → JSON status (bukan halaman UI)
    api/
      auth/[...all]/route.ts           # handler Better Auth (signUp dimatikan)
      health/route.ts                  # health check publik
      board/route.ts                   # papan antrean hari ini + ringkasan status
      packages/route.ts                # GET, POST paket
      packages/[id]/route.ts           # PATCH, DELETE paket
      addons/route.ts                  # GET, POST add-on
      addons/[id]/route.ts             # PATCH, DELETE add-on
      outlets/route.ts                 # GET, PATCH outlet
      banks/route.ts                   # GET, POST bank
      banks/[id]/route.ts              # PATCH, DELETE bank
      settings/route.ts                # GET, PATCH settings outlet + bank
      users/route.ts                   # GET, POST pengguna
      users/[id]/route.ts              # PATCH pengguna
      users/[id]/pin/route.ts          # POST reset PIN
      users/[id]/active/route.ts       # POST aktif/nonaktif
      orders/route.ts                  # GET (pagination + total), POST order
      orders/[id]/route.ts             # GET, PATCH order
      orders/[id]/status/route.ts      # PATCH status order
      orders/[id]/payments/route.ts    # POST pembayaran (+ opsional startProcess)
      orders/[id]/cancel/route.ts      # POST pembatalan order
      receipts/[token]/route.ts        # GET struk publik
      cash-shifts/route.ts             # GET, POST buka shift kas
      cash-shifts/[id]/close/route.ts  # POST tutup shift kas
      dashboard/today/route.ts         # GET metrik dashboard hari ini
      reports/
        transactions/route.ts          # GET daftar transaksi lunas (pagination + total)
        omzet/route.ts                 # GET tren omzet (SQL GROUP BY)
        paket/route.ts                 # GET agregasi paket (SQL GROUP BY)
        addon/route.ts                 # GET agregasi add-on (SQL GROUP BY)
        payment-method/route.ts        # GET agregasi metode bayar (SQL GROUP BY)
        cash/route.ts                  # GET rekonsiliasi kas & shift
        export.csv/route.ts            # GET ekspor CSV
        export.xlsx/route.ts           # GET ekspor Excel (.xlsx)
      audit-logs/route.ts              # GET riwayat audit log
      sync/bootstrap/route.ts          # GET master data + counter offline
      sync/batch/route.ts              # POST sinkronisasi batch offline
  lib/
    auth/
      config.ts                        # konfigurasi Better Auth (disableSignUp: true)
      credential-user.ts               # helper insert user + account credential
      provider.ts                      # instance auth lazy + setter untuk test
      session.ts                       # getSessionUser, requireUser, requireOutlet
      test-fixtures.ts                 # helper akun + cookie untuk test
    db/
      schema.ts                        # sumber tunggal skema (15 tabel + index)
      client.ts                        # koneksi pg
      provider.ts                      # instance db lazy + setter untuk test
      test-db.ts                       # PGlite + migrasi untuk test
      seed.ts                          # seed insert-only + guard produksi
    services/
      service-packages.ts
      addons.ts
      outlets.ts
      banks.ts
      settings.ts
      users.ts
      orders.ts
      cash-shifts.ts
      reports.ts
      report-export.ts
      audit.ts
      sync.ts
    env.ts                             # validasi environment
    http.ts                            # HttpError, jsonError, isUniqueViolation, parsePagination
    schemas.ts                         # semua skema Zod
    types.ts                           # tipe turunan Zod
    server-init.ts                     # inisialisasi db + auth lazy
  proxy.ts                             # proxy Next.js 16: CORS Expo Web + origin env untuk /api/*
  proxy.test.ts                        # test allow-origin (dev + WEB_ORIGIN/BETTER_AUTH_URL)
drizzle/
  0000_optimal_morlun.sql
  0001_secret_grim_reaper.sql
  0002_rare_mathemanic.sql
  0003_volatile_maelstrom.sql
  0004_drop_hr.sql
  0005_chief_lester.sql
  0006_powerful_absorbing_man.sql
  0007_eager_colossus.sql
  0008_condemned_flatman.sql
  meta/
```

### Pembagian layer

```text
Route Handler  ->  Service  ->  Drizzle  ->  PostgreSQL
```

- **Route Handler** hanya: inisialisasi server, cek sesi/role, parsing body/query, panggil service, bungkus response/error.
- **Service** berisi logika bisnis dan menerima `db` sebagai argumen. Service **tidak** boleh bergantung pada `next/headers` agar bisa diuji dengan PGlite.
- **Schema Zod** dipakai bersama server dan client; update schema dibuat terpisah agar PATCH tidak mereset field yang tidak dikirim.

---

## 4. Database

### 4.1 Tabel yang sudah ada (15)

| Kelompok | Tabel | Status |
|---|---|---|
| Auth | `user`, `session`, `account`, `verification` | Dipakai |
| Outlet & master data | `outlets`, `service_packages`, `addons`, `banks` | Dipakai API F1 |
| Transaksi | `customers`, `vehicles`, `orders`, `order_items`, `payments` | **Ada endpoint F2** |
| Operasional | `cash_shifts` | **Ada endpoint F2** |
| Audit | `audit_logs` | Dipakai untuk perubahan pengguna dan transaksi |

`service_packages` memiliki kolom `royalty_price` (integer, nullable) untuk harga khusus ROYALTY per paket (migrasi `0003`) dan `ojol_price` (integer, nullable) untuk harga khusus pelanggan ojol (migrasi `0005`). Tabel HR/absensi dan payroll (`attendance`, `payroll_items`, `payroll_runs`) telah dihapus di migrasi `0004_drop_hr.sql`.

### 4.2 Aturan skema

- Nama tabel dan kolom PostgreSQL: **snake_case**.
- Properti Drizzle: **camelCase**.
- ID: `text` UUID dibuat di aplikasi (`randomUUID`).
- Harga: **integer Rupiah**, bukan float.
- `service_packages.royalty_price`: integer Rupiah **nullable**; `NULL` berarti transaksi ROYALTY memakai `price` biasa.
- `service_packages.ojol_price`: integer Rupiah **nullable**; `NULL` berarti transaksi OJOL memakai `price` biasa.
- `updated_at` otomatis lewat `$onUpdate`.
- `order_items.price_snapshot` menyimpan harga final saat transaksi; perubahan harga master tidak mengubah transaksi lama.
- `orders.paid_at` mencatat waktu pembayaran dan bersama tabel `payments` mencegah edit/pembatalan order yang sudah dibayar.
- `payments.shift_id` (nullable FK ke `cash_shifts.id`) menautkan pembayaran ke shift kas yang sedang terbuka, sementara `cash_shifts_outlet_open_unique` membatasi maksimal satu shift terbuka per outlet.
- Index jalur panas (`order_items_order_idx`, `audit_logs_outlet_created_idx`, `audit_logs_entity_idx`, `orders_outlet_date_status_idx`, `payments_shift_idx`) menghindari full scan pada antrean, hydrate, audit, dan laporan.
- `orders.client_id` disiapkan unik untuk idempotensi offline (F6).
- `customers` dan `vehicles` ter-scope `outlet_id` (NOT NULL, FK ke `outlets`); plat unik per outlet (`vehicles_outlet_plate_unique`), dan lookup/insert pelanggan-kendaraan selalu difilter `outlet_id` milik user yang login.
- Tabel transaksi dan operasional **sudah punya endpoint** (lihat bagian 6.2).

### 4.3 Migrasi

```bash
npm run db:generate   # generate migrasi dari perubahan schema.ts
npm run db:migrate    # jalankan migrasi (memakai DIRECT_URL)
```

- `drizzle.config.ts` memakai `DIRECT_URL` untuk migrasi.
- Runtime aplikasi memakai `DATABASE_URL` (pooler).
- Test memakai folder `drizzle/` yang sama lewat PGlite.

**Penting:** `drizzle.config.ts` membaca `process.env.DIRECT_URL`, bukan otomatis memuat `.env.local`. Ekspor variabel env ke shell sebelum menjalankan migrasi:

```bash
set -a; source .env.local; set +a; npm run db:migrate
```

Sebaliknya, `npm run db:seed` memakai `tsx --env-file=.env.local` sehingga sudah memuat env sendiri; tidak perlu export manual untuk seed.

Daftar migrasi saat ini:

| Migrasi | Isi |
|---|---|
| `0000_optimal_morlun.sql` | Skema awal |
| `0001_secret_grim_reaper.sql` | Menambah tabel `banks` |
| `0002_rare_mathemanic.sql` | `orders.business_date` dan constraint unik |
| `0003_volatile_maelstrom.sql` | Menambah `service_packages.royalty_price` (integer nullable) dan menetapkan default `user.role` = `'admin'` |
| `0004_drop_hr.sql` | Hapus tabel `attendance`, `payroll_items`, `payroll_runs`, serta kolom rate harian karyawan |
| `0005_chief_lester.sql` | Menambah `service_packages.ojol_price` (integer nullable) |
| `0006_powerful_absorbing_man.sql` | Menambah `orders.paid_at` (timestamp with time zone nullable) |
| `0007_eager_colossus.sql` | Menambah index `audit_logs_outlet_created_idx`, `audit_logs_entity_idx`, `order_items_order_idx`, `orders_outlet_date_status_idx` |
| `0008_condemned_flatman.sql` | Menambah `payments.shift_id` (+ FK + `payments_shift_idx`) dan partial unique index `cash_shifts_outlet_open_unique` (`WHERE closed_by IS NULL`) |

### 4.4 Tabel `banks`

Tabel `banks` ditambahkan lewat migrasi `0001_secret_grim_reaper.sql`. Rencana F1 membutuhkan service dan endpoint bank, tetapi daftar tabel di Task 3 belum memuat tabel ini. Keputusan ini sudah disepakati sebagai penyesuaian rencana.

### 4.5 Harga ROYALTY & OJOL

Kolom `service_packages.royalty_price` dan `service_packages.ojol_price` diisi admin per paket lewat Pengaturan. Keduanya dipakai saat order dibuat dengan `royalty: true` atau `ojol: true`. Jika keduanya aktif, aturan ROYALTY yang dipakai. Detail aturannya ada di bagian 6.2 (Paket & Order).

---

## 5. Autentikasi & otorisasi

### 5.1 Metode login

| Metode | Keterangan |
|---|---|
| Email + PIN | PIN diperlakukan sebagai password, minimal 6 karakter |

Konfigurasi ada di `src/lib/auth/config.ts`:

- `emailAndPassword.enabled = true`, `disableSignUp = true`, `minPasswordLength = 6` (pendaftaran publik lewat `/api/auth/sign-up/*` ditolak).
- Pembuatan akun baru hanya dilakukan admin terautentikasi lewat `POST /api/users` menggunakan helper `createCredentialUser` + `hashPassword`.
- Sesi berlaku **7 hari**, diperbarui setiap **1 hari**.
- Field tambahan user: `role`, `phone`, `outletId`, `active`.
- `role` hanya bertipe `admin` (`roleSchema = z.enum(["admin"])`); default `admin` di `userInputSchema` dan di kolom database, sedangkan `userInputSchema.active` default `false` (admin bisa mengirim `active: true` eksplisit).
- Semua field tambahan memakai `input: false`.
- `trustedOrigins` diambil dari `WEB_ORIGIN`.
- Plugin `nextCookies()` aktif di runtime, dimatikan di test.

### 5.2 Guard

| Fungsi | Perilaku |
|---|---|
| `getSessionUser()` | Mengembalikan user atau `null`. User dengan `active = false` atau role di luar `roleSchema` dianggap tidak login. |
| `requireUser()` | Melempar `401 UNAUTHENTICATED` bila tidak ada sesi. |
| `requireOutlet(user)` | Melempar `400 OUTLET_REQUIRED` bila `user.outletId` bernilai `null`; dipakai pada semua endpoint bertenant sebelum memanggil service. |

Role yang dikenal: **hanya `admin`** (`roleSchema = z.enum(["admin"])`). Route Handler memakai `requireUser()` dan `requireOutlet(user)`. Proteksi `LAST_ADMIN` mencegah penonaktifan admin terakhir.

### 5.3 Reset PIN

Reset PIN oleh user yang login:

1. Validasi PIN minimal 6 karakter.
2. Hash PIN dengan `hashPassword()` dari `better-auth/crypto`.
3. Update baris `account` dengan `providerId = "credential"`.
4. Bila belum ada, buat baris `account` baru.
5. Hapus **semua sesi** user tersebut agar sesi lama langsung mati.
6. Catat audit log `user.reset_pin`.

---

## 6. Kontrak API

Base URL lokal: `http://localhost:3001` (port `3000` dipakai proyek lain di mesin ini). Root `/` mengembalikan JSON status, bukan halaman UI.

> **Expo Web & CORS:** web preview mobile berjalan di `localhost:8081` dan memanggil `localhost:3001`, sehingga browser melakukan preflight `OPTIONS`. `src/proxy.ts` (Proxy Next.js 16, menggantikan `middleware` yang sudah deprecated) menambahkan header CORS pada **semua** `/api/*`, termasuk response preflight `OPTIONS` (204), untuk origin dev (`localhost`, `127.0.0.1`, IP LAN privat) **hanya saat `NODE_ENV=development`**, dan origin yang tercantum di `WEB_ORIGIN` / `BETTER_AUTH_URL` (comma-separated didukung) di semua mode. Aplikasi native tidak terkena CORS.
>
> **Produksi:** deploy backend ke Vercel, set `BETTER_AUTH_URL`/`WEB_ORIGIN` ke domain backend yang di-deploy, lalu build Expo dengan `EXPO_PUBLIC_API_BASE_URL=https://<backend>.vercel.app`. Dengan begitu klien tidak lagi bergantung pada alamat LAN/dev.
>
> **Cache master data:** GET `packages`, `addons`, `banks`, dan `outlets` memasang `Cache-Control: private, max-age=60, stale-while-revalidate=300` (+ `Vary: Cookie, Authorization`). Endpoint orders/reports/cash tidak di-cache.

### 6.1 Format response

Sukses:

```json
{
  "data": {}
}
```

Error:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Harga harus lebih dari 0"
  }
}
```

| Status | Code | Arti |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body/query tidak lolos Zod |
| 400 | `INVALID_JSON` | Body bukan JSON valid |
| 400 | `OUTLET_REQUIRED` | User belum terhubung ke outlet |
| 401 | `UNAUTHENTICATED` | Tidak ada sesi / sesi tidak valid |
| 403 | `FORBIDDEN` | Role tidak diizinkan |
| 404 | `NOT_FOUND` | Data tidak ditemukan |
| 409 | `DUPLICATE` | Nama/email sudah dipakai |
| 409 | `ALREADY_PAID` | Transaksi sudah dibayar (pembayaran ganda, edit, atau batal order lunas) |
| 409 | `INVALID_STATUS` | Transisi status order tidak valid |
| 409 | `SHIFT_OPEN` | Masih ada shift kas terbuka untuk outlet ini |
| 409 | `SHIFT_CLOSED` | Shift kas sudah ditutup |
| 409 | `LAST_ADMIN` | Aksi akan menghilangkan admin aktif terakhir |
| 500 | `INTERNAL_ERROR` | Kesalahan server |

### 6.2 Daftar endpoint

#### Health & auth

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/` | Publik | JSON status backend (`name`, `status`, `description`, `health`) |
| GET | `/api/health` | Publik | Health check (ping database; `200` bila ok, `503` bila database gagal) |
| GET/POST | `/api/auth/[...all]` | Publik | Handler Better Auth (login, logout, session) |

Login email/PIN:

```bash
curl -i -X POST http://localhost:3001/api/auth/sign-in/email \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@pos.test\",\"password\":\"123456\"}"
```

Cookie sesi dikirim lewat header `set-cookie`. Klien harus memakai `credentials: "include"`.

#### Paket

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/packages?vehicleType=motor\|mobil&includeInactive=true` | admin | Daftar paket, urut `sortOrder` lalu nama |
| POST | `/api/packages` | admin | Buat paket (termasuk `royaltyPrice` dan `ojolPrice`, keduanya nullable) |
| PATCH | `/api/packages/:id` | admin | Ubah sebagian field (termasuk `royaltyPrice` dan `ojolPrice`) |
| DELETE | `/api/packages/:id` | admin | Soft-delete (`active = false`) |

Body POST:

```json
{
  "name": "Cuci Steam Komplit",
  "vehicleType": "motor",
  "price": 35000,
  "royaltyPrice": 500,
  "durationMin": 30,
  "description": "Cuci + wax",
  "sortOrder": 2,
  "active": true
}
```

Aturan:

- `price` integer > 0.
- `royaltyPrice` opsional: integer >= 0 atau `null`; harga khusus untuk order dengan `royalty: true`. Schema update juga menerima field ini.
- `durationMin` opsional dengan default `0`; klien mobile tidak mengirim field ini.
- Duplikat `(outletId, vehicleType, name)` -> `409 DUPLICATE`.
- Nama sama untuk tipe kendaraan berbeda diperbolehkan.
- Harga transaksi lama tidak berubah karena memakai `price_snapshot`.

#### Add-on

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/addons?vehicleType=motor\|mobil&includeInactive=true` | admin | Filter tipe kendaraan |
| POST | `/api/addons` | admin | Buat add-on |
| PATCH | `/api/addons/:id` | admin | Ubah sebagian field |
| DELETE | `/api/addons/:id` | admin | Soft-delete |

Body POST:

```json
{
  "name": "Semprot Wax",
  "price": 10000,
  "unitLabel": "pcs",
  "vehicleTypes": ["motor", "mobil"],
  "active": true
}
```

#### Outlet

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/outlets` | admin | Daftar outlet |
| PATCH | `/api/outlets` | admin | Ubah outlet milik user yang login |

Body PATCH (semua field opsional):

```json
{
  "name": "Cuci Steam Bersama",
  "address": "Jl. Contoh No. 12",
  "phone": "0812-0000-0000",
  "receiptFooter": "Terima kasih",
  "taxPercent": 0
}
```

#### Bank

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/banks` | admin | Bank aktif milik outlet user |
| POST | `/api/banks` | admin | Tambah bank |
| PATCH | `/api/banks/:id` | admin | Ubah nama, nomor rekening, pemilik, atau status aktif bank |

Body POST:

```json
{
  "name": "BCA",
  "accountNumber": "1234567890",
  "accountName": "Cuci Steam Bersama",
  "active": true
}
```

#### Order

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/orders?date=...&from=...&to=...&includePaid=true\|false&limit=...&offset=...&page=...` | admin | Daftar order outlet dalam rentang tanggal (default hari ini, `limit` default 500); menyertakan `meta: { total, limit, offset }` |
| GET | `/api/board` | admin | Papan antrean hari ini: `{ orders, summary: { menunggu, proses, selesai, total, cancelled } }` |
| GET | `/api/orders/:id` | admin | Detail order termasuk item, pembayaran, dan `paidAt` |
| PATCH | `/api/orders/:id` | admin | Ubah item & data pelanggan (hanya saat `menunggu` dan belum dibayar; menghitung ulang `discount`, mendukung `royalty`/`ojol`) |
| POST | `/api/orders` | admin | Buat order (server menghitung total, antrean, invoice numerik > 999, snapshot) |
| PATCH | `/api/orders/:id/status` | admin | Ubah status `menunggu` → `proses` → `selesai` |
| POST | `/api/orders/:id/payments` | admin | Catat pembayaran (`menunggu`/`proses`/`selesai`), mengisi `paidAt` & `shiftId`; mendukung `startProcess: true` untuk bayar + mulai `proses` dalam 1 transaksi; race ganda ditolak `409 ALREADY_PAID` |
| POST | `/api/orders/:id/cancel` | admin | Batalkan order (ditolak `409 ALREADY_PAID` bila sudah ada pembayaran) |
| GET | `/api/receipts/:token` | Publik | Struk publik berbasis UUID order (tidak perlu login) |

Body POST `/api/orders`:

```json
{
  "clientId": "uuid-opsional-untuk-idempotensi",
  "vehicleType": "motor",
  "packageId": "uuid-paket",
  "addons": [ { "addonId": "uuid-addon", "qty": 1 } ],
  "customerName": "Budi",
  "customerPhone": "08123456789",
  "vehicleName": "Honda Beat",
  "plate": "B 1234 ABC",
  "discount": 0,
  "royalty": false,
  "payment": {
    "method": "tunai",
    "cashReceived": 33000
  }
}
```

Aturan order:

- Server otoritatif: klien hanya mengirim `packageId`, `addonId` + `qty`, data pelanggan/kendaraan, dan payment opsional. Server menghitung total, pajak, nomor antrean, invoice (`S-YYYYMMDD-NNN`, mendukung urutan numerik > 999), dan snapshot harga.
- `vehicleName` dan `plate` opsional pada level API; klien Expo mewajibkan `vehicleName` dan mengizinkan `plate` kosong (toggle "Tanpa plat"). `vehicleName` disimpan ke `vehicles.brand`; bila kosong, brand kendaraan tidak diubah.
- `customerName`/`customerPhone` opsional. Untuk order **tanpa plat**, isi keduanya agar riwayat per kendaraan terlacak: server mencari pelanggan berdasarkan (outlet, nama, telepon) lalu kendaraan berdasarkan (outlet, pelanggan, `plate = ''`, brand = nama kendaraan) dan mengisi `orders.vehicle_id`. Bila `customerName` kosong, tidak ada record kendaraan yang dibuat (hanya baris pelanggan "Pelanggan" bila telepon diisi) — perilaku ini disengaja. Kendaraan tanpa plat tidak pernah dicocokkan hanya karena platnya sama-sama kosong.
- Unique plat kendaraan bersifat parsial: `(outlet_id, plate)` unik hanya untuk `plate <> ''`, sehingga banyak kendaraan tanpa plat boleh ada di satu outlet.
- `payment` tetap opsional. `discount` juga diterima schema (integer >= 0, opsional), tetapi nilai yang tercatat dihitung server dari selisih harga, bukan dari input.
- `royalty: true` mengaktifkan aturan ROYALTY: paket dengan nama cocok `/reguler/i` harganya `0`; paket lain memakai `pkg.royaltyPrice ?? pkg.price`; add-on tetap harga normal.
- `ojol: true` mengaktifkan harga OJOL: `pkg.ojolPrice ?? pkg.price` (tanpa aturan Reguler gratis otomatis); add-on tetap harga normal. `royalty` dan `ojol` **saling eksklusif** — mengirim keduanya `true` ditolak `400 VALIDATION_ERROR` (sama di create dan update).
- Promo yang aktif disimpan sebagai `orders.promo_type` (`royalty` jika royalty aktif — didahulukan dari ojol — `ojol` jika hanya ojol, selain itu `null`) dan diekspos sebagai `promoType` di order/laporan serta kolom Promo di Excel.
- Selisih `discount = pkg.price - effectivePrice` dicatat pada order sebagai piutang (`orders.discount`). Pajak dihitung dari subtotal setelah diskon tersebut. Saat `PATCH /api/orders/:id`, `discount` dihitung ulang atau dipertahankan bila paket tidak diganti.
- Order baru selalu status `menunggu`; pembayaran saat pembuatan langsung mengisi `orders.paid_at`.
- Pembayaran dapat dicatat lewat `POST /api/orders/:id/payments`: tanpa `startProcess`, status tetap berjalan (`menunggu`/`proses`) dan menjadi `paid` saat `selesai`; dengan `startProcess: true` (saat `menunggu`), pembayaran + transisi `menunggu` → `proses` (`startedAt` + `paidAt`) dilakukan atomik dalam 1 transaksi.
- Order yang sudah memiliki pembayaran (`paidAt` / baris `payments`) tidak dapat diedit maupun dibatalkan (`409 ALREADY_PAID`).
- `paid` dan `dibatalkan` tidak dapat diubah/dibatalkan lagi.
- UUID order dipakai sebagai token struk publik; tidak ada kolom receipt token terpisah.

#### Shift kas

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/cash-shifts` | admin | Shift terbuka + riwayat 30 shift terakhir |
| POST | `/api/cash-shifts` | admin | Buka shift kas (saldo awal); partial unique index menjamin maks 1 shift terbuka per outlet (`409 SHIFT_OPEN` saat race) |
| POST | `/api/cash-shifts/:id/close` | admin | Tutup shift; hitung kas seharusnya dari pembayaran tunai ber-`shift_id` shift ini |

#### Dashboard & Laporan

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/dashboard/today` | admin | Metrik ringkas hari ini via agregasi SQL (omzet, transaksi, tiket rata-rata, tunai/transfer, motor/mobil) |
| GET | `/api/reports/transactions?from=...&to=...&limit=...&offset=...&page=...` | admin | Transaksi yang **sudah dibayar** dalam rentang, detail add-on, tanpa batas 1.000 baris; mendukung pagination + `meta: { total, limit, offset }` |
| GET | `/api/reports/omzet?from=...&to=...&groupBy=day\|week\|month` | admin | Tren omzet berkala via SQL `SUM`/`GROUP BY` |
| GET | `/api/reports/paket?from=...&to=...` | admin | Agregasi per paket via SQL `SUM`/`GROUP BY` (jumlah & total) |
| GET | `/api/reports/addon?from=...&to=...` | admin | Agregasi per add-on via SQL `SUM`/`GROUP BY` (qty, jumlah, total) |
| GET | `/api/reports/payment-method?from=...&to=...` | admin | Agregasi per metode pembayaran via SQL `SUM`/`GROUP BY` (jumlah & total) |
| GET | `/api/reports/cash?date=YYYY-MM-DD` | admin | Rekonsiliasi kas harian & shift aktif (`payments.shift_id`) |
| GET | `/api/reports/export.csv?from=...&to=...&type=...` | admin | Ekspor CSV (`transactions`, `paket`, `addon`, `payment-method`) tanpa batas 1.000 baris |
| GET | `/api/reports/export.xlsx?from=...&to=...&type=...` | admin | Ekspor Excel `.xlsx` (6 sheet: Ringkasan, Transaksi, Paket, Add-on, Metode Pembayaran, Kas). Sheet aktif mengikuti `type` |

> **Cakupan laporan (paid-only, disengaja):** semua angka dashboard/laporan/export hanya menghitung order yang sudah dibayar (order berpasangan `payments`, bukan `dibatalkan`). Order selesai-belum-bayar (piutang) dan order gratis Rp0 tanpa pembayaran **sengaja tidak masuk** omzet maupun jumlah transaksi laporan; keduanya tetap terlihat di daftar order dan papan antrean. Laporan piutang bila diperlukan adalah fitur sheet/filter terpisah, bukan bagian hitungan omzet.

> **Format Excel:** generator ada di `src/lib/services/report-export.ts` (exceljs). Font Arial, header biru brand, baris bergaris, filter, freeze header, lebar kolom diatur, dan format mata uang Rupiah. Setiap sheet memakai header di baris 6, data mulai baris 7, serta baris **TOTAL** berupa formula `SUM(...)` (bukan nilai statis). Sheet **Ringkasan** memakai formula lintas sheet (`COUNT`, `SUM`, `IF`). Catatan asumsi ditaruh di bawah tabel dan sebagai catatan sel. Sheet **Transaksi** memiliki kolom **Bukti** di paling akhir: gambar bukti transfer JPEG/PNG (data URL) disematkan langsung di selnya, bukti WebP ditandai “Ada bukti”, dan bukti berupa URL menjadi tautan. Di aplikasi Expo, tombol **Export Excel** pada tab **Laporan** membuka pemilih periode ( preset harian/mingguan/bulanan atau tanggal awal–akhir bebas ) lalu memanggil endpoint ini dengan `type=transactions`. Setelah unduhan, aplikasi menampilkan popup nama file + lokasi dengan tombol **Buka file** dan **Bagikan file**: native memakai `expo-file-system`/`expo-sharing`, Expo Web memakai object URL dan Web Share API bila tersedia. Kartu **Total Omzet** di Laporan juga bisa diketuk untuk siklus Hari Ini → Minggu Ini → Bulan Ini → Hari Ini.

#### Audit & Offline Sync

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/audit-logs?entity=...&limit=50&offset=0` | admin | Daftar riwayat audit log |
| GET | `/api/sync/bootstrap` | admin | Master data + counter sequence invoice/antrean untuk cache offline |
| POST | `/api/sync/batch` | admin | Batch sinkronisasi transaksi offline secara idempotent |

#### Settings

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/settings` | admin | Gabungan outlet + bank aktif |
| PATCH | `/api/settings` | admin | Ubah pengaturan outlet (`name`, `address`, `phone`, `receiptFooter`, `taxPercent`; semua opsional) |

Contoh response `GET /api/settings`:

```json
{
  "data": {
    "outlet": { "id": "...", "name": "Cuci Steam Bersama", "taxPercent": 0 },
    "banks": [{ "id": "...", "name": "BCA", "accountNumber": "..." }]
  }
}
```

#### Pengguna

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/api/users?includeInactive=false\|true` | admin | Daftar pengguna outlet (default sertakan nonaktif), termasuk `email` |
| GET | `/api/users?light=1` | admin | Ringkasan `{ id, name, role }` untuk switcher pengguna |
| POST | `/api/users` | admin | Buat pengguna + PIN (`active` default `false` bila tidak dikirim) |
| PATCH | `/api/users/:id` | admin | Ubah nama/email/telepon/aktif |
| POST | `/api/users/:id/pin` | admin | Reset PIN |
| POST | `/api/users/:id/active` | admin | Aktif/nonaktifkan pengguna |

Body POST:

```json
{
  "name": "Siti",
  "email": "siti@contoh.id",
  "password": "112233",
  "role": "admin",
  "phone": "08123456789",
  "active": true
}
```

Body reset PIN:

```json
{ "password": "998877" }
```

Body aktif/nonaktif:

```json
{ "active": false }
```

Aturan:

- `GET /api/users` hanya untuk user aktif; mengembalikan data lengkap termasuk `email` (tidak ada pembatasan berdasarkan peran).
- `?light=1` hanya mengembalikan `id`, `name`, `role` dan hanya untuk outlet yang sama.
- Role yang diterima: hanya `admin`. Menonaktifkan admin terakhir -> `409 LAST_ADMIN`.
- Menonaktifkan user menghapus semua sesinya.
- Tidak ada `DELETE /api/users/:id`; gunakan endpoint aktif/nonaktif.

---

## 7. Service layer

| File | Fungsi utama | Tanggung jawab |
|---|---|---|
| `services/service-packages.ts` | `listServicePackages`, `createServicePackage`, `updateServicePackage`, `deactivateServicePackage` | CRUD paket, filter tipe, validasi harga, duplikat, soft-delete |
| `services/addons.ts` | `listAddons`, `createAddon`, `updateAddon`, `deactivateAddon` | CRUD add-on, filter tipe kendaraan, duplikat, soft-delete |
| `services/outlets.ts` | `listOutlets`, `getOutlet`, `updateOutlet` | Data outlet, konversi pajak numerik ke number |
| `services/banks.ts` | `listBanks`, `createBank`, `updateBank` | Bank aktif per outlet |
| `services/settings.ts` | `getSettings`, `updateSettings` | Gabungan outlet + bank |
| `services/users.ts` | `listUsers`, `listUserSummaries`, `createUser`, `updateUser`, `resetPin`, `setUserActive` | Manajemen pengguna via `createCredentialUser`, proteksi admin terakhir, audit log |
| `services/orders.ts` | `createOrder`, `listOrders`, `countOrders`, `getOrder`, `getReceipt`, `updateOrder`, `updateOrderStatus`, `addOrderPayment`, `cancelOrder`, `getMaxInvoiceSeq` | Order, antrean, invoice numerik > 999, pembayaran (`paidAt`, `shiftId`, `startProcess`), pembatalan, struk publik |
| `services/cash-shifts.ts` | `getCashShiftState`, `getCurrentShiftCash`, `openCashShift`, `closeCashShift` | Buka/tutup shift kas tahan race (`SHIFT_OPEN`), hitung kas berdasarkan `payments.shift_id` |
| `services/reports.ts` | `listReportTransactions`, `countReportTransactions`, `getTodayDashboard`, `getOmzetReport`, `getPackageReport`, `getPaymentMethodReport`, `getAddonReport`, `getCashReportTotal` | Agregasi SQL laporan & dashboard tanpa batas 1.000 baris, daftar transaksi terpaginasi |
| `services/report-export.ts` | `buildReportWorkbook` | Generator workbook Excel `.xlsx` (6 sheet + formula `SUM`/`COUNT`/`IF`) |
| `services/audit.ts` | `listAuditLogs` | Daftar audit log outlet berindeks |
| `services/sync.ts` | `getSyncBootstrap`, `processSyncBatch` | Master data + counter offline (`getMaxInvoiceSeq`) dan sinkronisasi batch idempoten |

Semua service menerima `db: AppDatabase` sebagai argumen pertama.

---

## 8. Validasi

Sumber tunggal: `src/lib/schemas.ts`.

| Schema | Dipakai untuk |
|---|---|
| `servicePackageInputSchema` / `servicePackageUpdateSchema` | Paket |
| `addonInputSchema` / `addonUpdateSchema` | Add-on |
| `outletInputSchema` / `outletUpdateSchema` | Outlet |
| `bankInputSchema` / `bankUpdateSchema` | Bank |
| `userInputSchema` / `userUpdateSchema` / `userCreateSchema` | Pengguna |
| `pinSchema` | PIN/reset PIN |
| `roleSchema`, `vehicleTypeSchema` | Enum domain |
| `orderCreateSchema`, `orderUpdateSchema`, `orderStatusSchema`, `orderCancelSchema`, `orderPaymentInputSchema` | Order |
| `cashShiftOpenSchema`, `cashShiftCloseSchema` | Shift kas |
| `settingsUpdateSchema` | Pengaturan |
| `reportRangeSchema` | Laporan |

Catatan penting: schema update **tidak** memakai `.partial()` pada schema input yang punya `.default()`. Di Zod, `.partial()` tetap menerapkan default, sehingga PATCH `{ "price": 50000 }` bisa mereset `description`, `sortOrder`, dan `active`. Karena itu setiap entitas punya schema update eksplisit.

Perubahan terkini: `servicePackageInputSchema`/`servicePackageUpdateSchema` menerima `royaltyPrice` dan `ojolPrice` (integer >= 0, nullable, opsional) dan `durationMin` default `0`. `orderCreateSchema` menerima `vehicleName`, `discount`, `royalty`, dan `ojol` opsional. `orderUpdateSchema` menerima `royalty` dan `ojol` opsional. `orderPaymentInputSchema` menerima `proofUrl` (wajib untuk transfer: data URL `data:image/jpeg|png|webp;base64,…` maksimal 1.000.000 karakter ≈ 750 KB biner; format lain atau lebih besar ditolak `400 VALIDATION_ERROR`), `referenceNo` opsional, dan `startProcess` opsional. `userInputSchema.active` default `false`, dan `roleSchema` adalah `z.enum(["admin"])`.

---

## 9. Audit log

Tabel `audit_logs` mencatat:

- `outletId`, `userId` (aktor)
- `action`, `entity`, `entityId`
- `before`, `after` (JSONB)
- timestamp

Aksi yang sudah dicatat:

- `user.create`
- `user.update`
- `user.reset_pin`
- `user.activate`
- `user.deactivate`
- `order.create`
- `order.status`
- `order.payment`
- `order.cancel`
- `cash_shift.open`
- `cash_shift.close`

Audit mencakup perubahan paket, add-on, outlet, dan bank melalui service terkait.

---

## 10. Seed data

Jalankan:

```bash
npm run db:seed
```

| Data | Jumlah | Keterangan |
|---|---|---|
| Outlet | 1 | Outlet kosong: nama dari `SEED_OUTLET_NAME` (default `KYANE POS`), alamat/telepon/footer kosong, pajak 0% |
| Admin | 1 | `admin@pos.test` / `123456` (nama: `testing`) — **satu-satunya akun demo** |
| Paket | 0 | Diisi admin lewat Pengaturan → Paket Layanan |
| Add-on | 0 | Diisi admin lewat Pengaturan → Add-on |
| Bank | 0 | Diisi admin lewat Pengaturan → Rekening Bank |

- Seed **insert-only**: aman dijalankan berulang, memakai `onConflictDoNothing` untuk outlet dan hanya membuat admin bila email seed belum ada.
- **Tidak ada data dummy**: tidak ada paket, add-on, rekening, transaksi, ataupun harga contoh. Seluruh master data diisi pengguna setelah login pertama.
- `SEED_OUTLET_NAME` (opsional) mengganti nama outlet saat seed awal; gunakan nama usaha sebenarnya di lingkungan non-lokal.
- PIN `123456` adalah PIN demo untuk akun admin awal. **Wajib diganti** sebelum produksi.
- Seed tidak menimpa setting outlet, PIN, maupun sesi admin yang sudah ada, dan menolak berjalan saat `NODE_ENV=production` kecuali `SEED_ALLOW_PRODUCTION=1` diset untuk bootstrap awal.

---

## 11. Testing

```bash
npm test            # sekali jalan
npm run test:watch  # mode watch
```

Karakteristik:

- Vitest 5 + environment `node`.
- Database test memakai **PGlite in-memory**, bukan Postgres eksternal.
- Migrasi dijalankan otomatis dari folder `drizzle/`.
- `maxWorkers: 2`, `hookTimeout: 60_000`, `testTimeout: 30_000` karena PGlite berat di CPU/memori.
- Route test memakai `vi.mock("next/headers")` dan mengambil cookie dari header `set-cookie` Better Auth.
- Test service memakai `createTestDatabase()` dan menutup koneksi di `afterAll`.

Cakupan saat ini:

| Area | File |
|---|---|
| Health | `src/app/api/health/route.test.ts` |
| Paket (service + route) | `src/lib/services/service-packages.test.ts`, `src/app/api/packages/route.test.ts` |
| Add-on | `src/lib/services/addons.test.ts` |
| Outlet | `src/lib/services/outlets.test.ts` |
| Bank | `src/lib/services/banks.test.ts` |
| Settings | `src/lib/services/settings.test.ts` |
| Pengguna (service + route) | `src/lib/services/users.test.ts`, `src/app/api/users/route.test.ts` |
| Order (service + route) | `src/lib/services/orders.test.ts`, `src/app/api/orders/route.test.ts`, `src/app/api/orders/[id]/route.test.ts` |
| Shift kas (service) | `src/lib/services/cash-shifts.test.ts` |
| Laporan & dashboard (service + route) | `src/lib/services/reports.test.ts`, `src/app/api/reports/omzet/route.test.ts`, `src/app/api/reports/transactions/route.test.ts`, `src/app/api/dashboard/today/route.test.ts` |
| Auth, session & fixture | `src/lib/auth/config.test.ts`, `src/lib/auth/session.test.ts`, `src/lib/auth/credential-user.test.ts` |
| Bank (service + route) | `src/lib/services/banks.test.ts`, `src/app/api/banks/[id]/route.test.ts` |
| Schema & seed | `src/lib/db/schema.test.ts`, `src/lib/db/seed.test.ts` |
| HTTP & validasi | `src/lib/http.test.ts`, `src/lib/schemas.test.ts` |
| Audit & sync | `src/lib/services/audit.test.ts`, `src/lib/services/sync.test.ts`, `src/app/api/audit-logs/route.test.ts`, `src/app/api/sync/route.test.ts` |
| CORS proxy | `src/proxy.test.ts` (origin dev + `WEB_ORIGIN`/`BETTER_AUTH_URL`, preflight `OPTIONS`) |

---

## 12. Environment & setup

### 12.1 Prasyarat

- Node.js 20+ (LTS)
- npm
- PostgreSQL/Supabase untuk development; test tidak memerlukannya

### 12.2 Langkah setup

```bash
npm install
# buat .env.local berisi DATABASE_URL, DIRECT_URL, BETTER_AUTH_SECRET,
# BETTER_AUTH_URL, WEB_ORIGIN (lihat tabel di bawah)

# drizzle.config.ts membaca process.env, bukan .env.local otomatis:
set -a; source .env.local; set +a
npm run db:migrate
npm run db:seed   # seed memuat .env.local sendiri lewat tsx --env-file=.env.local
npm run dev -- -p 3001
```

Root `/` mengembalikan JSON status dan `GET /api/health` mengembalikan 200; **tidak ada UI web** yang dibuka di browser. Port `3001` dipakai karena `3000` dipakai proyek lain di mesin ini. Untuk web preview Expo, backend harus berjalan di `localhost:3001` agar base URL dan cookie sesi sesuai.

### 12.3 Environment variable

| Variabel | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | Ya | Koneksi runtime (Supabase transaction pooler) |
| `DIRECT_URL` | Ya, untuk migrasi | Koneksi migrasi; wajib di-export ke shell sebelum `npm run db:migrate` karena `drizzle.config.ts` membaca `process.env` |
| `SUPABASE_SERVICE_ROLE_KEY` | Tidak | Disiapkan, belum dipakai backend F1 |
| `BETTER_AUTH_SECRET` | Ya | Minimal 32 karakter |
| `BETTER_AUTH_URL` | Ya | Base URL backend, mis. `http://localhost:3001` (produksi: `https://<backend>.vercel.app`); juga jadi origin CORS yang diizinkan |
| `WEB_ORIGIN` | Ya | Origin yang diizinkan untuk CORS/trusted origin; comma-separated didukung |
| `NODE_ENV` | Tidak | `development` / `test` / `production` |
| `SEED_OUTLET_NAME` | Tidak | Nama outlet saat `db:seed` awal; default `KYANE POS`. Seed tidak membuat data contoh lain |
| `SEED_ALLOW_PRODUCTION` | Tidak (wajib `1` saat seed produksi) | Mengizinkan `db:seed` berjalan sekali saat `NODE_ENV=production` untuk bootstrap admin awal |
| `EXPO_PUBLIC_API_BASE_URL` | Ya, untuk build mobile | Base URL backend yang dipakai Expo, mis. `https://<backend>.vercel.app`; dibaca saat build/EAS update |

### 12.4 Script npm

| Script | Fungsi |
|---|---|
| `npm run dev` | Next.js development |
| `npm run build` | Build produksi |
| `npm run start` | Jalankan hasil build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest sekali jalan |
| `npm run db:generate` | Generate migrasi Drizzle |
| `npm run db:migrate` | Jalankan migrasi (butuh `DIRECT_URL` terekspor di shell) |
| `npm run db:seed` | Seed data awal (`tsx --env-file=.env.local src/lib/db/seed.ts`) |

---

## 13. Batasan & utang teknis

Hal-hal berikut **belum** dikerjakan dan perlu diketahui tim:

| # | Item | Rencana |
|---|---|---|
| 1 | Endpoint `PATCH /api/banks/:id` sudah tersedia | Selesai |
| 2 | Audit mencakup transaksi dan master data | Sudah dilakukan |
| 3 | Cek “admin terakhir” memakai count lalu update, belum dalam transaksi | F7 (race condition) |
| 4 | Endpoint update/reset user berdasarkan `id` memeriksa outlet pemilik | Selesai — B2 (`requireOutlet` + scoping `outletId` di semua route bertenant) |
| 5 | `GET /api/outlets` mengembalikan outlet milik user | Selesai — B2 (`requireOutlet` di `outlets/route.ts`) |
| 6 | Belum ada rate limiting login/PIN | F7 |
| 7 | Belum ada observability/log terstruktur | F7 |
| 8 | PIN admin demo `123456` saat seed awal | Ganti setelah bootstrap; seed tidak menimpa PIN yang sudah diubah (B4) |
| 9 | Frontend web sudah dihapus; repo hanya backend API + klien Expo | Sudah dilakukan |
| 10 | Endpoint settings, dashboard hari ini, dan sync offline | Selesai |
| 11 | Fallback base URL mobile `http://192.168.101.4:3001` di `mobile/src/lib/storage.ts` hanya untuk development | Set `EXPO_PUBLIC_API_BASE_URL` untuk produksi |
| 12 | CORS origin dev saja | Selesai — `src/proxy.ts` juga membaca `WEB_ORIGIN`/`BETTER_AUTH_URL` (comma-separated) |

Catatan klien mobile (Expo): `mobile/app.json` memakai `android.package` dan `ios.bundleIdentifier` = `com.kyane.pos` dengan `userInterfaceStyle: "light"` (tanpa dark mode); `expo-system-ui` sudah dihapus dari dependency. Base URL di `mobile/src/lib/storage.ts` mengutamakan `EXPO_PUBLIC_API_BASE_URL`; bila kosong, `http://localhost:3001` saat `Platform.OS === 'web'` (supaya cookie `SameSite=Lax` ikut terkirim) dan untuk native diturunkan dari `hostUri` Expo dengan fallback hardcode `http://192.168.101.4:3001` yang hanya relevan untuk development.

---

## 14. Checklist Deployment (Vercel + Supabase)

- [ ] Project Supabase aktif; `DATABASE_URL` (transaction pooler) dan `DIRECT_URL` (direct) tersedia.
- [ ] Environment variables Vercel terisi: `DATABASE_URL`, `DIRECT_URL`, `BETTER_AUTH_SECRET` (≥32 karakter), `BETTER_AUTH_URL=https://<backend>.vercel.app`, `WEB_ORIGIN=https://<backend>.vercel.app` (tambahkan origin lain dengan koma bila perlu), `NODE_ENV=production`.
- [ ] Migrasi dijalankan dengan koneksi **direct**: export `DIRECT_URL` ke shell, lalu `npm run db:migrate`; dilanjutkan bootstrap seed sekali via `SEED_ALLOW_PRODUCTION=1 npm run db:seed`.
- [ ] PIN demo `123456` diganti di lingkungan produksi.
- [ ] Deploy backend; verifikasi `GET /` → JSON status dan `GET /api/health` → 200.
- [ ] Build/refresh Expo dengan `EXPO_PUBLIC_API_BASE_URL=https://<backend>.vercel.app`, lalu uji login dan satu transaksi dari aplikasi.
- [ ] Preflight `OPTIONS /api/*` dari origin produksi balas 204 dengan header CORS yang benar.

---

## 15. Jobdesk Backend Developer

### 15.1 Tanggung jawab utama

1. **Skema & migrasi database**
   - Menjaga `src/lib/db/schema.ts` sebagai sumber tunggal.
   - Menulis migrasi lewat `drizzle-kit generate`, bukan mengubah database manual.
   - Memastikan migrasi aman, reversible bila memungkinkan, dan tidak merusak data produksi.

2. **Auth & otorisasi**
   - Menjaga konfigurasi Better Auth (email/PIN, session).
   - Menegakkan role di Route Handler, bukan di halaman.
   - Menjaga agar user nonaktif tidak bisa memakai sesi lama.
   - Menangani reset PIN dan pencabutan sesi.

3. **Route Handler API**
   - Membuat endpoint di `src/app/api/**` sesuai kontrak PRD.
   - Route tetap tipis: parsing, auth, panggil service, response/error.
   - Menjaga format `{ data }` dan `{ error: { code, message } }`.

4. **Service layer & logika bisnis**
   - Menaruh aturan bisnis di `src/lib/services/**`.
   - Service menerima `db` sebagai argumen dan tidak bergantung pada `next/headers`.
   - Menjaga aturan harga, snapshot, duplikat, soft-delete, dan scoping outlet.

5. **Validasi & kontrak data**
   - Memperbarui `src/lib/schemas.ts` untuk setiap input baru.
   - Memastikan schema update tidak mereset field yang tidak dikirim.
   - Menjaga pesan validasi dalam Bahasa Indonesia.

6. **Audit log**
   - Mencatat aksi sensitif: siapa, kapan, aksi apa, sebelum/sesudah.
   - Memastikan audit tidak membocorkan PIN/password.

7. **Testing**
   - Menulis test service dan route dengan PGlite.
   - Menguji kasus sukses, validasi, duplikat, otorisasi, dan efek samping.
   - Menjaga `npm test`, `npm run lint`, `npm run typecheck`, dan `npm run build` tetap hijau.

8. **Dokumentasi & integrasi**
   - Menjaga dokumen ini dan kontrak API tetap akurat.
   - Berkoordinasi dengan tim mobile soal bentuk response/error.
   - Membantu QA mereproduksi bug backend.

9. **Keamanan & operasional**
   - Menjaga secret hanya di environment server.
   - Memvalidasi env saat startup.
   - Merencanakan migrasi produksi dan rollback.
   - Menjaga dependency tetap di-pin dan memperbarui dengan sadar.

### 15.2 Yang bukan jobdesk backend

- Membuat halaman/komponen visual atau layout UI (tidak ada UI web di repo ini).
- Mengatur state client (TanStack Query/Zustand) dan cache IndexedDB.
- Menulis test E2E UI atau mengatur desain PWA shell.
- Menentukan harga/pajak bisnis; nilai tersebut dibaca dari database/Pengaturan.

### 15.3 Jobdesk per fase

| Fase | Deliverable backend | Status |
|---|---|---|
| **F1 — Fondasi** | Schema + migrasi, auth, API master data, API pengguna, seed, test | Selesai |
| **F2 — Kasir Inti** | API pelanggan/kendaraan, order + invoice + nomor antrean atomik, `price_snapshot`, pembayaran tunai/transfer, buka/tutup kas, pembatalan + audit, token struk digital, idempotensi `client_id` | Selesai |
| **F3 — Papan Status** | Query board hari ini, filter tipe/status, update status dengan aturan transisi, data timer/estimasi, dukungan polling/real-time | Selesai |
| **F4 — Laporan** | Query agregasi harian/mingguan/bulanan, per paket/add-on/metode bayar/kas, export CSV, pembatasan role | Selesai |
| **F6 — Offline** | Sinkronisasi batch/idempotent (`/api/sync/batch`), penanganan konflik, endpoint bootstrap master data (`/api/sync/bootstrap`) | Selesai |
| **F7 — Polish** | Audit penuh, rate limiting, observability, hardening keamanan, runbook backup/migrasi | Belum |

### 15.4 Definition of Done backend

Sebuah pekerjaan backend dianggap selesai bila:

- [ ] Perubahan schema punya migrasi dan test.
- [ ] Input divalidasi dengan Zod di `src/lib/schemas.ts`.
- [ ] Logika bisnis ada di service, bukan di route/halaman.
- [ ] Route memakai `initializeServer()`, `requireUser()`, dan `jsonError()`.
- [ ] Aksi sensitif menulis `audit_logs`.
- [ ] Ada test PGlite untuk kasus sukses, validasi, dan otorisasi.
- [ ] `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` lulus.
- [ ] Dokumen backend/kontrak API diperbarui bila ada perubahan.
- [ ] PR direview minimal oleh satu anggota tim lain.

### 15.5 Ritme kerja & kolaborasi

- **Harian**: cek PR/issue, perbaiki bug backend, pastikan test tetap hijau.
- **Sebelum mulai fitur**: baca PRD dan rencana fase terkait; konfirmasi kontrak API ke tim mobile.
- **Saat menambah endpoint**: update dokumen ini + beri contoh request/response.
- **Sebelum merge**: pastikan migrasi bisa dijalankan di database bersih dan tidak hanya di PGlite.
- **Saat rilis**: koordinasi migrasi produksi, seed, dan environment variable dengan pemilik deploy.

---

## 16. Referensi

- [`prd.md`](../../prd.md) — spesifikasi produk.
- [`CONTRIBUTING.md`](../../CONTRIBUTING.md) — aturan branch, commit, dan kode.
- [`docs/superpowers/plans/2026-10-20-01-fondasi.md`](../superpowers/plans/2026-10-20-01-fondasi.md) — rencana F1.
- [`docs/superpowers/plans/README.md`](../superpowers/plans/README.md) — peta rencana F1–F7.
- Pull Request backend F1: [#1](https://github.com/irgifebry/pos-steam/pull/1).

---

Dokumen ini hidup. Setiap endpoint, aturan bisnis, atau keputusan teknis baru **wajib** memperbarui file ini agar tim mobile dan QA punya kontrak yang sama.
