# Perbaikan Bug — Tab Dibatalkan & Selesai kosong pada Papan Antrean

Dokumen ini menjelaskan dari mana `AntreanScreen` mengambil data dan bagaimana filter status bekerja. Perilaku ini penting karena **backend sengaja tidak mengirim order batal maupun lunas lewat endpoint board**, sementara UI menyediakan tab **Dibatalkan** dan **Selesai**.

## Sumber data

| Filter | Sumber | Endpoint |
|---|---|---|
| Semua, Menunggu, Proses | `GET /api/board` → `data.orders` | `api.board()` |
| **Dibatalkan** | `GET /api/orders?includePaid=true` → filter `status === 'dibatalkan'` | `api.orders.list({ includePaid: true })` |
| **Selesai** | `GET /api/orders?includePaid=true` → filter `status === 'selesai' \|\| 'paid'` | `api.orders.list({ includePaid: true })` |

`GET /api/board` mengembalikan hanya antrean aktif. Ringkasan (`summary.cancelled`) dihitung terpisah dan memang bisa > 0 meskipun `data.orders` kosong. Ini kontrak backend yang disengaja dan **tidak diubah**.

Implementasi: [`mobile/src/screens/AntreanScreen.tsx`](../../mobile/src/screens/AntreanScreen.tsx).

## Perilaku yang diharapkan

- Kartu di tab **Dibatalkan** menampilkan order batal hari yang sama (milik outlet aktif), lengkap dengan nomor antrean, plat, jenis kendaraan, paket, dan label **Dibatalkan**.
- Kartu di tab **Selesai** menampilkan order yang sudah selesai/lunas hari yang sama, dengan label **Selesai** dan **Lunas**.
- Angka ringkasan di atas daftar (**Menunggu / Diproses / Selesai / Total antrean**) tetap berasal dari `board.summary`, sehingga order batal **tidak** ikut dihitung sebagai antrean aktif.
- Filter **Semua Kendaraan / Motor / Mobil** tetap bekerja pada daftar batal.
- Bila tidak ada order batal, empty state bertuliskan **"Tidak ada antrean dibatalkan"** dengan tombol **"Lihat semua antrean"** yang menghapus filter status.
- Pengambilan data batal gagal tidak menggagalkan papan antrean aktif: daftar batal menjadi kosong, tetapi kartu aktif tetap tampil.

## Penanganan fallback

Jika `api.board()` gagal, klien mencoba `api.orders.list({ includePaid: true })` sebagai sumber cadangan:

- order aktif = `status !== 'dibatalkan' && status !== 'paid'`;
- order batal = `status === 'dibatalkan'`;
- ringkasan dihitung ulang dari daftar aktif tersebut.

## Riwayat perbaikan — QA-MOB-001

| | |
|---|---|
| Laporan | [`../qa/bugs/2026-11-29-mobile-cancelled-filter.md`](../qa/bugs/2026-11-29-mobile-cancelled-filter.md) |
| Gejala | Tab **Dibatalkan** selalu kosong walaupun `summary.cancelled > 0` |
| Penyebab | UI hanya memfilter `board.orders`, yang tidak memuat order batal |
| Keputusan | Perbaikan di **frontend**: ambil order batal dari endpoint order yang sudah ada. Backend dan kontrak API tidak diubah |
| Status | Teratasi di klien |

## Langkah verifikasi

1. Pastikan ada minimal satu order berstatus `dibatalkan` pada tanggal bisnis hari ini.
2. Login sebagai admin, buka tab **Antrean**, pilih filter **Dibatalkan**.
3. Kartu order batal harus tampil; ringkasan antrean aktif tetap tidak memasukkannya.
4. Pilih filter **Motor** / **Mobil** — daftar batal ikut tersaring.
5. Batalkan order lain dari tab aktif, lalu tekan **Muat ulang** — kartu batal baru harus muncul tanpa membuka ulang aplikasi.
6. Ulangi di Expo Web dan Expo Go.

Batasan: dokumen ini mencatat perilaku klien berdasarkan implementasi saat ini dan verifikasi di Expo Web lokal. Perilaku pada build Android/iOS produksi belum diverifikasi di sini.
