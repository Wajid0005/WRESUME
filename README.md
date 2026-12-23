# WRESUME

A minimalist, single-user personal career vault, AI resume tailor, multi-Gmail job tracker, and one-page A4 resume builder built with Next.js (App Router), TypeScript, Tailwind CSS, Supabase, Gemini, and Groq.

## Architecture Rule

Every screen follows **`screen → API route → database (+ AI agent) → saved result → screen`**.
- The frontend never talks to AI providers or Gmail directly.
- Every database table has `user_id` referencing `auth.users`, `created_at`, `updated_at`, and Row Level Security (`auth.uid() = user_id`).
- AI agents read only verified `facts` and write drafts (`resume_versions`, `emails.status = 'draft'`) for user approval.

## Prerequisites

- **Node.js** `20.9.0` or newer (tested with `v22.17.0`)
- **npm** and **Git**
- Free accounts on **Supabase**, **Google Cloud**, **Google AI Studio** (Gemini), **Groq**, **GitHub**, and **Vercel Hobby**

## Setup from Zero

1. **Clone and install**
   ```bash
   git clone <your-github-repo-url>
   cd wresume
   npm install
   ```

2. **Create `.env.local`** (copy `.env.example`, never commit `.env.local`):
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   GEMINI_API_KEY=your-gemini-api-key
   GROQ_API_KEY=your-groq-api-key
   GOOGLE_CLIENT_ID=your-google-oauth-client-id
   GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
   TOKEN_ENCRYPTION_KEY=random-32-byte-hex-secret
   ```
   > Never place a Supabase `service_role` / secret key in the app, and never prefix AI/OAuth secrets with `NEXT_PUBLIC_`.

3. **Run SQL migrations in Supabase**
   In Supabase Dashboard → **SQL Editor** → **New query**, run each file in order:
   1. [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql)
   2. [`supabase/migrations/0002_multi_gmail_connections.sql`](supabase/migrations/0002_multi_gmail_connections.sql)
   3. [`supabase/migrations/0003_job_suggested_status.sql`](supabase/migrations/0003_job_suggested_status.sql)
   4. [`supabase/migrations/0004_onboarding_avatar.sql`](supabase/migrations/0004_onboarding_avatar.sql)

4. **Configure Google OAuth & Gmail API**
   - In Google Cloud Console, enable **Gmail API**.
   - In **Google Auth Platform → Audience**, add all your Gmail addresses under **Test users**.
   - In **Clients** (Web application), add:
     - **Authorized JavaScript origins:** `http://localhost:3000` (and your Vercel `https://...` URL)
     - **Authorized redirect URIs:**
       - `https://<your-project-ref>.supabase.co/auth/v1/callback`
       - `http://localhost:3000/api/connections/gmail/callback`
       - `https://<your-vercel-domain>/api/connections/gmail/callback`

5. **Configure Supabase Auth (Single User)**
   - **Authentication → Sign In / Providers → Google:** Enable and paste `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
   - **Authentication → URL Configuration:** Set **Site URL** and add `http://localhost:3000/auth/callback` (plus your Vercel `/auth/callback` URL) to **Redirect URLs**.
   - **Authentication → Users:** Create your single user (Auto Confirm ON), then turn **Allow new users to sign up** **OFF** under **Sign In / Providers**.

6. **Run locally**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Verifying Row Level Security (Logged-Out Test)

Confirm logged-out requests return `[]` on every table:

```powershell
(Invoke-WebRequest -Uri "https://<your-project-ref>.supabase.co/rest/v1/facts?select=*" -Headers @{ apikey = "<your-publishable-key>" } -UseBasicParsing).Content
```

Logged-out requests to `/api/facts` and `/api/jobs` also return HTTP `401`.

## Performance Notes (`~4.6s` → `152ms`)

Before optimization, cold route loads on local Windows dev (`4.6s` on `/login`, `3.7s` on `/api/home`) hit redundant server waterfalls. Four fixes brought verified Selenium local route loads down to **`152ms–454ms`**:
1. **Skipped duplicate auth in `src/proxy.ts` for `/api/*`** (all API routes already validate the user via `getApiUser()`).
2. **Cached user bootstrap (`src/lib/supabase/bootstrap.ts`)** per server process instead of running 4 Postgres queries on every `/api/home`, `/api/facts`, and `/api/resumes` call.
3. **Server-hydrated `VaultProvider` (`src/app/(app)/layout.tsx`)** so page switches don't re-fetch `/api/facts` on every client mount.
4. **Served pre-built production bundle (`npm run build && npm run start`)** instead of on-demand Turbopack route compilation, and capped background auto-fit calls on `/jobs`.

## Deploying to Vercel & Live Extension Cutover

1. **Push to GitHub & Import into Vercel**
   - Add all environment variables from [`.env.example`](.env.example) into **Vercel → Project Settings → Environment Variables** (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY`, and `CRON_SECRET`, plus optional GitHub/Notion/Figma OAuth credentials).
   - [`vercel.json`](vercel.json) registers the daily Hobby-safe cron trigger on `/api/cron/sync`.
2. **Update Live OAuth & Auth URLs**
   - **Supabase → Authentication → URL Configuration:** Set **Site URL** to `https://<your-vercel-domain>` and add `https://<your-vercel-domain>/auth/callback` to **Redirect URLs**.
   - **Google Cloud Console → Clients:** Add `https://<your-vercel-domain>` to **Authorized JavaScript origins** and `https://<your-vercel-domain>/api/connections/gmail/callback` to **Authorized redirect URIs**.
3. **Switch Chrome Extension (`v1.2.9`) to Live**
   - Load [`extension/`](extension/manifest.json) as an unpacked extension in `chrome://extensions` (or click Reload).
   - Open `https://<your-vercel-domain>` and sign in once — [`extension/bridge.js`](extension/bridge.js) automatically syncs your session token and live base URL to the extension worker (`https://*.vercel.app/*`).
