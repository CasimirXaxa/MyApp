# KaryaFlow — User Manual

KaryaFlow is your own free **AI automation app**. You self-host the open-source
**n8n** engine; KaryaFlow is the clean, mobile-first front end for it. No
subscription, no feature locks, your data stays yours.

---

## Why use it (benefits)

- **Free & unlimited** — no monthly fee, no per-task limits, no paywalled
  features. You run the engine, so there's nothing to unlock.
- **Private** — credentials and settings live on your device / your own server;
  nothing is sent to us or any cloud SaaS.
- **Mobile-first** — build, run and edit automations from your phone; installs
  as an app (PWA or the offline APK).
- **Powerful** — n8n brings 400+ integrations, schedules, webhooks and AI nodes.
- **Ready-made recipes** — one-tap starting points for common tasks.
- **AI builder** — describe an automation in plain words; it drafts the workflow.
- **Own it** — it's an independent app you control; rename it, change it, ship it.

Typical uses: daily reminders, "notify me when a page changes", scrape a price and
WhatsApp/Telegram it, log webhook events to Google Sheets, email digests, a
Telegram bot, AI summaries of a feed — anything n8n can do.

---

## Setup

1. **Run the server** (a small always-on machine — a mini-PC, old laptop, Pi or a
   cheap VPS with Docker):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/CasimirXaxa/MyApp/main/install.sh | bash
   ```
   It generates secrets, starts n8n + the app, and prints your URLs.
2. **Create an n8n API key**: open n8n (`http://<host>:5678`), finish owner setup,
   then **Settings → n8n API → Create API key**.
3. **Connect the app**: open KaryaFlow (`http://<host>:8080`, or the installed
   app) → **Settings** → paste the API key → **Save & test**.
   - On the server's own page, leave **base URL** blank (same origin).
   - In the phone app, set base URL to your server, e.g. `http://192.168.1.50:8080`.

---

## The screens

| Tab | What it does |
|-----|--------------|
| **Flows** | All your automations. Toggle on/off, ▶ Run (webhooks), ✎ Edit, Delete. |
| **Runs** | Recent executions with a status dot (green ok, red error, amber running). |
| **Build** | Create automations from **Recipes** or the **AI builder**. |
| **Settings** | n8n connection, Credentials, AI endpoint, theme. |
| **? (Guide)** | The quick in-app guide. |

### Editing a flow
Tap a flow (or ✎ Edit) → change simple fields (URL, schedule/cron, message,
chat id) → **Save to n8n**. Credentials, node wiring and complex/nested settings
are edited in n8n's own editor.

---

## Recipes (15)

**No credential needed:** Scheduled web check · Webhook endpoint · Scheduled chat
notify (Discord/Slack).
**Create the credential in Settings:** Webhook → email (SMTP) · RSS → Telegram ·
Telegram echo bot · Scheduled WhatsApp · Webhook → WhatsApp alert · Scrape page →
Telegram · Keyword watch → Telegram · AI summary → Telegram · AI Telegram assistant.
**Credential set up in n8n (OAuth):** Daily digest (Gmail) · Webhook → Google
Sheets · New Sheet row → Telegram.

Pick one, fill the blanks, review the JSON, **Create**.

## Credentials (Settings)

Create token/API-key credentials right in the app — **Telegram, OpenAI, SMTP,
WhatsApp, HTTP Header/Basic**, or any type by schema. Recipes auto-link a matching
one. OAuth logins (Gmail, Google Sheets) are created inside n8n's editor.

## AI builder

Point it at any **OpenAI-compatible** endpoint in Settings — your own API key, or
a **local** model (Ollama / LM Studio) for free and private. Type what you want;
it drafts a workflow, validates and repairs it, and shows the JSON before creating.

---

## The Android app

An offline-bundled APK (the whole UI is inside the app; it opens with no server).
Set your n8n URL in Settings. Build it yourself with `android/build-apk.sh` (no
Gradle) or Android Studio. To publish, see `android/PLAYSTORE.md`.

## Tips & troubleshooting

- **Cron**: `minute hour day month weekday` — `0 8 * * *` = 8am daily.
- Schedules/webhooks only fire while the **server is running**.
- **"n8n 401"** → wrong/absent API key (Settings).
- **Nothing loads in the phone app** → base URL wrong, or server unreachable on
  the network; CORS is already handled by the bundled Caddy config.
- Settings are per-device; moving phones means re-entering the API key.

---

*KaryaFlow is for personal, non-commercial use. It bundles no third-party app
code; the automation engine is n8n under its own Sustainable Use License.*
