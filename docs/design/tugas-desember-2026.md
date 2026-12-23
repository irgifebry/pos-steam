# Tugas UI/UX — Desember 2026

Dokumen ini untuk **Dimas (UI/UX Design)** dan agent AI pendukungnya. Tujuan tugas ini adalah **reverse design**: merekam desain yang **sudah dipakai** aplikasi KYANE POS sekarang ke Figma — bukan merancang ulang, bukan mempercantik, bukan mengubah tampilan.

Aplikasi mobile di [`../../mobile/`](../../mobile/) adalah **sumber kebenaran**. Jangan mengubah kode aplikasi pada tugas ini; hasilnya adalah file Figma yang mencerminkan tampilan yang ada.

## Cakupan layar (minimal)

1. **Login** (email + PIN) dan kondisi restore sesi.
2. **Kasir** — form transaksi: jenis kendaraan, plat (+ toggle "Tanpa plat"), nama kendaraan, pelanggan ROYALTY/OJOL, paket & add-on, total, tombol buat antrean, dan modal struk.
3. **Antrean** — papan antrean, filter status/kendaraan, kartu antrean (menunggu/proses/selesai), modal pembayaran tunai & transfer (pilih bank, bukti foto), struk.
4. **Laporan** — ringkasan omzet, pemilih periode, tombol Export Excel, modal jangka waktu + kalender.
5. **Pengaturan** + 6 sub-halaman: Paket Layanan, ROYALTY, OJOL, Add-on, Rekening Bank, Pengguna.
6. **Navigasi** — header statis, tab bar melayang, serta state kosong / loading / error di tiap layar.

## Aturan

- Ukur dari aplikasi yang berjalan (screenshot) atau dari kode/style di `mobile/src/` — jangan mengarang nilai baru.
- Token dari `mobile/src/theme/` (palette, skala radius, tipografi) dijadikan **Figma variables/styles** dengan nilai yang sama persis.
- Buat komponen reusable (button, input, card, chip, modal, tab, toast) dengan variant mengikuti state nyata: default, pressed, disabled, error, loading.
- Jangan redesign. Kalau menemukan inkonsistensi di aplikasi, **catat sebagai temuan**, jangan diperbaiki diam-diam di Figma.

## Deliverable

- 1 file Figma dengan halaman terpisah: **Screens**, **Components**, **Tokens**.
- Nama frame mengikuti nama layar di kode (mis. `KasirScreen`, `AntreanScreen`, `LaporanScreen`, `PengaturanScreen`, `PaymentModal`, `RangeModal`).
- Daftar temuan inkonsistensi ditulis di file sebagai catatan (bukan diubah).

## Acceptance

- [ ] Semua layar pada cakupan ada di file Figma.
- [ ] Nilai warna/radius/tipografi di Tokens sama dengan `mobile/src/theme/`.
- [ ] Komponen punya variant state yang sesuai tampilan nyata.
- [ ] Tidak ada redesign: layout, label, dan alur sama dengan aplikasi sekarang.
