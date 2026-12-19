# Perbaikan Frontend Desember 2026

Dokumen ini merangkum seluruh perubahan sisi klien `mobile/` pada Desember 2026. Backend dan kontrak API tidak diubah; semua keputusan berada di lapisan Expo/React Native.

| Batch | Commit | Ringkasan |
|---|---|---|
| 1 | `d963fcf` | Kredensial sesi dipindah ke SecureStore |
| 1 | `14aedd0` | Aksi setelah pembayaran dan polling antrean |
| 1 | `44b3ade` | Pembersihan lint dan alur antrean/kasir |
| 1 | `853b590` | Jest + RNTL dan test sesi/antrean |
| 1 | `bda148c` | Konfigurasi EAS build |
| 2 | `3dc51eb` | Penyelarasan modul Expo |
| 2 | `3a49b71` | Penanganan 401 global, error boundary, validasi bukti bayar |
| 2 | `8c1b506` | Timer antrean bersama dan alamat API lewat env |
| 3 | `5ebba0e` | Antrean offline (outbox + sinkronisasi) |
| 3 | `ded857f` | `SettingsSections` dipecah per domain |
| 3 | `8c88773` | CI mobile dan flow E2E Maestro |

## 1. Sesi dan penyimpanan kredensial

**Sebelum:** token dan cookie sesi disimpan sebagai JSON biasa di AsyncStorage, lalu dikirim ulang manual sebagai header `Authorization` dan `Cookie`.

**Sesudah** ([`mobile/src/lib/storage.ts`](../../mobile/src/lib/storage.ts)):

- Token dan cookie disimpan terpisah di **`expo-secure-store`** (iOS Keychain, Android Keystore) dengan key `pos.session.token` dan `pos.session.cookie`.
- Profil pengguna aktif tetap di AsyncStorage karena bukan kredensial dan ukurannya bisa melebihi batas nilai SecureStore.
- Sesi lama yang masih menyimpan kredensial di AsyncStorage tetap terbaca, lalu dipindahkan saat `setSession` berikutnya.
- Jika SecureStore tidak tersedia atau gagal (mis. perangkat lama), sesi penuh disimpan di AsyncStorage agar login tidak ikut rusak. Ini fallback, bukan jalur utama.
- Di **Expo Web**, SecureStore tidak didukung, sehingga sesi tetap memakai AsyncStorage. Web hanya dipakai untuk preview pengembangan.
- Plugin `expo-secure-store` ditambahkan ke [`mobile/app.json`](../../mobile/app.json).

### 401 global

[`mobile/src/lib/api.ts`](../../mobile/src/lib/api.ts) memanggil `unauthorizedHandler` saat request terautentikasi menerima 401. [`AuthContext`](../../mobile/src/context/AuthContext.tsx) mendaftarkan handler yang menghapus sesi dan mengembalikan UI ke login, sehingga tidak perlu menunggu tiap layar menangani error sendiri. Request login (`auth: false`) tidak memicu handler.

## 2. Antrean (`AntreanScreen`, `QueueCard`, `PaymentModal`)

- Polling **15 detik** hanya berjalan saat tab Antrean fokus (`useFocusEffect`), dengan `loadingRef` mencegah request bertumpuk.
- Daftar bank dimuat ulang setiap tab difokuskan.
- Pull-to-refresh dan tombol **Muat ulang** mengelola indikator `refreshing` sendiri; polling background tidak menyalakan spinner.
- `QueueCard` menyembunyikan **Batal** untuk order lunas dan menampilkan **Sudah dibayar**.
- **Mulai Cuci** pada order lunas/total 0 langsung ke `proses` tanpa modal bayar.
- Pembayaran berhasil tetapi status gagal → pesan **"Pembayaran tersimpan"**, bukan "gagal".
- `PaymentModal` di-*remount* per order lewat `key`, jadi state form selalu bersih.
- Timer menit per kartu diganti satu interval bersama ([`useMinuteTick.ts`](../../mobile/src/lib/useMinuteTick.ts)).

## 3. Kasir (`KasirScreen`)

- **Input Catatan dihapus**: nilainya tidak pernah dikirim ke API dan tidak punya kolom penyimpanan.
- **`clientId` memakai UUID** dari `expo-crypto` (`randomUUID()`), sesuai kontrak idempotensi offline.
- **Paket dan add-on diturunkan dari data**, bukan disinkronkan lewat effect: paket selalu cocok dengan tipe kendaraan aktif; add-on yang tidak berlaku tidak dihitung/dikirim.
- Saat server tidak terjangkau, transaksi disimpan ke **outbox offline** dan struk menampilkan catatan bahwa data akan disinkronkan.

## 4. Laporan dan Login

- `Animated.Value` stabil dibuat dengan `useMemo`, bukan `useRef(...).current` saat render.
- `LaporanScreen` memuat data lewat `useFocusEffect`; tipe `Dashboard` yang tidak terpakai dihapus.
- Laporan menampilkan peringatan bila daftar transaksi mencapai batas 500 dari API, agar pengguna tahu data mungkin terpotong dan bisa mempersempit periode.

## 5. Antrean offline (outbox)

Implementasi: [`mobile/src/lib/offline.ts`](../../mobile/src/lib/offline.ts) dan [`mobile/src/lib/sync.ts`](../../mobile/src/lib/sync.ts).

### Alur

1. Kasir membuat order → request normal ke `POST /api/orders`.
2. Jika gagal karena **jaringan** (bukan validasi/auth), order disimpan lokal sebagai `PendingOrder` dan operasi `order.create` masuk outbox.
3. Order lokal tampil di Antrean dengan badge **Belum sinkron**; status, pembayaran, dan proses cuci bisa dilakukan.
4. Outbox dikirim lewat `POST /api/sync/batch` saat tab Antrean fokus atau setelah aksi.
5. Create dikirim lebih dulu. Setelah server mengembalikan `orderId`, operasi status/pembayaran yang menunjuk `clientId` dipetakan ke id server.
6. Order lokal dihapus setelah create dan aksi turunannya tersinkron, lalu order server tampil normal.

### Aturan

- `clientId` (UUID) menjadi kunci idempotensi; create ulang tidak menggandakan transaksi.
- Aksi untuk order yang belum punya id server ditahan.
- Error permanen (`VALIDATION_ERROR`, `OUTLET_REQUIRED`, `NOT_FOUND`, `UNAUTHENTICATED`) menghentikan item dan mencatat `syncError`.
- `ALREADY_PAID` / `INVALID_STATUS` dianggap selesai agar antrean tidak macet.
- Batal untuk order yang belum tersinkron membuang order dan operasinya; order yang sudah tersinkron dibatalkan lewat API biasa.
- Outbox dipertahankan saat jaringan gagal dan dicoba lagi nanti.

### Batasan

- Sinkronisasi berjalan di foreground (fokus tab/aksi), belum ada background task.
- Belum ada resolusi konflik antar-perangkat; satu perangkat diasumsikan sebagai sumber transaksi.
- Order offline memakai nomor antrean/invoice sementara (`OFF`); nomor asli diberikan server saat sinkron.
- Aplikasi harus tetap punya sesi login yang valid untuk mengirim outbox.

## 6. Validasi bukti transfer

[`mobile/src/lib/proof.ts`](../../mobile/src/lib/proof.ts) memvalidasi sebelum kirim:

- MIME hanya `image/jpeg`, `image/png`, `image/webp`.
- Ukuran maksimal **2 MB** (backend mengizinkan 8 MB; klien lebih ketat agar database tidak membengkak).
- Gambar diambil dengan `quality: 0.5`.
- Pesan error ditampilkan di modal pembayaran, bukan dikirim ke server.

## 7. Error boundary

[`mobile/src/components/ErrorBoundary.tsx`](../../mobile/src/components/ErrorBoundary.tsx) membungkus navigator di `App.tsx`. Error render menampilkan layar fallback dengan pesan dan tombol **Coba lagi**, bukan red screen.

## 8. Konfigurasi alamat API

- Tidak ada lagi URL produksi atau IP LAN yang di-hardcode.
- `EXPO_PUBLIC_API_BASE_URL` dipakai untuk semua mode; `EXPO_PUBLIC_DEV_API_URL` menjadi fallback dev.
- Tanpa env saat build produksi, request berhenti dengan pesan `CONFIG_ERROR` yang jelas, bukan diam-diam menembak server lain.
- Di dev, alamat tetap diturunkan dari `hostUri` Expo bila tersedia.
- Contoh env: [`mobile/.env.sample`](../../mobile/.env.sample).

## 9. Pembersihan lint

`npx eslint mobile`: **36 error → 0 error, 0 warning**.

- `react-hooks/refs` di Login/Laporan → `useMemo`.
- `react-hooks/set-state-in-effect` → data diturunkan saat render, `useFocusEffect` untuk pemuatan layar, timer di callback interval.
- `@typescript-eslint/no-require-imports` → aset PNG diimpor statis dengan deklarasi di [`mobile/assets.d.ts`](../../mobile/assets.d.ts).
- `jsx-a11y/alt-text` pada gambar dekoratif/pratinjau bukti.
- `react-hooks/exhaustive-deps` di `useStyles`.
- Variabel/parameter tidak terpakai dibersihkan.

Lint root menyisakan **2 warning lama di test backend**; file backend tidak disentuh.

## 10. Struktur Pengaturan

`SettingsSections.tsx` (1.006 baris) dipecah:

| File | Isi |
|---|---|
| [`shared.tsx`](../../mobile/src/screens/settings/shared.tsx) | Helper format, `CrudModal`, tab kendaraan, `Field`, style bersama |
| [`PaketSections.tsx`](../../mobile/src/screens/settings/PaketSections.tsx) | Paket layanan, ROYALTY, OJOL |
| [`AddonBankSections.tsx`](../../mobile/src/screens/settings/AddonBankSections.tsx) | Add-on dan rekening bank |
| [`PenggunaSection.tsx`](../../mobile/src/screens/settings/PenggunaSection.tsx) | Manajemen pengguna dan reset PIN |
| [`SettingsSections.tsx`](../../mobile/src/screens/settings/SettingsSections.tsx) | Barrel re-export agar import lama tetap valid |

## 11. Test mobile

Infrastruktur: **Jest 30 + `jest-expo` + `@testing-library/react-native` 14** (resep resmi Expo SDK 58; `react-test-renderer` tidak dipakai).

```bash
cd mobile
npm test
```

Suite saat ini (6 suite, 18 test):

| File | Cakupan |
|---|---|
| `storage-test.ts` | Token/cookie tidak ditulis ke AsyncStorage; logout membersihkan semua |
| `QueueCard-test.tsx` | Batal hilang saat lunas; callback batal saat belum bayar |
| `proof-test.ts` | Validasi MIME, ukuran, base64 kosong, data URL |
| `api-test.ts` | Handler 401, pengecualian login, error jaringan |
| `ErrorBoundary-test.tsx` | Fallback saat child error dan render normal |
| `sync-test.ts` | Pemetaan `clientId` → id server, retry setelah jaringan gagal, aksi menunggu create |

## 12. EAS, CI, dan E2E

- [`mobile/eas.json`](../../mobile/eas.json): profil `development`, `preview` (APK), `production` (`autoIncrement`).
- `extra.eas.projectId` dan `expo-updates` **belum dikonfigurasi** karena membutuhkan akun EAS; jalankan `eas init` lalu tambahkan project id.
- Build testing ke server lokal: build **tanpa** `EXPO_PUBLIC_API_BASE_URL` dan dengan `EXPO_PUBLIC_DEV_API_BASE_URL=http://<IP-LAN>:3001`. HTTP cleartext ke LAN dibuka lewat config plugin lokal [`plugins/withCleartextTraffic.js`](../../mobile/plugins/withCleartextTraffic.js) yang menyetel `android:usesCleartextTraffic` **hanya bila** URL dev berupa `http://` (production tanpa env itu tetap menolak cleartext). `app.json` tidak boleh memuat `android.usesCleartextTraffic` langsung — properti itu tidak ada di schema Expo SDK 58. Hati-hati Gradle daemon me-cache env dari build sebelumnya — hentikan daemon (`./gradlew --stop`) dan hapus output bundle saat mengganti env, lalu verifikasi string URL di dalam `assets/index.android.bundle` APK.
- CI GitHub (`.github/workflows/mobile.yml`, sebelumnya job typecheck + test dan lint mobile) sudah **dihapus dari repo**; checks mobile sekarang dijalankan lokal sebelum commit.
- [`mobile/.maestro/`](../../mobile/.maestro/): flow smoke dan login. Belum dijalankan di CI karena butuh emulator dan build native; lihat README di folder tersebut.

## 13. Verifikasi

| Perintah | Hasil |
|---|---|
| `cd mobile && npx tsc --noEmit` | Bersih |
| `cd mobile && npm test` | 6 suite, 18 test lulus |
| `npx eslint mobile` | 0 error, 0 warning |
| `npm run lint` (root) | Exit 0; 2 warning lama di test backend |
| `cd mobile && npx expo-doctor` | **20/20 checks passed** |
| Modul Expo | `expo` 58.1.2, `expo-file-system`, `expo-sharing`, `expo-secure-store`, `expo-status-bar`, `react-native-screens` diselaraskan dengan SDK 58 |

## 14. Perbaikan lanjutan dari pengujian di perangkat

| Gejala di perangkat | Penyebab | Perbaikan |
|---|---|---|
| **Bagikan struk gagal**: `No view found with reactTag` | View yang di-capture di Android terhapus optimasi tampilan (`collapsable`) | Tambahkan `collapsable={false}` pada view struk di `KasirScreen` |
| **Pembayaran transfer gagal**: "Nomor referensi transfer wajib diisi" | Backend produksi lama mewajibkan `referenceNo` | Keputusan produk: nomor referensi **tidak diperlukan**. Field dan validasinya dihapus dari `PaymentModal`; backend wajib berhenti mewajibkannya ([`../backend/tugas-desember-2026.md`](../backend/tugas-desember-2026.md) B9) |
| **Cropping foto bukti** | `allowsEditing` + aspect 4:3 memotong foto | `allowsEditing: false` tanpa aspect: bukti tersimpan full frame |
| **Bukti transfer di riwayat** | Tipe `OrderPayment` tidak punya `proofUrl`; tidak ada pratinjau | Tipe ditambah `proofUrl`; riwayat transaksi di Laporan menampilkan tombol **Lihat bukti transfer** dengan modal pratinjau. Agar benar-benar tampil, backend harus mengekspos `proofUrl` pada respons order/laporan dan menyematkannya di Excel ([`../backend/tugas-desember-2026.md`](../backend/tugas-desember-2026.md) B10) |
| **Lokasi Excel** menampilkan path cache internal | File ekspor ditulis ke `Paths.cache` | File ditulis ke `Paths.document/KyanePOS/`; label lokasi menjadi `Dokumen/KyanePOS/<file>` |

Plugin `expo-file-system` juga ditambahkan ke `app.json` dengan `supportsOpeningDocumentsInPlace` dan `enableFileSharing` agar folder Documents aplikasi terlihat di Files app iOS. Perubahan plugin ini berlaku saat native project di-prebuild ulang (EAS/`expo run:android`); perubahan JS di atas langsung berlaku di build berikutnya.

### Layar Kas Harian (buka/tutup kas)

Sebelumnya API client sudah memiliki `api.cashShifts`, tetapi **tidak ada layar** yang memakainya, sehingga sheet Kas pada Excel selalu kosong. Sekarang ada menu **Pengaturan → Kas Harian** ([`KasSection.tsx`](../../mobile/src/screens/settings/KasSection.tsx)):

- Buka kas dengan saldo awal (+ catatan opsional); satu shift terbuka per outlet ditangani backend.
- Saat kas terbuka, tampilkan kas awal, operator, tunai masuk, dan kas diharapkan (dari `GET /api/reports/cash`).
- Tutup kas dengan memasukkan uang fisik; dialog konfirmasi menampilkan kas diharapkan; hasil tutup menampilkan selisih.
- Riwayat shift (tanggal, operator, awal, akhir fisik, diharapkan, selisih, status) tampil di layar yang sama dan menjadi isi sheet Kas pada Excel.

### Navigation bar melayang solid (floating rounded)

Tab bar bawah adalah custom tab bar (`FloatingTabBar`) yang benar-benar melayang sebagai overlay absolut di atas konten: pill solid (background putih, border penuh, bayangan lembut, tinggi 68, sudut membulat penuh) yang menimpa konten di belakangnya saat konten scroll, tanpa dibantu layer layout/strip apa pun di belakangnya. Di luar pill tidak ada bar atau strip sama sekali — area di sekitar pill kosong dan konten tetap terlihat; yang tertutup hanya permukaan pill itu sendiri, bukan bar selebar layar. (Sempat dicoba transparan total tanpa permukaan, tetapi bentuk floating-nya hilang dan navbar terlihat seperti tab bar bawaan polos, jadi dikembalikan ke pill solid.) Jarak bawahnya **adaptif terhadap navigation bar sistem Android**: selalu 8dp di atas bar sistem — mode gesture (inset bawah kecil) menjadi 24, mode tombol 3-angka (inset ≈48) menjadi ≈56, dihitung dari safe-area inset bawah (`floatingTabBarBottom`) sehingga tidak menempel ke tombol navigasi native di mode apa pun. Tidak ada efek kaca/blur — dependensi `expo-blur` yang sempat ditambahkan sudah dicabut lagi. Panjang navbar disamakan dengan layout **Buat antrean** di Kasir (kartu Total + tombol): keduanya inset kiri/kanan 16, sehingga ujung-ujungnya segaris vertikal. Header (logo KYANE + sapaan) dirender sekali di luar navigator tab sehingga **statis saat berpindah tab** — animasi transisi hanya berlaku untuk konten scene di bawahnya.

Ikon dan label tab ditengahkan vertikal secara eksplisit di custom tab bar (tombol tab bawaan memakai `justifyContent: 'flex-start'` sehingga blok ikon+label tampak mengendap di bawah). Indikator tab **terpilih** adalah pill (tinggi 52, radius 14, lebar mengikuti item) yang **meluncur antar-tab** dengan timing ease-in-out 260ms di UI thread (Reanimated) — selalu simetris di tengah item, termasuk tab tepi, tidak menempel ke ujung pill seperti background selebar item pada pendekatan sebelumnya. Hover/press pada tab tidak aktif menampilkan pill statis dengan opacity 0,55 pada posisi yang persis sama dengan pill aktif (tengah item, geometri identik), dan perpindahan tab disertai haptic ringan (`selectionAsync`).

Karena tab bar menimpa area bawah layar, ruang bawah semua layar tab diseragamkan lewat `floatingTabBarClearance()` dari [`navigation/types.ts`](../../mobile/src/navigation/types.ts): jarak antara konten terbawah dan tepi atas tab bar sekarang **24** di semua tab (Kasir: floatBar absolut overlay dengan padding bawah ScrollView = clearance + tinggi floatBar terukur + gap; Antrean: padding bawah konten list, tanpa padding layer di root; Laporan/Pengaturan: padding bawah konten). Modal RN `<Modal>` tidak terpengaruh karena dirender native di atas tab bar, dan padding bawahnya sudah seragam `20 + insets.bottom`. Zona navbar di semua layar tab (celah antara konten/floatBar dan navbar, sisi-sisi pill, serta area di bawah pill) ditutup layer penahan sentuh transparan tanpa aksi ([`NavbarTouchBlocker`](../../mobile/src/components/NavbarTouchBlocker.tsx); di Kasir blocker-nya lebih tinggi, dari atas floatBar), sehingga konten yang terlihat lewat di belakangnya tidak bisa tertekan tidak sengaja; kartu floatBar dan navbar (layer navigator) tetap bisa dipencet normal. FloatBar Kasir ("Total" + tombol **Buat antrean**) juga diselaraskan bahasanya dengan navbar: sebelumnya bar putih full-width bersudut tajam yang bertumpuk di atas pill terasa sangat kontras; sekarang menjadi kartu melayang membulat radius 14 (inset 16, border `colors.line`, shadow lembut, background `colors.tabBarBg`) dan tombolnya berbentuk pill, kini sebagai overlay absolut di atas ScrollView sehingga konten scroll lewat di belakangnya. Saat keyboard terbuka, floatBar dan touch-blocker disembunyikan dengan animasi agar field yang difokuskan (Plat/Nama Kendaraan) tidak tertutup kartu — diverifikasi di device: tanpa ini, teks yang diketik tertutup floatBar.

### Animasi fluid di seluruh aplikasi

Seluruh perpindahan komponen/halaman dibuat fluid dengan Reanimated 4 + Worklets (animasi `transform`/`opacity` di UI thread, `GestureHandlerRootView` di root aplikasi; kurva ease-out `bezier(0.23, 1, 0.32, 1)` dan ease-in-out untuk indikator, dari [`lib/motion.ts`](../../mobile/src/lib/motion.ts)):

- **Perpindahan halaman**: antar-tab crossfade 240ms dengan geser-naik dan scale halus (bukan slide, karena tab itu setara); halaman Pengaturan (stack) memakai `fade_from_bottom` 350ms.
- **Indikator tab**: pill terpilih meluncur antar-tab 260ms ease-in-out + haptic saat tekan. Pill tab aktif juga bisa **ditahan (≥350ms) lalu digeser** ke tab lain — pill mengikuti jari (PanResponder mengambil alih setelah syarat tahan terpenuhi) dan perpindahan terjadi saat dilepas di tab tujuan; tap biasa tetap berfungsi seperti sebelumnya.
- **Entrance konten**: kartu form Kasir dan Laporan masuk berjenjang (fade + naik, jeda 60ms antar kartu), floatBar Kasir naik dari bawah, container Antrean/Pengaturan/SettingsShell dan panel login masuk sekali (bukan per baris FlatList), toast Antrean masuk/keluar beranimasi, panel login memakai spring.
- **Press feedback**: tombol utama (Buat antrean, aksi kartu antrean, Export Excel, Simpan, dan tombol kembali panah di header subhalaman melalui [`StackBackButton`](../../mobile/src/components/StackBackButton.tsx) sebagai `headerLeft` stack) memakai [`AnimatedPressable`](../../mobile/src/components/AnimatedPressable.tsx) — scale 0,97 dengan transisi CSS 120ms, sehingga terasa yakin tertekan.
- **Reduce motion**: bila reduce-motion sistem aktif, semua animasi menjadi fade singkat tanpa geser/scale/meluncur (`useReducedMotionFlag`).

### Radius sudut diperkecil di seluruh aplikasi

Nilai `borderRadius` pada semua isi aplikasi diturunkan kira-kira separuhnya secara seragam (102 titik di 16 file): kartu besar 16 → 8, kartu modal 18–20 → 9–10, sheet bawah 24 → 12, floatBar Kasir 28 → 14, tombol/input 10–11 → 5–6, dan elemen kecil 6–9 → 3–5. Yang dipertahankan hanya bentuk pill pada tombol submit Kasir dan tombol tab navbar (999) serta lingkaran dekoratif SVG pada layar login, karena keduanya memang didesain sebagai pil/lingkaran.

### Desain struk thermal ritel

Struk dirombak dari desain bermerek (aksen biru, judul besar) menjadi format thermal printer ritel pada umumnya: kertas putih, teks hitam monospace, nama outlet dan kontak rata tengah, pemisah garis putus-putus, baris label–nilai rata kiri-kanan (invoice, tanggal, antrean, plat, kasir), daftar paket/add-on, subtotal, diskon dan pajak bila ada, **TOTAL** tebal, metode pembayaran beserta uang diterima/kembalian untuk tunai, lalu footer outlet. Area capture PNG tetap hanya kertas struk.

### Percepatan update data antrean

Awalnya setiap refresh memuat papan antrean **dan** seluruh daftar order (sampai 500 terhidrasi), lalu UI menunggu reload selesai. Sekarang:

- Jalur utama hanya memuat `/api/board`; daftar lengkap hanya dimuat saat tab **Selesai/Dibatalkan** dibuka atau board gagal.
- Perubahan status dan pembayaran bersifat **optimistis**: kartu langsung berubah, reload berjalan di latar.
- Polling papan 10 detik (hanya saat tab fokus).
- Data master Kasir (paket/add-on per outlet) dan daftar bank di-cache persisten di AsyncStorage ([`data-cache.ts`](../../mobile/src/lib/data-cache.ts), pola stale-while-revalidate): tampil instan dari cache lalu refresh di background, dengan guard segar 60 detik di memori agar pindah tab tidak memicu request ulang; tombol **Coba lagi** tetap memaksa muat ulang. Outlet aktif ikut di-cache bersama profil user di `AuthContext` agar header dan perhitungan pajak tidak menunggu jaringan saat cold start. Antrean dan laporan sengaja tidak dipersistenkan (status real-time dan angka harus akurat) — state-nya tertahan di memori selama aplikasi hidup dan selalu di-refresh saat fokus.

## 15. Yang belum dikerjakan

- `eas init` + konfigurasi `expo-updates` (butuh akun EAS).
- E2E di perangkat/emulator belum dijalankan.
- Background sync offline (mis. `expo-background-task`) belum ada.
- Fallback sesi di Expo Web tetap memakai AsyncStorage (batasan platform).
- Perbaikan kritis backend (autentikasi, state machine pembayaran, seed) tidak termasuk dan tidak diubah.
