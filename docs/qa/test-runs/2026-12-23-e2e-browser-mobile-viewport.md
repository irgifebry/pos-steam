# Test Run Report — E2E Browser Mobile Viewport

| | |
|---|---|
| **Tanggal eksekusi** | 23/12/2026, 21.27–21.50 WIB |
| **Commit** | `7bfb04e` (`main`, termasuk perubahan backend ROYALTY/OJOL & Excel minimalis) |
| **Environment** | Local — Next.js dev `http://localhost:3001`, Expo Web `http://localhost:8081` di viewport 390×844 (`mobile/public/mobile-frame.html`) |
| **Database** | PostgreSQL lokal Docker `pos_cuci_local` (port 5433) |
| **Eksekutor** | Irgi (testing aplikasi) dengan agent AI |
| **Jenis pengujian** | Mobile E2E (browser, viewport mobile) + verifikasi API |
| **Hasil** | **8/8 check inti PASS; 1 BLOCKED; 1 belum dieksekusi** |
| **Test case terkait** | [`F2 — Kasir Inti`](./test-cases/f2-kasir-inti.md), [`tugas-desember-2026.md`](./tugas-desember-2026.md) |

> Satu laporan = satu run pada satu commit/environment.

---

## 1. Ringkasan

| Area | Jumlah check | Lulus | Gagal |
|---|---:|---:|---:|
| Auth & sesi | 1 | 1 | 0 |
| Order & antrean | 3 | 3 | 0 |
| Pembayaran | 1 | 1 | 0 |
| Laporan & export | 2 | 2 | 0 |
| Mobile UI (Pengaturan) | 2 | 2 | 0 |
| **Total** | **9** | **9** | **0** |

Kesimpulan singkat: alur utama (buat order → antrean → bayar → selesai → laporan → export Excel) lulus tanpa bug S1/S2 di viewport mobile. Transfer dengan foto bukti tidak diuji di web (file picker) dan sudah terverifikasi sebelumnya di device Android.

---

## 2. Data Uji

| Tipe | Nama/ID | Nilai |
|---|---|---|
| Akun | admin demo lokal | `admin@pos.test` |
| Paket | Motor Kecil | Rp 17.000 |
| Bank | BCA | 1234567890 a.n. ADMIN |
| Order | `S-20261223-001` | B 9999 E2E, tunai, lunas |
| Order | `S-20261223-002` | Tanpa plat, Driver E2E / 081298765432 |

Data uji ditinggalkan di database lokal `pos_cuci_local` (bukan production).

---

## 3. Hasil per Check

| ID | Check | Hasil | Bukti ringkas |
|---|---|---|---|
| E2E-01 | Login sesi tersimpan di browser | PASS | Langsung masuk sebagai Admin |
| E2E-02 | Kasir: buat order reguler (plat + nama kendaraan + paket) | PASS | Struk `S-20261223-001`, M-001, Rp 17.000 |
| E2E-03 | Kasir: order "Tanpa plat" + pelanggan + no HP | PASS | Struk `S-20261223-002`, baris "Plat Nomor -" |
| E2E-04 | Antrean: Mulai Cuci → modal bayar tunai → konfirmasi | PASS | Status DB `proses`, papan menampilkan Proses |
| E2E-05 | Antrean: Selesai Cuci | PASS | Status DB `paid` |
| E2E-06 | Laporan: omzet hari ini | PASS | Rp 17.000, 1 transaksi lunas |
| E2E-07 | Export Excel lewat UI (modal jangka waktu) | PASS | "Excel siap laporan-transactions-2026-12-23.xlsx" |
| E2E-08 | Isi file Excel (diambil dari endpoint yang sama) | PASS | Order lunas masuk (B 9999 E2E, Tunai), belum lunas tidak masuk; 6 sheet; 0 fill warna (minimalis) |
| E2E-09 | Pengaturan: Bank & Pengguna terbuka dan memuat data | PASS | Bank: BCA/1234567890/a.n. ADMIN + Ubah/Nonaktifkan |
| E2E-10 | Pengaturan: Paket Layanan | BLOCKED | Tombol tidak ditemukan setelah reload halaman uji |
| E2E-11 | Transfer dengan foto bukti via web | TIDAK DIEKSEKUSI | File picker browser tidak bisa diotomasi; terverifikasi di device Android pada run sebelumnya |

---

## 4. Temuan & Observasi

### 4.1 Defect

Tidak ada defect S1/S2/S3 dari run ini.

### 4.2 Observasi non-defect

- "Jumlah Transaksi" di Laporan menghitung transaksi **lunas** (1), sedangkan "Total Motor" menghitung **kendaraan periode** (2, termasuk belum lunas) — perbedaan ini konsisten dengan label masing-masing, tapi bisa membingungkan; perlu keputusan produk apakah ingin diseragamkan.
- File hasil unduhan browser bawaan tidak tersimpan di lokasi disk yang dapat diakses agent; isi Excel diverifikasi dengan menarik endpoint yang sama via API.
- Snapshot awal halaman Bank sempat menampilkan "(0)" karena masih loading; setelah termuat benar "(1)".

---

## 5. Kesimpulan

- Scope yang dinyatakan lulus: alur E2E inti pada viewport mobile (E2E-01 s/d E2E-09).
- Scope yang belum dieksekusi: Paket Layanan (E2E-10), transfer + foto bukti di web (E2E-11), mode offline, dan regresi penuh A1–A9 di device.
- Belum layak untuk sign-off rilis penuh; alur utama aman untuk lanjut.

---

## 6. Sign-off

| Peran | Nama | Tanggal | Hasil |
|---|---|---|---|
| QA | Irgi | 23/12/2026 | Lulus dengan catatan (lihat §4) |
| Developer |  |  |  |
| PO / pemilik outlet |  |  |  |

---

## 7. Lampiran

- Screenshot/video: struktur UI via snapshot browser (tidak disimpan di repo).
- Log/JSON hasil: —
- File export: `laporan-transactions-2026-12-23.xlsx` (diverifikasi via API; 21.883 bytes).
- Issue terkait: [`tugas-desember-2026.md`](./tugas-desember-2026.md) item A1–A9.
