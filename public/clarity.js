(() => {
  if (location.origin !== 'https://md2xarticle.com') return;
  const id = document.currentScript?.dataset.clarityId;
  if (!id || !/^[a-z0-9]+$/i.test(id) || window.clarity) return;

  const preferenceKey = 'clarity:disabled';
  function isDisabled() {
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true) {
      return true;
    }
    try {
      return localStorage.getItem(preferenceKey) === '1';
    } catch {
      // If the browser hides the saved choice, do not begin collecting data.
      return true;
    }
  }

  if (isDisabled()) return;
  // Do not infer cookie consent from the default analytics setting.
  window.clarity = (...args) => (window.clarity.q ||= []).push(args);
  window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });

  const tag = document.createElement('script');
  tag.async = true;
  tag.referrerPolicy = 'no-referrer';
  tag.src = 'https://www.clarity.ms/tag/' + id;
  document.head.append(tag);

  // Stop the tracker in other open tabs and in pages restored from history.
  window.addEventListener('storage', (event) => {
    if (event.key === preferenceKey && isDisabled()) location.reload();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && isDisabled()) location.reload();
  });
})();
