# Privacy Policy — SAKUSHA (作者)

**Last updated:** 2026  
**App:** SAKUSHA (作者) — Web (`https://sakusha.vercel.app`) & Android APK  
**Developer:** Priyanshu Raj ([github.com/priyanshu-ink](https://github.com/priyanshu-ink) · [priyanshuwebcraft.vercel.app](https://priyanshuwebcraft.vercel.app))

SAKUSHA (作者) is a free, open-source, **local-first** writing studio. Your privacy is built into its architecture: SAKUSHA does not operate a backend server, database, advertising network, or analytics service.

---

## 1. Data Stored Locally on Your Device

All of your core writing data is stored directly on your device using browser/WebView storage (`localStorage` and `IndexedDB`):

- Books, chapters, parts, front/back matter, notes, and wikilinks
- Embedded images and media (`IndexedDB` — `SakushaMediaDB`)
- Revision history snapshots and safety backups
- Tasks, writing goals, daily word counts, and app preferences (theme, font, layout)
- Optional BYOK (Bring Your Own Key) AI API keys and Web OAuth Client ID (if you enter them)

This data never leaves your device unless you explicitly choose to export a file, enable Google Drive backup, or send a prompt to an AI provider.

---

## 2. Google Sign-In & Google Drive Backup (Optional)

If you choose to sign in with Google to back up and restore your projects, SAKUSHA requests only the following OAuth 2.0 scopes:

- `openid`, `email`, and `profile` — to authenticate you and display your name, email address, and profile photo inside the Google Account & Drive modal.
- `https://www.googleapis.com/auth/drive.file` — to create, list, read, and restore **only** the backup files created or opened by SAKUSHA in your own Google Drive. SAKUSHA cannot see, read, modify, or delete any other files in your Google Drive.

**How Google user data is used:**
- Google access tokens are handled directly on your device between the app and Google's APIs (no intermediary server).
- SAKUSHA does **not** sell, rent, share, or transfer Google user data to third parties or advertisers.
- SAKUSHA does **not** use Google user data to serve ads, build user profiles, or train machine-learning/AI models.
- SAKUSHA's use and transfer to any other app of information received from Google APIs will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

---

## 3. BYOK AI Assistant (Optional)

If you configure an optional Bring Your Own Key (BYOK) AI provider (such as Google Gemini, Groq, OpenAI, OpenRouter, or a custom OpenAI-compatible endpoint):

- Your API key is stored locally on your device only.
- Prompts and any project context you choose to include are sent **directly** from your device to the provider endpoint you selected.
- Data sent to an external AI provider is governed by that provider's own privacy policy and terms.

---

## 4. Tracking, Cookies, and Third Parties

- SAKUSHA has **no ads**, **no trackers**, **no telemetry**, and **no private backend servers**.
- In the web version, Google Identity Services (`accounts.google.com/gsi/client`) is loaded to support optional Google Sign-In.
- The offline Android APK bundles its UI libraries locally so core writing and export features work 100% offline.

---

## 5. Data Retention & Deletion

Because your data lives on your device and (optionally) your own Google Drive, you are always in full control:

- **Clear local data:** Use the reset option inside SAKUSHA settings (or clear browser/app storage on your device) to permanently remove all local books, settings, backups, API keys, and IndexedDB media.
- **Disconnect Google:** Use **Sign Out** in the Google Account & Drive modal, or revoke SAKUSHA's access anytime from your [Google Account Permissions](https://myaccount.google.com/permissions).
- **Delete Drive backups:** Delete SAKUSHA's backup files directly from your Google Drive at any time.

---

## 6. Children's Privacy

SAKUSHA does not knowingly collect any personal information from anyone, including children under 13, because the developer operates no servers and collects no user data.

---

## 7. Changes to This Policy

Any updates to this Privacy Policy will be published in this file in the [Sakusha-apk repository](https://github.com/priyanshu-ink/Sakusha-apk).

---

## 8. Contact

For questions or privacy concerns regarding SAKUSHA, please open an issue at:  
[https://github.com/priyanshu-ink/Sakusha-apk/issues](https://github.com/priyanshu-ink/Sakusha-apk/issues)
