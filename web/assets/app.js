// Shared ReDrama API client, JWT auth gate, localStorage resume sync, and M3 shell helpers

const STORAGE_KEYS = {
  token: 'redrama_token',
  user: 'redrama_user',
  localProgress: 'redrama_local_progress',
};

export function getAuthToken() {
  return localStorage.getItem(STORAGE_KEYS.token) || '';
}

export function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.user) || 'null');
  } catch {
    return null;
  }
}

export function setAuthSession(token, user) {
  if (token && user) {
    localStorage.setItem(STORAGE_KEYS.token, token);
    localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
  } else {
    localStorage.removeItem(STORAGE_KEYS.token);
    localStorage.removeItem(STORAGE_KEYS.user);
  }
}

export function isOwnerSession(user = getCurrentUser()) {
  return Boolean(user && user.isOwner && user.role === 'owner');
}

export function resolveStreamUrl(url) {
  if (!url) return '';
  if (url.startsWith('/api/stream/')) {
    const token = getAuthToken();
    if (token) {
      const sep = url.includes('?') ? '&' : '?';
      return `${url}${sep}token=${encodeURIComponent(token)}`;
    }
  }
  return url;
}

export async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getAuthToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json()
    : await res.text();

  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && data.error) ||
      `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

// Verify active JWT session for protected web pages
export async function requireWebAuth({ ownerOnly = false } = {}) {
  const token = getAuthToken();
  const nextPath = `${window.location.pathname}${window.location.search}`;
  if (!token) {
    window.location.replace(`/login?next=${encodeURIComponent(nextPath)}`);
    return null;
  }

  try {
    const data = await apiFetch('/api/auth/me');
    const user = data.user;
    setAuthSession(token, user);
    if (ownerOnly && !isOwnerSession(user)) {
      return { forbidden: true, user };
    }
    return user;
  } catch (err) {
    if (err.status === 401) {
      setAuthSession(null, null);
      window.location.replace(`/login?next=${encodeURIComponent(nextPath)}`);
      return null;
    }
    throw err;
  }
}

export function getLocalProgressMap() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.localProgress) || '{}');
  } catch {
    return {};
  }
}

export function saveLocalProgress(seriesId, episodeId, positionSeconds, extra = {}) {
  const map = getLocalProgressMap();
  map[String(seriesId)] = {
    series_id: Number(seriesId),
    episode_id: Number(episodeId),
    position_seconds: Number(positionSeconds) || 0,
    updated_at: new Date().toISOString(),
    ...extra,
  };
  localStorage.setItem(STORAGE_KEYS.localProgress, JSON.stringify(map));
}

export async function persistProgress({
  seriesId,
  episodeId,
  positionSeconds,
  episodeNumber,
  seriesSlug,
  seriesTitle,
  seriesCoverUrl,
  durationSeconds,
}) {
  saveLocalProgress(seriesId, episodeId, positionSeconds, {
    episode_number: episodeNumber,
    series_slug: seriesSlug,
    series_title: seriesTitle,
    series_cover_url: seriesCoverUrl,
    duration_seconds: durationSeconds,
  });

  try {
    await apiFetch('/api/progress', {
      method: 'POST',
      body: JSON.stringify({
        series_id: seriesId,
        episode_id: episodeId,
        position_seconds: Math.round(positionSeconds * 10) / 10,
      }),
    });
  } catch {
    // Offline or transient error
  }
}

export function formatViews(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return 'Pending build';
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${b} B`;
}

export function showSnackbar(message) {
  let el = document.getElementById('m3-snackbar');
  if (!el) {
    el = document.createElement('div');
    el.id = 'm3-snackbar';
    el.className = 'snackbar';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), 2800);
}

export function enableDialogLightDismiss() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    if (dialog.dataset.lightDismissBound) continue;
    dialog.dataset.lightDismissBound = '1';
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

export async function hydrateBranding() {
  try {
    const cfg = await apiFetch('/api/config');
    if (cfg?.appName) {
      for (const el of document.querySelectorAll('[data-app-name]')) {
        el.textContent = cfg.appName;
      }
      if (document.title.includes('ReDrama')) {
        document.title = document.title.replace(/ReDrama/g, cfg.appName);
      }
    }
    return cfg;
  } catch {
    return { appName: 'ReDrama' };
  }
}

export function renderAccountModal() {
  const user = getCurrentUser();
  if (!user) {
    window.location.href = '/login';
    return;
  }

  let dialog = document.getElementById('account-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'account-dialog';
    dialog.className = 'm3-dialog';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-labelledby', 'account-dialog-title');

    dialog.innerHTML = `
      <div class="dialog-head">
        <h1 id="account-dialog-title">Account</h1>
        <button type="button" class="icon-btn" id="account-close-btn" aria-label="Close">
          <span class="ms">close</span>
        </button>
      </div>
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="chip-row" id="account-role-badges"></div>
        <p id="account-summary" style="margin:0;color:var(--md-sys-color-on-surface-variant)"></p>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:8px">
          <a href="/admin" class="btn btn-tonal" id="account-admin-link" hidden>Admin Center</a>
          <button type="button" class="btn btn-outlined" id="account-logout-btn">Sign out</button>
        </div>
      </div>
    `;
    document.body.appendChild(dialog);
    enableDialogLightDismiss();

    dialog.querySelector('#account-close-btn').addEventListener('click', () => dialog.close());
    dialog.querySelector('#account-logout-btn').addEventListener('click', () => {
      setAuthSession(null, null);
      dialog.close();
      window.location.href = '/login';
    });
  }

  const badges = dialog.querySelector('#account-role-badges');
  badges.innerHTML = '';
  const roleBadge = document.createElement('span');
  roleBadge.className = `badge ${isOwnerSession(user) ? 'badge-primary' : 'badge-secondary'}`;
  roleBadge.textContent = isOwnerSession(user) ? 'Owner' : 'Invited Member';
  badges.appendChild(roleBadge);

  dialog.querySelector('#account-summary').textContent =
    `Signed in as ${user.username} (${user.email}). Your watchlist and watch progress sync across Web and Android.`;
  dialog.querySelector('#account-admin-link').hidden = !isOwnerSession(user);

  dialog.showModal();
}

export function mountShell(activeKey) {
  const user = getCurrentUser();
  const isOwner = isOwnerSession(user);
  const accountLabel = user ? user.username : 'Sign in';

  const sidebar = document.getElementById('app-sidebar');
  if (sidebar) {
    sidebar.innerHTML = `
      <a class="brand-lockup" href="/">
        <img src="/assets/icon.svg" alt="App icon">
        <div>
          <div class="brand-title" data-app-name>ReDrama</div>
          <div class="brand-sub">Invite-only microdramas</div>
        </div>
      </a>
      <nav aria-label="Main navigation">
        <ul class="nav-list">
          <li><a class="nav-item ${activeKey === 'home' ? 'active' : ''}" href="/" ${activeKey === 'home' ? 'aria-current="page"' : ''}><span class="ms">home</span>Home</a></li>
          <li><a class="nav-item ${activeKey === 'feed' ? 'active' : ''}" href="/watch" ${activeKey === 'feed' ? 'aria-current="page"' : ''}><span class="ms">play_circle</span>For You</a></li>
          <li><a class="nav-item ${activeKey === 'watchlist' ? 'active' : ''}" href="/?tab=watchlist" ${activeKey === 'watchlist' ? 'aria-current="page"' : ''}><span class="ms">bookmark</span>Watchlist</a></li>
          <li><a class="nav-item ${activeKey === 'search' ? 'active' : ''}" href="/?focus=search"><span class="ms">search</span>Search</a></li>
          <li><a class="nav-item ${activeKey === 'download' ? 'active' : ''}" href="/download" ${activeKey === 'download' ? 'aria-current="page"' : ''}><span class="ms">android</span>Get Android App</a></li>
          ${
            isOwner
              ? `<li><a class="nav-item ${activeKey === 'admin' ? 'active' : ''}" href="/admin" ${activeKey === 'admin' ? 'aria-current="page"' : ''}><span class="ms">admin_panel_settings</span>Admin Center</a></li>`
              : ''
          }
        </ul>
      </nav>
      <div class="sidebar-spacer"></div>
      <div class="sidebar-apk-card">
        <div class="sidebar-apk-title">
          <span class="ms filled" style="color:var(--md-sys-color-primary)">smartphone</span>
          Android Native App
        </div>
        <p class="sidebar-apk-copy">Swipe vertical dramas at 60fps with Material You &amp; ExoPlayer.</p>
        <a class="btn btn-filled btn-sm" href="/download">
          <span class="ms" style="font-size:18px">download</span>
          Download APK
        </a>
      </div>
      <button type="button" class="nav-item" id="sidebar-account-btn">
        <span class="ms">${user ? 'account_circle' : 'login'}</span>
        <span id="sidebar-account-label"></span>
      </button>
    `;
    sidebar.querySelector('#sidebar-account-label').textContent = accountLabel;
    sidebar.querySelector('#sidebar-account-btn').addEventListener('click', () => {
      renderAccountModal();
    });
  }

  const topbar = document.getElementById('mobile-topbar');
  if (topbar) {
    topbar.innerHTML = `
      <a href="/" style="display:flex;align-items:center;gap:10px;font-weight:800;font-size:18px">
        <img src="/assets/icon.svg" alt="" width="30" height="30" style="border-radius:9px">
        <span data-app-name>ReDrama</span>
      </a>
      <div style="display:flex;align-items:center;gap:8px">
        ${
          isOwner
            ? `<a href="/admin" class="btn btn-secondary-tonal btn-sm"><span class="ms" style="font-size:18px">admin_panel_settings</span>Admin</a>`
            : ''
        }
        <a href="/download" class="btn btn-tonal btn-sm">
          <span class="ms" style="font-size:18px">download</span>
          APK
        </a>
        <button type="button" class="icon-btn" id="mobile-account-btn" aria-label="Account" style="width:40px;height:40px">
          <span class="ms">${user ? 'account_circle' : 'login'}</span>
        </button>
      </div>
    `;
    topbar.querySelector('#mobile-account-btn').addEventListener('click', () => {
      renderAccountModal();
    });
  }

  const bottomNav = document.getElementById('mobile-bottom-nav');
  if (bottomNav) {
    bottomNav.innerHTML = `
      <a class="bottom-nav-item ${activeKey === 'home' ? 'active' : ''}" href="/" ${activeKey === 'home' ? 'aria-current="page"' : ''}>
        <span class="bottom-nav-pill"><span class="ms">home</span></span>
        Home
      </a>
      <a class="bottom-nav-item ${activeKey === 'feed' ? 'active' : ''}" href="/watch" ${activeKey === 'feed' ? 'aria-current="page"' : ''}>
        <span class="bottom-nav-pill"><span class="ms">play_circle</span></span>
        Feed
      </a>
      <a class="bottom-nav-item ${activeKey === 'watchlist' ? 'active' : ''}" href="/?tab=watchlist" ${activeKey === 'watchlist' ? 'aria-current="page"' : ''}>
        <span class="bottom-nav-pill"><span class="ms">bookmark</span></span>
        Saved
      </a>
      <a class="bottom-nav-item ${activeKey === 'download' ? 'active' : ''}" href="/download" ${activeKey === 'download' ? 'aria-current="page"' : ''}>
        <span class="bottom-nav-pill"><span class="ms">android</span></span>
        App
      </a>
    `;
  }

  hydrateBranding();
}
