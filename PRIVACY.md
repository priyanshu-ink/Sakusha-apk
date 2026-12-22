# Privacy Policy — SAKUSHA (作者)
Last updated: December 22, 2026
App: SAKUSHA (作者) — Web (https://sakusha.vercel.app) & Android APK
Developer: Priyanshu Raj (https://github.com/priyanshu-ink)

SAKUSHA (作者) is a free, open-source, local-first writing studio.
SAKUSHA does not operate a backend server, database, advertising network, or analytics service.

## 1. Data Stored Locally on Your Device
All of your writing data is stored directly on your device using browser/WebView storage (`localStorage` and `IndexedDB`):
- Books, chapters, parts, notes, and wikilinks
- Embedded images and media (`IndexedDB` — `SakushaMediaDB`)
- Revision history snapshots and local safety backups
- Tasks, writing goals, daily word counts, and app preferences
- Optional BYOK (Bring Your Own Key) AI API keys and Web OAuth Client ID

This data never leaves your device unless you explicitly export a file, enable Google Drive backup, or send a prompt to an AI provider.

## 2. Google Sign-In & Google Drive Backup (Optional)
If you choose to sign in with Google to back up and restore your projects, SAKUSHA requests only these OAuth 2.0 scopes:
- `openid`, `email`, and `profile` — to authenticate you and display your name, email address, and profile photo inside the Google Account & Drive modal.
- `https://www.googleapis.com/auth/drive.file` — to create, list, read, and restore only the backup files created or opened by SAKUSHA in your own Google Drive. SAKUSHA cannot see, read, modify, or delete any other files in your Drive.

How Google user data is used:
- Google access tokens are handled directly on your device between the app and Google's APIs (no intermediary server).
- SAKUSHA does not sell, rent, share, or transfer Google user data to third parties or advertisers.
- SAKUSHA does not use Google user data to serve ads, build user profiles, or train AI/ML models.
- SAKUSHA's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.

## 3. BYOK AI Assistant (Optional)
If you configure an optional Bring Your Own Key (BYOK) AI provider (such as Gemini, Groq, OpenAI, OpenRouter, or a custom OpenAI-compatible endpoint):
- Your API key is stored locally on your device only.
- Prompts and any project context you choose to include are sent directly from your device to the provider you select.
- That provider's own privacy policy and terms apply.

## 4. Tracking, Cookies, and Third Parties
- SAKUSHA has no ads, no trackers, no telemetry, and no backend servers.
- The web version loads Google Identity Services (`accounts.google.com/gsi/client`) solely to support optional Google Sign-In.
- The Android APK bundles its core libraries locally so writing and export features work offline.

## 5. Data Retention & Deletion
You remain in full control of your data at all times:
- **Clear local data**: Use **Settings → Reset** inside SAKUSHA (or clear app/browser storage on your device).
- **Disconnect Google**: Tap **Sign Out** in the Google Account & Drive modal, or revoke access anytime in your Google Account Permissions.
- **Delete Drive backups**: Delete SAKUSHA's backup files directly from the `SAKUSHA Backups` folder in your Google Drive.

## 6. Children's Privacy
SAKUSHA does not knowingly collect any personal information from anyone, including children under 13, because the developer operates no servers and collects no user data.

## 7. Changes to This Policy
Any updates to this Privacy Policy will be published in this file in the `Sakusha-apk` repository.

## 8. Contact
- Email: pr6045953@gmail.com
- Issues: https://github.com/priyanshu-ink/Sakusha-apk/issues
