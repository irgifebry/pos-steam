# Perbaikan Frontend Desember 2026 — Sesi, Antrean, Kasir, Lint, dan Test

Dokumen ini mencatat seluruh perbaikan sisi klien `mobile/` yang dikerjakan pada Desember 2026. Backend dan kontrak API **tidak diubah**; semua keputusan di sini berada di lapisan Expo/React Native.

| Commit | Ringkasan |
|---|---|
| `d963fcf` | Kredensial sesi dipindah ke SecureStore |
| `14aedd0` | Aksi setelah pembayaran dan polling antrean |
| `44b3ade` | Pembersihan lint dan perbaikan alur antrean/kasir |
| `853b590` | Jest + RNTL dan test sesi/antrean |
| `bda148c` | Konfigurasi EAS build |

## 1. Sesi dan penyimpanan kredensial

**Sebelum:** token dan cookie sesi disimpan sebagai JSON biasa di AsyncStorage, lalu dikirim ulang manual sebagai header `Authorization` dan `Cookie`.

**Sesudah** ([`mobile/src/lib/storage.ts`](../../mobile/src/lib/storage.ts)):

- Token dan cookie disimpan terpisah di **`expo-secure-store`** (iOS Keychain, Android Keystore) dengan key `pos.session.token` dan `pos.session.cookie`.
- Profil pengguna aktif tetap di AsyncStorage karena bukan kredensial dan ukurannya bisa melebihi batas nilai SecureStore.
- Sesi lama yang masih menyimpan kredensial di AsyncStorage tetap terbaca (kompatibilitas), lalu dipindahkan saat `setSession` berikutnya.
- Jika SecureStore tidak tersedia atau gagal (mis. perangkat lama), sesi penuh disimpan di AsyncStorage agar login tidak ikut rusak. Ini fallback, bukan jalur utama.
- Di **Expo Web**, SecureStore tidak didukung, sehingga sesi tetap memakai AsyncStorage. Web hanya dipakai untuk preview pengembangan.
- `clearAuthStorage()` menghapus sesi, pengguna aktif, dan kedua kredensial SecureStore saat logout.
- Plugin `expo-secure-store` ditambahkan ke [`mobile/app.json`](../../mobile/app.json) agar konfigurasi native (termasuk pengecualian Android Auto Backup) ikut ter-generate.

Batasan: fallback web/perangkat lama tetap tidak terenkripsi; perlindungan penuh hanya berlaku di build native dengan SecureStore yang berfungsi.

## 2. Antrean (`AntreanScreen`, `QueueCard`, `PaymentModal`)

### Polling dan fokus tab
- Polling 5 detik sekarang berjalan lewat **`useFocusEffect`**, jadi hanya aktif saat tab **Antrean** terlihat dan otomatis berhenti saat pindah tab.
- `loadingRef` mencegah request bertumpuk bila polling lebih lambat dari interval.
- Daftar bank dimuat ulang setiap tab difokuskan, sehingga perubahan rekening di Pengaturan langsung terlihat.
- Pull-to-refresh dan tombol **Muat ulang** memakai helper `refresh()` yang mengelola indikator `refreshing`; polling background tidak lagi menyalakan spinner.

### Order yang sudah dibayar
- `QueueCard` menyembunyikan tombol **Batal** untuk order `paid` dan menampilkan label **Sudah dibayar**. Sebelumnya tombol batal tetap muncul.
- **Mulai Cuci** pada order yang sudah dibayar (atau total 0) langsung mengubah status ke `proses` tanpa membuka modal pembayaran lagi.
- Bila pembayaran berhasil tetapi perubahan status gagal, pesan sekarang **"Pembayaran tersimpan"** dengan instruksi menekan Mulai Cuci lagi. Sebelumnya pesan menyebut pembayaran gagal, padahal uang sudah tercatat.
- `PaymentModal` di-*remount* lewat `key` per order, sehingga state form (nominal, bank, bukti) selalu bersih saat dibuka untuk order lain tanpa perlu `setState` sinkron di dalam effect.

Catatan: pembatasan pembayaran di sisi backend (mis. order lunas yang masih bisa dibatalkan lewat API) berada di luar dokumen ini dan tidak diubah.

## 3. Kasir (`KasirScreen`)

- **Input Catatan dihapus.** Field ini sebelumnya bisa diisi pengguna tetapi tidak pernah dikirim ke API dan tidak punya kolom penyimpanan, sehingga datanya hilang diam-diam.
- **`clientId` sekarang UUID asli** dari `expo-crypto` (`randomUUID()`), bukan string `mobile-<timestamp>-<random>`. Ini sesuai kontrak idempotensi offline di backend yang memvalidasi UUID.
- **Tipe `OrderPayment.proofUrl` dihapus** karena API tidak pernah mengirim field itu; `proofUrl` tetap ada di `OrderPaymentInput` yang dikirim klien.
- **Paket dan add-on diturunkan dari data**, bukan disinkronkan lewat `useEffect`:
  - paket yang dipilih selalu paket aktif yang cocok dengan tipe kendaraan aktif (fallback ke paket pertama);
  - add-on yang tidak berlaku untuk tipe kendaraan aktif tidak ikut dihitung maupun dikirim.

## 4. Laporan dan Login

- Nilai `Animated.Value` yang stabil sekarang dibuat dengan `useMemo`, bukan `useRef(...).current` yang diakses saat render (`LaporanScreen`, `LoginScreen`). Perilaku animasi tidak berubah.
- `LaporanScreen` memuat data lewat `useFocusEffect`; state loading/refreshing dipindah ke event handler, bukan body effect.
- Tipe `Dashboard` yang tidak terpakai dihapus.

## 5. Pembersihan lint

Hasil `npx eslint mobile`: **36 error → 0 error, 0 warning**. Yang diperbaiki:

- `react-hooks/refs` di Login/Laporan (lihat bagian 4).
- `react-hooks/set-state-in-effect` di PaymentModal, QueueCard, Antrean, Kasir, Laporan, dan lima section Pengaturan. Pola perbaikannya: data diturunkan saat render, timer memakai tick di callback interval, dan pemuatan layar memakai `useFocusEffect`.
- `@typescript-eslint/no-require-imports` di `KyaneLogo`: aset PNG diimpor statis, dengan deklarasi `*.png` di [`mobile/assets.d.ts`](../../mobile/assets.d.ts).
- `jsx-a11y/alt-text` pada `Image` dekoratif dan pratinjau bukti bayar.
- `react-hooks/exhaustive-deps` di `useStyles`.
- Variabel/parameter yang tidak terpakai di `SettingsScreenShell` dan `SettingsSections`.

Lint root tetap menyisakan **2 warning lama di test backend** (`src/app/api/users/route.test.ts`, `src/lib/db/seed.test.ts`). Sesuai batas kerja frontend, file backend tidak disentuh.

## 6. Test mobile

Infrastruktur baru: **Jest 30 + `jest-expo` + `@testing-library/react-native` 14** (resep resmi Expo SDK 58; `react-test-renderer` tidak dipakai karena sudah deprecated untuk React 19).

- Konfigurasi: `package.json` (`"test": "jest"`, preset `jest-expo`, `setupFilesAfterEnv`).
- [`mobile/jest.setup.ts`](../../mobile/jest.setup.ts) menyediakan mock AsyncStorage dan SecureStore in-memory.
- [`mobile/src/lib/__tests__/storage-test.ts`](../../mobile/src/lib/__tests__/storage-test.ts): membuktikan token/cookie tidak lagi tertulis di AsyncStorage dan `getSession` mengembalikannya dengan benar; logout membersihkan semuanya.
- [`mobile/src/components/__tests__/QueueCard-test.tsx`](../../mobile/src/components/__tests__/QueueCard-test.tsx): membuktikan tombol Batal hilang untuk order lunas dan callback `onCancel` tetap bekerja untuk order belum dibayar.

Perintah:

```bash
cd mobile
npm test          # jest --runInBand saat debugging
```

## 7. Konfigurasi EAS

[`mobile/eas.json`](../../mobile/eas.json) menambahkan profil:

| Profil | Kegunaan |
|---|---|
| `development` | Development client, distribusi internal |
| `preview` | Build internal, APK Android |
| `production` | Build rilis, `autoIncrement` versi |

`cli.appVersionSource` diset `remote` agar versi dikelola EAS. File ini belum dijalankan ke layanan EAS; hanya konfigurasinya yang disiapkan.

## 8. Verifikasi

| Perintah | Hasil |
|---|---|
| `cd mobile && npx tsc --noEmit` | Bersih |
| `cd mobile && npm test` | 2 suite, 4 test lulus |
| `npx eslint mobile` | 0 error, 0 warning |
| `npm run lint` (root) | Exit 0; 2 warning lama di test backend |
| `npx expo-doctor` | Patch mismatch lama `expo-file-system`/`expo-sharing` (di luar perubahan ini) |

## 9. Yang belum dikerjakan

- **Antrean offline di client** masih belum ada; endpoint sync di backend belum dipakai aplikasi.
- **Bukti transfer** masih dikirim sebagai data URL base64 ke `proofUrl` (belum ada validasi MIME/ukuran di client).
- **Fallback IP LAN hardcoded** (`192.168.101.4`) dan fallback URL produksi masih ada di `storage.ts`.
- **E2E di perangkat** (Expo Go/Android/iOS) belum dijalankan untuk perubahan ini; verifikasi di atas bersifat statis dan unit test.
- Perbaikan kritis backend (autentikasi, state machine pembayaran, seed) tidak termasuk dan tidak diubah.
