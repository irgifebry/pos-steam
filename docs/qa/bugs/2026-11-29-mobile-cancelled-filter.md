# Bug Report — Tab Dibatalkan kosong pada Papan Antrean mobile

| Field | Detail |
|---|---|
| **ID** | QA-MOB-001 |
| **Status** | Terverifikasi lulus pada Expo Go — Android Samsung Galaxy A05; retest Expo Web/iOS/build rilis belum dilakukan |
| **Severity** | S2 / major (fungsi filter status tidak menampilkan data batal; dampak perlu konfirmasi product) |
| **Priority** | P1 |
| **Area** | Mobile Expo/React Native — Antrean |
| **Test case** | F2-085; terkait F2-088 |
| **Environment** | Local, Edge headless viewport 390×844; Expo Web `http://localhost:8081`; backend `http://localhost:3001` |
| **Akun** | `admin@pos.test` (QA lokal) |
| **Ditemukan** | 29/11/2026 |

## Ringkasan

Tab **Dibatalkan** pada Papan Antrean menampilkan empty state meski board API melaporkan ada order yang dibatalkan. UI filter mengubah status lokal, tetapi endpoint board hanya mengembalikan order aktif. Pengguna tidak dapat melihat order batal melalui tab tersebut.

## Prasyarat

- Login sebagai admin pada environment QA lokal.
- Terdapat setidaknya satu order berstatus `dibatalkan` pada outlet dan tanggal bisnis yang sama.

## Langkah reproduksi

1. Buat order dari Kasir lalu batalkan melalui Papan Antrean dengan alasan yang valid (atau gunakan order QA batal yang tersedia).
2. Buka tab **Antrean** dan pilih filter status **Dibatalkan**.
3. Bandingkan tampilan dengan `GET /api/board` dan `GET /api/orders?includePaid=true`.

## Hasil yang diharapkan

Order berstatus `dibatalkan` ditampilkan saat filter Dibatalkan dipilih, atau produk tidak menyediakan filter tersebut jika endpoint/fitur memang hanya mencakup antrean aktif. Kontrak UI/API harus konsisten dan jelas.

## Hasil aktual

- UI menampilkan **“Tidak ada antrean”** / empty state saat filter Dibatalkan dipilih.
- `GET /api/board` mengembalikan `summary.cancelled=2` pada run pembanding, tetapi `data.orders` tidak berisi order batal.
- `GET /api/orders?includePaid=true` dapat mengembalikan record berstatus `dibatalkan`.
- Tab Dibatalkan tersedia dan dapat dipilih, tetapi sumber datanya (`board.orders`) tidak menyertakan record yang dibutuhkan filter itu.

## Bukti dan run

- Run prioritas 29/11/2026 dicatat di [`test-runs/2026-11-26-mobile-expo-web.md`](../test-runs/2026-11-26-mobile-expo-web.md).
- Pada cek tambahan, `summary.cancelled=2`, empty state tampil dan tidak ada order batal pada daftar UI.
- Retest F2-088 terpisah: order `S-20261129-007` / antrean `M-007` berhasil dibatalkan; hilang dari daftar aktif. Ringkasan aktif UI cocok dengan API: menunggu 1, proses 3, selesai 0, total aktif 4. `cancelled=3` dihitung API secara terpisah.
- Root cause terkonfirmasi pada implementasi sebelum fix: `GET /api/board` tidak menyertakan order batal pada `orders`, sementara UI Antrean menyediakan tab Dibatalkan dan hanya memfilter array tersebut. Perbaikan klien berikutnya mengambil order batal melalui endpoint orders.
- Retest native dilaporkan PASS oleh pengguna pada Android Samsung Galaxy A05. Order QA `S-20261129-009` tampil di tab **Dibatalkan**, tidak masuk hitungan antrean aktif, filter kendaraan berfungsi, dan hasil tetap benar setelah muat ulang/tutup-buka. Tidak ada error dilaporkan. Versi OS dan bukti screenshot/video tidak disertakan.

## Perbaikan dan status retest

Perubahan klien pada `c4cd2dd` mengambil order berstatus `dibatalkan` secara terpisah melalui endpoint orders, tanpa memasukkannya ke ringkasan antrean aktif. Perilaku yang diharapkan dan langkah verifikasi dicatat di [`docs/frontend/perbaikan-bug.md`](../../frontend/perbaikan-bug.md).

- Status implementasi: diperbaiki di `main`.
- Status QA: **retest native PASS** pada satu perangkat Android fisik (Samsung Galaxy A05, Expo Go; berdasarkan laporan pengguna).
- Batas verifikasi: belum diuji ulang di Expo Web, iOS, build rilis, maupun skenario fallback/error jaringan. Versi OS tidak dicatat.

## Saran tindak lanjut

1. (Opsional untuk memperluas cakupan) Retest di Expo Web dan iOS.
2. Verifikasi fallback saat board gagal serta keadaan endpoint order batal gagal.
3. Catat versi OS dan simpan bukti run bila diperlukan untuk audit formal.

## Batasan

Defect awal terkonfirmasi pada Expo Web sebelum perubahan `c4cd2dd`. Retest pascaperbaikan telah dilaporkan lulus di Expo Go pada Android Samsung Galaxy A05. Hasil ini hanya mewakili perangkat dan alur yang dicatat; tidak membuktikan iOS, Expo Web, build rilis, atau production.
