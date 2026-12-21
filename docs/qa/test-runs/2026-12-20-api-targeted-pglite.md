# Test Run Report — API Terarah (PGlite)

| Field | Detail |
|---|---|
| Tanggal | 20/12/2026 |
| Commit yang diperiksa | `1e2ac8d` (perubahan backend tidak dibuat dalam run ini) |
| Environment | Windows; Vitest dan PGlite; database sementara dalam memori untuk test route/service |
| Perintah | `npm test -- src/app/api`; `npm test -- src/lib/services/orders.test.ts` |
| Hasil | **PASS untuk suite yang dijalankan**; bukan sign-off seluruh kontrak API atau release |

## Hasil eksekusi

| Suite | Hasil |
|---|---|
| API routes (`src/app/api`) | **11 file, 32 test PASS**; durasi 66,65 detik |
| Order service (`src/lib/services/orders.test.ts`) | **1 file, 31 test PASS**; durasi 6,00 detik |

Keduanya memakai test database PGlite terisolasi. Tidak ada request yang dikirim ke `pos_steam_dev`, Preview, atau Production; tidak ada transaksi yang ditulis ke database lokal tersebut.

## Area yang tercakup

- Route health, login/session yang dipakai test route, order list/detail, validasi tanggal, pagination, dan otorisasi endpoint yang tercakup suite API.
- Logika order service: create order, snapshot/item, harga paket/add-on, pajak, promo ROYALTY/OJOL, prioritas ROYALTY, idempotensi `clientId`, status, pembayaran, pembatalan, dan struk.
- Sebagian laporan: health/omzet kosong, serta route laporan yang memang punya assertions pada test saat ini.

## Yang belum dibuktikan oleh run ini

- Angka test menunjukkan **suite yang dijalankan**, bukan semua test F1/F2 yang lulus. Test service bukan seluruhnya request HTTP melalui Route Handler.
- Tidak ada verifikasi manual kontrak produksi, konfigurasi CORS di deployment, beban, atau hasil pada Preview/Production.
- Beberapa sub-assertion F2 yang berstatus `Belum` atau `Lulus sebagian` masih membutuhkan test baru/terarah, antara lain rincian nilai laporan/export, skenario transfer sesuai kontrak produk terbaru, batas validasi API, dan bukti alur yang belum ada di suite. Status F2 Markdown tidak diubah menjadi lulus berdasarkan run ini.
- UI, Expo Go, APK native, dan alur A1–A9 tidak diuji.

## Catatan

Vitest menampilkan peringatan bahwa plugin `vite-tsconfig-paths` dapat diganti dengan resolusi `tsconfigPaths` bawaan Vite. Peringatan tersebut tidak menggagalkan kedua run. Tidak ada test yang dilewati atau gagal pada output yang diperoleh.
