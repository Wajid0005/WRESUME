const DEFAULT_BASE_URL = 'http://localhost:3000';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const inflightRequests = new Map();

async function getBaseUrl() {
  const stored = await chrome.storage.local.get(['wresumeBaseUrl']);
  return (stored.wresumeBaseUrl || DEFAULT_BASE_URL).replace(/\/$/, '');
}

function canonicalJobUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const keepParams = new URLSearchParams();
    const sortedKeys = Array.from(u.searchParams.keys()).sort();
    for (const k of sortedKeys) {
      if (/^(utm_|fbclid|gclid|trk|ref|source|gh_src)/i.test(k)) continue;
      const val = u.searchParams.get(k);
      if (val) keepParams.set(k, val);
    }
    const qs = keepParams.toString();
    const hash = u.hash && u.hash.startsWith('#/') ? u.hash.split('?')[0] : '';
    return `${u.origin}${u.pathname}`.replace(/\/$/, '') + (qs ? `?${qs}` : '') + hash;
  } catch {
    return (rawUrl || '').split('#')[0];
  }
}

async function getAuthHeaders() {
  const stored = await chrome.storage.local.get(['wresumeExtToken']);
  return stored.wresumeExtToken
    ? { Authorization: `Bearer ${stored.wresumeExtToken}` }
    : {};
}

async function apiJson(path, options = {}) {
  const baseUrl = await getBaseUrl();
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    credentials: 'include',
    headers: {
      ...authHeaders,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && authHeaders.Authorization) {
    await chrome.storage.local.remove(['wresumeExtToken']).catch(() => {});
  }
  return { ok: res.ok, status: res.status, data };
}

async function getCachedOrRun(cacheKey, fetcher, bypassCache = false) {
  const now = Date.now();
  if (!bypassCache) {
    const stored = await chrome.storage.local.get([cacheKey]);
    const hit = stored[cacheKey];
    if (hit && hit.ts && now - hit.ts < CACHE_TTL_MS && hit.payload) {
      return { ...hit.payload, cached: true };
    }
  } else {
    await chrome.storage.local.remove([cacheKey]).catch(() => {});
  }

  if (!bypassCache && inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey);
  }

  const p = (async () => {
    try {
      const payload = await fetcher();
      if (payload && !payload.error) {
        await chrome.storage.local.set({ [cacheKey]: { ts: Date.now(), payload } });
      }
      return payload;
    } finally {
      inflightRequests.delete(cacheKey);
    }
  })();

  inflightRequests.set(cacheKey, p);
  return p;
}

async function fetchPdfBase64(versionId, docType = 'resume') {
  const baseUrl = await getBaseUrl();
  const authHeaders = await getAuthHeaders();
  const params = new URLSearchParams();
  if (versionId) params.set('versionId', versionId);
  if (docType === 'letter') params.set('doc', 'letter');
  const q = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${baseUrl}/api/resumes/pdf${q}`, {
    credentials: 'include',
    headers: authHeaders,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || `PDF error (${res.status})` };
  }
  const filename =
    res.headers.get('X-Resume-Filename') ||
    (docType === 'letter' ? 'WRESUME-Cover-Letter.pdf' : 'WRESUME-Resume.pdf');
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return { ok: true, base64: btoa(binary), filename };
}

chrome.runtime.onInstalled.addListener(async () => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
  // Clear stale cached scores/tailors when the extension installs or updates
  try {
    const all = await chrome.storage.local.get(null);
    const staleKeys = Object.keys(all || {}).filter(
      (k) =>
        k.startsWith('wresume_fit::') ||
        k.startsWith('wresume_gate::') ||
        k.startsWith('wresume_tailor::'),
    );
    if (staleKeys.length > 0) {
      await chrome.storage.local.remove(staleKeys);
    }
  } catch {
    // Ignore storage cleanup error
  }

  // Re-inject fresh content/bridge scripts into already-open tabs so frozen old rings disappear immediately
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab.id || !tab.url || !tab.url.startsWith('http')) continue;
      if (
        tab.url.startsWith('http://localhost:3000') ||
        tab.url.includes('.vercel.app')
      ) {
        chrome.scripting
          .executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] })
          .catch(() => {});
      } else {
        chrome.scripting
          .executeScript({ target: { tabId: tab.id }, files: ['content.js'] })
          .catch(() => {});
      }
    }
  } catch {
    // Ignore tab injection permissions
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'OPEN_SIDE_PANEL' && sender.tab?.id) {
    if (chrome.sidePanel?.open) {
      chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === 'WRESUME_SAVE_TOKEN' && message.accessToken) {
    const patch = { wresumeExtToken: message.accessToken };
    if (message.baseUrl && String(message.baseUrl).startsWith('http')) {
      patch.wresumeBaseUrl = String(message.baseUrl).replace(/\/$/, '');
    }
    chrome.storage.local
      .set(patch)
      .then(() => chrome.tabs.query({}))
      .then((tabs) => {
        for (const tab of tabs) {
          if (tab.id && tab.url?.startsWith('http')) {
            chrome.tabs.sendMessage(tab.id, { type: 'WRESUME_AUTH_SYNCED' }).catch(() => {});
          }
        }
        sendResponse({ ok: true });
      })
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'WRESUME_GET_PROFILE') {
    apiJson('/api/extension/profile')
      .then(async (res) => {
        if (res.ok && res.data?.accessToken) {
          await chrome.storage.local.set({ wresumeExtToken: res.data.accessToken }).catch(() => {});
        }
        sendResponse(res);
      })
      .catch((err) => sendResponse({ ok: false, status: 0, error: String(err) }));
    return true;
  }

  if (message?.type === 'WRESUME_CLASSIFY_PAGE') {
    const job = message.job || {};
    const cacheId = job.signature || canonicalJobUrl(job.url);
    const urlKey = `wresume_gate::${cacheId}`;
    getCachedOrRun(urlKey, async () => {
      const res = await apiJson('/api/extension/classify-page', {
        method: 'POST',
        body: {
          url: job.url,
          title: job.title,
          hostname: job.hostname,
          description: (job.description || '').slice(0, 1400),
          htmlSnippet: (job.htmlSnippet || '').slice(0, 2200),
          hasFileInput: (job.fileInputsCount || 0) > 0,
          formFieldCount: job.formFieldCount || 0,
        },
      });
      if (!res.ok) return { error: res.data?.error || 'Gate check failed' };
      return res.data;
    })
      .then((data) => sendResponse({ ok: !data?.error, data }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message?.type === 'WRESUME_SCORE_FIT') {
    const job = message.job || {};
    const cacheId = job.signature || canonicalJobUrl(job.url);
    const urlKey = `wresume_fit::${cacheId}`;
    getCachedOrRun(
      urlKey,
      async () => {
        const res = await apiJson('/api/extension/fit', {
          method: 'POST',
          body: {
            title: job.title,
            company: job.company,
            url: job.url,
            hostname: job.hostname,
            hasFileInput: (job.fileInputsCount || 0) > 0,
            formFieldCount: job.formFieldCount || 0,
            htmlSnippet: (job.htmlSnippet || '').slice(0, 2200),
            description: job.description,
            save: Boolean(message.save),
          },
        });
        if (!res.ok) return { error: res.data?.error || 'Fit check failed' };
        return res.data;
      },
      Boolean(message.bypassCache),
    )
      .then((data) => sendResponse({ ok: !data?.error, data }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message?.type === 'WRESUME_COVER_GUIDE') {
    apiJson('/api/resumes/cover-guide', {
      method: 'POST',
      body: message.payload,
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message?.type === 'WRESUME_PRECOOK_TAILOR') {
    const job = message.job || {};
    const cacheId = job.signature || canonicalJobUrl(job.url);
    const urlKey = `wresume_tailor::${cacheId}`;
    getCachedOrRun(urlKey, async () => {
      const res = await apiJson('/api/extension/tailor', {
        method: 'POST',
        body: {
          title: job.title,
          company: job.company,
          url: job.url,
          signature: job.signature || cacheId,
          description: job.description,
        },
      });
      if (!res.ok) return { error: res.data?.error || 'Tailor failed' };
      return res.data;
    })
      .then((data) => sendResponse({ ok: !data?.error, data }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message?.type === 'WRESUME_DRAFT_ANSWERS') {
    apiJson('/api/extension/draft-answers', {
      method: 'POST',
      body: message.payload,
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message?.type === 'WRESUME_FETCH_PDF') {
    fetchPdfBase64(message.versionId, message.doc)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  return false;
});
