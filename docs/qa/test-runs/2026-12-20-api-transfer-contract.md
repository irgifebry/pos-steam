# Test Run Report — Kontrak Pembayaran Transfer

| Field | Detail |
|---|---|
| Tanggal | 20/12/2026 |
| Commit kerja saat diuji | `1e2ac8d` + perubahan lokal test/dokumentasi; belum di-commit |
| Environment | Windows; Vitest + PGlite terisolasi |
| Test yang dijalankan | `npm test -- "src/app/api/orders/[id]/route.test.ts"`; `npm test -- src/app/api`; `npm run typecheck` |
| Hasil | **PASS** untuk test route terkait; bukan verifikasi deployment production saat ini |

## Keputusan kontrak

Sumber terbaru proyek adalah keputusan backend B9 di [`docs/backend/tugas-desember-2026.md`](../../backend/tugas-desember-2026.md): `referenceNo` opsional. Pembayaran transfer memerlukan `bankId` dan `proofUrl`; keberhasilan tanpa nomor referensi di production pernah dicatat pada 13/12/2026. PRD lama masih menyebut nomor referensi wajib, sehingga ekspektasi tersebut tidak lagi dipakai untuk implementasi terbaru. Baris F2-043 diperbarui agar selaras dengan B9.

## Hasil test

Ditambahkan test route-level yang mengirim pembayaran transfer tanpa `referenceNo`, menggunakan bank aktif dan bukti PNG data URL pada database PGlite. Assertion memastikan:

- respons `201`;
- payment berjenis transfer dan bank tujuan benar;
- `referenceNo` disimpan sebagai `null`;
- `proofUrl` tersimpan dan dikembalikan;
- status order tetap `menunggu`.

Test route khusus lulus **4/4**. Seluruh suite API setelah perubahan lulus **11 file / 33 test**. Typecheck root (`npm run typecheck`) juga lulus. Vitest mengeluarkan peringatan informasional bahwa plugin `vite-tsconfig-paths` dapat diganti dengan dukungan bawaan Vite; peringatan tidak menggagalkan test.

## Batasan

- Ini pengujian kode lokal dengan PGlite; bukan request ke Vercel/production. Keberhasilan production yang dirujuk B9 adalah catatan historis 13/12/2026, bukan pengujian ulang pada run ini.
- Test memastikan route dan service menerima transfer tanpa referensi jika bank dan bukti ada. Validasi transfer tanpa bank atau tanpa bukti tidak ditambahkan/di-run dalam cakupan ini.
- Status F2-043 pada test case diperbarui menjadi `Lulus (API lokal, PGlite; 20/12/2026)` setelah hasil run ini direview. Status tersebut terbatas pada test lokal; tidak menyatakan production diuji ulang.
