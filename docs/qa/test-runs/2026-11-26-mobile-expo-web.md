# Test Run Report — Mobile Expo Web Smoke/E2E

| | |
|---|---|
| **Tanggal eksekusi** | 26/11/2026 dan 29/11/2026 (run tambahan/prioritas) |
| **Environment** | Expo Web `http://localhost:8081`; backend `http://localhost:3001`; Microsoft Edge headless, viewport 390×844, emulasi mobile/touch |
| **Akun** | `admin@pos.test` (akun QA lokal) |
| **Jenis pengujian** | Beberapa run UI smoke/E2E parsial: login/session, Kasir, Antrean, pembayaran, Laporan, export, Pengaturan |
| **Hasil** | Run pertama 18/18 PASS; run berikutnya mengonfirmasi F2-087 dan pembaruan ringkasan pembatalan, serta menemukan discrepancy filter Dibatalkan. Cakupan F2 tetap parsial |
| **Test case terkait** | [`F2 Kasir Inti`](../test-cases/f2-kasir-inti.md), F2-080–F2-092 |

Defect filter Dibatalkan dicatat sebagai [`QA-MOB-001`](../bugs/2026-11-29-mobile-cancelled-filter.md) (terbuka; menunggu triase/keputusan produk).

> Ini pengujian **Expo Web** di browser dengan ukuran viewport mobile, bukan pengujian Android/iOS native. Angka hasil hanya menghitung assertion yang dijalankan; bukan seluruh acceptance criteria F2.

## Hasil run 26/11/2026

Runner pertama menghasilkan **18/18 assertion PASS**.

| Area | Hasil | Bukti |
|---|---|---|
| Render login dan login admin | PASS | Layar login muncul; akun `testing` masuk ke aplikasi |
| Persistensi sesi saat reload browser | PASS | Setelah reload, aplikasi kembali ke Kasir tanpa login ulang |
| Navigasi tab | PASS | Empat tab: Kasir, Antrean, Laporan, Pengaturan |
| Filter kendaraan di Kasir | PASS sebagian | Filter Mobil menampilkan paket mobil QA; filter add-on dan seluruh varian belum diuji |
| Harga pelanggan | PASS sebagian | Total ROYALTY berubah; OJOL mematikan ROYALTY saat diaktifkan. Add-on pada harga khusus belum diuji |
| Pembuatan order dan struk | PASS sebagian | Invoice `S-20261126-019`, antrean `M-017`, plat QA tampil; kontrol Bagikan ada. Share sheet native tidak diuji |
| Pembayaran tunai | PASS | Modal muncul; uang diterima Rp 50.000, kembalian Rp 15.000; antrean berstatus Proses |
| Penyelesaian order | PASS | Order berakhir `paid`, `paid=true`, `finishedAt` terisi |
| Antrean | PASS sebagian | Filter status/kendaraan tampil; seluruh kombinasi dan hitungan belum diverifikasi |
| Laporan | PASS sebagian | Order tampil; judul berubah Hari Ini → Minggu Ini. Siklus penuh dan nilai agregat belum diuji |
| Pengaturan | PASS sebagian | Enam subhalaman tampil; CRUD belum dijalankan |
| Error browser | PASS | Tidak ada error JavaScript atau request non-abort yang tercatat |

## Run tambahan 29/11/2026

Environment tetap lokal: Edge emulasi 390×844, Expo Web `http://localhost:8081`, backend `http://localhost:3001`. Sepuluh assertion dijalankan; sembilan lulus, satu inconclusive. Runner sempat meninggalkan order `menunggu` `S-20261129-001` saat run awal gagal sebelum assertion; order tambahan tersebut tidak dibatalkan.

| Check tambahan | Hasil | Bukti |
|---|---|---|
| Buat order untuk uji pembatalan | PASS | Invoice `S-20261129-003`, antrean `M-003` |
| Filter Menunggu | PASS | Order uji tampil di antrean Menunggu |
| Filter kendaraan Mobil | PASS | Order bertipe Motor tidak tampil pada filter Mobil |
| Dialog batal dan input alasan | PASS | Dialog tampil; alasan QA dapat diisi |
| Pembatalan order | PASS | API mengonfirmasi status `dibatalkan` dan alasan `QA mobile additional test` |
| Filter Dibatalkan | Inconclusive | Filter dipilih, tetapi assertion runner tidak memastikan hasil order QA secara spesifik |
| Siklus periode laporan penuh | PASS sebagian | Judul Hari Ini → Minggu Ini → Bulan Ini → Hari Ini; nilai agregat belum diverifikasi |
| Export Excel dari UI | PASS sebagian | Browser mengunduh `laporan-transactions-2026-11-29.xlsx`; dialog “Excel siap” dan lokasi Folder Unduhan tampil. Isi workbook serta Buka/Bagikan belum diuji |
| Error JavaScript | PASS | Tidak ada error JavaScript yang tercatat |

Order pembatalan tersimpan pada database lokal: invoice `S-20261129-003`, antrean `M-003`, plat berawalan `QA C`, status akhir `dibatalkan`. Percobaan runner awal juga meninggalkan order QA `menunggu` (invoice `S-20261129-001`); database lokal ini bukan dataset bersih untuk regresi. Tidak ada kode aplikasi yang diubah.

## Run prioritas tambahan 29/11/2026

Run ketiga memverifikasi F2-087 serta membandingkan filter antrean dengan data API setelah beberapa order QA lokal terbuat.

| Check | Hasil | Bukti |
|---|---|---|
| F2-087 harga ROYALTY Reguler | PASS | Total di Kasir Rp0 |
| F2-087 order gratis dan struk | PASS | Invoice `S-20261129-006`, antrean `M-006`; total Rp0 |
| F2-087 Mulai Cuci | PASS | Modal pembayaran tidak muncul; API akhirnya mengembalikan `status=proses`, `grandTotal=0`, `paid=false` |
| F2-085 filter Semua | PASS | Plat order aktif yang dikembalikan board API tampil di UI |
| F2-085 Menunggu dan Proses | PASS | Order yang cocok dengan status API tampil pada filter terkait |
| F2-085 filter kendaraan Motor/Mobil | PASS | Hasil untuk dataset lokal saat run cocok dengan tipe kendaraan API |
| F2-085 tab Dibatalkan | **GAGAL** | API board melaporkan `summary.cancelled=2`, tetapi memilih tab Dibatalkan menampilkan empty state dan tidak memuat order batal. Kemungkinan mismatch cakupan endpoint board/UI |
| Error JavaScript | PASS | Tidak ada error JavaScript |

Order gratis disimpan sebagai invoice `S-20261129-006`, antrean `M-006`, plat berawalan `QA F`; status akhir `proses` (belum dibayar, sesuai skenario gratis).

## Retest pembaruan ringkasan pembatalan 29/11/2026

Satu order berbayar dibuat dan dibatalkan dari UI. Setelahnya, order hilang dari daftar aktif dan angka ringkasan UI cocok dengan board API:

| Nilai | UI | API | Hasil |
|---|---:|---:|---|
| Menunggu | 1 | 1 | Cocok |
| Diproses | 3 | 3 | Cocok |
| Selesai | 0 | 0 | Cocok |
| Total antrean aktif | 4 | 4 | Cocok |
| Dibatalkan | — | 3 | Board API menghitung terpisah, tidak ditampilkan di ringkasan UI |

Invoice uji `S-20261129-007`, antrean `M-007`, status akhir `dibatalkan`. Ini memverifikasi pembaruan daftar dan ringkasan **aktif** setelah batal. Tab Dibatalkan tetap gagal karena endpoint board tidak menyertakan record batal pada `orders`.

## Belum diverifikasi

- F2-082: filter add-on dan perubahan total oleh add-on/kuantitas.
- F2-083: validasi aturan harga OJOL dan add-on tetap penuh pada variasi harga khusus.
- F2-063/F2-084: isi hasil share dan pembukaan share sheet di perangkat native.
- F2-085: filter Dibatalkan ditemukan tidak menampilkan data yang API hitung; filter Selesai belum punya order yang cocok untuk validasi hasil.
- F2-087: order total Rp 0 tanpa modal pembayaran.
- F2-088: pembaruan ringkasan/list aktif setelah pembatalan cocok dengan API; masih perlu verifikasi native.
- F2-089: kebenaran angka agregat pada setiap periode.
- F2-090: validasi isi workbook serta aksi Buka/Bagikan lintas platform.
- F2-091: CRUD paket, add-on, bank, dan pengguna.
- F2-092: restart aplikasi native; hanya reload browser tercakup pada F2-080.
- Layout, keyboard, aksesibilitas, dan perilaku perangkat fisik Android/iOS.

## Kesimpulan

Jalur login → buat order → pembayaran tunai → proses → selesai → laporan lulus pada Expo Web; run tambahan juga menguji pembatalan, sebagian filter, pergantian periode, serta unduhan XLSX. **Belum cukup untuk sign-off mobile/F2 penuh** karena beberapa subassertion, CRUD, fitur perangkat native, dan verifikasi data laporan/export belum diuji.
