(() => {
  const button = document.getElementById('clarity-preference');
  const status = document.getElementById('clarity-status');
  const key = 'clarity:disabled';

  function update() {
    try {
      const disabled = localStorage.getItem(key) === '1';
      button.textContent = disabled ? button.dataset.enable : button.dataset.disable;
      const browserBlocks = navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;
      status.textContent = browserBlocks ? status.dataset.blocked : '';
      button.disabled = false;
    } catch {
      status.textContent = status.dataset.unavailable;
      button.disabled = true;
    }
  }

  button.addEventListener('click', () => {
    try {
      if (localStorage.getItem(key) === '1') {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, '1');
      }
    } catch {
      status.textContent = status.dataset.unavailable;
      button.disabled = true;
      return;
    }
    update();
  });

  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) update();
  });
  window.addEventListener('pageshow', update);
  update();
})();
