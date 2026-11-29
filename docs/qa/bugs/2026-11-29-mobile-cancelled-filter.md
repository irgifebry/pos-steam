# Bug Report — Tab Dibatalkan kosong pada Papan Antrean mobile

| Field | Detail |
|---|---|
| **ID** | QA-MOB-001 |
| **Status** | Terbuka — belum ditriase/fixed oleh developer |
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
- Root cause yang paling mungkin adalah mismatch kontrak: `GET /api/board` memang membuang status `dibatalkan` dari `orders`, sementara UI Antrean tetap menyediakan tab Dibatalkan dan hanya memfilter array tersebut. Perlu konfirmasi pemilik produk apakah tab ini harus menampilkan histori batal atau dihapus dari UI.

## Saran tindak lanjut

1. Sepakati cakupan produk: apakah Papan Antrean perlu menampilkan order batal.
2. Jika ya, sediakan data batal pada kontrak board dengan rentang/tanggal dan batas jumlah yang jelas, atau ambil daftar batal melalui endpoint yang sesuai; jangan menampilkan empty state seolah tidak ada data bila request belum mencakupnya.
3. Tambahkan test API dan UI untuk memastikan record batal tampil pada filter, sementara ringkasan antrean aktif tetap tidak memasukkan record batal.
4. Retest di Expo Web dan perangkat native setelah perbaikan.

## Batasan

Defect terkonfirmasi pada environment lokal/Expo Web. Belum diverifikasi pada build Android/iOS atau production. Belum dipastikan apakah perilaku ini merupakan bug produk atau tab historis yang tidak seharusnya ditampilkan; perlu keputusan product, tetapi kondisi UI/API saat ini tidak konsisten.
