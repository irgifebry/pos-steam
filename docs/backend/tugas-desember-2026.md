# Tugas Backend — Desember 2026

Dokumen ini adalah daftar pekerjaan **backend** hasil audit frontend Desember 2026. Ditujukan untuk PIC backend (Najwan) dan agent AI yang mengerjakan backend. Konteks: seluruh perbaikan frontend (`mobile/`) sudah selesai dan **tidak mengubah kontrak API**; daftar di bawah adalah hal-hal yang hanya bisa diperbaiki di sisi `src/` dan tidak boleh dikerjakan dari frontend.

Baca juga kontrak yang berlaku di [`README.md`](./README.md) dokumen ini dan [`prd.md`](../../prd.md).

## Prinsip

1. Jangan mengubah bentuk response yang sudah dipakai mobile tanpa koordinasi: sukses `{ data }`, error `{ error: { code, message } }`.
2. Kode error yang dipakai mobile offline: `ALREADY_PAID`, `INVALID_STATUS`, `VALIDATION_ERROR`, `OUTLET_REQUIRED`, `UNAUTHENTICATED`, `NETWORK_ERROR` (client-side).
3. `POST /api/sync/batch` sekarang dipakai client sungguhan (outbox offline). Hasil per item harus **berurutan sama dengan urutan item**, create sukses mengembalikan `orderId`, dan `clientId` tetap idempoten.
4. Setiap perbaikan wajib disertai test backend (`npm test` harus hijau) dan, bila skema berubah, migrasi lewat `drizzle-kit generate` (bukan edit SQL manual).

---

## P0 — Keamanan dan uang

### B1. Sign-up publik menghasilkan admin aktif

- Bukti: `src/lib/auth/config.ts:47-58` (`emailAndPassword.enabled`, `role` default `admin`, `active` default `true`), `src/lib/db/schema.ts:49,52`, handler publik di `src/app/api/auth/[...all]/route.ts`. Test `src/lib/auth/config.test.ts:25-31` bahkan mengunci perilaku ini.
- Risiko: siapa pun bisa `POST /api/auth/sign-up/email` dan langsung menjadi admin aktif dengan sesi valid.
- Minta:
  - Nonaktifkan sign-up publik (mis. `emailAndPassword.disableSignUp` bila didukung versi Better Auth ini, atau tolak path `/sign-up/*`).
  - Buat akun hanya lewat endpoint admin terautentikasi yang sudah ada (`POST /api/users` → `createUser`).
  - Default user baru: role non-privileged dan `active = false` sampai diaktifkan admin.
  - Tambahkan `requireAdmin()` untuk endpoint manajemen pengguna.
  - Audit tabel `user`: hapus/nonaktifkan akun tak dikenal.
- Acceptance: sign-up publik ditolak; test baru membuktikan penolakan; akun lama yang sah tetap bisa login.

### B2. Sesi dengan `outletId` NULL melewati filter tenant

- Bukti: route memakai `user.outletId ?? undefined` (`src/app/api/users/[id]/pin/route.ts`, `[id]/route.ts`, `users/route.ts`, `outlets/route.ts`, `packages/[id]/route.ts`, `addons/[id]/route.ts`); service melewati predicate outlet bila `undefined` (`src/lib/services/users.ts:73-89,177-188,249-257`, `outlets.ts:31-35`, `service-packages.ts`, `addons.ts`). Kolom `user.outlet_id` nullable dengan `onDelete: set null` (`schema.ts:51`).
- Risiko: akun tanpa outlet (termasuk hasil B1) bisa membaca semua user/outlet dan me-reset PIN user mana pun.
- Minta:
  - Helper `requireOutlet(user)` yang mengembalikan outlet non-null atau 403.
  - Jangan pernah meneruskan `undefined` dari route ke service.
  - Jadikan `outletId` wajib untuk akun admin (migrasi data + constraint).
- Acceptance: test route dengan sesi `outletId = null` menerima 403/400 di semua endpoint bertenant.

### B3. State machine pembayaran bocor (uang vs order bisa tidak sinkron)

- Bukti: `addOrderPayment` tidak mengubah status (`src/lib/services/orders.ts:930-945`); `cancelOrder` hanya menolak `paid`/`dibatalkan` (`orders.ts:967-978`) sehingga order yang sudah dibayar saat `menunggu`/`proses` masih bisa dibatalkan; `updateOrder` saat `menunggu` menghitung ulang dari `pkg.price` tanpa rekonsiliasi payment dan meninggalkan `discount` lama (`orders.ts:668-835`); `payments_order_unique` mencegah penagihan selisih.
- Risiko: kas diterima tetapi order batal/diedit; rekonsiliasi shift kas (`cash-shifts.ts:167-180`, berbasis jendela waktu) tidak akan cocok dengan laporan pendapatan.
- Minta:
  - Blokir cancel/edit bila payment sudah ada, **atau** buat record refund/void eksplisit.
  - Sediakan transisi bayar + mulai proses dalam satu transaksi (mobile saat ini memanggil dua request berurutan).
  - Simpan `paid_at`/status pembayaran pada order; hitung ulang `discount` saat edit atau bekukan harga setelah bayar.
- Acceptance: test pay→cancel dan pay→edit ditolak atau tercatat refund-nya; tidak ada state di mana `payment.amount ≠ grandTotal` tanpa jejak.

### B4. Seed destruktif

- Bukti: `src/lib/db/seed.ts:18-38` me-reset nama/alamat/telepon/footer/pajak outlet lewat `onConflictDoUpdate`; `:61-75` me-reset PIN admin demo menjadi `123456` dan menghapus sesinya. `README.md` root menyuruh menjalankan seed saat deploy.
- Minta:
  - Seed insert-only untuk data yang sudah ada.
  - Jangan pernah me-reset kredensial pada seed biasa.
  - Tolak berjalan saat `NODE_ENV=production` kecuali flag eksplisit; pisahkan seed demo.
- Acceptance: menjalankan seed dua kali tidak mengubah setting outlet maupun PIN.

---

## P1 — Akurasi laporan dan performa

### B5. Nomor invoice mentok di 999 per hari

- Bukti: `orders.ts:539-551` memakai `max(invoice_no)` leksikografis + `slice(-3)`; pola sama di `sync.ts:30-37`. Setelah 999, nilai berikutnya (`...-1000`) terurut lebih kecil sehingga tabrakan terus dan request gagal setelah 3 retry.
- Minta: counter row per outlet/tanggal (`UPDATE … RETURNING` dalam transaksi) atau parsing numerik `split_part(... )::int`. Terapkan juga pada jalur sync.
- Acceptance: test batas 999 → 1000 menghasilkan invoice unik tanpa error.

### B6. Laporan terpotong diam-diam

- Bukti: `reports.ts:52-58` memanggil `listOrders` limit 1000 (`orders.ts:313-318`); `GET /api/orders` limit 500 (`src/app/api/orders/route.ts`). Frontend sudah menampilkan peringatan di batas 500, tetapi angka server tetap salah di atas batas.
- Minta: agregasi di SQL (`SUM`/`GROUP BY`) untuk omzet, paket, add-on, metode pembayaran, kas; pagination dengan `total` untuk daftar transaksi. Jangan mengubah nama field yang dipakai mobile tanpa koordinasi.
- Acceptance: dataset > 1.000 transaksi menghasilkan total laporan yang sama dengan jumlah manual; test regresi ditambahkan.

### B7. Index database hilang di jalur panas

- Bukti: tidak ada `index()` di `schema.ts`; `order_items` tanpa index `order_id` (`schema.ts:217-229`), `audit_logs` tanpa index (`:268-278`). Dipakai `hydrateOrders` (`orders.ts:333-337`) dan `listAuditLogs` (`audit.ts:27-33`). Postgres tidak mengindeks FK otomatis.
- Minta migrasi index:
  - `order_items(order_id)`
  - `audit_logs(outlet_id, created_at desc)`
  - `audit_logs(entity, entity_id)`
  - pertimbangkan `orders(outlet_id, business_date, status)`
- Acceptance: `EXPLAIN` pada query hydrate/audit memakai index.

### B8. Race shift kas

- Bukti: `openCashShift` check-then-insert tanpa unique index (`cash-shifts.ts:111-121`); `expectedCash` dihitung dari pembayaran tunai sejak `createdAt` shift (`:167-180`).
- Minta: partial unique index "satu shift terbuka per outlet"; hubungkan payment ke `shift_id` agar rekonsiliasi tidak bergantung jendela waktu.
- Acceptance: dua request buka shift bersamaan menghasilkan satu sukses dan satu 409.

### B9. Nomor referensi transfer tidak diperlukan (keputusan produk)

- Bukti lapangan: deployment produksi menolak transfer dengan "Nomor referensi transfer wajib diisi". Di kode repo, `referenceNo` sudah opsional (`schemas.ts` `orderPaymentInputSchema`; `resolvePayment` di `orders.ts` tidak mewajibkannya), jadi deployment kemungkinan menjalankan versi lama.
- Minta: deploy ulang backend terbaru dan pastikan transfer hanya membutuhkan `bankId` + `proofUrl`. Frontend sudah tidak mengirim `referenceNo`.
- Acceptance: pembayaran transfer tanpa `referenceNo` berhasil di produksi.

### B10. Bukti transfer harus muncul di API dan Excel

- Bukti: `payments.proof_url` tersimpan (`schema.ts:242`, ditulis `orders.ts:193`, divalidasi maks 8.000.000 karakter di `schemas.ts:119`), tetapi tidak pernah dikirim: `OrderPaymentView`/`hydrateOrders` membuangnya dan `listReportTransactions` (`reports.ts`) tidak menyertakan payment. Frontend sudah siap: tipe `OrderPayment.proofUrl` dan pratinjau bukti di riwayat Laporan menunggu field ini.
- Minta:
  1. Sertakan `proofUrl` pada payment view order dan pada transaksi laporan.
  2. Sematkan gambar bukti ke Excel (`src/lib/services/report-export.ts`, exceljs `addImage` per baris transaksi transfer) atau — bila gambar terlalu besar — sertakan kolom URL bukti. Bukti dari client dibatasi maks 2 MB, format JPG/PNG/WEBP.
- Acceptance: transaksi transfer dari mobile menampilkan bukti di riwayat dan di file Excel hasil export.

### B11. Pengerasan lain (kerjakan bila menyentuh area yang sama)

- CORS/origin: origin localhost dan IP privat selalu diizinkan termasuk credentials (`src/proxy.ts:5,22-29,41`; `src/lib/auth/config.ts:26-33`). Batasi origin dev ke `NODE_ENV=development`.
- `WEB_ORIGIN` didokumentasikan comma-separated, tetapi `src/lib/env.ts:9` hanya menerima satu URL → terima daftar atau perbaiki dokumentasi + env.
- TLS database dimatikan (`src/lib/db/client.ts:15`, `rejectUnauthorized: false`) → verifikasi sertifikat.
- CSV export rentan formula injection (`src/app/api/reports/export.csv/route.ts`, `escapeCsv` hanya mengutip koma/quote/newline) → netralkan sel yang diawali `=`, `+`, `-`, `@`.
- `settingsUpdateSchema` kosong dan `updateSettings` no-op (`schemas.ts:164`, `settings.ts:25-32`) → implementasikan atau hapus endpoint-nya dengan koordinasi.
- `discount` pada `orderCreateSchema` diabaikan server (`schemas.ts:131`) → tolak atau dokumentasikan.
- `orders.client_id` unik global (`schema.ts:178`) → sebaiknya unik per outlet.
- Migrasi role lama: `drizzle/0003` hanya mengubah default; user dengan role lama bisa terkunci (`session.ts:24-25`) → migrasi data.
- `reportRangeSchema` hanya regex tanggal (`schemas.ts:105-107`) → tanggal tidak valid harus 400, bukan 500.
- Race pembayaran (check-then-insert) menghasilkan 500, harusnya 409 (`orders.ts:919-931`).
- `updateOrderStatus`/`cancelOrder` menulis audit di luar transaksi (`orders.ts:874-891,971-988`); CRUD paket/addon/bank/outlet belum diaudit.
- `GET /api/health` selalu 200 tanpa mengecek database (`src/app/api/health/route.ts`).
- Kolom status/metode/role berupa text tanpa CHECK constraint (`schema.ts:49,105,168,185,236`).

## Kontrak sync offline (sudah dipakai mobile)

Mobile sekarang mengirim outbox lewat `POST /api/sync/batch`:

- Item create dikirim lebih dulu; aksi status pembayaran untuk `clientId` yang sama ditahan client sampai server mengembalikan `orderId`.
- Urutan `results` harus sama dengan urutan `items`.
- Error yang dianggap terminal oleh client untuk aksi: `ALREADY_PAID`, `INVALID_STATUS`. Error permanen create: `VALIDATION_ERROR`, `OUTLET_REQUIRED`, `NOT_FOUND`, `UNAUTHENTICATED`.
- Bila menambah operasi baru (mis. `order.cancel` pada sync), koordinasikan dulu dengan PIC frontend.

## Cara verifikasi perubahan backend

```bash
npm test
npx tsc --noEmit
npm run build
```

Catat hasil dan keputusan perubahan kontrak di dokumen ini (bagian "Status").

## Status

- [x] B1 sign-up publik (sign-up publik dimatikan, akun dibuat lewat `POST /api/users` dengan default `active: false`; tanpa role baru / `requireAdmin` di irisan ini)
- [x] B2 guard outlet (`requireOutlet` melempar `400 OUTLET_REQUIRED` pada route bertenant; constraint `NOT NULL` DB menyusul)
- [x] B3 state machine pembayaran (tolak edit/cancel setelah bayar `409 ALREADY_PAID`, tambah `orders.paid_at`, hitung ulang `discount` saat edit, dukung `startProcess` atomik di `/payments`)
- [x] B4 seed aman (insert-only, tidak mereset PIN/outlet, menolak `NODE_ENV=production` tanpa `SEED_ALLOW_PRODUCTION=1`)
- [x] B5 invoice > 999 (parsing numerik `split_part` lewat `getMaxInvoiceSeq` di `orders` dan `sync`)
- [x] B6 laporan tanpa potongan (agregasi SQL untuk omzet, dashboard, paket, add-on, metode pembayaran, kas; pagination + `meta.total` di `/api/orders` dan `/api/reports/transactions`)
- [x] B7 index database (migrasi `0007`: `order_items_order_idx`, `audit_logs_outlet_created_idx`, `audit_logs_entity_idx`, `orders_outlet_date_status_idx`)
- [x] B8 race shift kas (migrasi `0008`: partial unique index `cash_shifts_outlet_open_unique`, kolom `payments.shift_id`, dan rekonsiliasi berdasarkan `shift_id`)
- [x] B9 deploy backend terbaru (referensi transfer opsional) — backend terbaru ter-deploy ke Vercel, migrasi `0006–0008` diterapkan ke Supabase, dan transfer tanpa `referenceNo` (hanya `bankId` + `proofUrl`) terverifikasi berhasil di production lewat order test yang kemudian dibersihkan (13 Des 2026)
- [x] B10 proofUrl di API dan Excel (`proofUrl` pada payment order dan transaksi laporan; gambar JPEG/PNG disematkan di kolom Bukti Excel, WebP ditandai, URL jadi tautan; struk publik tidak membawa `proofUrl`)
- [x] **Defect lanjutan B10 — anchor gambar bukti salah posisi (ditemukan 13 Des 2026 dari file `laporan-transactions-2026-12-13.xlsx`):** gambar tertanam ada di `xl/media/image1.png`, tetapi anchor-nya di sheet Transaksi `drawing1.xml` menunjuk `col=0,row=0` (sel A1, menutupi judul), bukan kolom Bukti (K) pada baris transaksinya; sel K7 sendiri kosong tanpa hyperlink. Perbaiki penempatan `addImage` di `src/lib/services/report-export.ts` agar gambar muncul pada sel Bukti baris transaksi yang bersangkutan (atau hyperlink bila tidak disematkan). Sekalian lengkapi kolom export yang belum ada: nama kendaraan (`vehicles.brand`), nama kasir/admin, telepon pelanggan, tender + kembalian tunai, serta rincian diskon dan pajak per transaksi — data-data ini sudah ada di order/payment, tinggal dipetakan ke `ReportTransaction` dan kolom sheet Transaksi. (`admin` bahkan sudah ada di `ReportTransaction` tetapi belum menjadi kolom sheet Transaksi.) **Status 13 Des 2026:** anchor gambar sudah diperbaiki ke sel Bukti baris transaksi (`tl`/`ext`), kolom kendaraan, admin, telepon pelanggan, bank tujuan, tender, kembalian, diskon, serta pajak sudah ditambahkan ke sheet Transaksi, dan atribusi omzet Sheet Paket sudah diperbaiki memakai subtotal item paket, dan Sheet Kas sekarang mengambil shift berdasarkan rentang tanggal export (bukan 30 terakhir) dengan shift berjalan tampil `-`, dan kolom Tanggal memakai nilai tanggal Excel asli, promo per transaksi disimpan di `orders.promo_type` (migrasi `0011`) dan tampil sebagai kolom Promo, dan cakupan laporan diputuskan paid-only (didokumentasikan di README backend).

Hasil audit file `laporan-transactions-2026-12-13 (1).xlsx` (13 Des 2026) terhadap API `GET /api/reports/transactions` — angka transaksi lunas cocok 1:1 (3 transaksi, masing-masing Rp 17.000), tetapi ditemukan kekurangan lain:

- Kedua gambar bukti (JPEG dan PNG) sama-sama ber-anchor `col=0,row=0` (A1) di `drawing1.xml`, menimpa judul; sel kolom Bukti (K) kosong karena kode men-`null`-kan nilai sel saat gambar disematkan.
- Sheet Paket menghitung omzet dari `grandTotal`, sehingga nilai add-on dan pajak ikut teratribusi ke paket.
- Sheet Kas mengekspor shift yang masih berjalan dengan `closingCash`/`expectedCash`/`difference` = 0 (harusnya kosong/`-`), dan sumbernya `getCashShiftState` yang berhenti di 30 shift terakhir — export periode lama bisa terpotong diam-diam.
- Cakupan transaksi hanya order yang punya payment (`innerJoin payments`, bukan `dibatalkan`): order selesai-belum-bayar (piutang) dan order gratis Rp 0 tidak muncul sama sekali. Bila ini disengaja untuk omzet, dokumentasikan; bila tidak, tambahkan sheet/filter piutang. **Keputusan 13 Des 2026:** disengaja paid-only dan didokumentasikan di `docs/backend/README.md` bagian Dashboard & Laporan.
- Kolom Tanggal berupa teks terformat (`13 Des 2026`) tanpa jam — tidak bisa diurutkan/difilter sebagai tanggal Excel asli.
- **Promo ROYALTY/OJOL tidak bisa ditunjukkan per transaksi**: flag `royalty`/`ojol` hanya dipakai sesaat untuk menghitung harga (`resolvePackagePrice` di `orders.ts`) dan **tidak disimpan** — tabel `orders` hanya punya `discount`. Excel karena itu tidak bisa membedakan diskon ROYALTY vs OJOL (hanya terlihat jumlah diskonnya, itu pun tidak diexport). Bila laporan promo diperlukan: tambah kolom `promo_type` (`royalty`/`ojol`/null) saat create order, expose di OrderView, dan export sebagai kolom Promo.
- **Tujuan transfer tidak ikut**: `payments.bank` (mis. `BCA - 1234567890`), `tender`, `change_amount`, dan `reference_no` tersimpan di database dan sudah tampil di detail pembayaran aplikasi (`OrderPaymentView`), tetapi `reports.ts` tidak men-select-nya sehingga tidak masuk Excel. Tambahkan select + kolom Bank Tujuan / Tender / Kembalian pada sheet Transaksi.
- [x] B11 pengerasan lain (selesai: tanggal kalender tidak nyata sekarang ditolak `400 VALIDATION_ERROR` lewat `isoDateSchema` bersama di laporan, orders, dan kas; export CSV menetralkan sel string berbahaya `= + - @`; `GET /api/health` benar-benar ping database dan balas `503` bila gagal; `WEB_ORIGIN` menerima daftar URL comma-separated; origin dev localhost/IP privat/Expo hanya diizinkan CORS dan trustedOrigins saat `NODE_ENV=development`; TLS database non-lokal memverifikasi sertifikat dengan Supabase Root 2021 CA (`rejectUnauthorized: true` + CA `prod-ca-2021`); `orders.client_id` unik per outlet (migrasi `0009`); CHECK constraint untuk status order, tipe kendaraan, metode pembayaran, dan role user (migrasi `0010`); `PATCH /api/settings` benar-benar mengubah outlet. Sudah beres di kode: `discount` dari client terdokumentasi diabaikan server (dihitung ulang dari royalty/ojol), race pembayaran paralel balas `409 ALREADY_PAID`, tidak ada user legacy non-admin di production (CHECK `user_role_valid` lolos), audit order/cash-shift/users di dalam transaksi)

## Audit caching aplikasi (14 Des 2026) — tugas lanjutan untuk Najwan

Temuan audit `mobile/` + `src/app/api` (14 Des 2026):

- **Belum ada HTTP cache di backend**: client mobile memakai `fetch` polos di `mobile/src/lib/api.ts` untuk setiap request (tanpa dedupe/cache), dan di backend hanya route export Excel yang memasang `Cache-Control: no-store`; endpoint GET lain tidak memasang header cache. React Native (OkHttp tanpa HTTP cache) juga praktis mengabaikan header cache, jadi menambah header saja kemungkinan tidak banyak membantu client mobile.
- **Yang sudah ada di frontend**: sesi tersimpan di SecureStore dan profil user di AsyncStorage ditampilkan lebih dulu saat cold start (`AuthContext` menampilkan UI dari cache lalu memvalidasi ke jaringan); master data Kasir (paket + add-on) punya guard memori 60 detik (`lastMasterLoadRef`) yang hilang saat aplikasi ditutup; state layar tab tertahan di memori selama aplikasi hidup; antrean offline/outbox persisten di AsyncStorage. Data antrean di-refresh saat fokus + polling 10 detik, laporan di-refresh saat fokus — keduanya sengaja tidak dipersistenkan (status antrean berubah antar-kasir secara real-time, angka laporan harus akurat).
- **Akibatnya** cold start selalu menunggu jaringan ke Vercel/Supabase (termasuk cold start function) untuk paket/add-on, daftar bank, laporan, dan halaman Pengaturan, padahal master data (paket, add-on, bank, outlet) jarang berubah.

Tugas yang diminta (belum dikerjakan):

- [x] Backend: pertimbangkan `Cache-Control` pendek (mis. `private, max-age=60` + stale-while-revalidate) **hanya** untuk endpoint master data yang jarang berubah (`packages`, `addons`, `banks`, `outlets`), lalu ukur di device apakah client React Native/Vercel benar-benar memanfaatkannya. Jangan cache endpoint orders/reports/cash (data status dan uang yang harus selalu mutakhir). **Status 14 Des 2026:** header `private, max-age=60, stale-while-revalidate=300` (+ `Vary: Cookie, Authorization`) sudah dipasang di keempat GET master data; pengukuran device khusus pemanfaatan cache HTTP di React Native belum dilakukan — perbaikan latency utama yang terukur adalah region `sin1` (lihat hasil ukur di atas), jadi header ini bersifat pelengkap untuk klien web/HTTP-cache-aware.
- [x] Frontend (koordinasikan dengan Irgi bila dikerjakan dari mobile): cache persisten AsyncStorage pola stale-while-revalidate untuk master data per outlet (tampil instan dari cache, refresh di background, kunci per outlet) dan cache outlet aktif bersama user di `AuthContext` agar header dan perhitungan pajak tidak menunggu jaringan saat cold start. **Status 15 Des 2026:** selesai dikerjakan di mobile (master paket/add-on per outlet + daftar bank di-cache persisten dan ditampilkan duluan lalu refresh background; outlet aktif ikut di-cache bersama user dan dibersihkan saat logout).
- [x] Ukur dulu sebelum optimasi lanjutan: catat durasi TTFB endpoint master data (`packages`/`addons`/`banks`/`outlets`) dari jaringan outlet pada cold start Vercel vs sesi hangat, lalu dokumentasikan di sini apakah perlu langkah ekstra (mis. keep-warm berkala) atau cukup cache di client. **Hasil ukur 14 Des 2026** (production `https://pos-cuci-steam.vercel.app`, 1× login lalu 5 request berurutan per endpoint, TTFB ms):

  | Endpoint | Request 1 | Median request 5 (hangat) | Cache-Control saat ini |
  |---|---|---|---|
  | `/api/packages` | 1097 | ~991 | `public, max-age=0, must-revalidate` |
  | `/api/addons` | 982 | ~982 | sama |
  | `/api/banks` | 982 | ~992 | sama |
  | `/api/outlets` | 1022 | ~967 | sama |
  | `/api/health` (pembanding) | 511 | ~529 | sama |

  Kesimpulan ukur: (1) beda cold-vs-hangat kecil di pengukuran ini karena function sudah hangat sejak login dan runtime Next berbagi bundle — cold start sesudah idle panjang tidak ikut tertangkap penuh; (2) dominan biaya justru **latency warm ~1 detik** di semua endpoint master data karena function Vercel berjalan di `iad1` (US East) sedangkan Supabase di `ap-southeast-1` (Singapore) — health yang query-nya satu `select 1` pun ~0,5 detik; (3) `Cache-Control` HTTP saja diperkirakan tidak menolong client React Native (OkHttp tanpa HTTP cache secara default), jadi prioritasnya: pindahkan region function ke dekat database (mis. `sin1`) lalu ukur ulang, dan cache persisten stale-while-revalidate di client (item frontend di atas) untuk cold start instan. Keep-warm berkala tidak direkomendasikan sebelum region diperbaiki.

**Sesudah pindah region (14 Des 2026):** `vercel.json` menetapkan `"regions": ["sin1"]` sehingga semua function production berjalan di Singapore (sama dengan region Supabase). Ukur ulang dengan metode yang sama: TTFB hangat `/api/outlets` ~70 ms, `/api/banks` ~73–95 ms, `/api/addons` ~75–155 ms, `/api/health` ~65–74 ms, dan `/api/packages` ~347–506 ms (payload terbesar, masih turun antar-request). Artinya biaya lintas samudra hilang; sisa biaya cold-start client paling baik ditutup cache persisten stale-while-revalidate di frontend (item di atas), bukan `Cache-Control` HTTP.

## Kompresi bukti transfer (20 Des 2026) — tugas untuk Najwan (backend)

Tim menyetujui **hanya kompresi** foto bukti transfer untuk menekan pertumbuhan database Supabase; membuat bukti **opsional tidak disetujui** (bukti tetap wajib). Bagian frontend (Irgi) sudah dikerjakan: foto di-resize ke lebar maks 1280 lalu disimpan JPEG kualitas 0.6 sebelum upload, jadi ukuran data-URL biasanya jauh di bawah 150 KB (sebelumnya bisa sampai 2 MB per bukti).

- [x] Turunkan batas server-side `proofUrl` di `src/lib/schemas.ts` (sekarang `z.string().max(8_000_000)` ≈ 8 MB karakter) ke ±1.000.000 karakter (±750 KB biner) agar bukti raksasa tidak bisa masuk lagi; sesuaikan juga validasi di service pembayaran bila ada. **Status 20 Des 2026:** `proofUrlSchema` bersama membatasi `PROOF_URL_MAX_LENGTH = 1_000_000` karakter dan dipakai `orderPaymentInputSchema` (order create, sync, dan pembayaran) — tidak ada validasi proofUrl terpisah di service, semuanya lewat schema ini.
- [x] Validasi format data-URL bukti secara eksplisit (hanya `data:image/jpeg|png|webp;base64,…`), tolak selain itu dengan `400 VALIDATION_ERROR` yang jelas. **Status 20 Des 2026:** regex `^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$` dengan pesan "Bukti harus data URL gambar JPEG/PNG/WebP base64"; pesan batas ukuran "Bukti pembayaran terlalu besar (maksimal ±750 KB)". ZodError dipetakan `jsonError` menjadi `400 VALIDATION_ERROR`.
- [x] Perbarui `docs/backend/README.md` (kontrak `proofUrl`) + test (terima data URL valid di bawah batas, tolak yang di atas batas/format salah), lalu deploy dan verifikasi satu pembayaran transfer dari aplikasi production. **Status 20 Des 2026:** README bagian schema diperbarui; test baru di `src/lib/schemas.test.ts` (valid diterima, format salah ditolak, di atas batas ditolak & tepat di batas diterima) dengan suite penuh hijau, typecheck/lint/build bersih; deploy Vercel production diverifikasi health `database:"ok"`. **Verifikasi production 20 Des 2026 (via API yang sama dengan aplikasi, akun Izra):** transfer dengan `proofUrl` format salah ditolak `400 VALIDATION_ERROR`, bukti 1 juta+ karakter ditolak `400 VALIDATION_ERROR`, dan transfer dengan data URL PNG valid diterima `201` serta tersimpan utuh di `payments.proof_url`; data uji (order/payment/bank/kendaraan/pelanggan) kemudian dibersihkan lagi sehingga production kembali bersih.

## ROYALTY dan OJOL saling eksklusif (23 Des 2026) — tugas untuk Najwan (backend)

Client (Izra) meminta **ROYALTY dan OJOL tidak boleh aktif bersamaan** — hanya salah satu. Mobile sudah diubah: mengaktifkan toggle satu otomatis mematikan yang lain. Server saat ini masih menerima keduanya dan memberi prioritas ROYALTY (`resolvePackagePrice`/`resolvePromoType` di `src/lib/services/orders.ts`), jadi kombinasi tidak sah masih bisa masuk lewat API.

- [x] `orderCreateSchema` dan `orderUpdateSchema` di `src/lib/schemas.ts`: tolak bila `royalty` dan `ojol` sama-sama `true` → `400 VALIDATION_ERROR` dengan pesan jelas, mis. "ROYALTY dan OJOL tidak bisa aktif bersamaan". **Status 23 Des 2026:** kedua schema memakai `.refine` dengan pesan tersebut (path `ojol`), berlaku di create maupun update.
- [x] Rapikan prioritas ROYALTY di `resolvePackagePrice`/`resolvePromoType`: pertahankan sebagai pengaman atau hapus bila validasi sudah menjamin, dan jelaskan pilihannya di komentar. **Status 23 Des 2026:** prioritas ROYALTY dipertahankan sebagai pengaman untuk pemanggil internal yang melewati schema, dengan komentar penjelas di kedua fungsi.
- [x] Test backend: create/update dengan keduanya `true` ditolak; masing-masing sendiri tetap sukses dengan harga/promo yang benar. **Status 23 Des 2026:** test schema (create & update) dan service diperbarui/ditambah; test lama "royalty menang atas ojol" diganti penolakan, dan test ROYALTY Reguler gratis sekarang tanpa flag ojol. Semua lulus.
- [x] Perbarui `docs/backend/README.md` untuk kontrak order create/update. **Status 23 Des 2026:** aturan order di README menyebut `royalty`/`ojol` saling eksklusif dan ditolak `400 VALIDATION_ERROR`.

## Style Excel minimalis (22 Des 2026) — tugas untuk Najwan (backend)

Client minta tampilan Excel export dibuat **lebih minimalis dan tidak banyak warna**. Penting: minimalis di sini hanya soal tampilan/layout/style spreadsheet-nya, **bukan** pengurangan data. Seluruh sheet (Ringkasan, Transaksi, Paket, Add-on, Metode Pembayaran, Kas), kolom, baris, formula, dan format angka harus tetap lengkap dan identik nilainya.

Lokasi: `src/lib/services/report-export.ts` (`buildReportWorkbook`) yang dilayani `GET /api/reports/export.xlsx`.

- [x] Hapus blok warna besar: judul sheet (sekarang navy `#0A3A61` teks putih) jadi teks bold gelap tanpa fill, cukup satu garis bawah tipis. **Status 23 Des 2026:** judul kini bold 16 biru brand (satu-satunya aksen) tanpa fill, dengan border bawah tipis.
- [x] Baris info (Outlet/Periode/Diekspor) tetap ada, tanpa background biru muda; teks abu-abu netral. **Status 23 Des 2026:** ketiga baris info dipertahankan dengan teks italic abu-abu tanpa fill.
- [x] Header tabel: hapus fill biru langit `#0EA5E9` + teks putih; ganti teks bold gelap dengan border bawah tipis sebagai pemisah. **Status 23 Des 2026:** header tabel (semua sheet + Ringkasan) kini bold gelap tanpa fill dengan border bawah tipis.
- [x] Hapus zebra striping dan semua fill selain putih; border cukup garis tipis netral (`hair`/`thin`) sewajarnya. **Status 23 Des 2026:** tidak ada lagi `fill` di generator export; border data `hair` dan header/total `thin` abu-neutral.
- [x] Pertahankan: freeze panes, lebar kolom, merged cell header, semua formula (`=SUM`, `=COUNT`, baris TOTAL), number format Rupiah `"Rp" #,##0` dan tanggal `dd-mm-yyyy`, serta seluruh nilai data. **Status 23 Des 2026:** semua dipertahankan; dibuktikan lewat dump nilai sel sebelum/sesudah pada dataset yang sama — 6 sheet, dimensi dan seluruh nilai identik (0 perbedaan).
- [x] Maksimal satu warna aksen (mis. biru brand hanya untuk judul), sisanya hitam/putih/abu. **Status 23 Des 2026:** palet tinggal 4 warna: aksen brand hanya di judul, sisanya tinta gelap/abu/putih; tab color berwarna juga dihapus.
- [x] Verifikasi: export periode yang sama sebelum/sesudah, bandingkan jumlah baris-kolom dan semua nilai (harus sama persis), lalu pastikan test backend tetap hijau. **Status 23 Des 2026:** dump JSON seluruh sel sebelum/sesudah identik (0 perbedaan, dimensi sama per sheet) dan suite backend penuh lulus.

## Riwayat kendaraan tanpa plat (21 Des 2026) — tugas untuk Najwan (backend)

Mobile sekarang mengizinkan transaksi **tanpa plat nomor** (toggle "Tanpa plat"): `plate` dikirim `""`, nama kendaraan tetap wajib, dan kasir bisa mengisi opsional `customerName` + `customerPhone` pada `POST /api/orders` supaya kunjungan tetap bisa dikelompokkan. Masalahnya `resolveCustomerVehicle` di `src/lib/services/orders.ts` melewati pembuatan record kendaraan saat plat kosong, jadi kendaraan tanpa plat tidak punya riwayat per-kendaraan. Frontend tidak bisa memperbaiki ini sendiri.

- [x] Migrasi (lewat `drizzle-kit generate`): ganti unique `vehicles_outlet_plate_unique` `(outlet_id, plate)` menjadi **partial unique index** `(outlet_id, plate) WHERE plate <> ''`, agar banyak kendaraan tanpa plat boleh ada di satu outlet. **Status 21 Des 2026:** migrasi `0013_regular_kang` di-generate, diterapkan ke production, dan terverifikasi di `pg_indexes` (`... WHERE (plate <> ''::text)`).
- [x] Saat order tanpa plat: buat/cari `customer` dari `customerName`/`customerPhone`, lalu buat/cari `vehicle` dengan kunci (outlet, customer, `plate = ''`, brand = nama kendaraan) dan isi `order.vehicle_id`, sehingga riwayat kunjungan per kendaraan tetap terlacak. **Status 21 Des 2026:** pelanggan dicari berdasarkan (outlet, nama, telepon) — telepon kosong dicocokkan `NULL` — lalu kendaraan dikunci persis (outlet, customer, plat kosong, brand); telepon yang tersimpan kosong ikut diisi bila dikirim, dan tipe kendaraan diperbarui bila berubah.
- [x] **Jangan pernah** mencocokkan kendaraan tanpa plat hanya karena plat sama-sama kosong (bisa mencampur data pelanggan berbeda). **Status 21 Des 2026:** lookup kendaraan selalu menyertakan `customer_id` hasil identifikasi pelanggan, jadi dua pelanggan berbeda tidak pernah berbagi kendaraan tanpa plat (diuji).
- [x] Bila nama pelanggan kosong: tentukan satu perilaku (mis. tetap tanpa record kendaraan seperti sekarang) dan dokumentasikan. **Status 21 Des 2026:** perilaku diputuskan tetap seperti sebelumnya — tanpa nama tidak ada record kendaraan (hanya baris pelanggan "Pelanggan" bila telepon diisi) dan sudah didokumentasikan di `docs/backend/README.md`.
- [x] Test: dua pelanggan berbeda tanpa plat tidak bentrok; pelanggan yang sama datang lagi memakai record kendaraan yang sama; alur plat terisi tidak berubah. **Status 21 Des 2026:** tiga test baru di `orders.test.ts` (pelanggan berbeda tidak bentrok + pelanggan sama memakai kendaraan yang sama, nama kendaraan berbeda membuat kendaraan terpisah, tanpa nama tidak ada record kendaraan); test alur plat terisi yang sudah ada tetap lulus. **Verifikasi production 21 Des 2026:** tiga order tanpa plat via API production (akun Izra) terverifikasi di database — dua order pelanggan sama berbagi `customer_id`/`vehicle_id` yang sama, order pelanggan lain memakai kendaraan terpisah, dan beberapa kendaraan `plate = ''` hidup berdampingan; data uji dibersihkan lagi sesudahnya.
- [x] Perbarui `docs/backend/README.md` untuk field opsional `customerName`/`customerPhone` pada order create. **Status 21 Des 2026:** aturan order di README diperbarui (identitas pelanggan tanpa plat, perilaku tanpa nama, dan sifat parsial unique plat).

## Keamanan RLS (15 Des 2026) — tugas untuk Najwan

Hasil audit production via Supabase (15 Des 2026): **Row Level Security nonaktif di semua 15 tabel `public`** (`account`, `addons`, `audit_logs`, `banks`, `cash_shifts`, `customers`, `order_items`, `orders`, `outlets`, `payments`, `service_packages`, `session`, `user`, `vehicles`, `verification`). Artinya siapa pun yang memegang anon key bisa membaca/mengubah semua baris (termasuk `payments` berisi bank/proof transfer dan `session`) langsung lewat PostgREST, melewati backend Vercel. Aplikasi mobile saat ini tidak memakai Supabase client/anon key sama sekali (semua akses lewat API server-side di Vercel via koneksi Postgres langsung), jadi perbaikan ini seharusnya tidak mengganggu aplikasi bila diverifikasi dengan benar.

- [x] Aktifkan RLS di semua tabel `public`: `ALTER TABLE "public"."<tabel>" ENABLE ROW LEVEL SECURITY;` untuk 15 tabel di atas. **Status 15 Des 2026:** diterapkan ke production via migrasi Supabase `enable_rls_public_tables`; `relrowsecurity=true` di kelima belas tabel terverifikasi lewat `pg_class`.
- [x] **Jangan** memakai `FORCE ROW LEVEL SECURITY` dan jangan membuat policy permissive untuk role `anon`/`authenticated` tanpa kebutuhan yang jelas — default deny sudah cukup karena tidak ada akses klien langsung ke PostgREST (backend mengakses sebagai owner via koneksi server, yang melewati RLS biasa). Verifikasi asumsi ini di kode sebelum/sesudah perubahan (tidak ada `@supabase/supabase-js` atau anon key di `mobile/` maupun web). **Status 15 Des 2026:** `relforcerowsecurity=false` di semua tabel, tidak ada policy dibuat (`pg_policies`=0), dan grep `mobile/src` + `src` tidak menemukan `@supabase/supabase-js`, anon key, maupun `SUPABASE_*` client.
- [x] Verifikasi pasca-perubahan di production: semua endpoint utama tetap berfungsi (login, `packages`/`addons`/`banks`/`outlets`, orders + sync, payments, reports + export Excel, cash-shifts, settings/users), dan percobaan baca/tulis tabel dengan anon key via REST ditolak. Dokumentasikan hasil + tanggalnya di sini. **Status 15 Des 2026:** sebelum perubahan anon key bisa membaca `orders` via REST (200, 3 baris sample); sesudahnya `orders`/`payments`/`user` via REST mengembalikan `[]` kosong. Endpoint production semua 200 (login, packages 7, addons 3, banks 1, outlets 1, orders, reports transactions 3 pada 2026-12-13, cash-shifts, settings, users light 1, health `database:"ok"`). Advisor Supabase: tidak ada lagi error `rls_disabled_in_public`; tersisa INFO `rls_enabled_no_policy` sesuai desain default-deny.
- [x] (Sekunder) Bersihkan baris `session` yang sudah kedaluwarsa (audit menemukan 39 session untuk 1 user) — query pembersihan berkala atau saat login bila perlu. **Status 16 Des 2026:** production saat pengecekan berisi 41 session (28 kedaluwarsa milik 1 user, 13 masih aktif); hanya 28 baris kedaluwarsa yang dihapus dan terverifikasi tersisa 13 session aktif dengan 0 kedaluwarsa.

## Keputusan outlet production: Opsi B — outlet baru terpisah dari outlet uji (15 Des 2026) — DIBATALKAN, lihat revisi satu outlet di bawah

Audit production (15 Des 2026): saat ini hanya ada 1 outlet (`KYANE POS`, id `00000000-4000-8000-000000000001`) dan 1 user (`testing@pos.test`, admin) di outlet itu, berisi seluruh data uji (7 order 10–13 Des 2026 termasuk 2 order `menunggu` 10 Des, 5 pembayaran, 10 customers/vehicles uji, 1 cash shift uji, 28 audit log). Tabel operasional (`orders`, `service_packages`, `addons`, `banks`, `cash_shifts`, `audit_logs`, `user`) ter-scope per `outlet_id`, sedangkan `customers`/`vehicles` global per plat.

**Keputusan: Opsi B** — operasional asli memakai **outlet baru terpisah**; outlet uji beserta akun `testing` dibiarkan dorman (tidak dipakai, tidak dihapus dulu). Dengan begitu data asli mulai dari nol yang bersih tanpa DELETE di production. Yang perlu dikerjakan Najwan:

- [ ] Buat outlet baru di production (nama final dikonfirmasi pemilik) dan salin master data dari outlet uji ke outlet baru: `service_packages` (7 baris), `addons` (3), `banks` (1) — salin persis termasuk harga reguler/ROYALTY/OJOL dan flag aktif, hanya `outlet_id` (dan id/timestamp) yang baru.
- [ ] Buat akun asli (admin + kasir) yang terikat ke outlet baru; kredensial PIN hanya dari pemilik, jangan pernah ditulis ke repo/dokumen. Verifikasi login akun asli menyelesaikan ke outlet baru (header Kasir dan daftar paket/bank dari outlet baru, laporan mulai dari 0).
- [ ] Verifikasi isolasi: order yang dibuat akun asli masuk ke outlet baru (cek `orders.outlet_id` dan hitungan per outlet), dan outlet uji tidak berubah (7 order lama tetap di sana, tidak ikut laporan outlet baru).
- [ ] (Sekunder, setelah operasional asli stabil) Bersihkan plat/kendaraan uji di `customers`/`vehicles` global (mis. B 9999 QA, B 8888 QA, B 12333 CD) dan pertimbangkan menonaktifkan akun `testing` agar tidak tertukar dengan akun asli. Jangan hapus outlet uji selama masih ada sesi/data yang mungkin perlu diaudit.
- [ ] **`customers` dan `vehicles` juga diberi `outlet_id`** (permintaan pemilik, 15 Des 2026): saat ini keduanya satu-satunya tabel operasional tanpa `outlet_id` — `vehicles.plate` bahkan unique global dan lookup plat di `orders.ts` tidak difilter outlet, sehingga riwayat kendaraan/customer uji ikut terbawa ke outlet baru. Migrasinya: tambah kolom `outlet_id` (FK ke `outlets.id`, pola sama seperti tabel operasional lain) di kedua tabel, backfill baris lama (10 customers + 10 vehicles) ke outlet uji `00000000-4000-8000-000000000001`, lalu set NOT NULL; ubah unique global `vehicles.plate` menjadi unique komposit `(outlet_id, plate)`; update skema Drizzle dan semua query lookup/insert customer-vehicle di service orders agar selalu ter-scope `outlet_id` milik user yang login (termasuk resolusi customer dari `vehicles.customerId`). Terapkan ke production Supabase dan verifikasi: plat lama dari outlet uji tidak muncul sebagai riwayat di outlet baru, plat yang sama bisa dibuat sebagai kendaraan baru di outlet baru, dan alur Kasir normal tidak berubah (bentuk API ke mobile tetap sama).

## Revisi keputusan outlet (15 Des 2026): satu outlet saja — Opsi B dibatalkan

Keputusan pemilik (15 Des 2026): bisnis ini hanya punya **satu outlet** cuci steam. Opsi B di atas (membuat outlet kedua untuk operasional asli) **dibatalkan** — item-item pembuatan outlet baru dan penyalinan master data ke outlet baru di bagian Opsi B tidak dikerjakan. Production saat ini memang sudah tepat satu outlet (`KYANE POS`, id `00000000-4000-8000-000000000001`), jadi yang perlu dilakukan Najwan adalah membersihkan data uji **di dalam** outlet tunggal tersebut, bukan membuat outlet lain:

- [x] Pertahankan tepat 1 outlet production: **baris outlet itu sendiri jangan dihapus** (tetap ada beserta setting outlet-nya di tabel `outlets`; namanya sudah diganti pemilik dari `KYANE POS` menjadi `Kyane Car Wash` pada 15 Des 2026 — id outlet tidak berubah), tetapi **seluruh data lainnya dihapus total** — termasuk master data `service_packages` (7), `addons` (3), dan `banks` (1), bukan hanya data transaksional uji. Bisnis ini memang hanya punya 1 outlet dan tidak akan ditambah outlet lain, jadi tidak ada pemisahan outlet yang perlu dipertahankan; setelah wipe, master data diisi ulang dari nol oleh pemilik lewat Pengaturan. **Status 16 Des 2026:** terverifikasi production tetap tepat 1 outlet (`Kyane Car Wash`, id `00000000-4000-8000-000000000001`) dan endpoint outlet hanya `GET` + `PATCH` yang ter-scope ke outlet milik user yang login (tidak ada endpoint pembuatan outlet), jadi outlet kedua tidak bisa ditambah lewat API. Jangan buat outlet kedua (dan bila endpoint pembuatan outlet ada, pastikan tidak bisa menambah outlet kedua).
- [x] Bersihkan total production setelah backup/export lengkap: kosongkan semua tabel selain `outlets` — `payments`, `order_items`, `orders`, `cash_shifts`, `audit_logs`, `customers`, `vehicles` (setelah kolom `outlet_id`-nya ditambahkan, lihat item migrasi di bawah), `service_packages`, `addons`, `banks`, `session`, `account`, `verification`, dan terakhir `user` (akun `testing`). Urutan hapus mengikuti relasi FK (payments/order_items sebelum orders; vehicles sebelum customers). Najwan hanya mengeksekusi penghapusan ini (plus backup/export dan migrasinya); pembuatan akun asli sesudahnya adalah tugas pemilik langsung (bullet berikutnya). Hasil akhirnya: satu-satunya baris yang tersisa di database adalah 1 baris outlet `KYANE POS` di tabel `outlets`. **Catatan urutan penting:** penghapusan total ini dilakukan paling akhir — sesudah migrasi `outlet_id` customers/vehicles dan verifikasi backend, karena setelah `user` ikut terhapus tidak ada yang bisa login sampai akun asli dibuat ulang. **Persiapan 16 Des 2026:** backup lengkap sebelum wipe sudah dibuat sebagai schema `wipe_backup_20261216` di database production yang sama (salinan 15 tabel `public` termasuk `proof_url` pembayaran), terverifikasi jumlah baris dan checksum MD5 per tabel sama persis dengan data asli (`account` 1, `addons` 3, `audit_logs` 29, `banks` 1, `cash_shifts` 1, `customers` 11, `order_items` 7, `orders` 7, `outlets` 1, `payments` 5, `service_packages` 7, `session` 13, `user` 1, `vehicles` 11, `verification` 0). Catatan: `DATABASE_URL` production bertipe Vercel Secret sehingga export file ke mesin lokal tidak bisa ditarik dari sini, dan `.env.local` lokal terkonfirmasi menunjuk database yang berbeda dari production — backup di atas adalah satu-satunya salinan lengkap dan restore dilakukan dengan `INSERT ... SELECT` dari schema tersebut; schema backup di-drop setelah pemilik mengonfirmasi akun asli berfungsi. **Belum ada baris yang dihapus pada tahap persiapan ini.** **Eksekusi 16 Des 2026:** setelah persetujuan eksplisit, seluruh tabel selain `outlets` dikosongkan dalam satu transaksi mengikuti urutan FK (`payments` 5, `order_items` 7, `orders` 7, `cash_shifts` 1, `audit_logs` 29, `vehicles` 11, `customers` 11, `service_packages` 7, `addons` 3, `banks` 1, `session` 13, `verification` 0, `account` 1, `user` 1 — total 97 baris); terverifikasi sesudahnya `outlets` = 1 baris dan semua tabel `public` lain = 0, dengan schema backup `wipe_backup_20261216` tetap utuh. Akun yang terhapus adalah satu-satunya user uji (`testing` / `admin@pos.test`, admin, dibuat 25 Nov 2026).
- [x] Migrasi `outlet_id` untuk `customers`/`vehicles` (item terakhir Opsi B) tetap dikerjakan, tetapi backfill-nya ke **outlet tunggal** ini - bukan ke outlet baru. Setelahnya plat/kendaraan uji (B 9999 QA, B 8888 QA, B 12333 CD, dst.) ikut dibersihkan dari kedua tabel itu. **Status 16 Des 2026:** migrasi `0012_foamy_scarlet_witch` diterapkan ke production — `outlet_id` NOT NULL di kedua tabel (11 customers + 11 vehicles ter-backfill ke outlet tunggal), unique plat menjadi komposit `(outlet_id, plate)`, dan lookup/insert pelanggan-kendaraan di `orders.ts` selalu ter-scope `outlet_id` (test: plat sama di outlet lain menjadi kendaraan terpisah). Pembersihan plat uji ikut dilakukan pada wipe total di bawah.
- [x] Setelah wipe selesai, Najwan membuatkan **akun admin pertama** lewat seed/API (role hanya `admin`; nama/email/no. HP dari `docs/data-client.md` — Izra / itsmussslam@gmail.com / +62 812-8923-8947; PIN memakai yang diminta client, sudah dikomunikasikan terpisah secara aman ke Najwan dan **tidak pernah ditulis ke repo/dokumen ini**). Pemilik yang menyerahkan kredensial + mendampingi client langsung (pemilik yang berurusan langsung dengan client), mengisi master data dari nol lewat aplikasi, dan membuat akun tambahan sendiri dari Pengaturan → Pengguna bila perlu. **Status 17 Des 2026:** akun admin pertama sudah dibuat Najwan di production (Izra / itsmussslam@gmail.com / +62 812-8923-8947, role `admin`, aktif, terikat outlet tunggal Kyane Car Wash) dengan **PIN sementara yang digenerate khusus dan diserahkan terpisah ke pemilik — tidak pernah ditulis di repo/dokumen ini**; login akun ini terverifikasi langsung ke API production oleh backend (sign-in 200, `/api/outlets` dan `/api/settings` 200). PIN sementara harap segera diganti client/pemilik setelah login pertama. **Update 18 Des 2026:** pemilik menegaskan PIN final akun Izra adalah PIN yang diminta client (sudah dikomunikasikan terpisah secara aman ke Najwan, tidak ditulis di dokumen ini) — **sisa pekerjaan Najwan sekarang tinggal mengganti PIN akun Izra dari PIN sementara hasil generate menjadi PIN final tersebut** (reset PIN ke nilai yang diminta client), lalu verifikasi login dengan PIN final itu. Setelah itu tidak ada lagi pekerjaan backend yang tertunda dari sisi Najwan untuk go-live (sisa verifikasi master data adalah milik pemilik/client). **Update 19 Des 2026:** pekerjaan itu sudah dikerjakan Najwan — PIN resmi sesuai permintaan pemilik sudah dipasang menggantikan PIN sementara (login dengan PIN baru terverifikasi 200 ke API production, PIN sementara lama ditolak 401); PIN tidak pernah ditulis di repo/dokumen.
- [ ] Verifikasi akhir production dan dokumentasikan di sini: `outlets` = 1 baris (Kyane Car Wash), semua tabel lain = 0 baris pada saat wipe selesai, lalu akun asli dibuat ulang oleh pemilik dan login + pengisian master data dari nol terverifikasi berfungsi oleh pemilik (Najwan mencatat hasil verifikasi wipe-nya di sini; verifikasi login/master menyusul setelah akun asli dibuat pemilik), dan semua endpoint utama tetap berfungsi. **Status 16 Des 2026:** bagian verifikasi wipe oleh Najwan selesai — `outlets` = 1 (Kyane Car Wash), semua tabel `public` lain = 0, `/api/health` production tetap `database:"ok"`; verifikasi login akun asli + pengisian master data dari nol **menunggu pemilik membuat akun asli** (belum bisa diverifikasi oleh backend sampai akun itu ada). **Update 17 Des 2026:** akun admin pertama sudah dibuatkan Najwan (bullet di atas) dan login-nya terverifikasi berfungsi ke API production; pengisian master data dari nol (paket/add-on/bank) masih menunggu pemilik/client lewat aplikasi (saat ini `service_packages` dan `banks` masih 0 baris di production). **Update 20 Des 2026:** master data dari `docs/data-client.md` sudah diisikan Najwan lewat API production memakai sesi akun Izra dan terverifikasi di database — setting outlet (alamat, telepon, pajak 0%, footer struk), 7 paket layanan, dan 3 add-on persis sesuai dokumen; sisa yang manual oleh client: rekening bank dan harga ROYALTY/OJOL.
- [ ] **Tahap akhir, paling terakhir setelah semua verifikasi di atas lulus:** hapus seluruh data production yang dibuat akun `testing` di semua tabel terkait — orders beserta `order_items`/`payments`-nya, `cash_shifts`, `audit_logs` milik testing, `customers`/`vehicles` hasil uji, semua `session` testing, lalu `account` dan `user` testing itu sendiri. Verifikasi akhir: tidak ada lagi baris yang dibuat akun testing di tabel mana pun (cek hitungan per tabel), dan setelah pemilik membuat akun asli, login akun asli terverifikasi berfungsi oleh pemilik; dokumentasikan tanggal pelaksanaan + jumlah baris yang dihapus di sini. **Status 16 Des 2026:** penghapusan data akun testing sudah dilaksanakan hari ini (97 baris, rincian per tabel di bullet wipe di atas) dan terverifikasi tidak ada lagi baris tersebut di tabel `public` mana pun; sisa item ini adalah verifikasi login akun asli oleh pemilik setelah akun asli dibuat. **Update 17 Des 2026:** login akun asli (admin pertama) sudah terverifikasi berfungsi oleh backend ke API production; item ini tuntas setelah master data diisi pemilik/client dan schema backup `wipe_backup_20261216` di-drop. **Update 18 Des 2026:** satu-satunya sisa pekerjaan backend adalah penggantian PIN akun Izra ke PIN final yang diminta client (bullet akun admin pertama di atas); sesudah itu item ini tinggal menunggu pengisian master data oleh pemilik/client. **Update 19 Des 2026:** PIN resmi sesuai permintaan pemilik sudah terpasang dan terverifikasi login (PIN sementara lama tidak lagi berlaku); master data masih menunggu diisi pemilik/client (paket/add-on/bank masih 0 baris hari ini).
