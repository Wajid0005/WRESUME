const DEFAULT_BASE_URL = 'http://localhost:3000';

const $ = (id) => document.getElementById(id);

let baseUrl = DEFAULT_BASE_URL;
let profileData = null;
let tabJob = null;

function setStatus(text, kind = 'ok') {
  const el = $('statusMsg');
  if (!text) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = text;
  el.className = `status ${kind === 'err' ? 'err' : 'ok'}`;
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] ?? null;
}

function renderFitBox(fit) {
  if (fit?.loading) {
    $('fitBox').classList.remove('hidden');
    $('fitScore').className = 'score-pill is-loading';
    $('fitScore').innerHTML = '<span class="mini-spinner"></span>Reading JD…';
    $('fitVerdict').textContent = fit.verdict || 'AI scanning job post';
    $('fitHeadline').textContent =
      fit.headline ||
      'Holding your % match until AI reads the full job description.';
    $('fitGaps').classList.add('hidden');
    return;
  }

  if (!fit || typeof fit.score !== 'number' || fit.score <= 0) {
    $('fitBox').classList.add('hidden');
    return;
  }
  $('fitBox').classList.remove('hidden');
  $('fitScore').className = 'score-pill';
  $('fitScore').textContent = `${fit.score}% Match`;
  $('fitVerdict').textContent = fit.verdict || 'Match estimate';
  $('fitHeadline').textContent = fit.headline || '';

  if (Array.isArray(fit.gaps) && fit.gaps.length > 0) {
    $('fitGaps').textContent = `Gaps: ${fit.gaps.join(', ')}`;
    $('fitGaps').classList.remove('hidden');
  } else {
    $('fitGaps').classList.add('hidden');
  }
}

async function readPageContext() {
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url?.startsWith('http')) {
    $('jobTitle').textContent = 'Open a job portal tab';
    $('jobCompany').textContent = '';
    renderFitBox(null);
    return;
  }

  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'EXTRACT_JOB' });
    tabJob = res;
    $('jobTitle').textContent = res.title || 'Active page';
    $('jobCompany').textContent = res.company || res.hostname || '';
    $('portalTag').textContent = res.isKnownPortal
      ? `Job portal · ${res.fileInputsCount || 0} upload box`
      : 'Web page';
    renderFitBox(res.cachedMatch);
  } catch {
    tabJob = {
      url: tab.url,
      title: tab.title || 'Active tab',
      company: '',
      description: '',
    };
    $('jobTitle').textContent = tab.title || 'Refresh tab to read job text';
    $('jobCompany').textContent = 'Reload the page once after installing extension.';
    renderFitBox(null);
  }
}

async function loadSession() {
  setStatus('');
  try {
    const res = await fetch(`${baseUrl}/api/extension/profile`, {
      credentials: 'include',
    });

    if (res.status === 401) {
      profileData = null;
      $('userLine').textContent = 'Not signed in';
      $('authCard').classList.remove('hidden');
      $('mainContent').classList.add('hidden');
      return;
    }

    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Could not load WRESUME profile.');

    profileData = json;
    if (json.accessToken) {
      await chrome.storage.local.set({ wresumeExtToken: json.accessToken }).catch(() => {});
      const tab = await getActiveTab().catch(() => null);
      if (tab?.id) {
        chrome.tabs.sendMessage(tab.id, { type: 'WRESUME_AUTH_SYNCED' }).catch(() => {});
      }
    }
    $('userLine').textContent =
      json.autofill?.fullName || json.autofill?.email || 'Connected';
    $('authCard').classList.add('hidden');
    $('mainContent').classList.remove('hidden');

    const sel = $('versionSelect');
    sel.innerHTML = '';

    const baseOpt = document.createElement('option');
    baseOpt.value = 'base';
    baseOpt.textContent = 'Base Resume (Personal info)';
    sel.appendChild(baseOpt);

    for (const v of json.versions || []) {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = `${v.best ? '★ ' : ''}${v.title} (${v.kind})`;
      if (v.best) opt.selected = true;
      sel.appendChild(opt);
    }
  } catch (err) {
    $('userLine').textContent = 'Server unreachable';
    setStatus(
      err instanceof Error ? err.message : 'Check WRESUME App URL below.',
      'err',
    );
  }
}

async function runFitOrSave(save) {
  await readPageContext();
  if (!tabJob?.description || tabJob.description.length < 30) {
    setStatus('Not enough readable job description on this tab.', 'err');
    return;
  }

  const btn = save ? $('saveBtn') : $('scoreBtn');
  const oldLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = save ? 'Saving...' : 'Scanning...';
  renderFitBox({
    loading: true,
    verdict: 'AI reading JD…',
    headline: 'Calculating your real match score from the job description.',
  });
  setStatus('');

  try {
    const res = await fetch(`${baseUrl}/api/extension/fit`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: tabJob.title,
        company: tabJob.company,
        url: tabJob.url,
        description: tabJob.description,
        save,
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Fit scoring failed.');

    renderFitBox(json);

    setStatus(
      save
        ? `Saved "${tabJob.title}" (${json.score}% Match) to WRESUME Jobs.`
        : `Estimated ${json.score}% Match via ${json.providerUsed}.`,
      'ok',
    );
    const activeTab = await getActiveTab().catch(() => null);
    if (activeTab?.id && typeof json.score === 'number') {
      chrome.tabs
        .sendMessage(activeTab.id, {
          type: 'WRESUME_FIT_UPDATED',
          data: json,
        })
        .catch(() => {});
    }
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Scoring failed.', 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = oldLabel;
  }
}

async function attachPdfDirectly(docKind = 'resume') {
  const tab = await getActiveTab();
  if (!tab?.id) return;

  const isLetter = docKind === 'letter';
  const btn = isLetter ? $('attachLetterBtn') : $('attachPdfBtn');
  const defaultLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = isLetter
    ? 'Drafting Cover Letter PDF...'
    : 'Generating Resume PDF in RAM...';
  setStatus('');

  try {
    let versionId = $('versionSelect').value;

    // For Cover Letter, guide/personalize with user's thoughts or tailor first
    const userThoughts = ($('coverThoughtInput')?.value || '').trim();
    if (isLetter && (!versionId || versionId === 'base')) {
      await readPageContext();
      if (tabJob?.description && tabJob.description.length >= 30) {
        const tailorRes = await fetch(`${baseUrl}/api/extension/tailor`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: tabJob.title,
            company: tabJob.company,
            url: tabJob.url,
            signature: tabJob.signature,
            description: tabJob.description,
          }),
        });
        const tailorJson = await tailorRes.json().catch(() => ({}));
        if (tailorRes.ok && tailorJson.versionId) {
          versionId = tailorJson.versionId;
        }
      }
    }
    if (isLetter && userThoughts && tabJob?.description) {
      btn.textContent = 'Crafting letter from your thoughts...';
      const storedTok = await chrome.storage.local.get(['wresumeExtToken']).catch(() => ({}));
      const guideRes = await fetch(`${baseUrl}/api/resumes/cover-guide`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(storedTok?.wresumeExtToken
            ? { Authorization: `Bearer ${storedTok.wresumeExtToken}` }
            : {}),
        },
        body: JSON.stringify({
          step: 'generate',
          jobText: `${tabJob.title || ''}\n${tabJob.company || ''}\n${tabJob.description}`,
          userThoughts,
          versionId,
        }),
      }).catch(() => null);
      if (guideRes?.ok) {
        const guideJson = await guideRes.json().catch(() => null);
        if (guideJson?.versionId) versionId = guideJson.versionId;
      }
    }

    const params = new URLSearchParams({ versionId });
    if (isLetter) params.set('doc', 'letter');
    const pdfRes = await fetch(
      `${baseUrl}/api/resumes/pdf?${params.toString()}`,
      { credentials: 'include' },
    );
    if (!pdfRes.ok) {
      const errJson = await pdfRes.json().catch(() => ({}));
      throw new Error(errJson.error || `PDF generation failed (${pdfRes.status})`);
    }

    const filename =
      pdfRes.headers.get('X-Resume-Filename') ||
      (isLetter ? 'WRESUME-Cover-Letter.pdf' : 'WRESUME-Resume.pdf');
    const buf = await pdfRes.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);

    const injectRes = await chrome.tabs.sendMessage(tab.id, {
      type: 'ATTACH_RESUME_PDF',
      base64,
      filename,
      docKind,
    });

    if (!injectRes?.ok) {
      throw new Error(injectRes?.error || 'Could not attach PDF to this page.');
    }

    setStatus(
      isLetter
        ? `Attached Cover Letter "${injectRes.filename}" directly in RAM.`
        : `Attached Resume "${injectRes.filename}" (Cover Letter slot untouched).`,
      'ok',
    );
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Attach failed.', 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = defaultLabel;
  }
}

async function autofillFields() {
  const tab = await getActiveTab();
  if (!tab?.id || !profileData?.autofill) return;
  const btn = $('autofillBtn');
  btn.disabled = true;
  btn.textContent = 'Prefilling facts & AI drafts...';
  try {
    const res = await chrome.tabs.sendMessage(tab.id, {
      type: 'AUTOFILL_BASIC',
      autofill: profileData.autofill,
    });
    if (res.filled > 0) {
      const notes = [`${res.factFilled} green fact(s)`];
      if (res.draftFilled > 0) notes.push(`${res.draftFilled} amber AI draft(s) — read carefully`);
      if (res.skippedSensitiveCount > 0) notes.push(`${res.skippedSensitiveCount} protected skipped`);
      if (res.hasExternalFrames) notes.push('check custom/Workday frames manually');
      setStatus(`Prefilled: ${notes.join(' · ')}.`, 'ok');
    } else {
      setStatus('No matching empty fields found on this tab (check Workday/iframe widgets).', 'ok');
    }
  } catch {
    setStatus('Reload this tab first (not supported on LinkedIn).', 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Prefill Form (Facts + AI Drafts)';
  }
}

async function init() {
  const stored = await chrome.storage.local.get(['wresumeBaseUrl']);
  baseUrl = (stored.wresumeBaseUrl || DEFAULT_BASE_URL).replace(/\/$/, '');
  $('serverUrlInput').value = baseUrl;

  await Promise.all([loadSession(), readPageContext()]);
}

$('refreshBtn').addEventListener('click', async () => {
  renderFitBox({
    loading: true,
    verdict: 'AI reading JD…',
    headline: 'Re-scanning current job description with WRESUME AI.',
  });
  const tab = await getActiveTab().catch(() => null);
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'WRESUME_FORCE_RESCAN' }).catch(() => {});
  }
  loadSession();
  readPageContext();
});
$('openLoginBtn').addEventListener('click', () => {
  chrome.tabs.create({ url: `${baseUrl}/login` });
});
$('scoreBtn').addEventListener('click', () => runFitOrSave(false));
$('saveBtn').addEventListener('click', () => runFitOrSave(true));
$('explainJdBtn')?.addEventListener('click', async () => {
  await readPageContext();
  if (!tabJob?.description || tabJob.description.length < 30) {
    setStatus('Open a job page with description first.', 'err');
    return;
  }
  const btn = $('explainJdBtn');
  const briefEl = $('roleBriefText');
  btn.disabled = true;
  btn.textContent = 'Reading...';
  briefEl.textContent = 'Reading JD & extracting what this team actually cares about...';
  briefEl.classList.remove('hidden');
  try {
    const res = await fetch(`${baseUrl}/api/resumes/cover-guide`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        step: 'analyze',
        jobText: `${tabJob.title || ''}\n${tabJob.company || ''}\n${tabJob.description}`,
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Explain failed.');
    briefEl.textContent = (json.roleBrief || []).join(' · ');
  } catch (err) {
    briefEl.classList.add('hidden');
    setStatus(err instanceof Error ? err.message : 'Explain failed.', 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Explain JD';
  }
});
$('attachPdfBtn').addEventListener('click', () => attachPdfDirectly('resume'));
$('attachLetterBtn').addEventListener('click', () => attachPdfDirectly('letter'));
$('autofillBtn').addEventListener('click', autofillFields);
$('saveUrlBtn').addEventListener('click', async () => {
  const val = $('serverUrlInput').value.trim().replace(/\/$/, '');
  if (!val.startsWith('http')) return;
  baseUrl = val;
  await chrome.storage.local.set({ wresumeBaseUrl: baseUrl });
  await loadSession();
  setStatus(`Connected to ${baseUrl}`, 'ok');
});

chrome.tabs.onActivated.addListener(() => {
  readPageContext();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.status === 'complete' || changeInfo.url)) {
    readPageContext();
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== 'WRESUME_PANEL_SYNC') return;
  getActiveTab()
    .then((tab) => {
      if (!tab?.url || !msg.job?.url) return;
      if (msg.job.title) $('jobTitle').textContent = msg.job.title;
      if (msg.job.company || msg.job.hostname) {
        $('jobCompany').textContent = msg.job.company || msg.job.hostname || '';
      }
      if (typeof msg.job.fileInputsCount === 'number') {
        $('portalTag').textContent = msg.job.isKnownPortal
          ? `Job portal · ${msg.job.fileInputsCount} upload box`
          : 'Web page';
      }
      tabJob = msg.job;
      renderFitBox(msg.fit || null);
    })
    .catch(() => {});
});

init();
