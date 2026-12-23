// Runs only on WRESUME web origins so MV3 service workers receive a valid
// bearer token even when Chrome partitions SameSite=Lax localhost cookies.
(function () {
  async function syncExtensionSession() {
    try {
      const res = await fetch('/api/extension/profile', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (data?.authenticated && data?.accessToken) {
        await chrome.runtime.sendMessage({
          type: 'WRESUME_SAVE_TOKEN',
          accessToken: data.accessToken,
          baseUrl: window.location.origin,
        });
      }
    } catch {
      // Extension context may reload while WRESUME stays open
    }
  }

  void syncExtensionSession();
  window.addEventListener('focus', () => {
    void syncExtensionSession();
  });
})();
