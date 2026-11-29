# Test Run Report — Mobile Expo Web Smoke/E2E

| | |
|---|---|
| **Tanggal eksekusi** | 26/11/2026, sekitar 22:10 WIB |
| **Environment** | Expo Web `http://localhost:8081`; backend `http://localhost:3001`; Microsoft Edge headless, viewport 390×844, emulasi mobile/touch |
| **Akun** | `admin@pos.test` (akun QA lokal) |
| **Jenis pengujian** | UI smoke/E2E parsial; login, session reload, Kasir, Antrean, pembayaran, Laporan, Pengaturan |
| **Hasil** | **18/18 assertion runner PASS**; cakupan F2 hanya sebagian |
| **Test case terkait** | [`F2 Kasir Inti`](../test-cases/f2-kasir-inti.md), F2-080–F2-092 |

> Run ini mengendalikan **Expo Web** dalam browser dengan ukuran viewport mobile. Ini bukan run di Android/iOS native. Keberadaan kontrol Bagikan diuji, tetapi share sheet native tidak dibuka/diverifikasi. Angka 18/18 merujuk hanya pada assertion yang dieksekusi, bukan semua acceptance criteria F2.

## Hasil yang dieksekusi

| Area | Hasil | Bukti |
|---|---|---|
| Render login dan login admin | PASS | Layar login muncul; akun `testing` masuk ke aplikasi |
| Persistensi sesi saat reload browser | PASS | Setelah reload, aplikasi kembali ke layar Kasir tanpa login ulang |
| Navigasi tab | PASS | Empat tab: Kasir, Antrean, Laporan, Pengaturan |
| Filter kendaraan di Kasir | PASS sebagian | Filter Mobil menampilkan paket mobil QA yang dipilih; filter add-on dan seluruh varian belum diuji |
| Harga pelanggan | PASS sebagian | Total ROYALTY berubah; OJOL mematikan ROYALTY saat diaktifkan. Kombinasi kedua state aktif dan add-on tetap penuh belum diuji |
| Pembuatan order dan struk | PASS sebagian | Invoice `S-20261126-019`, antrean `M-017`, plat QA tampil; kontrol Bagikan ada. Share sheet dan konten share tidak diuji |
| Pembayaran tunai | PASS | Modal muncul; uang diterima Rp 50.000, kembalian Rp 15.000; antrean berstatus Proses |
| Penyelesaian order | PASS | Order berakhir `paid`, `paid=true`, `finishedAt` terisi |
| Antrean | PASS sebagian | Filter status/kendaraan tampil; semua kombinasi dan ketepatan hitungan belum diverifikasi |
| Laporan | PASS sebagian | Order terlihat pada laporan; judul berubah Hari Ini → Minggu Ini. Siklus penuh dan nilai agregat belum diverifikasi |
| Pengaturan | PASS sebagian | Enam subhalaman tampil; operasi CRUD belum dijalankan |
| Error browser | PASS | Tidak ada error JavaScript atau request non-abort yang tercatat pada runner |

## Belum diverifikasi

- F2-082: pemfilteran add-on dan perubahan total oleh add-on/kuantitas.
- F2-083: state kedua toggle aktif bersamaan, harga OJOL, serta add-on pada harga khusus.
- F2-084/F2-063: inspeksi isi share dan pembukaan share sheet pada perangkat native.
- F2-085: setiap kombinasi filter antrean dan validasi hitungan.
- F2-087: alur order total Rp 0 tanpa modal pembayaran.
- F2-088: pembatalan, permintaan alasan, serta pembaruan ringkasan/list setelah batal.
- F2-089: seluruh siklus Hari Ini → Minggu Ini → Bulan Ini → Hari Ini dan agregat masing-masing.
- F2-090: export XLSX dari UI, unduh, serta buka/bagikan file lintas platform.
- F2-091: CRUD paket, add-on, bank, dan pengguna.
- F2-092: restart aplikasi native; uji reload browser saja tercakup pada F2-080.
- Layout, keyboard, aksesibilitas, dan perilaku perangkat fisik Android/iOS.

## Batasan dan data uji

- Order dibuat dan dibayar pada database lokal: invoice `S-20261126-019`, antrean `M-017`, plat `QA M05827605`; status akhir `paid`. Data dipertahankan sesuai aturan QA lokal dan tidak dihapus.
- Ada order QA lama dari percobaan runner yang gagal sebelum pembayaran/penyelesaian; jangan gunakan database dev ini sebagai dataset bersih untuk regresi.
- Assertion runner melewati request `net::ERR_ABORTED` yang terjadi karena perubahan layar/unmount, tetapi tidak mengabaikan error JavaScript atau kegagalan request lainnya.
- Akun dan layanan hanya dipakai pada environment lokal, bukan production.

## Kesimpulan

Mobile Expo Web smoke test lulus pada jalur login → buat order → pembayaran tunai → mulai/proses → selesai → laporan. **Belum cukup untuk sign-off mobile/F2 penuh**, karena share sheet native, order gratis, pembatalan, export, CRUD, beberapa filter, dan perangkat native belum diuji.
