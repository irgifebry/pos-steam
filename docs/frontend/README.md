# Frontend — Aplikasi Expo / React Native

Dokumentasi perilaku sisi klien (aplikasi `mobile/`). Backend dan kontrak API ada di [`../backend/README.md`](../backend/README.md); aturan pengembangan ada di [`../../mobile/AGENTS.md`](../../mobile/AGENTS.md).

## Ruang lingkup

| | |
|---|---|
| Lokasi kode | [`mobile/`](../../mobile/) |
| Framework | Expo SDK ~58, React Native 0.88, React 19 |
| Navigasi | React Navigation v7 — `RootNavigator` (native stack) + `BottomTabNavigator` (bottom tabs) |
| Tema | Light mode saja |
| Penyimpanan | SecureStore (token/cookie sesi) + AsyncStorage (profil pengguna aktif) |
| Test | Jest 30 + `jest-expo` + React Native Testing Library |
| Base URL API | `EXPO_PUBLIC_API_BASE_URL` untuk produksi; `EXPO_PUBLIC_DEV_API_URL` opsional; development memakai `localhost:3001` (web) / `hostUri` Expo (native) |
| Offline | Outbox di AsyncStorage, disinkronkan lewat `/api/sync/batch` |
| Tab utama | **Kasir, Antrean, Laporan, Pengaturan** |

Dokumen ini menjelaskan perilaku yang dapat dilihat pengguna dan keputusan implementasi di klien. Perubahan kontrak API tetap terdokumentasi di `docs/backend/README.md`.

## Daftar dokumen

| Dokumen | Isi |
|---|---|
| [`perbaikan-bug.md`](./perbaikan-bug.md) | Sumber data Papan Antrean, perilaku filter status — termasuk penanganan order dibatalkan (QA-MOB-001) |
| [`perbaikan-desember-2026.md`](./perbaikan-desember-2026.md) | Sesi SecureStore & 401 global, polling antrean, aksi setelah bayar, `clientId` UUID, antrean offline (outbox), pembersihan lint, pemecahan Pengaturan, test Jest, CI/E2E, dan konfigurasi EAS |

## Alur utama yang didukung klien

1. **Kasir** — pilih jenis kendaraan, isi **Plat Nomor \*** dan **Nama Kendaraan \*** (wajib), pilih paket/add-on, toggle ROYALTY/OJOL, lalu **Buat antrean**. (`clientId` dibuat sebagai UUID lewat `expo-crypto`.)
2. **Antrean** — lihat antrean aktif; **Mulai Cuci** memicu pembayaran bila total > 0 (dilewati bila order sudah dibayar); **Selesai Cuci** mengubah status menjadi lunas; **Batal** hanya tersedia untuk order yang belum dibayar dan membutuhkan alasan; filter status dan jenis kendaraan tersedia. Polling 15 detik hanya berjalan saat tab ini fokus. Order yang dibuat saat offline tampil dengan badge **Belum sinkron** dan diproses lewat outbox lokal.
3. **Laporan** — siklus kartu omzet **Hari Ini → Minggu Ini → Bulan Ini**, export Excel dengan pemilihan tanggal manual, lalu popup hasil dengan **Bagikan file** (tombol **Buka file** hanya muncul di native).
4. **Pengaturan** — enam sub-halaman: Paket Layanan, ROYALTY, OJOL, Add-on, Rekening Bank, Pengguna; penghapusan memakai modal konfirmasi.

## Pola yang dipakai bersama

- Konfirmasi dan pesan/error memakai `Modal` (`ConfirmDialog.tsx`, `NoticeDialog.tsx`), bukan `Alert.alert`, karena `Alert.alert` tidak merender di Expo Web.
- Angka memakai `fontVariant: ['tabular-nums']` pada nilai yang berubah (total, kembalian, ringkasan, statistik).
- Semua field harga menampilkan pemisah ribuan titik; state menyimpan digit tanpa titik agar perhitungan dan payload API tetap angka.
- Toggle **Pelanggan OJOL hanya ditampilkan untuk motor**; saat jenis kendaraan diubah ke mobil, flag ojol di-reset agar diskon tidak terbawa. Toggle ROYALTY dan OJOL **bisa aktif bersamaan**; aturan server memakai harga ROYALTY bila keduanya aktif. Halaman **Pengaturan → OJOL** juga hanya menampilkan paket motor (tanpa tab Mobil); halaman ROYALTY tetap menampilkan keduanya.
- Halaman **ROYALTY/OJOL** memakai daftar ringkas (nama paket, harga normal, nilai harga khusus atau "Belum diatur") dan membuka **modal edit** saat baris ditekan. Field harga ada di modal, bukan di setiap baris, agar layar tidak penuh dengan input dan petunjuk yang berulang. Kosongkan field lalu **Simpan** untuk menghapus harga khusus.


## Area khusus perangkat

- **Safe area**: semua layar dan dialog (Konfirmasi, Notice, Pembayaran, struk, filter Laporan, form Pengaturan, reset PIN, batal antrean) menambahkan `insets.bottom` dari `react-native-safe-area-context` agar konten tidak tertutup navigation bar Android/iOS. Tab bar juga mengikuti inset tersebut.
- **Keyboard**: `KeyboardAvoidingView` memakai `behavior="padding"` di iOS dan Android, sehingga form naik saat keyboard muncul.
- **Struk digital**: kartu struk saat antrean berhasil dibuat kini diringkas (tanpa logo) dan dibagikan sebagai **gambar PNG** (`react-native-view-shot` + `expo-sharing`). Di web tetap fallback ke teks ringkas karena `captureRef` tidak tersedia. Gambar hasil capture hanya berisi area struk (tanpa tombol aksi). Contoh tampilannya: [`examples/contoh-struk.png`](./examples/contoh-struk.png).
- **Bukti transfer**: pembayaran transfer tidak meminta nomor referensi. Di native, tombol **Ambil foto bukti** membuka kamera (`expo-image-picker`, izin `CAMERA`); di web fallback ke pemilih file. Foto dikompresi (`quality: 0.5`), divalidasi JPG/PNG/WEBP maksimal 2 MB, lalu dikirim sebagai data URL ke `proofUrl`.
- **Startup**: profil pengguna diambil dari AsyncStorage dan token/cookie sesi dari SecureStore lebih dulu agar UI tampil sebelum request jaringan selesai; refresh session, outlet, dan tulisan storage dilakukan paralel di background. Detail dan fallback ada di [`perbaikan-desember-2026.md`](./perbaikan-desember-2026.md).
- **Sesi kedaluwarsa**: respons 401 dari request terautentikasi langsung menghapus sesi dan kembali ke layar login lewat handler di `AuthContext`.
- **Error render**: `ErrorBoundary` menampilkan layar pemulihan dengan tombol **Coba lagi**, bukan red screen.

## Ikon aplikasi

Aset ikon berada di `mobile/assets/`. **Home screen Android memakai `icon.png`** (1024×1024, logo KYANE tanpa tulisan "POS"); konfigurasi `adaptiveIcon` sengaja tidak dipakai agar tampilannya identik di launcher. Tersedia juga `favicon.png` dan `splash-icon.png`. Filosofi visualnya ada di [`icon-design.md`](./icon-design.md). Ikon memakai logo KYANE dengan latar biru glacial dan label "POS".

## Verifikasi

```bash
cd mobile
npx tsc --noEmit
npm test
npx expo-doctor
```

Lint klien dijalankan dari root repo: `npx eslint mobile` (0 error, 0 warning pada Desember 2026).

Untuk alur antarmuka, pandu aplikasi di browser/server preview dengan alat browser yang tersedia, lalu cocokkan dengan checklist di [`../qa/regression-checklist.md`](../qa/regression-checklist.md).
