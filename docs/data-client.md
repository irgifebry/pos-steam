# Data yang diperlukan dari client (production)

Checklist pengisian ulang production setelah Najwan menghapus total data lama
(menyisakan hanya baris outlet `Kyane Car Wash`). Minta data berikut ke client,
isi di salinan file ini, lalu masukkan lewat aplikasi (Pengaturan) — kecuali
akun pertama, lihat catatan di bagian 2.

> **Keamanan:** jangan pernah mengisi PIN/password di file ini dan jangan
> commit file yang sudah terisi data asli (terutama nomor rekening). File
> yang ter-commit di repo hanya template kosong ini; salinan terisi simpan
> lokal/catatan aman pemilik.

## 1. Outlet (sudah ada, verifikasi/koreksi saja)

| Field | Isi |
|---|---|
| Nama outlet | Kyane Car Wash |
| Alamat | Jl. Tumenggung Wiradireja No.91, RT.03/RW.05, Cimahpar, Kec. Bogor Utara, Kota Bogor, Jawa Barat 16154 |
| Telepon | +62 878-2285-5054 |
| Pajak (%) | 0 (tidak ada pajak) |
| Footer struk | Terima kasih atas kunjungan Anda — Ikuti kami di IG @kyane_garage |

## 2. Akun pengguna — hanya role Admin

| Nama | Email | No. HP | Aktif |
|---|---|---|---|
| Izra | itsmussslam@gmail.com | +62 812-8923-8947 | Ya |

Catatan: bisnis ini hanya memakai role **Admin** (tidak ada role kasir/operator —
sudah ditegakkan di database dan API). PIN dibuat langsung saat akun dibuat
dan **tidak ditulis di file ini**. Karena setelah wipe tidak ada satu pun akun
yang bisa login, akun admin pertama harus dibuatkan dulu lewat seed/API oleh
Najwan (PIN yang diminta client sudah dikomunikasikan terpisah secara aman
— jangan ditulis di file ini — dan dipakai Najwan saat membuat akunnya),
akun berikutnya dibuat
sendiri oleh pemilik dari menu Pengaturan → Pengguna.

## 3. Paket layanan

**Pakai persis data yang sekarang sudah ada** (tidak perlu minta ulang ke
client — daftar di bawah adalah isi production saat ini, tinggal disalin
ulang apa adanya setelah wipe). Harga khusus ROYALTY/OJOL tidak diisi dari template ini — diisi manual
langsung sama client nanti dari menu Pengaturan → ROYALTY / OJOL (sama
seperti rekening bank di bagian 5). Toggle ROYALTY/OJOL di Kasir tetap
memakai harga normal selama harga khususnya kosong.

| Nama paket | Jenis | Harga (Rp) | Durasi (menit) | Deskripsi | Aktif |
|---|---|---|---|---|---|
| Motor Kecil (Matic, Bebek dll) | Motor | 17000 | 0 | Matic, bebek, dan sejenisnya. | Ya |
| Matic Besar (N-Max, PCX, X-Max, 250cc dll) | Motor | 20000 | 0 | N-Max, PCX, X-Max, 250cc dll. | Ya |
| Motor Besar 400cc Up | Motor | 45000 | 0 | Motor 400cc ke atas. | Ya |
| Harley Davidson Detailing | Motor | 450000 | 0 | Cleaning, polishing, wax, engine degreasing. | Ya |
| Regular Wash | Mobil | 50000 | 0 | Exterior snow wash & underbody cleaning; interior, dashboard cleaning & cabin vacuum. | Ya |
| Standard Detailing | Mobil | 75000 | 0 | Regular wash + engine bay cleaning + body wax treatment. | Ya |
| Premium Wash | Mobil | 145000 | 0 | Standard detailing + glass treatment (wiper fluid included). | Ya |

## 4. Add-on (layanan tambahan)

**Pakai persis data yang sekarang sudah ada** — ketiganya khusus Mobil
(satuan "jasa"), karena itu di Kasir motor tampil "Tidak ada add-on tersedia".

| Nama add-on | Harga (Rp) | Satuan | Berlaku untuk | Aktif |
|---|---|---|---|---|
| Body Polish | 750000 | jasa | Mobil | Ya |
| Glass Moldy (Jamur Kaca) Treatment | 210000 | jasa | Mobil | Ya |
| Odor Eliminator | 180000 | jasa | Mobil | Ya |

## 5. Rekening bank tujuan transfer

Disi manual langsung sama client (tidak lewat perantara) dari menu
Pengaturan → Rekening Bank setelah akun asli bisa login.

| Nama bank | Nomor rekening | Atas nama | Aktif |
|---|---|---|---|
| | | | |

## 6. Tidak perlu disiapkan

- **Customers/vehicles**: terbentuk otomatis dari transaksi pertama
  (plat + nama kendaraan diisi kasir saat membuat antrean), tidak perlu daftar awal.
- **Transaksi/order**: mulai dari nol setelah wipe; nomor invoice urut per hari.

## Urutan pengisian ulang setelah wipe

1. Najwan backup/export, lalu hapus total semua tabel selain `outlets`
   (termasuk akun `testing`) dan verifikasi hitungannya (lihat tugas di
   `docs/backend/tugas-desember-2026.md`).
2. Buat akun admin pertama (seed/API, kredensial aman terpisah dari file ini).
3. Login, lalu isi berurutan: Setting outlet (bagian 1) → Paket (3) →
   Add-on (4) → lalu yang manual sama client: Rekening bank (5), harga
   ROYALTY/OJOL (menu Pengaturan masing-masing) → akun tambahan bila ada (2).
4. Tes satu transaksi sampai pembayaran + struk untuk memastikan semua
   master tampil benar, lalu cek Laporan mulai dari transaksi tes itu.
