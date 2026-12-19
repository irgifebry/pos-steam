# Test Run Report — Diagnosis otomatis `main`

| Field | Detail |
|---|---|
| Tanggal | 19/12/2026 |
| Commit yang diuji | Baseline diagnosis `9bc4268` (`fix(mobile): bereskan temuan audit frontend batch screens/navigation`); pengulangan tes setelahnya menggunakan kode yang sama sebelum upstream `12bc3be` digabung |
| Branch saat run | `main`; baseline diagnosis sama dengan `origin/main` saat diagnosis dimulai |
| Environment | Windows; Node/npm dependencies terpasang; backend dijalankan dari root, mobile dari `mobile/` |
| Jenis pengujian | Backend/mobile unit tests, typecheck, backend build/lint, Expo Doctor; tanpa UI manual/native |
| Hasil keseluruhan | Parsial: tests/typecheck/backend lint dan build PASS; Expo Doctor FAIL pada schema config dan dependency versions; health endpoint lokal tidak tersedia; uji UI/native tidak dilakukan |

## Hasil

| Pemeriksaan | Hasil | Rincian |
|---|---|---|
| Backend tests (`npm test`, root) | **PASS** | Vitest: 34 file, 197 test lulus. Ada peringatan bahwa `vite-tsconfig-paths` dapat diganti dengan dukungan tsconfig paths bawaan Vite; bukan kegagalan tes. |
| Mobile tests (`npm test`, `mobile/`) | **PASS** | Jest: 8 suite, 34 test lulus. Jest memberi peringatan satu worker dipaksa keluar saat teardown; semua suite/test tetap lulus. |
| Backend typecheck (`npm run typecheck`, root) | **PASS** | `tsc --noEmit`. |
| Mobile typecheck (`npx tsc --noEmit`, `mobile/`) | **PASS** | `tsc --noEmit`, exit code 0. |
| Backend lint (`npm run lint`, root) | **PASS** | `eslint .`, exit code 0. |
| Mobile lint (`npx expo lint`, `mobile/`) | **PASS dengan peringatan konfigurasi** | Run pertama mencetak `Pages directory cannot be found` untuk `pages/` atau `src/pages/`; ini Expo lint rule yang mengharapkan struktur Pages Router, sedangkan aplikasi memakai React Navigation. Pengulangan selesai tanpa output. Tidak ada error lint yang dilaporkan, tetapi warning menyarankan konfigurasi `no-html-link-for-pages` bila ESLint config ditambahkan. |
| Backend build (`npm run build`, root) | **PASS** | Run tunggal sukses, termasuk kompilasi, pemeriksaan TypeScript, static pages, dan route. Run awal gagal karena dua proses build tumpang-tindih; pengulangan tunggal membuktikan build berhasil. |
| Expo Doctor (`npx expo-doctor`, `mobile/`) | **FAIL — 18/20 checks passed** | Schema menolak `android.usesCleartextTraffic` (`Additional property ... is not allowed`). Lima mismatch patch versions: `expo` expected `~58.1.4` found `58.1.2`; `expo-file-system` expected `~58.0.18` found `58.0.17`; `react-native` expected `0.88.2` found `0.88.1`; `react-native-worklets` expected `0.13.3` found `0.13.0`; `jest-expo` expected `~58.0.17` found `58.0.16`. Error schema dilaporkan lagi pada run terpisah dengan pesan sama. |
| Backend lokal health (`GET http://localhost:3001/api/health`) | **NOT AVAILABLE** | Fetch gagal karena backend lokal tidak sedang berjalan pada port 3001; tidak ada klaim status health/database. |
| UI manual / native Android / iOS | **NOT RUN** | Diagnosis ini tidak mencakup interaksi layar atau perangkat. |

### Pengulangan backend tests

Setelah laporan diagnosis dibuat, `npm test` dijalankan ulang dari root pada `main`. Hasilnya kembali **34 file / 197 test PASS**, durasi **179,74 detik** (mulai 22:55:39), dengan peringatan `vite-tsconfig-paths` yang sama. Pengulangan ini mengonfirmasi hasil backend tests; perubahan sejak diagnosis hanya dokumentasi QA, sehingga kode aplikasi tetap pada `9bc4268`.

### Verifikasi setelah upstream digabung

Sebelum push, `origin/main` maju ke `12bc3be` dan commit tersebut digabung ke `main` tanpa konflik. Pada hasil gabungan `d2e6db7`, pemeriksaan ulang mobile lulus: **9 suite / 42 test PASS** (`npm test`, 11,631 detik) dan typecheck (`npx tsc --noEmit`) selesai dengan exit code 0. Ini adalah verifikasi tambahan pada kode upstream terbaru, bukan perubahan terhadap baseline laporan `9bc4268` di atas.

## Temuan QA

Lihat [`bug report konfigurasi Android`](../bugs/2026-12-19-mobile-invalid-android-config.md) untuk kegagalan schema Expo yang terkonfirmasi. Dampak terhadap build/runtime belum diuji. Mismatch paket dicatat terpisah sebagai masalah kompatibilitas yang perlu ditinjau; dependency belum diubah.

## Batasan

- Hasil otomatis hanya berlaku untuk commit `9bc4268` dan environment di atas.
- Backend API belum diverifikasi terhadap database melalui health endpoint pada run ini.
- Tidak ada sign-off rilis: pemeriksaan Expo Doctor belum bersih dan pengujian UI/native belum dilakukan.
- Kegagalan build awal disebabkan bentrok proses QA; build pengulangan tunggal lulus, sehingga kegagalan awal tidak dicatat sebagai bug aplikasi.
