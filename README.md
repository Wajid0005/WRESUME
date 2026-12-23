# WRESUME

**One universal, self-updating career vault, multi-Gmail application tracker, 50-style A4 resume builder, and Chrome application copilot — built on a \$0 cloud stack.**

- **Live App:** https://wresume-tau.vercel.app
- **Repository:** https://github.com/Wajid0005/WRESUME
- **Chrome Extension:** Manifest V3 (`v1.2.9` in [`extension/`](extension/manifest.json))

---

## Why WRESUME Exists (The 2 Core Problems)

1. **Your latest, best resume is always on the wrong device.**
   Candidates keep five half-edited PDFs scattered across laptops, phones, and drives — and get stuck mid-application when asked for an updated resume on another device. WRESUME stores one verified Supabase career vault (`vault` + `resume_versions`), updates your **Best Resume** continuously via hourly **JEV Unified Sync** (`GitHub`, `LeetCode`, `Kaggle`, `Hugging Face`, `Gmail`, `Google Drive`, `Google Calendar`, `Notion`, `Figma`), and lets the Chrome extension inject selectable-text PDF bytes directly from memory (`pdf-lib` + `DataTransfer`) into job-portal `<input type="file">` fields without saving files locally.

2. **Tailoring resumes and cover letters across AI tabs takes too long and produces obvious AI slop.**
   Copying job descriptions into chat tabs slows applications down, drops real projects or experience, and outputs generic cover letters recruiters spot immediately. On live job portals, WRESUME reads the page DOM every second, calculates fit using verified facts, pre-cooks a role-tailored resume alongside your **Best** and **Last uploaded** versions, explains the role in 2–4 crisp lines, asks for your own thoughts first (`GuidedCoverLetterModal` / Extension pop-up), and fills contact facts (`Green`) and open-question drafts (`Amber`) while refusing to guess sensitive compliance fields (`gender`, `salary`, `work_authorization`).

---

## System Architecture

Every action follows one strict server boundary: **`Screen / Extension → Next.js API Route → Supabase (RLS) + JEV / AI Cascade → Saved State → UI`**. The browser never talks directly to Gemini, Groq, Gmail, or third-party OAuth tokens.

```mermaid
flowchart LR
  Web["Next.js App (App Router + PWA)"] --> Api["/api/* Route Handlers (Auth-Gated)"]
  Ext["Chrome Extension v1.2.9 (content.js + sidepanel)"] --> Api
  Api --> Db["Supabase Postgres + Auth (Owner-Only RLS)"]
  Api --> Jev["JEV Engine (Dedup, Sync, Email Rules, Portal Gate)"]
  Jev --> Ai["Swappable AI Cascade (Gemini + Groq, 75s Cooldown)"]
  Jev --> Apps["9 Free Connectors (Gmail 200d, GitHub, LeetCode, Kaggle, HF, Drive, Calendar, Notion, Figma)"]
  Api --> Pdf["In-Memory pdf-lib Engine (50 Resume / 20 Cover Styles)"]
```

---

## Core Feature Tour

| Surface | Key Capabilities |
| --- | --- |
| **Home Cockpit (`/`)** | Session-aware personalized AI greeting ([`greeting.ts`](src/lib/ai/greeting.ts)), high-signal **Your Next Move** queue, pipeline stage counters, **Resume PDF Importer**, and the cross-app **Unified Activity Calendar** ([`UnifiedActivityCalendar.tsx`](src/components/UnifiedActivityCalendar.tsx)) with month labels and per-app streak filters. |
| **Resume & Cover Studio (`/resume`)** | Swipeable A4 carousel (`Best Resume` with expandable JEV sync diff, dedicated `Last uploaded` slot, tailored job versions), **50 copyright-free resume styles** (default `jake-latex`) + **20 cover letter styles** ([`styles.ts`](src/lib/resume/styles.ts), [`coverStyles.ts`](src/lib/resume/coverStyles.ts)), inline **Edit (`✎`)** crimson viewer mode ([`InteractiveViewerEditor.tsx`](src/components/resume/InteractiveViewerEditor.tsx)) with AI bullet/section rewrites, **JD Explainer + Guided Human Cover Letter**, and multi-page PDF / Word (`.doc`) export. |
| **Jobs & Multi-Gmail Tracker (`/jobs`)** | 200-day multi-account Gmail scanning + 30-minute stale sync, deterministic JEV email rules separating unapplied job alerts (`Suggested`, gated to `>= 80%` fit) from real applications (`Waiting`), exact days-waiting badges, direct Gmail thread links, and `noreply@` follow-up protection. |
| **Work & Experience Hub (`/work`)** | 4 structured sub-tabs (`Roles`, `Projects`, `Events`, `Awards & Certs`) controlling what enters your Best Resume & Portfolio, engaging **Flashcards** with live inline SVG engineering artifacts, and **JEV GitHub README Audit & Push** ([`repoAudit.ts`](src/lib/jev/repoAudit.ts)). |
| **Interactive Portfolio (`/portfolio`)** | Vault-driven **Booster Pack** collectible cards ([`CardPackPortfolio.tsx`](src/components/portfolio/CardPackPortfolio.tsx)) and 3D hardcover **Notebook Flip-Book** ([`FlipBookPortfolio.tsx`](src/components/portfolio/FlipBookPortfolio.tsx)) with fullscreen showcase and grounded AI bio writer. |
| **Personal Info & Settings (`/personal-info`, `/settings`)** | Full career vault CRUD, avatar upload, completeness scoring, **9 free connectors** ([`catalog.ts`](src/lib/connectors/catalog.ts)) with AES-encrypted stored tokens ([`crypto.ts`](src/lib/security/crypto.ts)), and JEV hourly unified autopilot sync. |
| **Chrome Extension (`extension/`, `v1.2.9`)** | JEV HTML-aware portal detector (blocks YouTube/LinkedIn/non-job pages), corner match ring with `AI... Reading JD` spinner, `1s` SPA split-pane role switcher, 3-card in-memory Resume PDF upload pop-up, Guided Cover Letter preview & attach (`?doc=letter`), and Green/Amber prefill. |

---

## Top 6 High-Impact Problems Solved During Build & QA

Every major failure hit during real usage and Selenium passes became a structural fix in the codebase:

1. **`~4.7s` → `152ms` Navigation & API Performance Bottleneck**
   - *What broke:* Cold route switches took `3.7s–4.7s` because `src/proxy.ts` re-verified auth on `/api/*` routes that already called `getApiUser()`, `ensureUserBootstrap()` ran 4 Postgres queries on every endpoint hit, and pages refetched `/api/facts` on every client mount.
   - *Fix:* Bypassed duplicate auth in [`src/proxy.ts`](src/proxy.ts) for `/api/*`, added per-process caching in [`src/lib/supabase/bootstrap.ts`](src/lib/supabase/bootstrap.ts), server-hydrated `VaultProvider` in [`src/app/(app)/layout.tsx`](src/app/(app)/layout.tsx), capped background fit requests on `/jobs`, and deployed pre-built production bundles (`152ms` verified local route loads; `76ms–190ms` on warm live Vercel routes).

2. **Chrome Extension Frozen Score (`78%`), Non-Job Ring Noise & Cover Letter Clobbering**
   - *What broke:* The ring rendered on non-job sites like YouTube, stayed stuck displaying stale cached `%` values when switching roles inside split-pane job portals, attached the Resume PDF into Cover Letter inputs, occasionally duplicated `"Hello Hiring Team"`, and ignored custom user notes in generated letters.
   - *Fix:* Built 2-stage JEV portal detection ([`jobPageGate.ts`](src/lib/jev/jobPageGate.ts) + `/api/extension/classify-page` + manifest exclusions), added an active `AI... Reading JD` loading state, wired `MutationObserver` + a `1s` role-switch watcher in [`extension/content.js`](extension/content.js), isolated `?doc=letter`, added a live JD explainer spinner + guided thought box (`/api/resumes/cover-guide`), and aligned Green/Amber prefill schema keys (`answers: [{ id, answer }]`).

3. **Auth Loops, LAN OAuth Failures & Pre-Hydration Form Submits**
   - *What broke:* Repeated `Invalid login credentials` confusion, blank screen redirects after login, Google OAuth failures on phone Wi-Fi LAN HTTP origins, and early clicks on SSR `<form>` buttons before React hydration completed.
   - *Fix:* Added dedicated [`/api/auth/login`](src/app/api/auth/login/route.ts), clear LAN HTTP vs. HTTPS OAuth guidance, Email 1-tap login link + password reset flows, an `isHydrated` submit guard in [`src/app/login/page.tsx`](src/app/login/page.tsx), and hardened `/auth/callback`.

4. **Resume Parse Crash (`null value in column "location"`), Headline-Only Cards & Dropped Experience**
   - *What broke:* Importing PDFs threw Postgres `NOT NULL` constraint errors on `location`; `/resume` cards rendered only the top contact header; tailored AI rewrites dropped real experience, projects, or skills to fit arbitrary length limits.
   - *Fix:* Normalized nullable parsed fields before saving to `facts`, built full A4 scrollable [`ResumeSheet`](src/components/resume/ResumeSheet.tsx) previews + inline crimson `✎ Edit` mode ([`InteractiveViewerEditor.tsx`](src/components/resume/InteractiveViewerEditor.tsx)) + targeted AI rewrites (`/api/resumes/item-rewrite`), added non-slop voice + item-preservation constraints ([`humanVoice.ts`](src/lib/ai/humanVoice.ts), [`agents.ts`](src/lib/ai/agents.ts)), and expanded formats to `50` resume + `20` cover styles.

5. **App-Wide Duplicate Vault Records & Gmail Digest Mis-Segregation**
   - *What broke:* Duplicated university/school entries and projects surfaced in Portfolio & Work, identical "enhanced" vs. uploaded resumes piled up on `/resume`, and unapplied job-board digest emails polluted `Waiting`.
   - *Fix:* Added deterministic + semantic JEV deduplication across vault, database, and resume versions ([`deduplicate.ts`](src/lib/jev/deduplicate.ts), [`resumeDedup.ts`](src/lib/jev/resumeDedup.ts)), expanded multi-Gmail scans to 200 days with strict [`emailRules.ts`](src/lib/jev/emailRules.ts) segregation, gated `Suggested` to `>= 80%` fit, and added days-waiting counters + `noreply@` guards.

6. **AI Provider `429` / `503` Spikes & Pre-Deploy Submodule Risk**
   - *What broke:* Transient Gemini `503 UNAVAILABLE` and Groq `429` TPM limits stalled live generation; a cloned reference folder (`protfolio/.git`) carried a nested `.git` directory that would deploy cleanly locally but break remote Git/Vercel clones as an unpushed gitlink.
   - *Fix:* Built 75-second busy-model cooldown failover rotating across ranked Gemini (`gemini-3.5-flash-lite` cascade) and Groq (`openai/gpt-oss-120b` cascade) models in [`src/lib/ai/provider.ts`](src/lib/ai/provider.ts), cleaned nested `protfolio/.git`, and added `CRON_SECRET` cleanly before linking Vercel.

---

## Zero-Cost Tech Stack & Architecture Table

| Layer | Technology / Service | Role in WRESUME |
| --- | --- | --- |
| **Framework & UI** | Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, TypeScript `^5`, Tailwind CSS `4.3.3` | SSR/App Shell, [`src/proxy.ts`](src/proxy.ts) route gating, PWA manifest/icons |
| **Auth & Database** | Supabase (`@supabase/ssr`, `@supabase/supabase-js`) | Postgres with 4 migrations (`user_id` owner-only RLS), Google + Password + Magic Link auth |
| **AI & Agents** | `@google/genai` (Gemini cascade) + `groq-sdk` (Groq cascade) + `zod` `^4.6.7` | Structured JSON Tailor, Fit Scorer, Guided Cover Letter, Email Analyzer, GitHub README Auditor |
| **PDF & Docs** | `pdf-lib` `^1.17.1` + custom `.doc` exporter | Multi-page selectable-text A4 PDF generation in RAM + Word `.doc` downloads |
| **Extension** | Chrome Manifest V3 (`extension/manifest.json` `v1.2.9`) | `bridge.js` origin/token sync, `content.js` Shadow DOM UI + prefill, `background.js` SW cache & PDF attach |
| **Deploy & Cron** | Vercel Hobby ([`vercel.json`](vercel.json)) | Edge CDN, Node `22.x` functions, daily Hobby-safe cron trigger on `/api/cron/sync` |

---

## Local Setup & Vercel Deployment

1. **Clone and install**
   ```powershell
   git clone https://github.com/Wajid0005/WRESUME.git
   cd WRESUME
   npm install
   ```

2. **Configure `.env.local`** (copy [`.env.example`](.env.example); never commit `.env.local`):
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   GEMINI_API_KEY=your-gemini-api-key
   GROQ_API_KEY=your-groq-api-key
   GOOGLE_CLIENT_ID=your-google-oauth-client-id
   GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
   TOKEN_ENCRYPTION_KEY=replace-with-a-random-32-char-secret
   CRON_SECRET=replace-with-a-random-cron-secret
   ```
   > Never use Supabase `service_role` keys in app code, and never prefix API/OAuth secrets with `NEXT_PUBLIC_`.

3. **Apply Supabase SQL migrations in order** (`Supabase → SQL Editor`):
   1. [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql)
   2. [`supabase/migrations/0002_multi_gmail_connections.sql`](supabase/migrations/0002_multi_gmail_connections.sql)
   3. [`supabase/migrations/0003_job_suggested_status.sql`](supabase/migrations/0003_job_suggested_status.sql)
   4. [`supabase/migrations/0004_onboarding_avatar.sql`](supabase/migrations/0004_onboarding_avatar.sql)

4. **Configure Google Cloud OAuth & Supabase Auth URLs**
   - **Google Cloud Console:** Enable **Gmail API**, add your Gmail addresses under **Test users**, add `http://localhost:3000` and `https://<your-vercel-domain>` to **Authorized JavaScript origins**, and add `https://<your-project-ref>.supabase.co/auth/v1/callback`, `http://localhost:3000/api/connections/gmail/callback`, and `https://<your-vercel-domain>/api/connections/gmail/callback` to **Authorized redirect URIs**.
   - **Supabase Auth:** Enable **Google** provider, set **Site URL**, and add `/auth/callback` for both localhost and Vercel under **Redirect URLs**.

5. **Run locally or deploy to Vercel**
   ```powershell
   npm run build
   npm run start
   ```
   - Open `http://localhost:3000` (or `https://wresume-tau.vercel.app` in production).
   - Load [`extension/`](extension/manifest.json) in `chrome://extensions` (**Developer mode → Load unpacked**) and visit the app once while signed in so [`extension/bridge.js`](extension/bridge.js) locks the extension onto your live backend URL and session token automatically.

---

## Verified Post-Launch QA Summary

- **Code Quality:** `npx tsc --noEmit` + `npm run lint` (`eslint`) pass with `0` errors.
- **Pre-Launch Local + Extension Suite:** `79/79` backend/auth/style/PDF checks + `28/28` double-pass Selenium checks (Desktop & Mobile `/login`, extension non-job `/video` blocking, `AI... Reading JD` spinner, `1s` role switch, 3-card Resume pop-up, Guided Cover Letter single-greeting check, Green/Amber prefill + sensitive-field skips) + live Gemini & Groq structured-JSON probes passed.
- **Post-Launch Live Vercel Verification (`https://wresume-tau.vercel.app`):**
  - `68/68` double-pass live HTTP route & RLS/API auth-gate checks passed (`76ms–190ms` warm responses).
  - `14/14` double-pass live Selenium checks passed across Desktop (`1280×900`) and Mobile (`390×844`) `/login`, invalid-auth `[role="alert"]`, live Google OAuth redirect, protected-route redirects, and `0` unexpected `SEVERE` browser logs.
  - Vercel production runtime error log check returned `0` errors.

---

## v2 Roadmap (Next Release)

1. **AI Interview Coach** — Voice mock interviews grounded in your Resume + Job Description + Target Role with adaptive follow-up questions, rubric scoring (`relevance`, `structure`, `specificity`, `business impact`), improved answer rewrites, speech-to-text (`Whisper` / `Deepgram`), stateful `LangGraph` memory, and natural TTS (`ElevenLabs` / `OpenAI TTS`).
2. **Voice of Customer Copilot** — Signal extraction and structured synthesis workflows for product & user feedback.
3. **Internal Knowledge-Base Assistant** — Hybrid-search `LangGraph` RAG across scattered `Drive`, `Slack`, `Notion`, and `Jira` docs with metadata-filtered access control, last-updated freshness checks, and citation precision / hallucination evals.
