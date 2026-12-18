# KittsReader (`t3hkitty/kittsreader`)

Personal fork of [`LNReader/lnreader`](https://github.com/LNReader/lnreader) (`upstream`: `https://github.com/LNReader/lnreader.git`) focused on stability and power-user library workflows.

> **Credits:** All of the real, hard base work was done by the **LNReader** team ([`LNReader/lnreader`](https://github.com/LNReader/lnreader) and [`lnreader/lnreader-plugins`](https://github.com/lnreader/lnreader-plugins) contributors) and [`izoreal/OpenlibExtended`](https://github.com/izoreal/OpenlibExtended) (AGPL-3.0). A code-hating kitty bravely donated tokens to the cause (and survived the Great Gradle Battle on minimum RAM before escaping to GitHub Actions) while **Antigravity (AGY)** bolted on a handful of extra features.

## Features Added Over Upstream

- **Batch EPUB Export Queue** (`src/services/batchEpubExport.ts`) — multi-select sequential export to SAF, skip-existing, per-novel progress, and completion summary (`succeeded` / `skipped` / `failed`).
- **Multi-Select Download All & Auto-Download on Heart/Save** (`src/services/batchDownloadQueue.ts`) — sequential download queue, skip already-downloaded chapters, Cloudflare isolation, optional auto-export EPUB chain, and Wi-Fi / All-vs-Unread settings.
- **Unified Multi-Extension Browse & Filter Mode** (`src/services/multiExtensionBrowse.ts`) — concurrent bounded queries across installed plugins with normalized Genre, Tag (include/exclude), Status, and Sort filters + client-side fallback.
- **Cloudflare / Bot-Challenge WebView Alert** (`src/services/cloudflareDetector.ts`) — detects `403`/`503`/`429` & `cf-ray`/challenge markers, surfaces an **"Open WebView to Verify"** banner, and auto-retries after clearance.

## Plugin Repositories

Import these URLs inside **KittsReader** under **Settings → Repositories → Add Repository**:

- **Official LNReader Plugins (v3.0.0):**
  `https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json`
- **Personal Extensions (`t3hkitty/lnr-exts`):**
  `https://raw.githubusercontent.com/t3hkitty/lnr-exts/main/.dist/plugins.min.json`

## OpenlibExtended Bridge

- `openlib-extended` (in `t3hkitty/lnr-exts`) exposes download mirrors as chapter entries with `data-kittsreader-epub-intake="true"`.
- `kittsreader` intercepts `.epub` download links from `openlib-extended` and routes them straight into local library import rather than rendering raw binary data as chapter HTML.

## Upstream Sync

```sh
git fetch upstream && git rebase upstream/master
```

## Attribution

- Upstream: [`LNReader/lnreader`](https://github.com/LNReader/lnreader) & [`lnreader/lnreader-plugins`](https://github.com/lnreader/lnreader-plugins) (MIT).
- `openlib-extended` scraper patterns adapted from [`izoreal/OpenlibExtended`](https://github.com/izoreal/OpenlibExtended) (AGPL-3.0).
