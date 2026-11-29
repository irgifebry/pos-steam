# Formulir Retest Native — QA-MOB-001

> Isi formulir ini saat menguji aplikasi di **Expo Go pada HP fisik**. Jangan mengisi hasil sebelum langkah benar-benar dijalankan. Jika aplikasi diuji di emulator, catat sebagai emulator, bukan perangkat fisik.

## Identitas pengujian

| Field | Isian |
|---|---|
| Tanggal dan waktu | ______________________________ |
| Nama penguji | ______________________________ |
| Perangkat | ______________________________ |
| OS dan versi | ______________________________ |
| Jenis perangkat | ☐ Android fisik　 ☐ iPhone fisik　 ☐ Emulator/simulator |
| Aplikasi/runtime | ☐ Expo Go　 Versi Expo Go: __________________ |
| Environment backend | ☐ Lokal　 ☐ Preview　 ☐ Lainnya: __________________ |
| Versi/commit aplikasi (jika diketahui) | ______________________________ |
| Koneksi | ☐ Wi-Fi sama dengan komputer backend　 ☐ Lainnya: __________________ |

## Prasyarat dan data uji

| Pemeriksaan | Hasil / catatan |
|---|---|
| Login akun QA berhasil | ☐ Ya　 ☐ Tidak　 Catatan: ______________________________ |
| Backend dapat dihubungi dari perangkat | ☐ Ya　 ☐ Tidak　 URL/catatan: ______________________________ |
| Ada order QA baru untuk dibatalkan | ☐ Ya　 ☐ Tidak |
| Invoice / nomor antrean | ______________________________ |
| Plat/penanda order QA | ______________________________ |
| Jenis kendaraan | ☐ Motor　 ☐ Mobil |
| Alasan pembatalan | ______________________________ |

## Langkah retest

Tandai hasil setiap langkah setelah dilakukan. Ambil screenshot tanpa menampilkan data sensitif.

| No. | Langkah | Hasil pengamatan / bukti | PASS | FAIL | N/A |
|---:|---|---|:---:|:---:|:---:|
| 1 | Buat order QA baru, lalu batalkan dari Antrean dengan alasan yang valid. | ______________________________ | ☐ | ☐ | ☐ |
| 2 | Buka tab/filter **Dibatalkan**. Order uji yang baru dibatalkan terlihat. | ______________________________ | ☐ | ☐ | ☐ |
| 3 | Pastikan order batal tidak menambah jumlah Menunggu, Diproses, Selesai, atau Total antrean aktif. | UI: ______ API/bukti (opsional): ______ | ☐ | ☐ | ☐ |
| 4 | Pilih filter kendaraan yang cocok dengan order. Order tampil. | Filter: ______ Hasil: ______ | ☐ | ☐ | ☐ |
| 5 | Pilih filter kendaraan yang tidak cocok. Order tidak tampil. | Filter: ______ Hasil: ______ | ☐ | ☐ | ☐ |
| 6 | Muat ulang daftar (atau tinggalkan lalu buka lagi Antrean). Order batal tetap tampil. | ______________________________ | ☐ | ☐ | ☐ |
| 7 | Tutup dan buka kembali Expo Go/aplikasi. Periksa kembali hasil (opsional, tandai N/A bila tidak dilakukan). | ______________________________ | ☐ | ☐ | ☐ |

## Hasil akhir

| Ringkasan | Isian |
|---|---|
| Jumlah langkah PASS | ______ |
| Jumlah langkah FAIL | ______ |
| Jumlah langkah N/A | ______ |
| Keputusan retest | ☐ PASS　 ☐ FAIL　 ☐ BLOCKED / belum dapat diuji |
| Jika gagal/blocked, pesan error dan langkah reproduksi | ____________________________________________________________ / ____________________________________________________________ / ____________________________________________________________ |
| Bukti (nama file screenshot/video; simpan di lokasi yang disetujui) | ____________________________________________________________ / ____________________________________________________________ |
| Catatan tambahan | ____________________________________________________________ / ____________________________________________________________ |

## Kriteria keputusan

- **PASS** hanya jika order batal tampil pada filter Dibatalkan, filter kendaraan berfungsi, dan order batal tidak dihitung sebagai antrean aktif. Langkah reload yang ditandai dilakukan juga harus berhasil.
- **FAIL** jika salah satu hasil wajib tidak sesuai, aplikasi menampilkan error, atau order batal masuk ke ringkasan antrean aktif.
- **BLOCKED** jika prasyarat tidak terpenuhi, misalnya backend tidak dapat dijangkau atau tidak ada order QA yang bisa dibatalkan. Jangan ubah BLOCKED menjadi PASS.
- Pengujian Expo Go pada HP fisik dicatat sebagai native device smoke test; ini belum otomatis membuktikan build rilis Android/iOS.

## Tindak lanjut dokumentasi

Setelah formulir diisi, lampirkan hasil dan bukti pada laporan run QA. Perbarui status **F2-085** dan bug [`QA-MOB-001`](../bugs/2026-11-29-mobile-cancelled-filter.md) sesuai hasil aktual. Jika FAIL, pertahankan defect terbuka dan catat langkah reproduksi; jika PASS, tulis perangkat/OS serta bukti retest sebelum menutup defect.
