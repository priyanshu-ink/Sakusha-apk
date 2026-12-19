# SAKUSHA (作者) — Offline Android APK Build (GitHub Actions + Capacitor)

Free & Open Source writing app created by **Priyanshu Raj**.

## What Happens Automatically in GitHub Actions
The workflow (`.github/workflows/build-apk.yml`) builds a **100% offline APK**:
1. Downloads `lucide.min.js`, `jspdf.umd.min.js`, and `jszip.min.js` into `www/vendor/`.
2. Compiles **Tailwind CSS** statically into `www/vendor/tailwind.css` using `tailwind.config.js` and `tailwind-input.css`.
3. Replaces all 4 CDN tags inside `www/index.html` with local `vendor/` paths before syncing into Capacitor Android.
4. Builds `app-debug.apk` and uploads it as the **SAKUSHA-APK** artifact.

## Build APK from Phone
1. Unzip this archive and upload all files & folders **preserving the folder structure** (including `.github/workflows/build-apk.yml`, `tailwind.config.js`, `tailwind-input.css`, and `www/index.html`) to a GitHub repo (`main` branch).
2. Open your repo → **Actions** tab → **Build SAKUSHA Android APK (Offline)**.
3. After it finishes (~2–3 minutes), open the run → **Artifacts** → download **SAKUSHA-APK**.
4. Unzip and install `app-debug.apk`.

## Offline vs Online Features
- **100% Offline:** Writing, chapters, Parts/Front/Back Matter, wikilinks, graph, IndexedDB images, revision history, daily word tracker, dark/light theme, and all exports (`.doc`, `.epub`, `.pdf`/Print PDF, `.html`, `.md`, local JSON backup/restore).
- **Online Only:** Google Sign-In / Google Drive Backup (also requires an authorized `https://` origin in Google Cloud Console) and BYOK AI API calls.
