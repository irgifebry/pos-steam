# Hasil Testing Desember 2026

| Field | Value |
|---|---|
| Tanggal | 19 – 23 Desember 2026 |
| Penyusun | Irgi (`@irgifebry`) — semi fullstack (fokus frontend + testing aplikasi) |
| Lingkup | Klien Expo/React Native (`mobile/`) dan API backend (`src/`) KYANE POS |
| Status | Sebagian terverifikasi; daftar pekerjaan terbuka ada di §8 |

Dokumen ini merangkum bukti pengujian yang tersimpan di `docs/qa/` ditambah verifikasi manual terbaru di perangkat Android. Rincian per run tetap ada di [`test-runs/`](./test-runs/).

## 1. Ringkasan

- **Test otomatis**: mobile Jest 9 suite / 44 test **PASS**; backend orders 34 test **PASS**; TypeScript typecheck dan ESLint **0 error**; Expo Doctor **20/20** setelah dependency disamakan ke versi SDK 58.
- **Manual di perangkat Android**: pembayaran transfer dengan foto bukti (kompresi terbukti), transaksi **tanpa plat** dengan riwayat pelanggan, laporan harian, dan export Excel **terverifikasi**.
- **Masih terbuka**: regresi penuh A1–A9 di device, alur offline end-to-end, berbagi struk PNG, dan build iOS (§8).

## 2. Lingkungan uji

| Item | Detail |
|---|---|
| Device manual | Samsung Galaxy A05 (Android), build release lokal `com.kyane.pos` |
| Resolution | Override 1080×2400 (fisik 1440×3200) |
| Backend lokal | Next.js dev `http://192.168.101.5:3001`, PostgreSQL 17 (Docker, port 5433) |
| Akun demo lokal | `admin@pos.test` |
| Mobile | Expo SDK 58, React Navigation v7 |
| Otomatisasi | Jest (mobile), Vitest (backend), tsc, ESLint, expo-doctor |

## 3. Metode pengujian

1. **Blackbox manual** di perangkat Android: menelusuri alur layar nyata (Kasir → Antrean → pembayaran → Laporan) tanpa melihat kode.
2. **Test otomatis**: unit/komponen mobile (Jest) dan unit/integrasi backend (Vitest) dijalankan setiap ada perubahan.
3. **Smoke integration API**: request HTTP terautentikasi ke server lokal dengan database terpisah.
4. **Teknik pengumpulan data langsung oleh tim** (observasi alur aplikasi dan eksekusi perintah), bukan mengandalkan dokumen PRD.

## 4. Hasil test otomatis

| Pemeriksaan | Tanggal | Hasil | Bukti |
|---|---|---|---|
| Mobile Jest (9 suite / 44 test) | 22–23 Des 2026 | **PASS** | dijalankan dari `mobile/` |
| Mobile typecheck (`tsc --noEmit`) | 22–23 Des 2026 | **PASS** | exit 0 |
| Mobile ESLint | 22–23 Des 2026 | **PASS** | exit 0 |
| Expo Doctor | 23 Des 2026 | **PASS** 20/20 | setelah `expo install --fix` |
| Backend orders test (34 test) | 22 Des 2026 | **PASS** | `npx vitest run src/lib/services/orders.test.ts` |
| Backend penuh (197 test) | 19 Des 2026 | **PASS** | [`test-runs/2026-12-19-automated-main-9bc4268.md`](./test-runs/2026-12-19-automated-main-9bc4268.md) |
| P0 API (25/25) | 26 Nov 2026 | **PASS** | [`test-runs/2026-11-26-p0-api.md`](./test-runs/2026-11-26-p0-api.md) |
| Backend smoke integration lokal | 20 Des 2026 | **PASS** untuk endpoint diperiksa | [`test-runs/2026-12-20-backend-smoke-integration-local.md`](./test-runs/2026-12-20-backend-smoke-integration-local.md) |

## 5. Hasil manual di perangkat Android

| ID | Skenario | Hasil | Catatan bukti |
|---|---|---|---|
| M-01 | Bayar transfer + pilih bank + foto bukti | **PASS** | Payment `S-20261221-001` tersimpan; `proof_url` 27.231 karakter (±20 KB) vs bukti lama tanpa kompresi 417.827 karakter |
| M-02 | Konfirmasi transfer tanpa memilih bank | **PASS** (validasi) | Ditolak dengan pesan "Pilih bank tujuan transfer." |
| M-03 | Struk menampilkan plat kosong | **PASS** | Baris "Plat Nomor: -" |
| M-04 | Kasir "Tanpa plat" + nama pelanggan + no HP | **PASS** | Order `S-20261222-002` tersimpan dengan `plate = ""`, pelanggan Budi/081234567890, kendaraan Avanza terhubung |
| M-05 | Laporan harian setelah order lunas | **PASS** | Omzet Rp 17.000, 1 transaksi lunas |
| M-06 | Export Excel periode hari ini | **PASS** | `laporan-transactions-2026-12-22.xlsx` berisi baris order tanpa plat, kolom Plat `-` |
| M-07 | Kalender export: tanggal masa depan | **PASS** | Tanggal setelah hari ini redup dan tidak bisa ditekan |
| M-08 | Kalender export: panah bulan berikutnya | **PASS** | Maju berhenti di bulan hari ini |
| M-09 | Kalender export: state fresh tiap dibuka | **PASS** | Kembali ke hari ini, tidak melanjutkan pilihan lama |
| M-10 | Kalender export: "Sampai" ≥ "Dari" | **PASS** | Tanggal sebelum "Dari" terkunci |

## 6. Use case testing

| UC | Use case | Status |
|---|---|---|
| UC-01 | Login admin dengan email + PIN | Terverifikasi (sesi restore & 401 teruji otomatis) |
| UC-02 | Membuat antrean dari Kasir | Terverifikasi di device |
| UC-03 | Pembayaran tunai | Terverifikasi di device |
| UC-04 | Pembayaran transfer dengan bukti | Terverifikasi di device (M-01) |
| UC-05 | Kendaraan tanpa plat | Terverifikasi di device (M-04) |
| UC-06 | Laporan & export Excel | Terverifikasi di device (M-05–M-10) |
| UC-07 | Master data (paket, add-on, bank, pengguna) | Sebagian (fetch & toggle teruji otomatis; regresi penuh belum) |
| UC-08 | Mode offline (outbox) | Belum diverifikasi ulang di device |

## 7. Temuan dan perbaikan

| Temuan | Status |
|---|---|
| QA-MOB-001: tab Dibatalkan kosong di Papan Antrean | Perbaikan terverifikasi di Expo Go; retest build rilis belum ([bug](./bugs/2026-11-29-mobile-cancelled-filter.md)) |
| Config Expo Android tidak valid (`usesCleartextTraffic`) | Diperbaiki lewat config plugin ([bug](./bugs/2026-12-19-mobile-invalid-android-config.md)) |
| Toggle bank kembali ke posisi lama setelah simpan | Diperbaiki (optimistic update + GET `no-cache`) |
| Tombol Export Excel tidak lurus | Diperbaiki |
| Bug kalender export (tap, state lama, batas tanggal) | Diperbaiki & diverifikasi di device |
| Bukti transfer bisa sampai 2 MB per foto | Dikompresi di klien (±20 KB), batas backend diturunkan ke 1 juta karakter |

## 8. Keterbatasan / pekerjaan terbuka

- Device sedang tidak tersambung: regresi penuh A1–A9 di [`tugas-desember-2026.md`](./tugas-desember-2026.md) belum dijalankan ulang.
- Flow Maestro (`mobile/.maestro/login.yaml`, `smoke.yaml`) butuh device/emulator.
- UAT dengan skenario operasional outlet dan *user testing* formal belum dilaksanakan.
- Build iOS belum tersedia (tidak ada signing Apple Developer).
- Retest QA-MOB-001 di build rilis, serta share struk PNG, masih menunggu device.

## 9. Lampiran

- Test runs: [`test-runs/`](./test-runs/) (9 laporan).
- Bug: [`bugs/`](./bugs/) (2 laporan).
- Checklist regresi & sign-off: [`regression-checklist.md`](./regression-checklist.md).
- Dokumen Word untuk lampiran laporan: [`word/`](./word/).
