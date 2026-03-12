(function () {
  'use strict';

  const patInput = document.getElementById('pat-input');
  const saveBtn  = document.getElementById('save-btn');
  const statusMsg = document.getElementById('status-msg');

  function storageGet(keys) {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.get(keys, resolve);
      } else {
        const result = {};
        keys.forEach(k => {
          const v = localStorage.getItem(k);
          result[k] = v ? JSON.parse(v) : null;
        });
        resolve(result);
      }
    });
  }

  function storageSet(obj) {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.set(obj, resolve);
      } else {
        Object.entries(obj).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v)));
        resolve();
      }
    });
  }

  // Load existing token
  storageGet(['token']).then((data) => {
    if (data.token) patInput.value = data.token;
  });

  saveBtn.addEventListener('click', async () => {
    const token = patInput.value.trim();
    if (!token) return;

    saveBtn.textContent = 'Verifying...';
    saveBtn.disabled = true;
    statusMsg.style.display = 'none';

    try {
      const res = await fetch('https://api.github.com/user', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Invalid token — please check and try again.');
      const user = await res.json();

      await storageSet({ token });
      statusMsg.textContent = `✓ Connected as ${user.login}`;
      statusMsg.className = 'status-msg success';
      statusMsg.style.display = 'block';
    } catch (err) {
      statusMsg.textContent = err.message;
      statusMsg.className = 'status-msg error';
      statusMsg.style.display = 'block';
    } finally {
      saveBtn.textContent = 'Save Token';
      saveBtn.disabled = false;
    }
  });

  patInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveBtn.click();
  });
})();
