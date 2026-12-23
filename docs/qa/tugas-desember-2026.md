# Tugas QA — Desember 2026

Dokumen ini adalah daftar pengujian untuk batch frontend Desember 2026 di `mobile/`, ditujukan untuk Irgi (testing aplikasi) dan agent AI QA. (Sejak bimbingan KP tahap 1, Dimas pindah ke UI/UX Design; tugas desain ada di [`../design/tugas-desember-2026.md`](../design/tugas-desember-2026.md).) Perubahan frontend sudah selesai dan terdokumentasi di [`../frontend/perbaikan-desember-2026.md`](../frontend/perbaikan-desember-2026.md); backend **tidak** diubah pada batch ini. Bagian B menunggu perbaikan backend di [`../backend/tugas-desember-2026.md`](../backend/tugas-desember-2026.md).

Lingkungan uji minimum: Expo Web, Expo Go, build native Android (APK rilis di `Downloads/kyane-pos-release.apk` dari build lokal) dan bila tersedia build iOS. Flow Maestro ada di [`mobile/.maestro/`](../../mobile/.maestro/) (butuh build native + emulator/device).

## A. Regresi frontend Desember 2026

### A1. Struk thermal ritel

1. Buat antrean di Kasir → struk harus bergaya thermal ritel: nama outlet rata tengah, garis putus-putus, baris label–nilai (invoice, tanggal, antrean, plat, kasir), daftar paket/add-on, subtotal, diskon/pajak bila ada, TOTAL tebal, metode pembayaran.
2. Bayar tunai → struk menampilkan uang diterima dan kembalian.
3. **Bagikan struk** sebagai PNG → gambar hanya berisi kertas struk dan bisa dibuka/dibagikan. Sebelumnya gagal dengan `No view found with reactTag`.
4. Order dengan diskon ROYALTY/OJOL dan pajak > 0 → baris diskon/pajak tampil dengan tanda yang benar.

### A2. Pembayaran transfer

1. Pilih transfer → **tidak ada** field nomor referensi; pembayaran cukup bank + foto bukti.
2. Ambil foto bukti → **tidak ada cropping**; pratinjau menampilkan foto full frame.
3. Foto format selain JPG/PNG/WEBP atau > 2 MB → ditolak dengan pesan jelas, tidak terkirim.
4. Konfirmasi transfer valid → pembayaran tercatat dan order lanjut diproses.

### A3. Antrean offline (prioritas utama)

1. Aktifkan airplane mode atau matikan server backend.
2. Kasir → buat antrean → struk tersimpan dengan catatan offline.
3. Antrean → order muncul dengan badge **Belum sinkron**; lakukan Mulai Cuci, bayar tunai, Selesai Cuci saat masih offline.
4. Tutup-buka aplikasi saat offline → order lokal dan statusnya tetap ada.
5. Nyalakan internet → buka tab Antrean → outbox tersinkron, badge hilang, order menjadi order server dengan nomor antrean/invoice asli.
6. Kirim create yang sama dua kali (simulasi retry) → tidak boleh ada transaksi ganda.
7. Batalkan order yang belum tersinkron → hilang dari daftar dan tidak pernah muncul di server.
8. Bayar lalu batalkan order yang sudah tersinkron → perilaku mengikuti API normal dan tidak menyisakan antrean macet.

### A4. Kecepatan update antrean

1. Ubah status di perangkat lain → papan berubah paling lambat satu siklus polling (10 detik saat tab fokus).
2. Pindah tab lain → tidak ada request board berkala; kembali ke Antrean → polling berlanjut.
3. Aksi status/bayar terasa instan (update optimistis) sebelum reload selesai.
4. Kasir: pindah ke tab lain dan kembali dalam 60 detik → tidak ada spinner/delay memuat paket & add-on.

### A5. Sesi dan error

1. **401 global**: expire/cabut sesi di server → request terautentikasi berikutnya mengembalikan aplikasi ke layar login.
2. Login gagal (PIN salah) tidak boleh membersihkan sesi yang masih valid di perangkat lain.
3. Error render (data rusak) menampilkan layar **Terjadi kesalahan** dengan tombol Coba lagi, bukan red screen.

### A6. Order lunas

1. Kartu order yang sudah dibayar tidak menampilkan tombol **Batal**; menampilkan label sudah dibayar.
2. **Mulai Cuci** pada order lunas tidak membuka modal pembayaran.
3. Putus koneksi tepat setelah pembayaran tercatat → pesan "Pembayaran tersimpan", bukan "gagal".

### A7. Pengaturan setelah dipecah file-nya

Buka keenam sub-halaman (Paket Layanan, ROYALTY, OJOL, Add-on, Rekening Bank, Pengguna): daftar termuat, create/edit/hapus dan reset PIN berfungsi seperti sebelumnya, tidak ada layar kosong.

### A8. Laporan

1. Periode dengan transaksi mencapai 500 → peringatan data mungkin terpotong dari API muncul.
2. **Export Excel** → file tersimpan di `Dokumen/KyanePOS/` (bukan cache), label lokasi terbaca manusiawi, **Buka file** dan **Bagikan file** berfungsi.
3. Bila backend sudah mengirim `proofUrl` (lihat bagian B) → transaksi transfer menampilkan **Lihat bukti transfer** dan pratinjau foto berfungsi.

### A9. Kas Harian

1. Pengaturan → **Kas Harian** → isi saldo awal → **Buka Kas** → status "Kas sedang terbuka", kas diharapkan = saldo awal.
2. Selesaikan satu transaksi tunai → tunai masuk dan kas diharapkan bertambah sebesar transaksi.
3. **Tutup Kas** dengan uang fisik sama dengan kas diharapkan → dialog "Kas cocok dengan sistem", selisih Rp 0.
4. Tutup kas dengan uang fisik kurang/lebih → selisih tampil sesuai selisihnya.
5. Riwayat shift menampilkan shift yang baru ditutup; export Excel periode yang sama → sheet **Kas** berisi baris shift tersebut (bukan kosong).

## B. Verifikasi setelah perbaikan backend Najwan

Jalankan hanya setelah tugas backend terkait selesai/deploy:

1. `POST /api/auth/sign-up/email` dari luar aplikasi → harus ditolak; akun hasil daftar publik tidak boleh berstatus admin aktif.
2. Sesi dengan `outletId` kosong → endpoint pengguna/outlet/paket mengembalikan 403, bukan data lintas outlet.
3. Order yang sudah dibayar → cancel dan edit ditolak (atau tercatat sebagai refund/void).
4. Invoice ke-1000 dalam satu hari → order tetap berhasil dengan nomor unik.
5. Laporan dengan > 1.000 transaksi → total omzet tidak terpotong.
6. Dua kali buka shift kas bersamaan → hanya satu yang berhasil.
7. Menjalankan ulang `db:seed` → setting outlet dan PIN admin tidak berubah.
8. Pembayaran transfer tanpa nomor referensi di backend produksi → berhasil (deploy backend terbaru).
9. Transaksi transfer → `proofUrl` terkirim di API laporan dan gambar bukti tertanam/tertaut di Excel.

## C. Keluaran yang diharapkan

- Test run baru di [`test-runs/`](./test-runs/) mengikuti [`test-run-template.md`](./test-run-template.md): tanggal, environment (Expo Web/Go/APK/iOS), hasil per kasus A1–A8 dan B bila berlaku, sign-off.
- Bug report per kegagalan (severity S1–S4) dengan langkah reproduksi, screenshot, dan log request/response yang sudah dibersihkan dari kredensial.
- Perbarui [`regression-checklist.md`](./regression-checklist.md) bila ada area baru (offline, bukti transfer, lokasi ekspor Documents/KyanePOS).
- Bila tersedia emulator/device + build native, jalankan flow di [`mobile/.maestro/`](../../mobile/.maestro/) dan catat hasilnya; flow belum berjalan di CI.

## Status

- [ ] A1 struk thermal + bagikan PNG
- [ ] A2 transfer tanpa referensi, foto full frame
- [ ] A3 offline end-to-end
- [ ] A4 kecepatan update
- [ ] A5 sesi 401 + error boundary
- [ ] A6 order lunas
- [ ] A7 pengaturan
- [ ] A8 laporan + ekspor Documents/KyanePOS
- [ ] A9 kas harian (buka/tutup + sheet Kas Excel)
- [ ] B verifikasi backend (setelah deploy Najwan)
