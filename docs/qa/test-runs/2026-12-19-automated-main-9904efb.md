# Test Run Report — Pemeriksaan Otomatis Main

| Field | Detail |
|---|---|
| Tanggal | 19/12/2026 |
| Commit yang diuji | `9904efb` (`refactor(lint): bersihin warning backend biar eslint src hijau`) |
| Branch saat run | `main` |
| Jenis pengujian | Test backend/mobile, typecheck, build, lint, Expo Doctor, health check lokal |
| Hasil keseluruhan | Parsial: test, typecheck, dan build lulus; lint gagal; Expo Doctor 18/20; checklist UI manual tidak dicakup |
| Catatan relevansi | Hasil ini hanya berlaku untuk commit `9904efb`, bukan otomatis untuk commit `main` setelahnya. |

## Hasil

| Pemeriksaan | Hasil | Rincian |
|---|---|---|
| Backend test (`npm test`, root) | **PASS** | Vitest: 34 file, 197 test lulus. Run pertama mencapai timeout 120 detik tanpa verdict; run ulang selesai lulus (durasi sekitar 283–295 detik). Peringatan `vite-tsconfig-paths` hanya saran optimasi. |
| Mobile test (`npm test`, `mobile/`) | **PASS** | Jest: 8 suite, 22 test lulus. |
| Typecheck backend/root | **PASS** | `npm run typecheck`, `tsc --noEmit`. |
| Typecheck mobile | **PASS** | `npm run typecheck` pada `mobile/`, `tsc --noEmit`. |
| Build backend | **PASS** | `npm run build`; kompilasi, pemeriksaan TypeScript, static pages, dan route selesai. Run sebelumnya timeout, kemudian pengulangan selesai sukses. |
| Lint | **FAIL** | `npm run lint`: satu error `@typescript-eslint/no-require-imports` di `mobile/jest.setup.ts:10:55`. |
| Expo Doctor | **PARTIAL / FAIL** | 18/20 pemeriksaan lulus. Config schema tidak terverifikasi karena koneksi TLS ke Expo API gagal; pemeriksaan versi menemukan mismatch: `expo` expected `~58.1.4`, `expo-file-system` `~58.0.18`, `react-native` `0.88.2`, `react-native-worklets` `0.13.3`, `jest-expo` `~58.0.17`; versi yang ditemukan lebih lama. |
| Backend lokal health | **PASS** | `GET http://localhost:3001/api/health`: HTTP 200, `status=ok`, `database=ok`. |
| Maestro/native UI | **BLOCKED / NOT RUN** | `adb` dan Maestro tidak ditemukan di PATH; APK release yang dirujuk checklist tidak ditemukan. Flow Maestro memerlukan build native/device, bukan Expo Go. |
| Regresi UI A1–A9 | **NOT RUN** | Tidak dihitung lulus dari unit tests. Struk/share PNG, transfer/kamera, offline end-to-end, polling, 401 UI, pengaturan, laporan/berkas, dan Kas Harian perlu interaksi perangkat dan data uji. |

## Batasan

- Ini bukan sign-off QA untuk rilis; satu lint gagal, Expo Doctor belum bersih, dan beberapa bagian tidak dijalankan.
- Hasil pada commit ini tidak memvalidasi commit `main` yang lebih baru.
- Tidak ada perubahan aplikasi yang dibuat sebagai bagian dari run ini.
