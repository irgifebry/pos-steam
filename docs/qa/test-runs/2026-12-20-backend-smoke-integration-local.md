# Test Run Report — Backend Smoke Integration Lokal

| Field | Detail |
|---|---|
| Tanggal | 20/12/2026 |
| Kode backend | `main` pada `8d93e3c`; tidak ada perubahan backend sejak commit tersebut dalam run ini |
| Environment | Windows, Next.js dev server `http://localhost:3001`, PostgreSQL lokal `pos_steam_dev` |
| Database | Health melaporkan `database=ok`; migrasi Drizzle diterapkan hingga migrasi `0012` sebelum smoke test |
| Jenis pengujian | Smoke integration API terautentikasi, baca-saja setelah login |
| Hasil keseluruhan | **PASS** untuk endpoint yang diperiksa; bukan sign-off seluruh API atau production |

## Hasil

Login akun demo lokal berhasil (`POST /api/auth/sign-in/email` → HTTP 200). Setelah itu, endpoint berikut memberikan **HTTP 200** dan JSON valid:

| Endpoint | Hasil |
|---|---|
| `GET /api/health` | PASS |
| `GET /api/sync/bootstrap` | PASS |
| `GET /api/board` | PASS |
| `GET /api/orders?includePaid=true` | PASS |
| `GET /api/packages` | PASS |
| `GET /api/addons` | PASS |
| `GET /api/banks` | PASS |
| `GET /api/settings` | PASS |
| `GET /api/reports/omzet` untuk tanggal lokal `2026-12-20` | PASS |
| `GET /api/reports/transactions` untuk tanggal lokal `2026-12-20` | PASS |

### Observasi dari sesi aplikasi yang berjalan bersamaan

Log server yang dibagikan setelah smoke script menunjukkan Expo app juga berinteraksi dengan backend: sesi mengambil health/master data/board dengan HTTP 200, satu `POST /api/orders` menghasilkan **201 Created**, lalu board, order list, dan laporan menghasilkan HTTP 200. POST tersebut berasal dari sesi aplikasi yang berjalan bersamaan, bukan dari smoke script baca-saja di atas; detail order tidak dicatat dalam laporan ini. Ini adalah bukti integrasi tambahan, tetapi bukan skenario transaksi yang dikendalikan atau direproduksi oleh QA.

Sebelum migrasi, log server menunjukkan query antrean/order gagal karena kolom `orders.promo_type` dan `vehicles.outlet_id` tidak ada. Migrasi `0011` dan `0012` pada database lokal development diterapkan; sesudahnya endpoint antrean/order di atas merespons HTTP 200.

## Batasan

- Hanya database development lokal `pos_steam_dev` yang diperiksa dan dimigrasikan; tidak ada migrasi production.
- Smoke test tidak membuat, membayar, mengubah, atau membatalkan transaksi.
- Sesi aplikasi terpisah menghasilkan satu order (HTTP 201) seperti dicatat di atas; karena test case, input, dan order tidak dikendalikan oleh smoke script, hasil itu tidak dihitung sebagai validasi create-order QA formal.
- Endpoint yang mengubah data, validasi bisnis lengkap, beban, serta environment Preview/Production belum diuji.
- Kredensial demo dan cookie sesi sengaja tidak dicantumkan.
- Server development dan Metro pada sesi tersebut berhenti ketika batas command 300 detik tercapai; keduanya perlu dijalankan lagi untuk sesi pengujian baru.
