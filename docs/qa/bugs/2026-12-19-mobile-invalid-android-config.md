# BUG — Expo Android config berisi properti yang tidak didukung

| Field | Detail |
|---|---|
| Status | Open — dikonfirmasi secara statis dan oleh Expo Doctor |
| Severity | S3 — Minor |
| Prioritas | P2 — Medium |
| Area | Konfigurasi mobile / build |
| Commit diuji | `9bc4268` (`main`) |
| Environment | Windows, project `mobile/`, Expo SDK 58 (`expo` `58.1.2`) |
| Reproduksi | Selalu pada konfigurasi saat ini |

## Ringkasan

`mobile/app.json` mengatur `android.usesCleartextTraffic`, tetapi properti itu tidak diterima oleh schema konfigurasi Expo SDK 58. Akibatnya, `npx expo-doctor` gagal pada pemeriksaan schema konfigurasi.

## Prasyarat

- Dependencies mobile terpasang.
- Jalankan perintah dari folder `mobile/`.

## Langkah reproduksi

1. Periksa `mobile/app.json`; di bawah `expo.android` terdapat `"usesCleartextTraffic": true`.
2. Jalankan `npx expo-doctor`.

## Hasil yang diharapkan

Konfigurasi Android hanya menggunakan properti yang didukung oleh schema Expo SDK yang dipakai, dan pemeriksaan schema lulus.

## Hasil aktual

Expo Doctor melaporkan:

```text
Check Expo config (app.json/ app.config.js) schema — FAIL
Field: android.usesCleartextTraffic - Additional property "usesCleartextTraffic" is not allowed.
```

Konfigurasi publik dari `npx expo config --type public` juga mempertahankan properti tersebut sebagai `android.usesCleartextTraffic: true`; jadi nilai itu memang ada dalam konfigurasi efektif, bukan hanya teks komentar atau fixture.

## Dampak dan batasan

- Pemeriksaan konfigurasi Expo tidak bersih dan konfigurasi membawa properti yang tidak didukung.
- Belum dibuktikan bahwa properti ini sendiri menggagalkan build atau aplikasi saat runtime; jangan menyimpulkan itu dari hasil Doctor saja.
- `usesCleartextTraffic` tampaknya dimaksudkan agar koneksi HTTP ke backend lokal/LAN bisa digunakan. Sebelum menghapus atau menggantinya, verifikasi kebutuhan HTTP pada alur development Android dan gunakan pendekatan konfigurasi/plugin yang didukung SDK. Jangan membuka cleartext traffic lebih luas dari kebutuhan.
- `npx expo-doctor` juga melaporkan lima dependency patch-version mismatch secara terpisah; itu dicatat sebagai warning kompatibilitas, bukan bagian dari bug config ini.

## Bukti

- `mobile/app.json:13-16`: deklarasi `android.usesCleartextTraffic`.
- `npx expo-doctor` pada `mobile/`: gagal pada schema dengan pesan di atas.
- `npx expo config --type public` pada `mobile/`: output config efektif berisi properti tersebut.

## Catatan diagnosis

Kegagalan schema direproduksi pada pemeriksaan tunggal. Pemeriksaan Expo SDK 58 mendokumentasikan properti Android lain seperti `package`, `permissions`, dan `predictiveBackGestureEnabled`, tetapi tidak mencantumkan `usesCleartextTraffic` sebagai properti konfigurasi yang didukung. Belum ada perubahan kode/config maupun retest perbaikan.
