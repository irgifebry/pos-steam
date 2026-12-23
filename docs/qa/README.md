# QA — POS Cuci Steam

Dokumen pengujian untuk proyek POS Cuci Steam. QA bertanggung jawab memastikan acceptance criteria di [`prd.md`](../../prd.md) benar-benar terbukti sebelum fitur dirilis, baik pada **backend API** maupun **klien Expo/React Native di [`mobile/`](../../mobile)**. Tidak ada klien web Next.js — frontend web sudah dihapus.

## Daftar Dokumen

| Dokumen | Isi |
|---|---|
| [`test-plan.md`](./test-plan.md) | Strategi, ruang lingkup, environment, data uji, prioritas, alur bug, roadmap QA, dan pertanyaan terbuka |
| [`tugas-desember-2026.md`](./tugas-desember-2026.md) | Tugas QA aktif Desember 2026: regresi frontend (struk thermal, offline, bukti transfer, ekspor Documents/KyanePOS, kecepatan antrean) dan verifikasi setelah perbaikan backend |
| [`hasil-testing-desember-2026.md`](./hasil-testing-desember-2026.md) | Rangkuman hasil testing Desember 2026 (otomatis + manual di device) untuk lampiran laporan KP |
| [`test-cases/f1-fondasi.md`](./test-cases/f1-fondasi.md) | Test case F1 historis (sebagian butir UI web tidak lagi relevan; baca sebagai kontrak API) |
| [`test-cases/f2-kasir-inti.md`](./test-cases/f2-kasir-inti.md) | Test case F2 — Kasir Inti: order, antrean, ROYALTY/OJOL, pembayaran, struk, laporan, mobile E2E |
| [`regression-checklist.md`](./regression-checklist.md) | Smoke test PR, regresi backend API, invariant lintas fase, regresi mobile (Expo), release checklist |
| [`test-run-template.md`](./test-run-template.md) | Template laporan eksekusi per run (scope, hasil, defect, sign-off) |
| [`test-runs/template-retest-native-qa-mob-001.md`](./test-runs/template-retest-native-qa-mob-001.md) | Formulir retest di perangkat native untuk QA-MOB-001 (tab Dibatalkan) |
| [`test-runs/2026-11-26-p0-api.md`](./test-runs/2026-11-26-p0-api.md) | Hasil run P0 API 26/11/2026: 25/25 PASS |
| [`test-runs/2026-11-26-mobile-expo-web.md`](./test-runs/2026-11-26-mobile-expo-web.md) | Hasil Expo Web 26 & 29/11/2026 dan retest native Android: order gratis, harga/add-on, struktur XLSX, serta QA-MOB-001 |
| [`test-runs/2026-12-19-automated-main-9904efb.md`](./test-runs/2026-12-19-automated-main-9904efb.md) | Pemeriksaan otomatis pada commit `9904efb`: backend 34/197, mobile 8/22, typecheck/build PASS; lint FAIL; Expo Doctor 18/20 |
| [`test-runs/2026-12-19-automated-main-9bc4268.md`](./test-runs/2026-12-19-automated-main-9bc4268.md) | Diagnosis otomatis pada `main` `9bc4268`: tests, typecheck, backend build/lint PASS; Expo lint tanpa error (ada warning struktur Pages); Expo Doctor 18/20 dengan schema config invalid dan lima mismatch dependency |
| [`test-runs/2026-12-19-mobile-automated-8d93e3c.md`](./test-runs/2026-12-19-mobile-automated-8d93e3c.md) | Verifikasi mobile `8d93e3c`: Jest 9/42 PASS, typecheck PASS, Expo Doctor 19/20; schema config PASS, lima mismatch versi masih ada |
| [`test-runs/2026-12-20-backend-smoke-integration-local.md`](./test-runs/2026-12-20-backend-smoke-integration-local.md) | Smoke integration baca-saja backend lokal `pos_steam_dev`: login dan 10 endpoint PASS setelah migrasi hingga `0012`; log sesi aplikasi mencatat satu create-order HTTP 201 terpisah |
| [`test-runs/2026-12-20-api-targeted-pglite.md`](./test-runs/2026-12-20-api-targeted-pglite.md) | Test terarah route API (11 file/32 test) dan order service (31 test) dengan PGlite; PASS pada suite yang dijalankan, terisolasi dari DB development |
| [`test-runs/2026-12-20-api-transfer-contract.md`](./test-runs/2026-12-20-api-transfer-contract.md) | Konfirmasi kontrak `referenceNo` opsional dari keputusan B9 dan test route transfer tanpa referensi (PGlite) |
| [`test-runs/2026-12-23-e2e-browser-mobile-viewport.md`](./test-runs/2026-12-23-e2e-browser-mobile-viewport.md) | E2E di Expo Web viewport mobile 390×844: order reguler & tanpa plat, bayar tunai, selesai cuci, laporan, export Excel minimalis, halaman Bank/Pengguna; 9/9 PASS, Paket Layanan blocked |
| [`bugs/2026-11-29-mobile-cancelled-filter.md`](./bugs/2026-11-29-mobile-cancelled-filter.md) | QA-MOB-001: perbaikan dilaporkan lulus di Expo Go pada Samsung Galaxy A05; platform lain belum diverifikasi |
| [`bugs/2026-12-19-mobile-invalid-android-config.md`](./bugs/2026-12-19-mobile-invalid-android-config.md) | Expo Doctor pada `9bc4268` mengonfirmasi `android.usesCleartextTraffic` tidak didukung oleh schema app config SDK 58 |

Versi Microsoft Word (`.docx`) untuk dokumen yang bisa diisi/dibagikan:

| Dokumen Word | Sumber Markdown |
|---|---|
| [`F1-Fondasi.docx`](./word/F1-Fondasi.docx) | [`test-cases/f1-fondasi.md`](./test-cases/f1-fondasi.md) |
| [`F2-Kasir-Inti.docx`](./word/F2-Kasir-Inti.docx) | [`test-cases/f2-kasir-inti.md`](./test-cases/f2-kasir-inti.md) |
| [`Test-Plan-QA.docx`](./word/Test-Plan-QA.docx) | [`test-plan.md`](./test-plan.md) |
| [`Regression-Checklist-QA.docx`](./word/Regression-Checklist-QA.docx) | [`regression-checklist.md`](./regression-checklist.md) |
| [`Tugas-QA-Desember-2026.docx`](./word/Tugas-QA-Desember-2026.docx) | [`tugas-desember-2026.md`](./tugas-desember-2026.md) |
| [`Laporan-Mobile-Expo-Web-2026-11-29.docx`](./word/Laporan-Mobile-Expo-Web-2026-11-29.docx) | [`test-runs/2026-11-26-mobile-expo-web.md`](./test-runs/2026-11-26-mobile-expo-web.md) |
| [`Laporan-P0-API-2026-11-26.docx`](./word/Laporan-P0-API-2026-11-26.docx) | [`test-runs/2026-11-26-p0-api.md`](./test-runs/2026-11-26-p0-api.md) |
| [`Laporan-Automated-Main-2026-12-19-9904efb.docx`](./word/Laporan-Automated-Main-2026-12-19-9904efb.docx) | [`test-runs/2026-12-19-automated-main-9904efb.md`](./test-runs/2026-12-19-automated-main-9904efb.md) |
| [`Laporan-Diagnosis-Main-2026-12-19-9bc4268.docx`](./word/Laporan-Diagnosis-Main-2026-12-19-9bc4268.docx) | [`test-runs/2026-12-19-automated-main-9bc4268.md`](./test-runs/2026-12-19-automated-main-9bc4268.md) |
| [`Laporan-Mobile-2026-12-19-8d93e3c.docx`](./word/Laporan-Mobile-2026-12-19-8d93e3c.docx) | [`test-runs/2026-12-19-mobile-automated-8d93e3c.md`](./test-runs/2026-12-19-mobile-automated-8d93e3c.md) |
| [`Laporan-Backend-Smoke-Integration-2026-12-20.docx`](./word/Laporan-Backend-Smoke-Integration-2026-12-20.docx) | [`test-runs/2026-12-20-backend-smoke-integration-local.md`](./test-runs/2026-12-20-backend-smoke-integration-local.md) |
| [`Laporan-API-Terarah-PGlite-2026-12-20.docx`](./word/Laporan-API-Terarah-PGlite-2026-12-20.docx) | [`test-runs/2026-12-20-api-targeted-pglite.md`](./test-runs/2026-12-20-api-targeted-pglite.md) |
| [`Laporan-Kontrak-Transfer-API-2026-12-20.docx`](./word/Laporan-Kontrak-Transfer-API-2026-12-20.docx) | [`test-runs/2026-12-20-api-transfer-contract.md`](./test-runs/2026-12-20-api-transfer-contract.md) |
| [`Template-Test-Run-QA.docx`](./word/Template-Test-Run-QA.docx) | [`test-run-template.md`](./test-run-template.md) |
| [`Form-Retest-Native-QA-MOB-001.docx`](./word/Form-Retest-Native-QA-MOB-001.docx) | [`test-runs/template-retest-native-qa-mob-001.md`](./test-runs/template-retest-native-qa-mob-001.md) |

> Markdown adalah sumber utama; DOCX disediakan untuk dibuka/dibagikan atau diisi. Isinya mengikuti sumber Markdown; pembaruan berikutnya dilakukan di Markdown lalu disalin ke Word.

Template:

- Bug report: [`.github/ISSUE_TEMPLATE/bug_report.yml`](../../.github/ISSUE_TEMPLATE/bug_report.yml)
- Pull request: [`.github/pull_request_template.md`](../../.github/pull_request_template.md)

## Yang Diuji

| Area | Lokasi | Dokumentasi & check terkait |
|---|---|---|
| **Backend API (Next.js Route Handlers)** | `src/app/api/**`, `src/lib/**` di root repo | Kontrak di [`docs/backend/README.md`](../backend/README.md); smoke test PR dan regresi API di [`regression-checklist.md`](./regression-checklist.md) §1–§4 |
| **Mobile (Expo/React Native, SDK ~58, React Navigation v7)** | [`mobile/`](../../mobile) | Check khusus di [`regression-checklist.md`](./regression-checklist.md) §5; ruang lingkup, environment, dan prioritas di [`test-plan.md`](./test-plan.md) §2, §4, dan §6.3 |

Kedua area memakai kontrak API yang sama: sukses `{ data: ... }`, error `{ error: { code, message } }`. Root `/` mengembalikan JSON status; health check di `GET /api/health`.

Perbedaan yang perlu diingat saat menguji:

- Backend berjalan di **`http://localhost:3001`** (port `3000` dipakai proyek lain). Untuk produksi, Expo memakai `EXPO_PUBLIC_API_BASE_URL=https://<backend>.vercel.app`.
- Mobile memakai **tema terang saja** (dark mode dihapus) dan hanya punya **4 tab**: Kasir, Antrean, Laporan, Pengaturan. Pengelolaan pengguna admin ada di Pengaturan → Pengguna.
- Pengaturan mobile dipecah menjadi 6 sub-halaman: **Paket Layanan, ROYALTY, OJOL, Add-on, Rekening Bank, Pengguna**. Di mobile, data dihapus lewat **Hapus** (DELETE), bukan "Nonaktifkan"; daftar hanya memuat record aktif.
- Role yang berlaku: **hanya `admin`**. Istilah lama pada test case historis dibaca sebagai `admin`.

## Status

- **F1 — Fondasi:** test case historis tersedia; sebagian butir UI web/role lama perlu dibaca sebagai kontrak API atau diperbarui.
- **F2 — Kasir Inti:** test case tersedia; **P0 API 25/25 PASS**. Expo Web parsial memverifikasi login, order/pay/gratis, sebagian harga/add-on, ringkasan aktif setelah batal, periode laporan, dan struktur export XLSX. QA-MOB-001 dilaporkan lulus saat retest Expo Go di Android Samsung Galaxy A05; Expo Web/iOS/build rilis belum diverifikasi. Modul mobile lainnya belum seluruhnya tercakup dan belum sign-off.
- **F3–F7:** belum ada file test case; tulis setelah F2 stabil (sesuai aturan di [`docs/superpowers/plans/README.md`](../superpowers/plans/README.md)).
- **Verifikasi terdokumentasi:** laporan lama `npm test` root (**27 file / 120 test**) dan Expo Doctor (20/20) adalah hasil run terdahulu. Run otomatis lebih baru pada commit `9904efb` mencatat backend **34 file / 197 test PASS**, mobile **8 suite / 22 test PASS**, kedua typecheck dan build backend PASS, lint FAIL (1 error), serta Expo Doctor **18/20**; detail dan batas commit ada di [laporan run 19/12](./test-runs/2026-12-19-automated-main-9904efb.md). Hasil tersebut belum membuktikan keadaan `main` setelah commit itu. P0 API E2E historis (**25/25 PASS**) dan mobile Expo Web parsial dicatat masing-masing di laporan terkait.

## Alur Cepat QA

1. Baca [`test-plan.md`](./test-plan.md), terutama §6 (prioritas), §7 (exit criteria), dan §8 (alur bug).
2. Sebelum push, jalankan **Smoke Test** di [`regression-checklist.md`](./regression-checklist.md) §1, ditambah **Regresi Mobile (Expo)** (§5) jika perubahan menyentuh `mobile/` atau kontrak API.
3. Eksekusi test case F2 yang relevan, lalu perbarui kolom Status dan tulis laporan memakai [`test-run-template.md`](./test-run-template.md). Contoh hasil terbaru ada di [`test-runs/2026-11-26-p0-api.md`](./test-runs/2026-11-26-p0-api.md).
4. Jika gagal, buat issue dengan template bug report. Sertakan ID test case, environment, langkah, expected vs actual, dan bukti.
5. Setelah developer memperbaiki, retest di Preview. Tutup issue hanya jika terbukti lulus.
6. Tulis sign-off di laporan run dan issue rilis.

## Konvensi ID Test Case

| Prefix | Fase |
|---|---|
| `F1-xxx` | Fondasi |
| `F2-xxx` | Kasir Inti |
| `F3-xxx` | Papan Status |
| `F4-xxx` | Laporan |
| `F6-xxx` | Offline |
| `F7-xxx` | Polish |

Nomor tidak harus berurutan rapat; gunakan kelompok per modul (mis. `F1-030` untuk auth).

## Aturan Singkat

- Bekerja dan commit langsung di `main`; jangan membuat branch QA (lihat `AGENTS.md` root).
- Commit: `test(scope): ...` atau `docs(qa): ...`, lalu push ke `origin main`.
- Jangan memakai data production untuk pengujian destruktif.
- Jangan menutup bug tanpa bukti retest.
- Kerentanan keamanan dilaporkan privat ke maintainer, bukan issue publik.

## Kontak

Sesuai bimbingan KP tahap 1 (23 Des 2026): testing dikerjakan Irgi, Dimas pindah ke UI/UX Design.

- QA / Testing aplikasi: `@irgifebry`
- Testing backend (unit/integrasi `src/`): `@Najwan48`
- UI/UX Design: Dimas (`@dimas22231`)
- Backend: `@Najwan48`
