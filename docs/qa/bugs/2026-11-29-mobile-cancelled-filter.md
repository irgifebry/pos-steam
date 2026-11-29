# Bug Report — Tab Dibatalkan kosong pada Papan Antrean mobile

| Field | Detail |
|---|---|
| **ID** | QA-MOB-001 |
| **Status** | Perbaikan masuk ke `main` (`c4cd2dd`); retest Expo Web/native belum diverifikasi |
| **Severity** | S2 / major (fungsi filter status tidak menampilkan data batal; dampak perlu konfirmasi product) |
| **Priority** | P1 |
| **Area** | Mobile Expo Web — Antrean; kemungkinan kontrak board API/UI |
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

## Perbaikan dan status retest

Perubahan klien pada `c4cd2dd` mengambil order berstatus `dibatalkan` secara terpisah melalui endpoint orders, tanpa memasukkannya ke ringkasan antrean aktif. Perilaku yang diharapkan dan langkah verifikasi dicatat di [`docs/frontend/perbaikan-bug.md`](../../frontend/perbaikan-bug.md).

- Status implementasi: diperbaiki di `main`.
- Status QA: **belum retest** setelah perubahan; jangan anggap defect terverifikasi selesai.
- Retest yang diperlukan: kartu batal tampil, filter kendaraan tetap berlaku, ringkasan aktif tidak memasukkan order batal, serta fallback/error tetap berfungsi. Ulangi di Expo Web dan Expo Go/perangkat native.

## Saran tindak lanjut

1. Retest perubahan klien di Expo Web: record batal tampil, filter kendaraan bekerja, dan ringkasan aktif tidak memasukkan order batal.
2. Verifikasi fallback saat board gagal serta keadaan endpoint order batal gagal.
3. Ulangi smoke test pada Expo Go/perangkat Android dan iOS sebelum menyatakan cakupan native lulus.

## Batasan

Defect awal terkonfirmasi pada environment lokal/Expo Web sebelum perubahan `c4cd2dd`. Perbaikan implementasi sudah masuk ke `main`; efektivitasnya belum diverifikasi pada Expo Web pascaperbaikan, Android/iOS, atau production.
