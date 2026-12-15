# KaryaFlow

**Your own free, self-hosted AI workflow automation app.** An original, open
re-imagining of the kind of experience apps like *Impresiv* offer — a clean,
mobile-first interface for building and running automations — but **free, with
no subscription and no feature gating**, because it runs entirely on tooling
*you* own.

> _KaryaFlow_ (karya = "work / creation") is a placeholder name — rename it
> freely. This project is **not affiliated with, and contains no code or assets
> from, Impresiv or PT Wadah Inovasi Teknologi.** It is an independent
> implementation built for personal, non-commercial use.

---

## How it works

KaryaFlow is two parts:

1. **Engine — [n8n](https://n8n.io) (self-hosted, open source).**
   This is where workflows actually run: 400+ integrations, AI-agent nodes,
   webhook / schedule / polling triggers, the lot. Self-hosting it is what makes
   "all features, no subscription" true — there is no paid tier to unlock.

2. **App — a mobile-first PWA (this repo's `frontend/`).**
   An installable web app (add-to-home-screen) that talks to n8n's REST API to
   list, start/stop and monitor your automations, and to build new ones from
   plain-language prompts or ready-made recipes.

```
            ┌──────────── your phone / browser ────────────┐
            │   KaryaFlow PWA  (frontend/, installable)     │
            └───────────────┬───────────────────────────────┘
                            │  same-origin /api/v1, /webhook
            ┌───────────────▼───────────────┐
            │   Caddy  (serves PWA + proxy)  │
            └───────────────┬───────────────┘
                            │
            ┌───────────────▼───────────────┐
            │   n8n  (the automation engine) │
            └────────────────────────────────┘
```

Caddy serves the PWA **and** reverse-proxies `/api/*` and `/webhook/*` to n8n,
so everything is one origin — no CORS headaches, one URL to open.

---

## Why an always-on backend?

Unlike a single offline HTML tool, an automation app has to *wait* for things —
a schedule to tick, a webhook to fire, an inbox to poll. That needs a small
server that's always running. Cheapest options:

- A **home mini-server / old laptop / Raspberry Pi** on your LAN.
- A **small VPS** (~₹300–500/month) — e.g. any provider's smallest instance.
- A **free cloud tier** that supports Docker.

You only need Docker + Docker Compose on it.

---

## Install — one command

On any machine with Docker:

```bash
curl -fsSL https://raw.githubusercontent.com/CasimirXaxa/MyApp/main/install.sh | bash
```

Or, if you've already cloned the repo:

```bash
./install.sh
```

The installer checks Docker, fetches the project if needed, generates a strong
encryption key and n8n password into `.env`, starts the stack, waits for n8n,
and prints your URLs and login. It's safe to re-run (it won't overwrite an
existing `.env`). Flags: `--no-start` (set up only), `--dir DIR` (clone target).

### Manual run (if you prefer)

```bash
cp .env.example .env          # then set N8N_ENCRYPTION_KEY and a password
docker compose up -d
```

Then, however you started it:

1. Open **n8n** at `http://<host>:5678`, finish owner setup, and create an API
   key in **Settings → n8n API**.
2. Open the **KaryaFlow app** at `http://<host>:8080`.
3. In the app's **Settings**, paste the n8n API key (leave base URL blank), save.
4. **Flows** lists workflows; **Build** creates them; **Runs** shows executions.

> First run: n8n needs a minute to initialise its database.

---

## The "AI Magic Builder"

The **Build** tab has two engines:

- **Recipes** (always on, no key needed) — pick a ready-made template (see
  `recipes/`), fill the blanks, and it's created in n8n.
- **AI** (optional) — point it at any OpenAI-compatible chat endpoint in
  Settings (your own API key, or a *local* model via Ollama / LM Studio for
  truly $0). KaryaFlow asks it to turn your sentence into an n8n workflow, shows
  you the JSON to review, and creates it on confirm.

Using a local model keeps the whole thing free and private.

---

## Repo layout

```
karyaflow/
├─ README.md
├─ LICENSE
├─ docker-compose.yml      # n8n + caddy
├─ Caddyfile               # serves PWA, proxies /api + /webhook to n8n
├─ .env.example
├─ frontend/               # the installable PWA
│  ├─ index.html
│  ├─ app.js
│  ├─ styles.css
│  ├─ manifest.webmanifest
│  ├─ sw.js
│  ├─ icon.svg / icons
│  └─ recipes/             # importable n8n workflow templates (served with the PWA)
└─ android/                # offline-bundled APK (web UI packed inside; Gradle + no-Gradle build)
```

---

## What's new in v0.7–v0.10

- **Run-failure alerts** — a "Failure alerts → Telegram" recipe (n8n Error Trigger,
  fires even when the app is closed) **plus** an in-app toggle that notifies you on
  new failed runs while the app is open; "⚠ Errors only" filter on Runs.
- **Dashboard stats** — Flows / Active / Recent runs / Failed tiles on the Flows tab.
- **Duplicate, Export & Import** — ⧉ Copy a flow, ↓ Export its JSON, or ⬆ Import a
  workflow JSON from the Build tab.
- **Backup / restore settings** — export your connection, credentials list and
  preferences as JSON and restore them on another device (Settings → Backup).
- **Multi-server profiles** — save several n8n servers (home / work) and switch
  between them in one tap (Settings → Connection).
- **18 recipes** — added **Webhook → Discord/Slack** and **API poll → Telegram**.
- **Hindi UI** — a language switch (English / हिंदी) in Settings → Appearance
  translates the navigation and section headings (detailed labels English for now).

## What's new in v0.6

- **In-app Guide** — a `?` button in the header opens a quick how-to for every screen.
- **User manual** — full [`MANUAL.md`](MANUAL.md) (benefits, setup, recipes, tips).
- **Play Store-ready release build** — Gradle release signing from an untracked
  `keystore.properties` (you keep your own key), versioned AAB, and a step-by-step
  [`android/PLAYSTORE.md`](android/PLAYSTORE.md).

## What's new in v0.5

- **In-app node editing** — tap any flow (or its ✎ Edit) to open a bottom-sheet
  editor: rename it and change each node's simple text/number fields (URL, cron,
  message, chatId, …), then **Save to n8n** (PUT). Nested objects, credentials and
  wiring still open in n8n's editor — the sheet says so per node.

## What's new in v0.4

- **15 recipes** — added scrape→notify and multi-step AI flows:
  **Scrape page → Telegram** (CSS selector), **Keyword watch → Telegram**
  (alert when a page contains a word), **AI summary → Telegram** (fetch →
  summarize → send), and **AI Telegram assistant** (a chatbot: every message
  answered by your AI model).
- The AI recipes call any **OpenAI-compatible endpoint** over HTTP — your own key
  (via an in-app HTTP Header Auth credential) or a **local Ollama/LM Studio** for
  free. Recipes now support explicit per-node credential links.

## What's new in v0.3

- **11 recipes** — added **Scheduled WhatsApp message**, **Webhook → WhatsApp alert**,
  **Webhook → Google Sheets** (append row), and **New Sheet row → Telegram**.
- **In-app WhatsApp credential** — create a WhatsApp Business Cloud credential
  (access token + business account ID) from Settings; recipes auto-link it.
  Google Sheets uses OAuth, so link that one in n8n's editor.
- **Offline-bundled Android APK** — the whole web UI now ships inside the APK and
  loads from `file://`, so the app shell works with no server. You set your n8n
  URL in the app's own Settings; Caddy now sends CORS headers on `/api` and
  `/webhook` so those cross-origin calls work. See `android/`.
- **Fix:** `recipes/` moved under `frontend/` so templates are served by Caddy and
  bundled in the APK (previously they resolved only in the dev server).

## What's new in v0.2

- **7 recipes** — scheduled web check, webhook endpoint, scheduled chat notify
  (Discord/Slack), Gmail digest, webhook→email (SMTP), RSS→Telegram, Telegram echo bot.
- **In-app credentials** — create token/API-key credentials (Telegram, OpenAI, SMTP,
  HTTP header/basic, or any type by schema) straight from Settings; recipes auto-link
  a matching credential. (OAuth logins like Gmail stay in n8n's editor.)
- **Hardened AI builder** — generated workflows are structurally validated and
  auto-repaired (ids, positions, versions, dead-link pruning, de-duped names), with
  one model repair pass on invalid output.
- **Android wrapper** — a WebView shell + a no-Gradle `build-apk.sh` that produces a
  signed installable APK. See `android/`.

## Roadmap (next)

- [x] Play Store release build config + publishing guide.
- [ ] Optional: TWA/HTTPS listing; push notifications on run failures.
- [x] One-command installer script (`install.sh`).
- [x] WhatsApp & Google Sheets recipes.
- [x] Offline-bundled Android APK.
- [x] scrape→notify & multi-step AI recipes.
- [x] In-app node parameter editing.

---

## Legal & scope

Built for **personal, non-commercial** use. n8n is governed by its own
[Sustainable Use License](https://docs.n8n.io/sustainable-use-license/) — review
it before any non-personal use. KaryaFlow's own code is under the LICENSE in
this folder. No part of any third-party commercial app has been copied.
