# Test Run Report — Verifikasi mobile setelah perbaikan Expo config

| Field | Detail |
|---|---|
| Tanggal | 19/12/2026 |
| Commit yang diuji | `8d93e3c` (`fix(mobile): cleartext LAN lewat config plugin, bukan app.json`) |
| Branch | `main`, sinkron dengan `origin/main` |
| Environment | Windows; perintah dijalankan dari `mobile/` |
| Cakupan | Mobile Jest tests, TypeScript typecheck, Expo Doctor |
| Hasil keseluruhan | Parsial: test dan typecheck lulus; Expo Doctor 19/20 dengan mismatch versi dependency |

## Hasil

| Pemeriksaan | Hasil | Rincian |
|---|---|---|
| Mobile tests (`npm test`) | **PASS** | Jest: 9 suite, 42 test lulus. Durasi 6,819 detik. |
| Mobile typecheck (`npx tsc --noEmit`) | **PASS** | Selesai tanpa output error (exit code 0). |
| Expo Doctor (`npx expo-doctor`) | **PARTIAL / FAIL** | 19/20 checks lulus. Pemeriksaan schema konfigurasi lulus; error `android.usesCleartextTraffic` yang tercatat pada run terdahulu tidak muncul lagi. Pemeriksaan kompatibilitas versi gagal karena lima paket berikut berbeda dari versi yang diharapkan: `expo` expected `~58.1.4`, found `58.1.2`; `expo-file-system` expected `~58.0.18`, found `58.0.17`; `react-native` expected `0.88.2`, found `0.88.1`; `react-native-worklets` expected `0.13.3`, found `0.13.0`; `jest-expo` expected `~58.0.17`, found `58.0.16`. |

## Batasan dan tindak lanjut

- Dependency belum diubah dalam run ini.
- Run ini tidak mencakup build APK, instalasi perangkat, koneksi backend, atau skenario UI manual.
- Tinjau dan selaraskan lima versi melalui `npx expo install` yang sesuai SDK 58, kemudian jalankan ulang test, typecheck, dan Expo Doctor.
