# E2E Mobile (Maestro)

Flow Maestro untuk aplikasi Expo di `mobile/`. Maestro bukan dependency npm; install CLI-nya terpisah (lihat https://maestro.mobile.dev).

```bash
# butuh emulator/device dengan build app terpasang
maestro test .maestro/smoke.yaml

# login butuh kredensial lewat env
maestro test --env EMAIL=admin@pos.test --env PIN=123456 .maestro/login.yaml
```

Catatan:

- `appId` mengikuti `android.package` / `ios.bundleIdentifier` di `app.json` (`com.kyane.pos`).
- Flow dijalankan terhadap build native (development build atau rilis), bukan Expo Go.
- Kredensial jangan ditulis di file flow; pakai `--env`.
- Flow ini belum dijalankan di CI karena butuh emulator dan build native.
