# KittsReader Plan Scratchpad

## `20261216-1750` (Pacific Time) — KittsReader Services & `lnr-exts` Scaffold

- **Repos:**
  - `C:\Scripts\kittsreader`: `origin` = `https://github.com/t3hkitty/kittsreader.git`, `upstream` = `https://github.com/LNReader/lnreader.git`.
  - `C:\Scripts\lnr-exts`: `plugins.min.json` + `README.md` (import `https://raw.githubusercontent.com/t3hkitty/lnr-exts/main/plugins.min.json` in KittsReader Settings → Repositories).
- **Added Services (`C:\Scripts\kittsreader\src\services\`):**
  - `cloudflareDetector.ts`, `batchEpubExport.ts`, `batchDownloadQueue.ts`, `multiExtensionBrowse.ts`.
- **Verification:** `tsc --strict` + `node --test tests/kittsreader_services.test.mjs` passed **4/4** tests.

- **Official & Personal Repo URLs:**
  - `https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json`
  - `https://raw.githubusercontent.com/t3hkitty/lnr-exts/main/.dist/plugins.min.json`

---

## `20261216-1800` (Pacific Time) — `kittsreader` Icon & README Updates

- **App Icon (`C:\Scripts\kittsreader\`):**
  - Created `assets/kittsreader-icon.svg` (purple `#A855F7` cat-head outline on `#1E1B4B` circle with `小猫` in `#E9D5FF`).
  - Created Android adaptive icon XMLs (`drawable/ic_launcher_background.xml`, `drawable/ic_launcher_foreground.xml`, `mipmap-anydpi-v26/ic_launcher.xml`, `ic_launcher_round.xml`) and 10 rasterized mipmap PNGs (`mdpi`–`xxxhdpi`).
- **Docs:** Updated `C:\Scripts\kittsreader\README.md` and `C:\Scripts\lnr-exts\README.md` with upstream/personal repo URLs, feature summaries, and `openlib-extended` EPUB-intake bridge.

---

## `20261216-1805` (Pacific Time) — Core Services & Test Suite (`kittsreader`)

- **Services (`C:\Scripts\kittsreader\src\services\`):**
  - `cloudflareDetector.ts`, `batchEpubExport.ts`, `batchDownloadQueue.ts`, `browseFilters.ts`.
- **Verification:** `tsc --strict` + `node --test tests/cloudflareDetector.test.mjs tests/batchEpubExport.test.mjs tests/batchDownloadQueue.test.mjs tests/browseFilters.test.mjs` passed **4/4** tests (exit code `0`). Ready for ADB/debug build on `a6768371`.

---

## `20261216-1811` (Pacific Time) — Git Push & APK Build Status

- **Commits Pushed:**
  - `t3hkitty/kittsreader` (`master`): `4734c32`
  - `t3hkitty/lnr-exts` (`main`): `4c25e6c`
- **APK Build:** Skipped because `C:\Scripts\kittsreader\android\gradlew.bat` is not present (React Native `android/` Gradle wrapper not yet initialized); once initialized, run `.\gradlew.bat assembleDebug` and upload `android\app\build\outputs\apk\debug\app-debug.apk` to `v0.1.0-kitt`.
