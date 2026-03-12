/* ── GitHub Stars Manager — Core Application ─────── */

(function () {
  'use strict';

  // ── Language color map ──
  const LANG_COLORS = {
    JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219',
    Go: '#00ADD8', Rust: '#dea584', Ruby: '#701516', PHP: '#4F5D95', C: '#555555',
    'C++': '#f34b7d', 'C#': '#178600', Swift: '#F05138', Kotlin: '#A97BFF',
    Dart: '#00B4AB', Scala: '#c22d40', Shell: '#89e051', Lua: '#000080',
    HTML: '#e34c26', CSS: '#563d7c', Vue: '#41b883', Svelte: '#ff3e00',
    Elixir: '#6e4a7e', Haskell: '#5e5086', Clojure: '#db5855', R: '#198CE7',
    Julia: '#a270ba', Zig: '#ec915c', Nim: '#ffc200', OCaml: '#3be133',
    Perl: '#0298c3', Objective_C: '#438eff',
  };

  // ── State ──
  let state = {
    token: '',
    repos: [],           // all starred repos
    categories: {},      // { categoryName: [repoFullName, ...] }
    allCategories: [],   // sorted list of category names
    currentCategory: '', // '' = all
    searchQuery: '',
    langFilter: '',
    catFilter: '',
    sortBy: 'starred',
    selectionMode: false,
    selectedRepos: new Set(),
  };

  // ── DOM refs ──
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const authScreen      = $('#auth-screen');
  const appScreen       = $('#app-screen');
  const tokenInput      = $('#token-input');
  const saveTokenBtn    = $('#save-token-btn');
  const authError       = $('#auth-error');
  const toggleTokenVis  = $('#toggle-token-vis');
  const searchInput     = $('#search-input');
  const clearSearch     = $('#clear-search');
  const langFilter      = $('#lang-filter');
  const categoryFilter  = $('#category-filter');
  const sortSelect      = $('#sort-select');
  const categoryBar     = $('#category-bar');
  const repoList        = $('#repo-list');
  const loading         = $('#loading');
  const emptyState      = $('#empty-state');
  const emptyMsg        = $('#empty-msg');
  const starCountBadge  = $('#star-count-badge');
  const refreshBtn      = $('#refresh-btn');
  const settingsBtn     = $('#settings-btn');
  const categoryModal   = $('#category-modal');
  const closeModal      = $('#close-modal');
  const modalRepoName   = $('#modal-repo-name');
  const modalCategories = $('#modal-categories');
  const newCatInput     = $('#new-cat-input');
  const addCatBtn       = $('#add-cat-btn');
  const settingsModal   = $('#settings-modal');
  const closeSettings   = $('#close-settings');
  const settingsToken   = $('#settings-token');
  const settingsSaveBtn = $('#settings-save-btn');
  const logoutBtn       = $('#logout-btn');
  const allCatsList     = $('#all-categories-list');
  const batchBar        = $('#batch-bar');
  const selectAllCb     = $('#select-all-cb');
  const batchCount      = $('#batch-count');
  const batchUnstarBtn  = $('#batch-unstar-btn');
  const batchCancelBtn  = $('#batch-cancel-btn');

  // ── Init ──
  async function init() {
    const data = await chromeStorageGet(['token', 'categories', 'cachedRepos']);
    state.token = data.token || '';
    state.categories = data.categories || {};
    state.allCategories = Object.keys(state.categories).sort();

    if (!state.token) {
      showScreen('auth');
    } else {
      showScreen('app');
      if (data.cachedRepos && data.cachedRepos.length > 0) {
        state.repos = data.cachedRepos;
        onReposLoaded();
      }
      fetchStars();
    }
  }

  function showScreen(name) {
    authScreen.style.display = name === 'auth' ? 'flex' : 'none';
    appScreen.style.display  = name === 'app'  ? 'flex' : 'none';
  }

  // ── Chrome storage helpers ──
  function chromeStorageGet(keys) {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.get(keys, resolve);
      } else {
        // Fallback for dev (non-extension context)
        const result = {};
        keys.forEach(k => {
          const v = localStorage.getItem(k);
          result[k] = v ? JSON.parse(v) : null;
        });
        resolve(result);
      }
    });
  }
  function chromeStorageSet(obj) {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.set(obj, resolve);
      } else {
        Object.entries(obj).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v)));
        resolve();
      }
    });
  }

  // ── GitHub API ──
  async function apiFetch(url, opts = {}) {
    const headers = {
      Accept: 'application/vnd.github.v3.star+json',
      Authorization: `Bearer ${state.token}`,
      ...opts.headers,
    };
    const res = await fetch(url, { ...opts, headers });
    if (res.status === 401) throw new Error('Invalid token');
    if (!res.ok) throw new Error(`GitHub API error: ${res.status}`);
    return res;
  }

  async function fetchStars() {
    loading.style.display = 'flex';
    emptyState.style.display = 'none';
    refreshBtn.classList.add('spinning');

    try {
      let allRepos = [];
      let page = 1;
      let hasMore = true;

      while (hasMore) {
        const res = await apiFetch(
          `https://api.github.com/user/starred?per_page=100&page=${page}&sort=created&direction=desc`
        );
        const data = await res.json();
        if (data.length === 0) {
          hasMore = false;
        } else {
          allRepos = allRepos.concat(
            data.map((item) => ({
              id: item.repo.id,
              fullName: item.repo.full_name,
              name: item.repo.name,
              owner: item.repo.owner.login,
              ownerAvatar: item.repo.owner.avatar_url,
              description: item.repo.description || '',
              language: item.repo.language || '',
              stars: item.repo.stargazers_count,
              forks: item.repo.forks_count,
              url: item.repo.html_url,
              updatedAt: item.repo.updated_at,
              starredAt: item.starred_at,
              topics: item.repo.topics || [],
            }))
          );
          page++;
          if (data.length < 100) hasMore = false;
        }
      }

      state.repos = allRepos;
      await chromeStorageSet({ cachedRepos: allRepos });
      onReposLoaded();
    } catch (err) {
      if (state.repos.length === 0) {
        emptyMsg.textContent = err.message === 'Invalid token'
          ? 'Invalid token — please update in Settings'
          : `Error: ${err.message}`;
        emptyState.style.display = 'flex';
      }
      console.error('Fetch stars error:', err);
    } finally {
      loading.style.display = 'none';
      refreshBtn.classList.remove('spinning');
    }
  }

  async function unstarRepo(fullName) {
    await apiFetch(`https://api.github.com/user/starred/${fullName}`, {
      method: 'DELETE',
      headers: { Accept: 'application/vnd.github.v3+json' },
    });
    state.repos = state.repos.filter((r) => r.fullName !== fullName);
    await chromeStorageSet({ cachedRepos: state.repos });
    // Remove from categories
    for (const cat of Object.keys(state.categories)) {
      state.categories[cat] = state.categories[cat].filter(n => n !== fullName);
    }
    await saveCategories();
    onReposLoaded();
  }

  // ── Repos loaded ──
  function onReposLoaded() {
    starCountBadge.textContent = state.repos.length;
    populateLanguageFilter();
    updateCategoryBar();
    updateCategoryFilter();
    renderRepos();
  }

  // ── Language filter ──
  function populateLanguageFilter() {
    const langs = new Set();
    state.repos.forEach((r) => { if (r.language) langs.add(r.language); });
    const sorted = [...langs].sort();
    langFilter.innerHTML = '<option value="">All Languages</option>';
    sorted.forEach((lang) => {
      const opt = document.createElement('option');
      opt.value = lang;
      opt.textContent = lang;
      langFilter.appendChild(opt);
    });
  }

  // ── Category management ──
  function updateCategoryBar() {
    categoryBar.innerHTML = '';
    const allChip = createCatChip('All', '');
    if (!state.currentCategory) allChip.classList.add('active');
    categoryBar.appendChild(allChip);

    state.allCategories.forEach((cat) => {
      const chip = createCatChip(cat, cat);
      if (state.currentCategory === cat) chip.classList.add('active');
      categoryBar.appendChild(chip);
    });
  }

  function createCatChip(label, value) {
    const btn = document.createElement('button');
    btn.className = 'cat-chip';
    btn.dataset.category = value;
    btn.textContent = label;
    btn.addEventListener('click', () => {
      state.currentCategory = value;
      $$('.cat-chip').forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      renderRepos();
    });
    return btn;
  }

  function updateCategoryFilter() {
    categoryFilter.innerHTML = '<option value="">All Categories</option><option value="__uncategorized__">Uncategorized</option>';
    state.allCategories.forEach((cat) => {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      categoryFilter.appendChild(opt);
    });
  }

  function getRepoCategories(fullName) {
    const cats = [];
    for (const [cat, repos] of Object.entries(state.categories)) {
      if (repos.includes(fullName)) cats.push(cat);
    }
    return cats;
  }

  async function saveCategories() {
    // Clean empty categories
    for (const cat of Object.keys(state.categories)) {
      if (state.categories[cat].length === 0) {
        delete state.categories[cat];
      }
    }
    state.allCategories = Object.keys(state.categories).sort();
    await chromeStorageSet({ categories: state.categories });
    updateCategoryBar();
    updateCategoryFilter();
  }

  // ── Filtering & Sorting ──
  function getFilteredRepos() {
    let repos = [...state.repos];

    // Search
    if (state.searchQuery) {
      const q = state.searchQuery.toLowerCase();
      repos = repos.filter(
        (r) =>
          r.fullName.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          (r.language && r.language.toLowerCase().includes(q)) ||
          r.topics.some(t => t.toLowerCase().includes(q))
      );
    }

    // Language filter
    if (state.langFilter) {
      repos = repos.filter((r) => r.language === state.langFilter);
    }

    // Category filter (from dropdown)
    if (state.catFilter) {
      if (state.catFilter === '__uncategorized__') {
        repos = repos.filter((r) => getRepoCategories(r.fullName).length === 0);
      } else {
        repos = repos.filter((r) =>
          state.categories[state.catFilter] && state.categories[state.catFilter].includes(r.fullName)
        );
      }
    }

    // Category bar selection
    if (state.currentCategory) {
      repos = repos.filter((r) =>
        state.categories[state.currentCategory] && state.categories[state.currentCategory].includes(r.fullName)
      );
    }

    // Sort
    switch (state.sortBy) {
      case 'starred':
        repos.sort((a, b) => new Date(b.starredAt) - new Date(a.starredAt));
        break;
      case 'stars':
        repos.sort((a, b) => b.stars - a.stars);
        break;
      case 'name':
        repos.sort((a, b) => a.fullName.localeCompare(b.fullName));
        break;
      case 'updated':
        repos.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        break;
    }

    return repos;
  }

  // ── Render ──
  function renderRepos() {
    const repos = getFilteredRepos();
    repoList.innerHTML = '';

    if (repos.length === 0) {
      emptyMsg.textContent = state.searchQuery || state.langFilter || state.catFilter || state.currentCategory
        ? 'No repositories match your filters'
        : 'No starred repositories found';
      emptyState.style.display = 'flex';
      return;
    }

    emptyState.style.display = 'none';

    repos.forEach((repo, index) => {
      const card = document.createElement('div');
      card.className = 'repo-card' + (state.selectionMode ? ' selectable' : '');
      if (state.selectedRepos.has(repo.fullName)) card.classList.add('selected');
      card.style.animationDelay = `${Math.min(index * 0.03, 0.3)}s`;
      card.dataset.repo = repo.fullName;

      const categories = getRepoCategories(repo.fullName);
      const langColor = LANG_COLORS[repo.language] || '#8b949e';

      const checkboxHtml = state.selectionMode
        ? `<label class="card-checkbox-wrap" data-role="cb"><input type="checkbox" ${state.selectedRepos.has(repo.fullName) ? 'checked' : ''}><span class="custom-cb"></span></label>`
        : '';

      card.innerHTML = `
        ${checkboxHtml}
        <div class="repo-card-header">
          <div class="repo-card-info">
            <span class="repo-owner">${escHtml(repo.owner)}</span>
            <a class="repo-name" href="${escHtml(repo.url)}" target="_blank" title="${escHtml(repo.fullName)}">${escHtml(repo.name)}</a>
          </div>
          <div class="repo-card-actions">
            <button class="cat-btn" data-repo="${escHtml(repo.fullName)}" title="Manage categories">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
            </button>
            <button class="star-btn starred" data-repo="${escHtml(repo.fullName)}" title="Unstar">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1"><path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z"/></svg>
            </button>
          </div>
        </div>
        ${repo.description ? `<p class="repo-desc">${escHtml(repo.description)}</p>` : ''}
        <div class="repo-meta">
          ${repo.language ? `<span class="meta-item"><span class="lang-dot" style="background:${langColor}"></span>${escHtml(repo.language)}</span>` : ''}
          <span class="meta-item">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z"/></svg>
            ${formatNumber(repo.stars)}
          </span>
          <span class="meta-item">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 18V6l10 6-10 6z"/></svg>
            ${formatNumber(repo.forks)}
          </span>
        </div>
        ${categories.length > 0 ? `
          <div class="repo-card-tags">
            ${categories.map(c => `<span class="repo-tag">${escHtml(c)}</span>`).join('')}
          </div>
        ` : ''}
      `;

      // Event: category button
      card.querySelector('.cat-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        openCategoryModal(repo.fullName);
      });

      // Event: unstar button
      card.querySelector('.star-btn').addEventListener('click', async (e) => {
        e.stopPropagation();
        const btn = e.currentTarget;
        if (confirm(`Unstar ${repo.fullName}?`)) {
          btn.disabled = true;
          try {
            await unstarRepo(repo.fullName);
          } catch (err) {
            alert('Failed to unstar: ' + err.message);
          } finally {
            btn.disabled = false;
          }
        }
      });

      // In selection mode, clicking the card toggles its selection
      if (state.selectionMode) {
        // Checkbox has its own change handler — prevent double-toggle
        const cbWrap = card.querySelector('.card-checkbox-wrap');
        if (cbWrap) {
          cbWrap.addEventListener('click', (e) => e.stopPropagation());
          cbWrap.querySelector('input').addEventListener('change', () => {
            toggleSelection(repo.fullName);
          });
        }
        card.addEventListener('click', (e) => {
          if (e.target.closest('a') || e.target.closest('.cat-btn') || e.target.closest('.star-btn')) return;
          toggleSelection(repo.fullName);
        });
      }

      // Right-click to enter selection mode
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!state.selectionMode) {
          enterSelectionMode();
          toggleSelection(repo.fullName);
        }
      });

      repoList.appendChild(card);
    });

    updateBatchBar();
  }

  // ── Batch selection ──
  function enterSelectionMode() {
    state.selectionMode = true;
    state.selectedRepos.clear();
    batchBar.style.display = 'flex';
    renderRepos();
  }

  function exitSelectionMode() {
    state.selectionMode = false;
    state.selectedRepos.clear();
    batchBar.style.display = 'none';
    selectAllCb.checked = false;
    renderRepos();
  }

  function toggleSelection(fullName) {
    if (state.selectedRepos.has(fullName)) {
      state.selectedRepos.delete(fullName);
    } else {
      state.selectedRepos.add(fullName);
    }
    // Update card UI without full re-render
    const card = repoList.querySelector(`.repo-card[data-repo="${CSS.escape(fullName)}"]`);
    if (card) {
      card.classList.toggle('selected', state.selectedRepos.has(fullName));
      const cb = card.querySelector('.card-checkbox-wrap input');
      if (cb) cb.checked = state.selectedRepos.has(fullName);
    }
    updateBatchBar();
  }

  function updateBatchBar() {
    if (!state.selectionMode) return;
    const count = state.selectedRepos.size;
    batchCount.textContent = `${count} selected`;
    batchUnstarBtn.disabled = count === 0;
    // Update select-all state
    const visibleRepos = getFilteredRepos();
    selectAllCb.checked = visibleRepos.length > 0 && visibleRepos.every(r => state.selectedRepos.has(r.fullName));
  }

  async function batchUnstar() {
    const names = [...state.selectedRepos];
    if (names.length === 0) return;
    if (!confirm(`Unstar ${names.length} repositories?`)) return;

    // Show progress overlay
    const overlay = document.createElement('div');
    overlay.className = 'batch-progress';
    overlay.innerHTML = `
      <div class="spinner"></div>
      <p>Unstarring repositories...</p>
      <span class="progress-detail">0 / ${names.length}</span>
    `;
    document.body.appendChild(overlay);
    const detail = overlay.querySelector('.progress-detail');

    let completed = 0;
    let errors = 0;

    for (const name of names) {
      try {
        await apiFetch(`https://api.github.com/user/starred/${name}`, {
          method: 'DELETE',
          headers: { Accept: 'application/vnd.github.v3+json' },
        });
        state.repos = state.repos.filter(r => r.fullName !== name);
        // Remove from categories
        for (const cat of Object.keys(state.categories)) {
          state.categories[cat] = state.categories[cat].filter(n => n !== name);
        }
      } catch (err) {
        errors++;
        console.error(`Failed to unstar ${name}:`, err);
      }
      completed++;
      detail.textContent = `${completed} / ${names.length}${errors ? ` (${errors} failed)` : ''}`;
    }

    await chromeStorageSet({ cachedRepos: state.repos });
    await saveCategories();
    overlay.remove();
    exitSelectionMode();
    onReposLoaded();

    if (errors > 0) {
      alert(`Completed with ${errors} error(s).`);
    }
  }

  // ── Category modal ──
  let currentModalRepo = '';

  function openCategoryModal(fullName) {
    currentModalRepo = fullName;
    modalRepoName.textContent = fullName;

    const repoCats = getRepoCategories(fullName);

    modalCategories.innerHTML = '';
    state.allCategories.forEach((cat) => {
      const chip = document.createElement('button');
      chip.className = 'modal-cat-chip' + (repoCats.includes(cat) ? ' selected' : '');
      chip.textContent = cat;
      chip.addEventListener('click', () => {
        toggleRepoCategory(fullName, cat);
        chip.classList.toggle('selected');
      });
      modalCategories.appendChild(chip);
    });

    newCatInput.value = '';
    categoryModal.style.display = 'flex';
  }

  async function toggleRepoCategory(fullName, cat) {
    if (!state.categories[cat]) state.categories[cat] = [];
    const idx = state.categories[cat].indexOf(fullName);
    if (idx >= 0) {
      state.categories[cat].splice(idx, 1);
    } else {
      state.categories[cat].push(fullName);
    }
    await saveCategories();
    renderRepos();
  }

  async function addNewCategory() {
    const name = newCatInput.value.trim();
    if (!name) return;
    if (state.allCategories.includes(name)) {
      newCatInput.value = '';
      return;
    }
    state.categories[name] = [];
    if (currentModalRepo) {
      state.categories[name].push(currentModalRepo);
    }
    await saveCategories();
    // Re-open the modal to refresh
    if (currentModalRepo) openCategoryModal(currentModalRepo);
    renderRepos();
  }

  // ── Settings modal ──
  function openSettings() {
    settingsToken.value = state.token;
    renderAllCategoriesList();
    settingsModal.style.display = 'flex';
  }

  function renderAllCategoriesList() {
    allCatsList.innerHTML = '';
    if (state.allCategories.length === 0) {
      allCatsList.innerHTML = '<span style="color:var(--text-muted);font-size:11px;">No categories yet</span>';
      return;
    }
    state.allCategories.forEach((cat) => {
      const item = document.createElement('span');
      item.className = 'all-cat-item';
      item.innerHTML = `${escHtml(cat)} <button class="del-cat" title="Delete category">&times;</button>`;
      item.querySelector('.del-cat').addEventListener('click', async () => {
        if (confirm(`Delete category "${cat}"?`)) {
          delete state.categories[cat];
          await saveCategories();
          renderAllCategoriesList();
          renderRepos();
        }
      });
      allCatsList.appendChild(item);
    });
  }

  // ── Utilities ──
  function escHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
  function formatNumber(n) {
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  // ── Event listeners ──
  // Auth
  saveTokenBtn.addEventListener('click', async () => {
    const token = tokenInput.value.trim();
    if (!token) return;
    saveTokenBtn.textContent = 'Connecting...';
    saveTokenBtn.disabled = true;
    authError.style.display = 'none';

    try {
      const res = await fetch('https://api.github.com/user', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Invalid token');
      state.token = token;
      await chromeStorageSet({ token });
      showScreen('app');
      fetchStars();
    } catch (err) {
      authError.textContent = err.message;
      authError.style.display = 'block';
    } finally {
      saveTokenBtn.textContent = 'Connect to GitHub';
      saveTokenBtn.disabled = false;
    }
  });

  toggleTokenVis.addEventListener('click', () => {
    tokenInput.type = tokenInput.type === 'password' ? 'text' : 'password';
  });

  tokenInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveTokenBtn.click();
  });

  // Search
  let searchTimeout;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimeout);
    clearSearch.style.display = searchInput.value ? 'flex' : 'none';
    searchTimeout = setTimeout(() => {
      state.searchQuery = searchInput.value.trim();
      renderRepos();
    }, 200);
  });
  clearSearch.addEventListener('click', () => {
    searchInput.value = '';
    clearSearch.style.display = 'none';
    state.searchQuery = '';
    renderRepos();
  });

  // Filters
  langFilter.addEventListener('change', () => {
    state.langFilter = langFilter.value;
    renderRepos();
  });
  categoryFilter.addEventListener('change', () => {
    state.catFilter = categoryFilter.value;
    renderRepos();
  });
  sortSelect.addEventListener('change', () => {
    state.sortBy = sortSelect.value;
    renderRepos();
  });

  // Refresh
  refreshBtn.addEventListener('click', () => {
    fetchStars();
  });

  // Select mode toggle
  const selectModeBtn = $('#select-mode-btn');
  selectModeBtn.addEventListener('click', () => {
    if (state.selectionMode) {
      exitSelectionMode();
    } else {
      enterSelectionMode();
    }
  });
  // Settings
  settingsBtn.addEventListener('click', openSettings);
  closeSettings.addEventListener('click', () => {
    settingsModal.style.display = 'none';
  });
  settingsSaveBtn.addEventListener('click', async () => {
    const t = settingsToken.value.trim();
    if (!t) return;
    state.token = t;
    await chromeStorageSet({ token: t });
    settingsModal.style.display = 'none';
    fetchStars();
  });
  logoutBtn.addEventListener('click', async () => {
    state.token = '';
    state.repos = [];
    await chromeStorageSet({ token: '', cachedRepos: [] });
    settingsModal.style.display = 'none';
    showScreen('auth');
  });

  // Category modal
  closeModal.addEventListener('click', () => {
    categoryModal.style.display = 'none';
  });
  addCatBtn.addEventListener('click', addNewCategory);
  newCatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addNewCategory();
  });

  // Close modals on overlay click
  categoryModal.addEventListener('click', (e) => {
    if (e.target === categoryModal) categoryModal.style.display = 'none';
  });
  settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) settingsModal.style.display = 'none';
  });

  // Batch selection
  batchCancelBtn.addEventListener('click', exitSelectionMode);
  selectAllCb.addEventListener('change', () => {
    const visibleRepos = getFilteredRepos();
    if (selectAllCb.checked) {
      visibleRepos.forEach(r => state.selectedRepos.add(r.fullName));
    } else {
      visibleRepos.forEach(r => state.selectedRepos.delete(r.fullName));
    }
    renderRepos();
  });
  batchUnstarBtn.addEventListener('click', batchUnstar);

  // ── Boot ──
  init();
})();
