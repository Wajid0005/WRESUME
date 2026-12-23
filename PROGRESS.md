# WRESUME MVP Progress

## Done
- **Step 1 — Machine check & local Next.js setup**
  - Verified Git (`2.52.0.windows.1`), Node.js (`v22.17.0`), and npm (`10.9.2`), scaffolded Next.js `16.5.3` (App Router, TypeScript, Tailwind CSS).
- **Supabase Database, RLS & Google OAuth**
  - Added `0001_initial_schema.sql`, `0002_multi_gmail_connections.sql`, `0003_job_suggested_status.sql`, and `0004_onboarding_avatar.sql` with `user_id`, `created_at`, `updated_at`, and owner-only RLS.
  - Wired `@supabase/ssr`, Next.js 16 `src/proxy.ts`, server-side auth gate in `(app)/layout.tsx`, and `/auth/callback`.
- **Free AI Agents (Gemini + Groq)**
  - Built swappable provider (`src/lib/ai/provider.ts`) using `gemini-3.5-flash-lite` and `openai/gpt-oss-120b` (Groq) with Zod validation and fallback.
  - Wired Tailor (`/api/resumes/tailor`), Fit (`/api/fit`), Follow-up draft (`/api/emails/draft`), Gmail Analyzer, and native PDF Resume Importer (`/api/onboarding/parse-resume`).
- **Personal Info, Avatar, Onboarding & 200-Day Multi-Gmail Tracking**
  - Renamed Facts vault to **Personal info** (`/personal-info`) with profile photo upload (`avatar_url`) reflected in the top-right `[W]` badge across all pages.
  - Added 2-step `/onboarding` wizard (1. Upload Resume PDF or Skip → 2. Connect Gmail(s)), plus Resume PDF import cards on Home and Personal info.
  - Expanded Gmail scan to **200 days** (paginated up to 160 emails/inbox) with stricter AI `Suggested` vs `Waiting` reasoning, **Re-analyze (200d)** button, and silent **30-minute stale auto-sync** on Home and Jobs.
- **Resume Enhancer, First-Impression Meter, Fit Auto-Scoring & HR Email Guard**
  - Added animated 3-stage PDF upload progress, A4 `ResumeSheet` preview + swipeable paper carousel (`/resume`), `0–100%` AI First-Impression Meter, Word (`.doc`) & PDF export, and `POST /api/resumes/enhance`.
  - Added tilted arrow (`↗`) deep links from `/jobs` to exact Gmail threads, days-waiting badges on `Waiting` cards, strict `All` vs `Suggested (80%+ fit)` segregation, automatic `% fit` scoring, and strict `noreply@` blocking + Gmail HR lookup.
- **Smart IT vs Non-IT Free Multi-App Connector**
  - Added automatic IT vs Non-IT field detection (`src/lib/connectors/catalog.ts`), batch sync for GitHub, LeetCode, Kaggle, Hugging Face, Notion, and Figma, bundled Google Drive & Calendar scopes into Gmail OAuth, and `<SmartConnectorsPanel />` on `/onboarding` and `/settings`.
  - Added real 1-tap OAuth **Approve** routes (`/api/connections/oauth/[provider]/start` & `callback`) for GitHub, Notion, and Figma alongside the Google bundle.
- **Performance Optimization (`~4.6s` → `152ms` local route load)**
  - Skipped redundant `supabase.auth.getUser()` inside `src/proxy.ts` for `/api/*` routes (already auth-gated via `getApiUser()`).
  - Added per-process bootstrap caching in `src/lib/supabase/bootstrap.ts` so `ensureUserBootstrap()` no longer runs 4 Postgres queries on every `/api/home`, `/api/facts`, and `/api/resumes` request.
  - Hydrated `VaultProvider` directly from server `AuthenticatedGate` (`src/app/(app)/layout.tsx`), eliminating duplicate client `/api/facts` waterfalls on navigation, capped background fit scoring in `/jobs`, and served pre-built `next start` (`152ms` on `/login`, `155ms` `/resume`, `215ms` `/jobs` verified via Selenium vs `4.6s` cold dev load).

- **Chrome Extension + In-Memory Direct Resume Attach (`d:\WRESUME\extension`)**
  - Added selectable-text A4 PDF generator (`src/lib/resume/generatePdf.ts` + `GET /api/resumes/pdf`) using `pdf-lib` in memory (no Downloads/disk clutter).
  - Built `/api/extension/profile` and `/api/extension/fit`, plus Manifest V3 extension (`manifest.json`, `background.js`, `content.js`, `sidepanel.html/css/js`) for live job portal `% fit` scoring, safe contact autofill, and direct `DataTransfer` PDF injection into `<input type="file">`.
- **Interactive 3D Flip-Book Portfolio (`/portfolio`)**
  - Cloned & analyzed `creative_coding-flip_book` (`d:\WRESUME\protfolio`), then rebuilt it cleanly as responsive React 3D page-turning spreads (`FlipBookPortfolio.tsx`) driven live by verified Supabase facts (`About`, `Links`, `Experience`, `Education`, `Projects`, `Skills`, `Achievements & Proof`), plus Fullscreen Showcase mode and grounded AI bio writer (`/api/portfolio/intro`).

- **JEV Engine, App-Wide Deduplication & 1-Hour Unified Autopilot (`src/lib/jev/`, `D:\JEV\`)**
  - Added JEV deduplication (`deduplicateVaultData` + `cleanDuplicateDatabaseRecords`) inside `mapDatabaseToVault`, resume import, and unified sync so duplicate education, experience, projects, jobs, and skill pills are eliminated across Home, Personal info, Resume, Jobs, and Portfolio.
  - Added JEV deterministic email segregation guard (`refineEmailClassification`) + company normalization on Gmail sync so unapplied portal digests never pollute `Waiting`.
  - Wired **60-minute unified autopilot sync** across Gmail + connected apps (`VaultProvider`, `/api/jev/sync`, `/api/cron/sync`, Hobby-safe `vercel.json`, Home & Settings JEV cards) plus local Windows hourly runner in `D:\JEV\`.
- **Upgraded Resume Page, Best-Version Sync Diff & Format Selector (`/resume`)**
  - Replaced duplicate uploaded-PDF pileup with a single **`Last uploaded`** slot (`agents.ts`) and promoted **`Best version`** with an inline expandable **JEV Sync Diff Pill** (`computeBestVersionDiff`) showing `+ Project / + Skill / + Experience` additions before approval.
  - Added format presets (`Classic ATS`, `Modern Minimal`, `Editorial Serif`, `Compact Tech`) + `★ FAV` persistence across `ResumeSheet` and `.doc` Word export, plus a compact collapsible **Tailor & Cover letter** card.

- **Chrome Extension 5 UX Upgrades + JEV Job-Portal Classifier (`extension/`, `src/lib/jev/jobPageGate.ts`)**
  - Added 2-stage JEV portal detector (`/api/extension/classify-page` + gated `/api/extension/fit` + YouTube/social/localhost exclusion in `manifest.json` & `content.js`) so the floating ring never appears on YouTube or non-job tabs.
  - Applied all 5 UX fixes: `+26px` cursor clearance & `<p>/<li>` fade + 1-click **Pin** toggle, DOM-verified `modalOpen` guard, in-page **Prefill empty fields** triggers (pill + pop-up), bottom summary toast, and strict Resume vs. Cover Letter (`?doc=letter`) isolation.

## Next
1. **Better App Widgets & Smoother App Connections:** Upgrade dashboard widgets and streamline multi-app OAuth / onboarding connection flows across WRESUME.
2. **Update Projects Page & Add New EXP Page (`/exp`):** Refresh `/projects` and build a new **EXP** page showing job experience plus hackathons and particular participations.
3. **Unified Activity Calendar Tracker (GitHub + LeetCode + Career Heatmap):** Build a combined daily contribution heatmap mixing GitHub commits, LeetCode solves, Kaggle/Hugging Face activity, and job/resume progress.
4. **Add Custom Non-Copyright Resume Formats (`FAV` Gallery):** Wajid to share/choose free non-copyright formats to plug into `src/lib/resume/styles.ts` and `ResumeSheet.tsx`.
5. **JEV Realtime Auto-Role Resume Versions:** Extend JEV upload flow to automatically generate tailored role/style resume versions (`AI Engineer`, `Data Science`, etc.) whenever a resume passes or finishes enhancement.
6. **Public Portfolio Route (`/u/[slug]`) & Remote MCP Server (`/api/mcp`):** Expose public portfolio links (`is_public = true`) and a user-scoped remote MCP endpoint.
7. **Pre-Launch & Post-Launch Full QA Evaluation (Suites 1–7):** Run the 7-suite Selenium + unit evaluation **twice** — (1) locally before going live (cleaning any temporary login shortcut before deploy), and (2) again on the live Vercel URL + phone.
8. **Push to GitHub & Deploy on Vercel Hobby:** Add production env vars, update OAuth redirects, configure `CRON_SECRET`, run `D:\JEV\register_hourly_task.ps1` if desired on Windows, and test on phone.

## v2 Roadmap (Next Version Loaded Features)
1. **AI Interview Coach**
   - **What it does:** Takes your Resume + Job Description + Target Role, conducts a voice mock interview, asks adaptive follow-up questions, scores your response, and shows a stronger improved version.
   - **Problem solved:** Fixes confident-sounding generic/wrong answers with structured rubric feedback instead of guesswork.
   - **Stack & Evals:** Speech-to-text (`Whisper` / `Deepgram`), stateful conversation & memory (`LangGraph`), rubric evaluation (`relevance`, `structure`, `specificity`, `business impact`), and voice output (`ElevenLabs` / `OpenAI TTS`).
2. **Voice of Customer Copilot**
   - Planned for v2 roadmap feedback & signal synthesis.
3. **Internal Knowledge-Base Assistant**
   - **What it does:** Answers HR/policy/support questions accurately across scattered company docs (`Drive`, `Slack`, `Notion`, `Jira`) with inline citations, freshness checks, and permission-aware filtering.
   - **Problem solved:** Eliminates time wasted hunting across tools and reduces hallucinated policy answers.
   - **Stack & Evals:** Advanced hybrid-search RAG (`LangGraph` + hybrid search), metadata-filtered access control, last-updated freshness tracking, and evals (`citation precision`, `refusal quality`, `hallucination rate`).
