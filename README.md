# Pulse · real-time messaging with AI

A mobile-friendly messaging app built with React, Supabase, and Cloudflare.

- **Live app:** https://pulse-chat-bo5.pages.dev
- **AI endpoint:** https://pulse-chat-ai.iniakinpelu2020.workers.dev
- **Frontend:** React 19 + Vite + Motion, hosted on **Cloudflare Pages**
- **Sign in, database, files, and realtime:** **Supabase** (Auth, Postgres with row-level security, Storage, Realtime)
- **AI assistant:** **Cloudflare Workers AI** (`env.AI`, model `@cf/meta/llama-3.1-8b-instruct`), no external API key

## Features

- Email + password sign in through Supabase Auth
- Username onboarding with a profile photo
- Instant username search that opens a 1-on-1 chat
- Real-time text messages, timestamps, typing indicators, and read receipts
- Photo and video sharing with type and size checks, inline playback, and a lightbox
- Inbox sorted by latest message, with previews and unread badges
- Smart Reply chips based on the last message
- `@ai` command inside any chat
- Pinned AI Assistant chat, plus a slide-over AI panel with quick answers, reply writing, summaries, translation, and "Send to chat"

## Project layout

```
supabase/schema.sql        Database tables, access rules, storage buckets, realtime setup
src/client/                React app (Cloudflare Pages static site)
src/worker/index.ts        Cloudflare Workers AI endpoint
wrangler.toml              Worker config with [ai] binding = "AI"
src/client/public/_headers Security headers (CSP, X-Frame-Options, and more)
scripts/build.mjs          Builds the site to dist/client and the Worker to dist/worker.js
```

## One-time setup

1. **Supabase:** open your project, then **SQL Editor → New query**. Paste the whole of `supabase/schema.sql` and click **Run**. This creates the tables, access rules, the `avatars` and `chat-media` buckets, and turns on realtime.
2. **Supabase Auth:** open **Authentication → Sign In / Providers → Email** and turn off **Confirm email** so new users can sign in at once. Save. Then add `https://pulse-chat-bo5.pages.dev` under **Authentication → URL Configuration → Redirect URLs**.
3. **Environment values:** the browser needs `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_AI_URL`. Only use the public anon or publishable key. Never put the `service_role` key in this repo or in the browser. The production values are set in `.env.production` and in the Pages project settings.

## Local development

```bash
npm install
npm run dev            # Vite dev server at http://localhost:5173
npm run dev:worker     # AI Worker at http://localhost:8787
npm run check          # typecheck + build
```

## Deploy

Every push to `main` rebuilds the site on Cloudflare Pages (build command `npm run build:client`, output `dist/client`).

```bash
npx wrangler deploy                 # AI Worker (uses wrangler.toml)
npm run build:client                # site files in dist/client
npx wrangler pages deploy dist/client --project-name pulse-chat
```

## AI Worker API

`POST https://pulse-chat-ai.iniakinpelu2020.workers.dev/`

Headers: `Authorization: Bearer <Supabase access token>`, `Content-Type: application/json`

```json
{ "mode": "chat", "messages": [{ "role": "user", "content": "Summarize this chat…" }] }
```

- `mode: "chat"` returns `{ "text": "…" }`
- `mode: "smart_replies"` returns `{ "replies": ["…", "…", "…"] }`

The Worker checks the Supabase token before it calls Workers AI. Set `ALLOWED_ORIGINS` in `wrangler.toml` to add more allowed browser origins (`*.pages.dev` origins are allowed by default).
