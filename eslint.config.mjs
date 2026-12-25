import { defineConfig } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Config plugin Expo (CommonJS) membutuhkan require(), bukan modul ESM.
  {
    ignores: ["mobile/plugins/**/*.js"],
  },
]);
