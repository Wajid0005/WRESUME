(() => {
  const HOST_LOWER = window.location.hostname.toLowerCase();

  // Hard exclusion for media, social, productivity, and WRESUME itself
  const EXCLUDED_HOSTS = [
    'linkedin.com',
    'youtube.com',
    'youtu.be',
    'netflix.com',
    'spotify.com',
    'instagram.com',
    'facebook.com',
    'twitter.com',
    'x.com',
    'reddit.com',
    'twitch.tv',
    'wikipedia.org',
    'chatgpt.com',
    'claude.ai',
    'gemini.google.com',
    'mail.google.com',
    'docs.google.com',
    'drive.google.com',
    'notion.so',
    'figma.com',
    'localhost',
    '127.0.0.1',
  ];

  function matchesHost(hostname, list) {
    return list.some((p) => hostname === p || hostname.endsWith(`.${p}`));
  }

    if (window.location.port === '3000' ||
      matchesHost(HOST_LOWER, EXCLUDED_HOSTS) ||
      (document.title.toUpperCase().includes('WRESUME') &&
        Boolean(document.querySelector('a[href="/personal-info"], a[href="/work"]')))) {
    return;
  }

  // Clean up any orphaned UI/timers if extension was reloaded on an already-open tab
  if (typeof window.__wresumeCleanup === 'function') {
    try {
      window.__wresumeCleanup();
    } catch {
      // Ignore cleanup errors
    }
  }
  document.getElementById('wresume-match-ring-host')?.remove();
  document.getElementById('wresume-upload-modal')?.remove();

  const PORTAL_HOSTS = [
    'turing.com',
    'naukri.com',
    'internshala.com',
    'indeed.com',
    'wellfound.com',
    'unstop.com',
    'greenhouse.io',
    'lever.co',
    'myworkdayjobs.com',
    'ashbyhq.com',
    'workable.com',
    'smartrecruiters.com',
    'bamboohr.com',
    'icims.com',
    'jobvite.com',
    'cutshort.io',
    'foundit.in',
    'hirist.com',
    'instahyre.com',
  ];

  const SENSITIVE_FIELD_PATTERNS = [
    'gender',
    'sex',
    'pronoun',
    'race',
    'ethnic',
    'caste',
    'reservation',
    'category',
    'disability',
    'handicap',
    'veteran',
    'salary',
    'compensation',
    'ctc',
    'expected pay',
    'authoriz',
    'authoris',
    'visa',
    'sponsorship',
    'citizen',
    'work permit',
  ];

  const JOB_TEXT_SELECTORS = [
    '[role="dialog"]:not(#wresume-upload-modal) [data-testid="job-description"]',
    '[role="dialog"]:not(#wresume-upload-modal)',
    '#job-details',
    '[data-testid="job-description"]',
    '.posting-requirements',
    '.job-description',
    '[data-automation-id="jobPostingDescription"]',
    'main',
    'article',
    '[role="main"]',
  ];

  let profileCache = null;
  let cachedTailorResult = null;
  let currentJobSigObserved = '';
  let currentJobSigScored = '';
  let activeAnalysisSeq = 0;
  let lastRingState = { score: 0, source: 'local', verdict: '', headline: '' };
  let allowNativeDialogOnce = false;
  let interceptedFileInput = null;
  let modalOpen = false;

  function canonicalPageKey(rawUrl) {
    try {
      const u = new URL(rawUrl);
      const keep = new URLSearchParams();
      const sortedKeys = Array.from(u.searchParams.keys()).sort();
      for (const k of sortedKeys) {
        if (/^(utm_|fbclid|gclid|trk|ref|source|gh_src)/i.test(k)) continue;
        const val = u.searchParams.get(k);
        if (val) keep.set(k, val);
      }
      const qs = keep.toString();
      const hash = u.hash && u.hash.startsWith('#/') ? u.hash.split('?')[0] : '';
      return `${u.origin}${u.pathname}`.replace(/\/$/, '') + (qs ? `?${qs}` : '') + hash;
    } catch {
      return (rawUrl || '').split('#')[0];
    }
  }

  function hashTextShort(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function computeJobSignature(job) {
    const urlPart = canonicalPageKey(job.url);
    const cleanTitle = (job.title || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const cleanCo = (job.company || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const cleanDesc = (job.description || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const midStart = Math.max(0, Math.floor(cleanDesc.length / 2) - 200);
    const tailStart = Math.max(0, cleanDesc.length - 400);
    const jdSample = `${cleanDesc.length}|${cleanDesc.slice(0, 400)}|${cleanDesc.slice(midStart, midStart + 400)}|${cleanDesc.slice(tailStart)}`;
    return `${urlPart}::${hashTextShort(`${cleanTitle}|${cleanCo}`)}::${hashTextShort(jdSample)}`;
  }

  function isJobPortalHost(hostname) {
    return matchesHost(hostname.toLowerCase(), PORTAL_HOSTS);
  }

  function pickText(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const txt = el?.innerText?.trim();
      if (txt) return txt;
    }
    return '';
  }

  /**
   * Instant (<2ms) JEV Stage-1 weighted detector across any career page, job feed (e.g. Turing),
   * Schema.org JobPosting markup, or application form.
   */
  function computeJobSignalScore(descText) {
    let score = 0;
    const isPortal = isJobPortalHost(HOST_LOWER);
    if (isPortal) score += 45;

    const fullPath = `${window.location.pathname}${window.location.search}`.toLowerCase();
    if (/\/(jobs?|careers?|positions?|openings?|apply|application|opportunit|explore|roles?)/i.test(fullPath) ||
        /[?&](gh_jid|jk|jobid|job_id)=/i.test(fullPath)) {
      score += 22;
    }

    // Standard Schema.org JobPosting JSON-LD used by career portals globally
    const hasSchemaJob = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).some((s) =>
      (s.textContent || '').toLowerCase().includes('jobposting'),
    );
    if (hasSchemaJob) score += 50;

    // Visible Apply / Roles CTA
    const hasApplyCta = Array.from(document.querySelectorAll('a, button')).slice(0, 120).some((el) =>
      /\b(apply now|apply for this|submit application|easy apply|explore roles|view role|apply)\b/i.test(
        (el.textContent || '').trim(),
      ),
    );
    if (hasApplyCta) score += 20;

    // Resume / Cover letter file box
    const fileCount = document.querySelectorAll('input[type="file"]').length;
    if (fileCount > 0) score += 30;

    const low = descText.toLowerCase();
    const strongTerms = [
      'responsibilities',
      'qualifications',
      'requirements',
      'job description',
      'about the role',
      "what you'll do",
      'resume/cv',
      'full-time',
      'internship',
      'apply for this',
    ];
    let termHits = 0;
    for (const term of strongTerms) {
      if (low.includes(term)) termHits += 1;
    }
    score += Math.min(25, termHits * 7);

    return {
      score,
      isPortal,
      definiteJob: score >= 55 && hasSchemaJob && fileCount > 0,
      looksLikeJob: score >= 18,
      needsAiCheck: score >= 18,
    };
  }

  function extractHtmlSnapshot() {
    try {
      const metaDesc =
        document
          .querySelector('meta[name="description"], meta[property="og:description"]')
          ?.getAttribute('content') || '';
      const ogTitle =
        document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
      const headings = Array.from(document.querySelectorAll('h1, h2'))
        .slice(0, 6)
        .map((h) => `<${h.tagName.toLowerCase()}>${(h.textContent || '').trim().slice(0, 80)}</${h.tagName.toLowerCase()}>`)
        .join(' ');
      const inputsMeta = Array.from(document.querySelectorAll('input, textarea, select'))
        .slice(0, 12)
        .map((el) => {
          const t = el.getAttribute('type') || el.tagName.toLowerCase();
          const n = el.getAttribute('name') || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '';
          const acc = el.getAttribute('accept') || '';
          return `<${t} name="${n.slice(0, 30)}"${acc ? ` accept="${acc}"` : ''}>`;
        })
        .join(' ');
      const buttonsMeta = Array.from(document.querySelectorAll('button, a[href]'))
        .slice(0, 18)
        .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim())
        .filter((t) => t.length >= 2 && t.length <= 45)
        .join(' | ');
      const ldTypes = Array.from(
        document.querySelectorAll('script[type="application/ld+json"]'),
      )
        .map((s) => (s.textContent || '').slice(0, 300))
        .join(' ');
      const rootEl =
        document.querySelector('[role="dialog"]:not(#wresume-upload-modal-host)') ||
        document.querySelector('main') ||
        document.body;
      const domExcerpt = (rootEl?.innerHTML || '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<svg[\s\S]*?<\/svg>/gi, '')
        .replace(/\s+/g, ' ')
        .slice(0, 1100);

      return [
        ogTitle ? `ogTitle: ${ogTitle}` : '',
        metaDesc ? `metaDesc: ${metaDesc.slice(0, 200)}` : '',
        headings ? `headings: ${headings}` : '',
        inputsMeta ? `inputs: ${inputsMeta}` : '',
        buttonsMeta ? `actions: ${buttonsMeta.slice(0, 350)}` : '',
        ldTypes ? `jsonLd: ${ldTypes.slice(0, 300)}` : '',
        `html: ${domExcerpt}`,
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 2200);
    } catch {
      return '';
    }
  }

  function extractJobContext() {
    const title =
      pickText([
        '[role="dialog"]:not(#wresume-upload-modal) h1',
        '[role="dialog"]:not(#wresume-upload-modal) h2',
        '[data-testid="job-title"]',
        'h1.app-title',
        '.posting-headline h2',
        '[data-automation-id="jobPostingHeader"]',
        'main h1',
        'h1',
      ]) || document.title.split('|')[0].trim();

    const company = pickText([
      '[data-testid="company-name"]',
      '.company-name',
      '.main-header-logo img[alt]',
    ]);

    const mainText = pickText(JOB_TEXT_SELECTORS);
    const rawDesc = (
      mainText && mainText.length >= 160 ? mainText : document.body?.innerText || mainText || ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 4500);

    const signal = computeJobSignalScore(rawDesc);
    const fileCount = document.querySelectorAll('input[type="file"]').length;
    const formFieldCount = document.querySelectorAll('input, textarea, select').length;
    const baseCtx = {
      url: window.location.href,
      hostname: window.location.hostname,
      isKnownPortal: signal.isPortal,
      signalScore: signal.score,
      looksLikeJob: signal.looksLikeJob,
      needsAiGate: !signal.definiteJob && signal.needsAiCheck,
      title: title.slice(0, 140),
      company: company.slice(0, 100),
      description: rawDesc,
      htmlSnippet: extractHtmlSnapshot(),
      fileInputsCount: fileCount,
      formFieldCount,
    };
    return {
      ...baseCtx,
      signature: computeJobSignature(baseCtx),
    };
  }

  /* ---------------- 1. PINNED MATCH RING (TOP-RIGHT) ---------------- */

  function colorForMatch(score) {
    if (score >= 75) return '#3D6B45';
    if (score >= 50) return '#8A5A12';
    return '#B7341F';
  }

  let ringHost = null;
  let ringEl = null;
  let ringArc = null;
  let ringPctEl = null;
  let ringLblEl = null;
  let ringVisible = false;

  function showOnPageToast(message, durationMs = 4500) {
    if (!document.body) return;
    document.getElementById('wresume-page-toast')?.remove();
    const host = document.createElement('div');
    host.id = 'wresume-page-toast';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .toast {
          position: fixed;
          left: 50%;
          bottom: 22px;
          transform: translateX(-50%);
          z-index: 2147483646;
          max-width: min(92vw, 500px);
          padding: 11px 16px;
          border-radius: 14px;
          background: #1C1C1E;
          color: #F7F5F0;
          border: 1px solid #3A3A3C;
          box-shadow: 0 10px 28px rgba(28, 28, 30, 0.28);
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          font-size: 13px;
          font-weight: 500;
          line-height: 1.4;
          text-align: center;
        }
      </style>
      <div class="toast" role="status">${String(message).replace(/</g, '&lt;')}</div>
    `;
    document.body.appendChild(host);
    setTimeout(() => host.remove(), durationMs);
  }

  function hideCursorRing() {
    ringVisible = false;
    if (ringHost) {
      ringHost.remove();
      ringHost = null;
      ringEl = null;
      ringArc = null;
      ringPctEl = null;
      ringLblEl = null;
    }
  }

  function ensureCursorRing() {
    if (ringHost || !document.body) return;

    ringHost = document.createElement('div');
    ringHost.id = 'wresume-match-ring-host';
    const shadow = ringHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .ring-wrap {
          position: fixed;
          top: 82px;
          right: 16px;
          pointer-events: auto;
          z-index: 2147483645;
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 5px 9px 5px 6px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.97);
          border: 1px solid #E4E0D7;
          box-shadow: 0 6px 18px rgba(28, 28, 30, 0.16);
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          transition: opacity 0.2s ease;
          opacity: 0.96;
        }
        svg { width: 28px; height: 28px; transform: rotate(-90deg); flex-shrink: 0; }
        .track { fill: none; stroke: #E9E6DE; stroke-width: 3.2; }
        .prog { fill: none; stroke: #B7341F; stroke-width: 3.2; stroke-linecap: round; transition: stroke-dashoffset 0.35s ease, stroke 0.25s ease; }
        .ring-wrap.is-loading svg { animation: wresume-spin 0.9s linear infinite; }
        .ring-wrap.is-loading .prog { stroke: #B7341F; stroke-dasharray: 28 88; stroke-dashoffset: 0; }
        @keyframes wresume-spin { from { transform: rotate(-90deg); } to { transform: rotate(270deg); } }
        .txt { display: flex; flex-direction: column; line-height: 1.08; margin-right: 2px; min-width: 44px; }
        .pct { font-size: 11px; font-weight: 700; color: #1C1C1E; }
        .ring-wrap.is-loading .pct { color: #B7341F; animation: wresume-pulse 1.1s ease-in-out infinite; }
        @keyframes wresume-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.48; } }
        .lbl { font-size: 9px; font-weight: 600; color: #5F5E5A; text-transform: uppercase; letter-spacing: 0.05em; }
        .mini-btn {
          border: 1px solid #E4E0D7;
          background: #F7F5F0;
          color: #1C1C1E;
          border-radius: 999px;
          font-size: 10px;
          font-weight: 600;
          padding: 3px 8px;
          cursor: pointer;
          line-height: 1.2;
        }
        .mini-btn:hover { background: #1C1C1E; color: #F7F5F0; border-color: #1C1C1E; }
      </style>
      <div class="ring-wrap" id="ring">
        <div id="rescanTrigger" title="Click to re-scan this job description with AI" style="display:flex;align-items:center;gap:7px;cursor:pointer;">
          <svg viewBox="0 0 36 36">
            <circle class="track" cx="18" cy="18" r="14"></circle>
            <circle class="prog" id="arc" cx="18" cy="18" r="14" stroke-dasharray="87.96" stroke-dashoffset="87.96"></circle>
          </svg>
          <div class="txt">
            <span class="pct" id="pct">--%</span>
            <span class="lbl" id="lbl">Match</span>
          </div>
        </div>
        <button class="mini-btn" id="prefillPillBtn" title="Fill facts in green & draft open questions in amber">Prefill</button>
      </div>
    `;
    document.body.appendChild(ringHost);
    ringEl = shadow.getElementById('ring');
    ringArc = shadow.getElementById('arc');
    ringPctEl = shadow.getElementById('pct');
    ringLblEl = shadow.getElementById('lbl');

    shadow.getElementById('rescanTrigger').addEventListener('click', (e) => {
      e.stopPropagation();
      currentJobSigScored = '';
      cachedTailorResult = null;
      void initJobIntelligence(true);
    });
    shadow.getElementById('prefillPillBtn').addEventListener('click', async (e) => {
      e.stopPropagation();
      await runInPagePrefill();
    });
  }

  function syncRingVisibility() {
    if (!ringEl) return;
    ringEl.style.opacity = modalOpen || !ringVisible ? '0' : '0.96';
    ringEl.style.pointerEvents = modalOpen || !ringVisible ? 'none' : 'auto';
  }

  function updateRingDisplay(score, label = 'Match') {
    ensureCursorRing();
    if (!ringArc || !ringPctEl) return;
    if (ringEl) ringEl.classList.remove('is-loading');
    const clamped = Math.max(0, Math.min(100, Math.round(score || 0)));
    const circumference = 87.96;
    const offset = circumference - (clamped / 100) * circumference;
    const color = colorForMatch(clamped);
    ringArc.style.stroke = color;
    ringArc.style.strokeDasharray = '87.96';
    ringArc.style.strokeDashoffset = String(offset);
    ringPctEl.textContent = `${clamped}%`;
    ringPctEl.style.color = color;
    if (ringLblEl) ringLblEl.textContent = label;
    ringVisible = true;
    syncRingVisibility();
  }

  function showRingLoading(label = 'Reading JD') {
    ensureCursorRing();
    if (!ringArc || !ringPctEl) return;
    if (ringEl) ringEl.classList.add('is-loading');
    ringArc.style.stroke = '#B7341F';
    ringArc.style.strokeDasharray = '28 88';
    ringArc.style.strokeDashoffset = '0';
    ringPctEl.textContent = 'AI...';
    ringPctEl.style.color = '#B7341F';
    if (ringLblEl) ringLblEl.textContent = label;
    ringVisible = true;
    syncRingVisibility();
  }

  function showRingFallback(label = 'Match', pctText = '--%') {
    ensureCursorRing();
    if (!ringArc || !ringPctEl) return;
    if (ringEl) ringEl.classList.remove('is-loading');
    ringArc.style.stroke = '#5F5E5A';
    ringArc.style.strokeDasharray = '87.96';
    ringArc.style.strokeDashoffset = '60';
    ringPctEl.textContent = pctText;
    ringPctEl.style.color = '#1C1C1E';
    if (ringLblEl) ringLblEl.textContent = label;
    ringVisible = true;
    syncRingVisibility();
  }

  async function ensureProfileLoaded() {
    if (profileCache?.autofill) return profileCache;
    try {
      const profRes = await chrome.runtime.sendMessage({ type: 'WRESUME_GET_PROFILE' });
      if (profRes?.ok && profRes.data?.authenticated) {
        profileCache = profRes.data;
      }
    } catch {
      // Service worker asleep or disconnected
    }
    return profileCache;
  }

  async function runInPagePrefill() {
    const prof = await ensureProfileLoaded();
    if (!prof?.autofill) {
      showOnPageToast('Sign in to WRESUME in this Chrome profile to prefill fields.');
      return null;
    }
    const res = await autofillApplicationFields(prof.autofill);
    const parts = [];
    if (res.factFilled > 0) parts.push(`${res.factFilled} green fact(s)`);
    if (res.draftFilled > 0) parts.push(`${res.draftFilled} amber AI draft(s) below — check before submitting`);
    if (res.skippedSensitiveCount > 0) parts.push(`${res.skippedSensitiveCount} protected field(s) skipped`);
    if (parts.length === 0) {
      showOnPageToast(
        res.hasExternalFrames
          ? 'No matching empty fields here (some portals use locked iframes).'
          : 'No matching empty fields found on this page.',
      );
    } else {
      showOnPageToast(`Prefilled: ${parts.join(' · ')}`);
    }
    return res;
  }

  function notifySidePanelSync(job, fit) {
    chrome.runtime
      .sendMessage({
        type: 'WRESUME_PANEL_SYNC',
        job,
        fit: fit || null,
      })
      .catch(() => {});
  }

  async function initJobIntelligence(forceCheck = false) {
    const job = extractJobContext();
    if (!job.looksLikeJob || job.description.length < 60) {
      if (currentJobSigObserved && job.signature !== currentJobSigObserved) {
        currentJobSigObserved = '';
        currentJobSigScored = '';
        cachedTailorResult = null;
        lastRingState = { score: 0, source: 'local', verdict: '', headline: '' };
        notifySidePanelSync(job, null);
      }
      hideCursorRing();
      return;
    }

    const jobSig = job.signature;
    if (!forceCheck && currentJobSigScored === jobSig) return;
    if (!forceCheck && currentJobSigObserved === jobSig && activeAnalysisSeq > 0) return;

    if (currentJobSigObserved && currentJobSigObserved !== jobSig) {
      cachedTailorResult = null;
      lastRingState = { score: 0, source: 'local', verdict: '', headline: '' };
    }
    currentJobSigObserved = jobSig;

    const seq = ++activeAnalysisSeq;
    // Only show Loading Ring immediately if strong job signals exist; on borderline sites wait for JEV HTML verdict first!
    if (job.signalScore >= 40) {
      lastRingState = {
        loading: true,
        score: 0,
        source: 'ai',
        verdict: 'AI reading JD…',
        headline: 'Holding your % match until the full job description finishes scanning.',
        gaps: [],
      };
      showRingLoading('Reading JD');
      notifySidePanelSync(job, lastRingState);
    }

    try {
      if (job.needsAiGate) {
        const gateRes = await chrome.runtime.sendMessage({
          type: 'WRESUME_CLASSIFY_PAGE',
          job,
        });
        if (seq !== activeAnalysisSeq) return;
        if (gateRes?.ok && gateRes.data?.isJobPage === false) {
          currentJobSigScored = jobSig;
          lastRingState = { score: 0, source: 'local', verdict: '', headline: '' };
          notifySidePanelSync(job, null);
          hideCursorRing();
          return;
        }
        if (job.signalScore < 40) {
          lastRingState = {
            loading: true,
            score: 0,
            source: 'ai',
            verdict: 'AI reading JD…',
            headline: 'Holding your % match until the full job description finishes scanning.',
            gaps: [],
          };
          showRingLoading('Reading JD');
          notifySidePanelSync(job, lastRingState);
        }
      }

      const prof = await ensureProfileLoaded();
      if (seq !== activeAnalysisSeq) return;
      if (!prof) {
        lastRingState = { score: 0, source: 'local', verdict: '', headline: '' };
        notifySidePanelSync(job, null);
        showRingFallback('Sign in', '--%');
        return;
      }

      const fitRes = await chrome.runtime.sendMessage({
        type: 'WRESUME_SCORE_FIT',
        job,
        save: false,
        bypassCache: forceCheck,
      });
      if (seq !== activeAnalysisSeq) return;

      if (fitRes?.ok && fitRes.data?.isJobPage === false) {
        currentJobSigScored = jobSig;
        lastRingState = { score: 0, source: 'local', verdict: '', headline: '' };
        notifySidePanelSync(job, null);
        hideCursorRing();
        return;
      }

      if (fitRes?.ok && typeof fitRes.data?.score === 'number') {
        currentJobSigScored = jobSig;
        lastRingState = {
          loading: false,
          score: fitRes.data.score,
          source: 'ai',
          verdict: fitRes.data.verdict || 'Match estimate',
          headline: fitRes.data.headline || '',
          gaps: fitRes.data.gaps || [],
        };
        updateRingDisplay(fitRes.data.score);
        notifySidePanelSync(job, lastRingState);

        // Pre-cook Super Tailored resume (Best + Last Uploaded + JD) + Cover Letter while reading
        if (fitRes.data.score >= 50 || job.fileInputsCount > 0) {
          chrome.runtime
            .sendMessage({ type: 'WRESUME_PRECOOK_TAILOR', job })
            .then((tailorRes) => {
              if (seq === activeAnalysisSeq && tailorRes?.ok) {
                cachedTailorResult = tailorRes.data;
              }
            })
            .catch(() => {});
        }
      } else {
        lastRingState = { loading: false, score: 0, source: 'local', verdict: '', headline: '' };
        notifySidePanelSync(job, null);
        showRingFallback(fitRes?.status === 401 || !prof ? 'Sign in' : 'Unavailable', '--%');
      }
    } catch {
      if (seq === activeAnalysisSeq) {
        lastRingState = { loading: false, score: 0, source: 'local', verdict: '', headline: '' };
        notifySidePanelSync(job, null);
        showRingFallback('Retry', '--%');
      }
    }
  }

  /* ---------------- 2. FORM PREFILL (GREEN FACTS / AMBER AI DRAFTS / SENSITIVE GUARD) ---------------- */

  function isSensitiveField(hint) {
    return SENSITIVE_FIELD_PATTERNS.some((pat) => hint.includes(pat));
  }

  function formatPhoneClean(rawPhone) {
    const trimmed = String(rawPhone || '').trim();
    if (!trimmed) return '';
    return trimmed.replace(/[^\d+\s()-]/g, '').replace(/\s+/g, ' ');
  }

  function formatDateForInput(rawDate, input) {
    const s = String(rawDate || '').trim();
    if (!s) return '';
    if (input.type === 'month' && /^\d{4}/.test(s)) return `${s.slice(0, 4)}-05`;
    if (input.type === 'date' && /^\d{4}$/.test(s)) return `${s}-05-01`;
    return s;
  }

  function getFieldLabelText(input) {
    const id = input.id;
    let label = '';
    if (id) {
      const labelEl = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (labelEl) label = labelEl.textContent || '';
    }
    const parentLabel = input.closest('label');
    if (parentLabel) label += ' ' + (parentLabel.textContent || '');
    const containerText =
      input.closest('div, fieldset, li')?.querySelector('label, legend, span')?.textContent || '';
    return [
      input.name,
      input.id,
      input.placeholder,
      input.getAttribute('aria-label'),
      input.autocomplete,
      label,
      containerText.slice(0, 80),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
  }

  function setNativeInputValue(input, value) {
    const proto =
      input.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function markFieldTone(input, tone) {
    if (tone === 'green') {
      input.style.borderLeft = '4px solid #3D6B45';
      input.style.backgroundColor = 'rgba(61, 107, 69, 0.06)';
      input.title = 'WRESUME: Filled from your saved facts';
    } else if (tone === 'amber') {
      input.style.borderLeft = '4px solid #8A5A12';
      input.style.backgroundColor = 'rgba(138, 90, 18, 0.08)';
      input.title = 'WRESUME: AI draft — read before sending';
    }
  }

  async function autofillApplicationFields(autofill) {
    const inputs = Array.from(
      document.querySelectorAll(
        'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([disabled]), textarea:not([disabled])',
      ),
    );

    const findLink = (needle) =>
      (autofill.links || []).find(
        (l) =>
          (l.label || '').toLowerCase().includes(needle) ||
          (l.url || '').toLowerCase().includes(needle),
      )?.url || '';

    let factFilled = 0;
    const skippedSensitive = [];
    const openQuestions = [];
    const openQuestionElements = new Map();

    for (const input of inputs) {
      if (input.offsetParent === null) continue;
      if (input.value && input.value.trim().length > 0) continue;

      const hint = getFieldLabelText(input);
      if (isSensitiveField(hint)) {
        skippedSensitive.push(hint.slice(0, 32).trim());
        continue;
      }

      if (
        input.tagName === 'TEXTAREA' ||
        hint.includes('why do you') ||
        hint.includes('about yourself') ||
        hint.includes('cover letter')
      ) {
        const qId = `q_${openQuestions.length}`;
        openQuestions.push({ id: qId, label: hint.slice(0, 160) });
        openQuestionElements.set(qId, input);
        continue;
      }

      let val = '';
      if (hint.includes('first') && hint.includes('name')) {
        val = autofill.firstName || '';
      } else if (hint.includes('last') && hint.includes('name')) {
        val = autofill.lastName || '';
      } else if (
        (hint.includes('full name') ||
          hint.includes('your name') ||
          /(^|\s)name\*?(\s|$)/.test(hint) ||
          hint.includes('_systemfield_name')) &&
        !hint.includes('company') &&
        !hint.includes('user') &&
        !hint.includes('project')
      ) {
        val = autofill.fullName || '';
      } else if (input.type === 'email' || hint.includes('email')) {
        val = (autofill.email || '').trim().toLowerCase();
      } else if (input.type === 'tel' || hint.includes('phone') || hint.includes('mobile')) {
        val = formatPhoneClean(autofill.phone);
      } else if (hint.includes('city') || hint.includes('location')) {
        val = autofill.city || '';
      } else if (hint.includes('linkedin')) {
        val = findLink('linkedin');
      } else if (hint.includes('github')) {
        val = findLink('github');
      } else if (hint.includes('portfolio') || hint.includes('website')) {
        val = findLink('portfolio') || findLink('github');
      } else if (hint.includes('university') || hint.includes('college') || hint.includes('school')) {
        val = autofill.school || '';
      } else if (hint.includes('degree')) {
        val = autofill.degree || '';
      } else if (hint.includes('graduat') && (hint.includes('year') || hint.includes('date'))) {
        val = formatDateForInput(autofill.graduationYear, input);
      } else if (hint.includes('current') && hint.includes('title')) {
        val = autofill.currentTitle || '';
      } else if (hint.includes('current') && hint.includes('company')) {
        val = autofill.currentCompany || '';
      }

      if (val) {
        setNativeInputValue(input, val.trim());
        markFieldTone(input, 'green');
        factFilled += 1;
      }
    }

    let draftFilled = 0;
    if (openQuestions.length > 0) {
      const job = extractJobContext();
      const draftRes = await chrome.runtime.sendMessage({
        type: 'WRESUME_DRAFT_ANSWERS',
        payload: {
          title: job.title,
          company: job.company,
          description: job.description,
          questions: openQuestions,
        },
      });
      const answers = draftRes?.data?.answers || draftRes?.answers || [];
      for (const ans of answers) {
        const el = openQuestionElements.get(ans.id);
        if (el && ans.answer && !el.value) {
          setNativeInputValue(el, ans.answer.trim());
          markFieldTone(el, 'amber');
          draftFilled += 1;
        }
      }
    }

    const iframeCount = document.querySelectorAll('iframe').length;
    return {
      filled: factFilled + draftFilled,
      factFilled,
      draftFilled,
      skippedSensitiveCount: skippedSensitive.length,
      hasExternalFrames: iframeCount > 0,
    };
  }

  /* ---------------- 3. MINI THUMBNAIL + EXPAND READER + 3-RESUME / COVER LETTER POP-UP ---------------- */

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderResumePaperHtml(vault) {
    if (!vault || !vault.basics) {
      return '<div class="paper"><div class="empty-paper">No preview data available yet.</div></div>';
    }
    const b = vault.basics;
    const contact = [b.city, b.email, b.phone].filter(Boolean).join(' · ');
    const eduHtml = (vault.education || [])
      .slice(0, 2)
      .map(
        (e) =>
          `<div class="item"><b>${escHtml(e.institution)}</b> — ${escHtml(e.degree)}${e.field ? ` in ${escHtml(e.field)}` : ''}${e.grade ? ` (${escHtml(e.grade)})` : ''}</div>`,
      )
      .join('');
    const expHtml = (vault.experience || [])
      .slice(0, 3)
      .map(
        (e) =>
          `<div class="item"><b>${escHtml(e.role)}</b> · ${escHtml(e.company)}${
            e.bullets?.[0] ? `<div class="bul">• ${escHtml(e.bullets[0])}</div>` : ''
          }</div>`,
      )
      .join('');
    const projHtml = (vault.projects || [])
      .slice(0, 3)
      .map(
        (p) =>
          `<div class="item"><b>${escHtml(p.title)}</b>${p.stack ? ` <span class="mut">| ${escHtml(p.stack)}</span>` : ''}${
            p.bullets?.[0] ? `<div class="bul">• ${escHtml(p.bullets[0])}</div>` : ''
          }</div>`,
      )
      .join('');
    const skillsList = (vault.skills || []).flatMap((g) => g.items || []).slice(0, 14);

    return `
      <div class="paper">
        <div class="p-name">${escHtml(b.fullName || 'Your Name')}</div>
        ${b.headline ? `<div class="p-role">${escHtml(b.headline)}</div>` : ''}
        ${contact ? `<div class="p-ct">${escHtml(contact)}</div>` : ''}
        <div class="p-rule"></div>
        ${eduHtml ? `<div class="p-sec">EDUCATION</div>${eduHtml}` : ''}
        ${expHtml ? `<div class="p-sec">EXPERIENCE</div>${expHtml}` : ''}
        ${projHtml ? `<div class="p-sec">PROJECTS</div>${projHtml}` : ''}
        ${skillsList.length ? `<div class="p-sec">SKILLS</div><div class="item">${escHtml(skillsList.join(', '))}</div>` : ''}
      </div>
    `;
  }

  function renderCoverLetterPaperHtml(vault, coverLetterText, job) {
    const b = vault?.basics || {};
    const contact = [b.city, b.email, b.phone].filter(Boolean).join(' · ');
    const cleaned = (coverLetterText || '')
      .replace(/^\s*(dear|hello|hi)\s+[^\n,]{1,40},?\s*\n+/i, '')
      .replace(/\n+\s*(regards|sincerely|best|warm regards),?[\s\S]*$/i, '')
      .trim();
    const text = cleaned ||
      `I am writing to express my interest in the ${job?.title || 'open role'} at ${job?.company || 'your team'}. Combining my experience and projects, I am eager to contribute quickly.`;
    const paras = text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => `<p class="cl-p">${escHtml(p)}</p>`)
      .join('');

    return `
      <div class="paper">
        <div class="p-name">${escHtml(b.fullName || 'Applicant')}</div>
        ${b.headline ? `<div class="p-role">${escHtml(b.headline)}</div>` : ''}
        ${contact ? `<div class="p-ct">${escHtml(contact)}</div>` : ''}
        <div class="p-rule"></div>
        <p class="cl-p"><b>Hello Hiring Team,</b></p>
        ${paras}
        <p class="cl-p">Regards,<br/><b>${escHtml(b.fullName || 'Applicant')}</b></p>
      </div>
    `;
  }

  function isCoverLetterField(input) {
    const containerTxt = (
      input.closest('fieldset, section, [class*="upload"], [class*="field"], div')?.textContent || ''
    ).toLowerCase();
    const hint = getFieldLabelText(input);
    return (
      hint.includes('cover letter') ||
      hint.includes('cover_letter') ||
      hint.includes('coverletter') ||
      containerTxt.includes('cover letter')
    );
  }

  function findScopedFileInput(trigger) {
    const forAttr = trigger.getAttribute('for');
    if (forAttr) {
      const byId = document.getElementById(forAttr);
      if (byId instanceof HTMLInputElement && byId.type === 'file') return byId;
    }
    const own = trigger.querySelector('input[type="file"]');
    if (own) return own;
    let node = trigger.parentElement;
    for (let depth = 0; depth < 3 && node; depth += 1) {
      const found = Array.from(node.querySelectorAll('input[type="file"]'));
      if (found.length === 1) return found[0];
      node = node.parentElement;
    }
    return null;
  }

  function injectPdfIntoInput(targetInput, base64, filename, docKind = 'resume') {
    const rawInputs = targetInput
      ? [targetInput]
      : Array.from(document.querySelectorAll('input[type="file"]'));

    const candidates = targetInput
      ? rawInputs
      : rawInputs.filter((inp) => {
          const hint = getFieldLabelText(inp);
          if (hint.includes('photo') || hint.includes('avatar') || hint.includes('image')) return false;
          const isCover = isCoverLetterField(inp);
          return docKind === 'letter' ? isCover : !isCover;
        });

    if (candidates.length === 0) {
      return {
        ok: false,
        attachedCount: 0,
        error:
          docKind === 'letter'
            ? 'No Cover Letter upload field found on this page.'
            : 'No Resume upload field found on this page.',
      };
    }

    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);

    const file = new File(
      [bytes],
      filename || (docKind === 'letter' ? 'WRESUME-Cover-Letter.pdf' : 'WRESUME-Resume.pdf'),
      { type: 'application/pdf', lastModified: Date.now() },
    );

    const resumePreferred =
      !targetInput && docKind === 'resume'
        ? candidates.filter((inp) => {
            const h = getFieldLabelText(inp);
            return h.includes('resume') || h.includes('cv') || h.includes('pdf');
          })
        : [];
    const targets =
      resumePreferred.length > 0
        ? [resumePreferred[0]]
        : !targetInput
          ? [candidates[0]]
          : candidates;

    let attached = 0;
    for (const input of targets) {
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      attached += 1;
    }
    return { ok: true, attachedCount: attached, filename: file.name, docKind };
  }

  function closeUploadPopup(shadowHost) {
    modalOpen = false;
    syncRingVisibility();
    shadowHost?.remove();
  }

  async function openUploadPopup(targetInput, docKind = 'resume') {
    if (modalOpen && document.getElementById('wresume-upload-modal-host')) return;
    modalOpen = true;
    syncRingVisibility();
    interceptedFileInput = targetInput;

    await ensureProfileLoaded();
    const job = extractJobContext();
    const isLetter = docKind === 'letter';

    const host = document.createElement('div');
    host.id = 'wresume-upload-modal-host';
    const shadow = host.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; }
        .backdrop { position: fixed; inset: 0; background: rgba(28,28,30,0.52); z-index: 2147483646; display: flex; align-items: center; justify-content: center; padding: 14px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
        .sheet { width: 100%; max-width: ${isLetter ? '460px' : '740px'}; max-height: 92vh; overflow-y: auto; background: #F7F5F0; color: #1C1C1E; border-radius: 20px; border: 1px solid #E4E0D7; padding: 18px 20px; box-shadow: 0 22px 54px rgba(28,28,30,0.32); }
        .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 12px; }
        .eyebrow { font-size: 10px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: #B7341F; }
        h3 { margin: 2px 0 0; font-size: 17px; font-weight: 700; }
        .sub { margin: 2px 0 0; font-size: 12px; color: #5F5E5A; }
        .close { background: none; border: 0; font-size: 22px; color: #5F5E5A; cursor: pointer; padding: 2px 8px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(205px, 1fr)); gap: 12px; }
        .card { background: #FFFFFF; border: 1.5px solid #E4E0D7; border-radius: 16px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
        .card-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
        .card-title { font-size: 13.5px; font-weight: 700; color: #1C1C1E; }
        .badge { font-size: 10px; font-weight: 600; padding: 2px 7px; border-radius: 999px; background: #EFECE4; color: #1C1C1E; }
        .badge.ok { background: rgba(61,107,69,0.12); color: #3D6B45; }
        .badge.accent { background: rgba(183,52,31,0.12); color: #B7341F; }
        .thumb-btn { position: relative; width: 100%; height: 172px; border: 1px solid #E4E0D7; border-radius: 10px; background: #FFFFFF; overflow: hidden; cursor: zoom-in; padding: 0; text-align: left; }
        .thumb-btn:hover { border-color: #1C1C1E; }
        .thumb-scaler { width: 595px; min-height: 842px; transform: scale(0.32); transform-origin: 0 0; pointer-events: none; }
        .expand-chip { position: absolute; right: 6px; bottom: 6px; font-size: 10px; font-weight: 600; padding: 3px 8px; border-radius: 999px; background: rgba(28,28,30,0.84); color: #F7F5F0; }
        .paper { width: 595px; min-height: 842px; padding: 34px 40px; background: #FFFFFF; color: #1C1C1E; font-size: 12.5px; line-height: 1.44; font-family: Georgia, serif; }
        .p-name { font-size: 23px; font-weight: 700; line-height: 1.15; }
        .p-role { font-size: 13px; color: #B7341F; font-weight: 600; margin-top: 2px; }
        .p-ct { font-size: 11px; color: #5F5E5A; margin-top: 3px; }
        .p-rule { border-top: 1.5px solid #1C1C1E; margin: 10px 0; }
        .p-sec { font-size: 10px; font-weight: 700; letter-spacing: 1.2px; border-bottom: 1px solid #1C1C1E; margin: 10px 0 4px; padding-bottom: 2px; }
        .item { margin-bottom: 4px; }
        .bul { color: #1C1C1E; padding-left: 8px; margin-top: 1px; }
        .mut { color: #5F5E5A; font-weight: 400; }
        .cl-p { margin: 0 0 10px; font-size: 13px; line-height: 1.52; }
        .empty-paper { padding: 30px; color: #5F5E5A; font-size: 14px; text-align: center; }
        .note { font-size: 11.5px; color: #5F5E5A; margin: 0; line-height: 1.38; }
        .leftout { font-size: 10.5px; color: #8A5A12; margin: 0; line-height: 1.35; }
        .use-btn { width: 100%; border: 0; border-radius: 10px; padding: 9px 10px; font-size: 12.5px; font-weight: 600; cursor: pointer; background: #1C1C1E; color: #F7F5F0; }
        .use-btn.primary { background: #B7341F; }
        .use-btn:disabled { opacity: 0.48; cursor: not-allowed; }
        .reader-wrap { display: none; flex-direction: column; gap: 10px; }
        .reader-wrap.open { display: flex; }
        .reader-bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .reader-scroll { max-height: 62vh; overflow: auto; border: 1px solid #E4E0D7; border-radius: 12px; background: #FFFFFF; padding: 6px; }
        .reader-scroll .paper { width: 100%; min-height: auto; padding: 24px 28px; }
        .foot { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; gap: 8px; flex-wrap: wrap; }
        .link-btn { background: none; border: 0; color: #264A73; font-size: 12.5px; font-weight: 600; cursor: pointer; padding: 6px 0; text-decoration: underline; }
        .prefill-btn { border: 1.5px solid #1C1C1E; background: #FFFFFF; color: #1C1C1E; border-radius: 10px; font-size: 12px; font-weight: 600; padding: 7px 12px; cursor: pointer; }
        .prefill-btn:hover { background: #1C1C1E; color: #F7F5F0; }
        .status { font-size: 12px; color: #B7341F; margin-top: 8px; min-height: 16px; }
        @keyframes wrSpin { to { transform: rotate(360deg); } }
        @keyframes wrPulseBar { 0%, 100% { opacity: 0.45; transform: translateX(-20%); } 50% { opacity: 1; transform: translateX(30%); } }
        .wr-spin { display: inline-block; width: 12px; height: 12px; border: 2px solid rgba(183,52,31,0.25); border-top-color: #B7341F; border-radius: 50%; animation: wrSpin 0.75s linear infinite; vertical-align: middle; margin-right: 6px; }
        .wr-bar { height: 4px; width: 100%; background: #E9E6DE; border-radius: 999px; overflow: hidden; margin-top: 6px; }
        .wr-bar > i { display: block; height: 100%; width: 55%; background: #B7341F; border-radius: 999px; animation: wrPulseBar 1.1s ease-in-out infinite; }
      </style>
      <div class="backdrop" id="backdrop">
        <div class="sheet" role="dialog" aria-modal="true">
          <div class="top">
            <div>
              <div class="eyebrow">WRESUME · ${isLetter ? 'Cover Letter Preview' : 'JD Preloaded · 3 Versions'}</div>
              <h3 id="jdTitle">${escHtml(job.title || 'Job Application')}</h3>
              <p class="sub">${escHtml(job.company || job.hostname)}${lastRingState.score ? ` · ${lastRingState.score}% Match` : ''}</p>
            </div>
            <button class="close" id="closeBtn" aria-label="Close">×</button>
          </div>

          <div id="cardsView"></div>
          <div id="readerView" class="reader-wrap"></div>

          <div class="status" id="modalStatus"></div>

          <div class="foot">
            <button class="link-btn" id="nativeBtn">Choose another file</button>
            <div style="display:flex;gap:8px;align-items:center;">
              ${!isLetter ? '<button class="prefill-btn" id="modalLetterBtn">Preview Cover Letter</button>' : ''}
              <button class="prefill-btn" id="modalPrefillBtn">Prefill empty fields</button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(host);

    const cardsView = shadow.getElementById('cardsView');
    const readerView = shadow.getElementById('readerView');
    const statusEl = shadow.getElementById('modalStatus');

    const attachVersion = async (versionId, docOverride = docKind) => {
      statusEl.textContent =
        docOverride === 'letter'
          ? 'Generating Cover Letter PDF in RAM...'
          : 'Generating A4 Resume PDF in RAM...';
      const pdfRes = await chrome.runtime.sendMessage({
        type: 'WRESUME_FETCH_PDF',
        versionId,
        doc: docOverride,
      });
      if (!pdfRes?.ok || !pdfRes.base64) {
        statusEl.textContent = pdfRes?.error || 'Sign in to WRESUME in this Chrome profile first.';
        return;
      }
      const inject = injectPdfIntoInput(
        docOverride === docKind ? interceptedFileInput : null,
        pdfRes.base64,
        pdfRes.filename,
        docOverride,
      );
      if (!inject.ok) {
        statusEl.textContent = inject.error;
        return;
      }
      closeUploadPopup(host);
      showOnPageToast(`Attached "${inject.filename}" straight from browser memory.`);
    };

    const openExpandedReader = (title, html, versionId, docOverride) => {
      cardsView.style.display = 'none';
      readerView.classList.add('open');
      readerView.innerHTML = `
        <div class="reader-bar">
          <button class="prefill-btn" id="readerBackBtn">← Back</button>
          <b style="font-size:13.5px;">${escHtml(title)}</b>
          <button class="use-btn primary" style="width:auto;padding:8px 14px;" id="readerUseBtn" ${!versionId ? 'disabled' : ''}>Attach PDF</button>
        </div>
        <div class="reader-scroll">${html}</div>
      `;
      shadow.getElementById('readerBackBtn').addEventListener('click', () => {
        readerView.classList.remove('open');
        cardsView.style.display = 'block';
      });
      shadow.getElementById('readerUseBtn').addEventListener('click', () => {
        if (versionId) void attachVersion(versionId, docOverride);
      });
    };

    let customCoverApplied = false;
    let letterUiMounted = false;

    const renderCards = (tailorData) => {
      const bestResume = tailorData?.bestResume || profileCache?.bestResume || { versionId: 'base', title: 'Best resume', vault: null };
      const lastUploaded = tailorData?.lastUploaded || profileCache?.lastUploaded || null;
      const tailoredReady = Boolean(tailorData && !tailorData.error && tailorData.versionId);

      if (isLetter) {
        // Never wipe out the user's active guided Cover Letter box if already mounted
        if (letterUiMounted) {
          if (!customCoverApplied && tailorData?.coverLetter) {
            const scalerExisting = shadow.getElementById('letterScaler');
            const badgeExisting = shadow.getElementById('letterStatusBadge');
            const attachExisting = shadow.getElementById('attachLetterCardBtn');
            if (scalerExisting) {
              scalerExisting.innerHTML = renderCoverLetterPaperHtml(bestResume.vault, tailorData.coverLetter, job);
            }
            if (badgeExisting && tailorData.versionId) {
              badgeExisting.textContent = 'Cover Letter PDF';
            }
            if (attachExisting && tailorData.versionId) {
              attachExisting.disabled = false;
              attachExisting.dataset.versionId = tailorData.versionId;
            }
          }
          return;
        }
        letterUiMounted = true;

        const clHtml = renderCoverLetterPaperHtml(
          bestResume.vault,
          tailorData?.coverLetter || '',
          job,
        );
        cardsView.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:10px;">
            <div class="card">
              <div class="card-head">
                <span class="card-title">1. Role Brief &amp; Your Angle</span>
                <button type="button" class="badge accent" id="extExplainBtn" style="border:0;cursor:pointer;">Explain JD in 3 lines</button>
              </div>
              <div id="extBriefBox" style="font-size:11.5px;color:#1C1C1E;line-height:1.45;background:#F7F5F0;padding:9px 10px;border-radius:10px;border:1px solid #E4E0D7;">
                <div><span class="wr-spin"></span><b>Explaining JD in 3 crisp lines...</b></div>
                <div class="wr-bar"><i></i></div>
              </div>
              <textarea id="extThoughtsInput" rows="2" placeholder="Optional: add 1-2 lines on your mind state / project to highlight (avoids generic AI slop)..." style="width:100%;border:1px solid #D8D4CA;border-radius:10px;padding:8px;font-size:12px;font-family:inherit;resize:vertical;"></textarea>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <select id="extCoverTone" style="border:1px solid #D8D4CA;border-radius:8px;padding:5px 8px;font-size:11.5px;background:#FFFFFF;">
                  <option value="concise-direct">Direct Startup (130w)</option>
                  <option value="builder-pitch">Builder Pitch (160w)</option>
                  <option value="executive-formal">Formal Classic</option>
                </select>
                <button type="button" class="use-btn" id="extCraftLetterBtn" style="flex:1;padding:7px 10px;font-size:12px;">
                  ✦ Craft Human Letter
                </button>
              </div>
            </div>

            <div class="card" style="position:relative;">
              <div class="card-head">
                <span class="card-title">2. Cover Letter Preview</span>
                <span class="badge ok" id="letterStatusBadge">${tailoredReady ? 'Cover Letter PDF' : 'Preparing...'}</span>
              </div>
              <div id="letterForgeOverlay" style="display:none;background:#1C1C1E;color:#F7F5F0;padding:9px 11px;border-radius:10px;font-size:11.5px;">
                <div><span class="wr-spin"></span><b>Weaving your thoughts + verified projects into a human letter...</b></div>
                <div class="wr-bar"><i></i></div>
              </div>
              <button type="button" class="thumb-btn" id="expandLetterBtn" title="Tap to expand & read full letter">
                <div class="thumb-scaler" id="letterScaler">${clHtml}</div>
                <span class="expand-chip">Tap to expand</span>
              </button>
              <p class="note" id="letterNote">${
                tailorData?.error
                  ? escHtml(tailorData.error)
                  : 'Written in clear human prose from verified facts + your note.'
              }</p>
              <button type="button" class="use-btn primary" id="attachLetterCardBtn" data-version-id="${escHtml(tailorData?.versionId || '')}" ${!tailoredReady ? 'disabled' : ''}>
                Attach Cover Letter PDF
              </button>
            </div>
          </div>
        `;

        const briefBox = shadow.getElementById('extBriefBox');
        const explainBtn = shadow.getElementById('extExplainBtn');
        const thoughtsEl = shadow.getElementById('extThoughtsInput');
        const toneEl = shadow.getElementById('extCoverTone');
        const craftBtn = shadow.getElementById('extCraftLetterBtn');
        const scalerEl = shadow.getElementById('letterScaler');
        const badgeEl = shadow.getElementById('letterStatusBadge');
        const forgeOverlayEl = shadow.getElementById('letterForgeOverlay');
        const attachBtn = shadow.getElementById('attachLetterCardBtn');
        const noteEl = shadow.getElementById('letterNote');

        const loadBrief = async () => {
          explainBtn.textContent = 'Reading JD...';
          explainBtn.disabled = true;
          briefBox.style.display = 'block';
          briefBox.innerHTML =
            '<div><span class="wr-spin"></span><b>Reading JD &amp; extracting what this team actually cares about...</b></div>' +
            '<div class="wr-bar"><i></i></div>';
          try {
            const res = await chrome.runtime.sendMessage({
              type: 'WRESUME_COVER_GUIDE',
              payload: {
                step: 'analyze',
                jobText: `${job.title || ''}\n${job.company || ''}\n${job.description || ''}`,
              },
            });
            if (res?.ok && Array.isArray(res.data?.roleBrief)) {
              briefBox.innerHTML =
                `<b>What this role wants:</b><br/>` +
                res.data.roleBrief.map((l) => `• ${escHtml(l)}`).join('<br/>') +
                (Array.isArray(res.data.promptQuestions) && res.data.promptQuestions[0]
                  ? `<div style="margin-top:4px;color:#5F5E5A;"><i>Ask yourself: ${escHtml(res.data.promptQuestions[0])}</i></div>`
                  : '');
              if (res.data.suggestedTone) toneEl.value = res.data.suggestedTone;
            } else {
              briefBox.innerHTML = `<span style="color:#8A5A12;">${escHtml(res?.data?.error || 'Could not summarize JD right now — click Explain JD to retry.')}</span>`;
            }
          } catch {
            briefBox.innerHTML = '<span style="color:#8A5A12;">Could not reach AI summarizer — click Explain JD to retry.</span>';
          } finally {
            explainBtn.textContent = 'Explain JD in 3 lines';
            explainBtn.disabled = false;
          }
        };

        explainBtn.addEventListener('click', () => { void loadBrief(); });
        void loadBrief();

        craftBtn.addEventListener('click', async () => {
          craftBtn.disabled = true;
          craftBtn.textContent = 'Writing human letter...';
          forgeOverlayEl.style.display = 'block';
          badgeEl.textContent = 'Crafting...';
          noteEl.textContent = 'Centering your thoughts & matching verified projects...';
          try {
            const currentVid = attachBtn.dataset.versionId || cachedTailorResult?.versionId || null;
            const res = await chrome.runtime.sendMessage({
              type: 'WRESUME_COVER_GUIDE',
              payload: {
                step: 'generate',
                jobText: `${job.title || ''}\n${job.company || ''}\n${job.description || ''}`,
                userThoughts: thoughtsEl.value,
                tone: toneEl.value,
                versionId: currentVid,
              },
            });
            if (res?.ok && res.data?.coverLetter) {
              customCoverApplied = true;
              const nextVid = res.data.versionId || currentVid || '';
              if (!cachedTailorResult) cachedTailorResult = {};
              cachedTailorResult.coverLetter = res.data.coverLetter;
              if (nextVid) cachedTailorResult.versionId = nextVid;
              if (tailorData) {
                tailorData.coverLetter = res.data.coverLetter;
                if (nextVid) tailorData.versionId = nextVid;
              }
              const freshHtml = renderCoverLetterPaperHtml(bestResume.vault, res.data.coverLetter, job);
              scalerEl.innerHTML = freshHtml;
              badgeEl.textContent = 'Updated with your thoughts ✓';
              if (nextVid) {
                attachBtn.dataset.versionId = nextVid;
                attachBtn.disabled = false;
              }
              noteEl.textContent = 'Cover letter rewritten around your exact thoughts! Ready to attach.';
            } else {
              badgeEl.textContent = 'Retry';
              noteEl.textContent = res?.data?.error || res?.error || 'Could not update letter.';
            }
          } finally {
            forgeOverlayEl.style.display = 'none';
            craftBtn.disabled = false;
            craftBtn.textContent = '✦ Craft Human Letter';
          }
        });

        shadow.getElementById('expandLetterBtn').addEventListener('click', () => {
          const activeVid = attachBtn.dataset.versionId || cachedTailorResult?.versionId || tailorData?.versionId;
          const activeText = cachedTailorResult?.coverLetter || tailorData?.coverLetter || '';
          const curHtml = renderCoverLetterPaperHtml(bestResume.vault, activeText, job);
          openExpandedReader('Guided Cover Letter', curHtml, activeVid, 'letter');
        });
        attachBtn.addEventListener('click', () => {
          const activeVid = attachBtn.dataset.versionId || cachedTailorResult?.versionId || tailorData?.versionId;
          if (activeVid) void attachVersion(activeVid, 'letter');
        });
        return;
      }

      const tailoredHtml = renderResumePaperHtml(tailorData?.tailoredVault || bestResume.vault);
      const bestHtml = renderResumePaperHtml(bestResume.vault);
      const uploadedHtml = lastUploaded?.vault
        ? renderResumePaperHtml(lastUploaded.vault)
        : '<div class="paper"><div class="empty-paper">No uploaded resume PDF saved yet. Upload one in WRESUME Resume page.</div></div>';

      cardsView.innerHTML = `
        <div class="grid">
          <div class="card">
            <div class="card-head">
              <span class="card-title">1. Super tailored</span>
              <span class="badge accent">${tailoredReady ? 'For this job' : 'Cooking...'}</span>
            </div>
            <button type="button" class="thumb-btn" id="expSuper" title="Tap to expand">
              <div class="thumb-scaler">${tailoredHtml}</div>
              <span class="expand-chip">Tap to expand</span>
            </button>
            <p class="note">${
              tailoredReady
                ? escHtml(`Best + Last uploaded + JD · ${tailorData.whatChanged || 'Tailored bullets'}`)
                : escHtml(tailorData?.error || 'Combining Best resume + Last uploaded + JD...')
            }</p>
            ${
              Array.isArray(tailorData?.leftOut) && tailorData.leftOut.length > 0
                ? `<p class="leftout">Left out: ${escHtml(tailorData.leftOut.slice(0, 3).join(', '))}</p>`
                : ''
            }
            <button type="button" class="use-btn primary" id="useSuper" ${!tailoredReady ? 'disabled' : ''}>
              Use Super Tailored
            </button>
          </div>

          <div class="card">
            <div class="card-head">
              <span class="card-title">2. Best resume</span>
              <span class="badge ok">80–95% General</span>
            </div>
            <button type="button" class="thumb-btn" id="expBest" title="Tap to expand">
              <div class="thumb-scaler">${bestHtml}</div>
              <span class="expand-chip">Tap to expand</span>
            </button>
            <p class="note">Your enhanced all-purpose resume. Ready instantly from RAM.</p>
            <button type="button" class="use-btn" id="useBest">Use Best Resume</button>
          </div>

          <div class="card">
            <div class="card-head">
              <span class="card-title">3. Last uploaded</span>
              <span class="badge">PDF upload</span>
            </div>
            <button type="button" class="thumb-btn" id="expUploaded" title="Tap to expand">
              <div class="thumb-scaler">${uploadedHtml}</div>
              <span class="expand-chip">Tap to expand</span>
            </button>
            <p class="note">${lastUploaded ? 'Your most recently uploaded PDF snapshot.' : 'No uploaded PDF saved yet.'}</p>
            <button type="button" class="use-btn" id="useUploaded" ${!lastUploaded ? 'disabled' : ''}>Use Last Uploaded</button>
          </div>
        </div>
      `;

      shadow.getElementById('expSuper').addEventListener('click', () => {
        openExpandedReader('Super tailored resume', tailoredHtml, tailorData?.versionId, 'resume');
      });
      shadow.getElementById('useSuper').addEventListener('click', () => {
        if (tailorData?.versionId) void attachVersion(tailorData.versionId, 'resume');
      });
      shadow.getElementById('expBest').addEventListener('click', () => {
        openExpandedReader('Best resume (General)', bestHtml, bestResume.versionId, 'resume');
      });
      shadow.getElementById('useBest').addEventListener('click', () => {
        void attachVersion(bestResume.versionId, 'resume');
      });
      shadow.getElementById('expUploaded').addEventListener('click', () => {
        openExpandedReader('Last uploaded resume', uploadedHtml, lastUploaded?.versionId, 'resume');
      });
      shadow.getElementById('useUploaded').addEventListener('click', () => {
        if (lastUploaded?.versionId) void attachVersion(lastUploaded.versionId, 'resume');
      });
    };

    renderCards(cachedTailorResult);
    if (!cachedTailorResult || cachedTailorResult.error) {
      chrome.runtime
        .sendMessage({ type: 'WRESUME_PRECOOK_TAILOR', job })
        .then((res) => {
          if (res?.ok && res.data) {
            cachedTailorResult = res.data;
            renderCards(res.data);
          } else {
            renderCards({ error: res?.data?.error || res?.error || 'Sign in to WRESUME to cook tailored versions.' });
          }
        })
        .catch(() => renderCards({ error: 'Could not reach WRESUME server.' }));
    }

    const modalLetterBtn = shadow.getElementById('modalLetterBtn');
    if (modalLetterBtn) {
      modalLetterBtn.addEventListener('click', () => {
        const bestVault = cachedTailorResult?.bestResume?.vault || profileCache?.bestResume?.vault;
        const clHtml = renderCoverLetterPaperHtml(bestVault, cachedTailorResult?.coverLetter || '', job);
        openExpandedReader('Tailored Cover Letter', clHtml, cachedTailorResult?.versionId, 'letter');
      });
    }

    shadow.getElementById('modalPrefillBtn').addEventListener('click', async () => {
      closeUploadPopup(host);
      await runInPagePrefill();
    });

    shadow.getElementById('nativeBtn').addEventListener('click', () => {
      const target = interceptedFileInput;
      closeUploadPopup(host);
      if (target) {
        allowNativeDialogOnce = true;
        target.click();
      }
    });

    shadow.getElementById('closeBtn').addEventListener('click', () => closeUploadPopup(host));
    shadow.getElementById('backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'backdrop') closeUploadPopup(host);
    });
  }

  document.addEventListener(
    'click',
    (e) => {
      if (allowNativeDialogOnce) {
        allowNativeDialogOnce = false;
        return;
      }
      const target = e.target;
      if (!(target instanceof Element)) return;

      let detectedDocKind = 'resume';
      let fileInput = target.matches('input[type="file"]') ? target : null;
      if (fileInput) {
        detectedDocKind = isCoverLetterField(fileInput) ? 'letter' : 'resume';
      } else {
        const trigger = target.closest('label, button, [role="button"], .dropzone');
        if (trigger) {
          const btnTxt = (trigger.textContent || '').toLowerCase().trim();
          const skipBtn =
            btnTxt.includes('dropbox') ||
            btnTxt.includes('google drive') ||
            btnTxt.includes('enter manually');
          if (!skipBtn) {
            const container =
              trigger.closest('fieldset, section, [class*="upload"], [class*="field"], div') ||
              trigger.parentElement;
            const groupTxt = (container?.textContent || '').toLowerCase();
            const looksLikeCover =
              /\bcover\s*letter\b/i.test(btnTxt) ||
              (btnTxt === 'attach' && /\bcover\s*letter\b/i.test(groupTxt));
            const isUploadAction =
              !btnTxt.includes('wresume') &&
              (looksLikeCover ||
                /\b(resume|cv|upload)\b/i.test(btnTxt) ||
                (btnTxt === 'attach' && /\b(resume|cv)\b/i.test(groupTxt)));

            if (isUploadAction) {
              detectedDocKind = looksLikeCover ? 'letter' : 'resume';
              fileInput = findScopedFileInput(trigger);
            }
          }
        }
      }

      if (fileInput instanceof HTMLInputElement && fileInput.type === 'file') {
        const hint = getFieldLabelText(fileInput);
        if (hint.includes('photo') || hint.includes('avatar') || hint.includes('image')) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        void openUploadPopup(fileInput, detectedDocKind);
      }
    },
    true,
  );

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'EXTRACT_JOB') {
      const ctx = extractJobContext();
      sendResponse({ ...ctx, cachedMatch: lastRingState });
      return false;
    }
    if (msg?.type === 'AUTOFILL_BASIC' && msg.autofill) {
      autofillApplicationFields(msg.autofill)
        .then((res) => {
          const parts = [];
          if (res.factFilled > 0) parts.push(`${res.factFilled} green fact(s)`);
          if (res.draftFilled > 0) parts.push(`${res.draftFilled} amber AI draft(s) below — check before submitting`);
          if (res.skippedSensitiveCount > 0) parts.push(`${res.skippedSensitiveCount} protected skipped`);
          if (parts.length > 0) showOnPageToast(`Prefilled: ${parts.join(' · ')}`);
          sendResponse(res);
        })
        .catch(() => sendResponse({ filled: 0, error: 'Autofill error' }));
      return true;
    }
    if (msg?.type === 'WRESUME_AUTH_SYNCED' || msg?.type === 'WRESUME_FORCE_RESCAN') {
      if (msg?.type === 'WRESUME_AUTH_SYNCED') profileCache = null;
      currentJobSigObserved = '';
      currentJobSigScored = '';
      cachedTailorResult = null;
      void initJobIntelligence(true);
      return false;
    }
    if (msg?.type === 'WRESUME_FIT_UPDATED' && msg.data && typeof msg.data.score === 'number') {
      const jobNow = extractJobContext();
      currentJobSigObserved = jobNow.signature;
      currentJobSigScored = jobNow.signature;
      lastRingState = {
        score: msg.data.score,
        source: 'ai',
        verdict: msg.data.verdict || 'Match estimate',
        headline: msg.data.headline || '',
        gaps: msg.data.gaps || [],
      };
      updateRingDisplay(msg.data.score);
      return false;
    }
    if (msg?.type === 'ATTACH_RESUME_PDF' && msg.base64) {
      sendResponse(injectPdfIntoInput(null, msg.base64, msg.filename, msg.docKind || 'resume'));
      return false;
    }
    return false;
  });

  setTimeout(() => void initJobIntelligence(), 350);
  let domDebounce = 0;
  const domObserver = new MutationObserver(() => {
    clearTimeout(domDebounce);
    domDebounce = setTimeout(() => void initJobIntelligence(), 550);
  });
  if (document.body) {
    domObserver.observe(document.body, { childList: true, subtree: true });
  }
  // 1-second JEV job watcher: detects URL switches OR same-URL split-pane job changes cleanly
  const watchIntervalId = setInterval(() => {
    const jobNow = extractJobContext();
    if (jobNow.signature !== currentJobSigObserved) {
      void initJobIntelligence();
    }
  }, 1000);

  window.__wresumeCleanup = () => {
    clearInterval(watchIntervalId);
    domObserver.disconnect();
    document.getElementById('wresume-match-ring-host')?.remove();
    document.getElementById('wresume-upload-modal')?.remove();
  };
})();
