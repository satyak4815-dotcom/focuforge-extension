// popup.js — Full backend-integrated version
// Handles: Auth gating, XP sync, Session controls, Blocklist bidirectional sync, Squads

// ─── Inline API helpers (api.js exports are not accessible from non-module scripts)
// We duplicate the thin wrappers here since popup.js runs as a classic script in MV3.

const BASE_URL = 'http://localhost:5000';

async function apiFetch(endpoint, method = 'GET', body = null) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(['authToken'], async (storage) => {
      const token = storage.authToken || null;
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const opts = { method, headers };
      if (body && method !== 'GET') opts.body = JSON.stringify(body);
      try {
        const response = await fetch(`${BASE_URL}${endpoint}`, opts);
        if (response.status === 401) {
          chrome.storage.local.remove(['authToken', 'authUser']);
          showAuthView();
          reject(new Error('SESSION_EXPIRED'));
          return;
        }
        const json = await response.json();
        if (!response.ok) { reject(new Error(json.message || `HTTP ${response.status}`)); return; }
        resolve(json);
      } catch (err) {
        reject(new Error('NETWORK_ERROR'));
      }
    });
  });
}

// ─── Auth UI ─────────────────────────────────────────────────────────────────

const authView = document.getElementById('auth-view');
const mainApp = document.getElementById('main-app');
const authError = document.getElementById('auth-error');
const regError = document.getElementById('reg-error');

function showAuthView() {
  authView.classList.remove('hidden');
  mainApp.classList.add('hidden');
}

function showMainApp(user) {
  authView.classList.add('hidden');
  mainApp.classList.remove('hidden');
  const bar = document.getElementById('auth-user-bar');
  if (bar && user) bar.textContent = `👤 ${user.username || user.email}  •  LVL ${user.level || 1}  •  ${user.focusXP || 0} XP`;
}

// Panel switch
document.getElementById('switch-to-register')?.addEventListener('click', () => {
  document.getElementById('auth-login-panel').classList.add('hidden');
  document.getElementById('auth-register-panel').classList.remove('hidden');
});
document.getElementById('switch-to-login')?.addEventListener('click', () => {
  document.getElementById('auth-register-panel').classList.add('hidden');
  document.getElementById('auth-login-panel').classList.remove('hidden');
});

// Login
document.getElementById('auth-login-btn')?.addEventListener('click', async () => {
  const identifier = document.getElementById('auth-identifier').value.trim();
  const password = document.getElementById('auth-password').value;
  if (!identifier || !password) { showAuthError('Please fill in all fields.'); return; }

  try {
    const data = await apiFetch('/api/auth/login', 'POST', { identifier, password });
    chrome.storage.local.set({ authToken: data.token, authUser: data.user }, () => {
      showMainApp(data.user);
      updateXPUI(data.user.focusXP || 0);
      bootstrapApp();
    });
  } catch (e) {
    showAuthError(e.message === 'NETWORK_ERROR' ? 'Cannot reach server. Check your connection.' : (e.message || 'Login failed.'));
  }
});

// Register
document.getElementById('auth-register-btn')?.addEventListener('click', async () => {
  const username = document.getElementById('reg-username').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  if (!username || !email || !password) { showRegError('Please fill in all fields.'); return; }

  try {
    await apiFetch('/api/auth/register', 'POST', { username, email, password });
    // Auto-login after register
    const data = await apiFetch('/api/auth/login', 'POST', { identifier: username, password });
    chrome.storage.local.set({ authToken: data.token, authUser: data.user }, () => {
      showMainApp(data.user);
      bootstrapApp();
    });
  } catch (e) {
    showRegError(e.message === 'NETWORK_ERROR' ? 'Cannot reach server.' : (e.message || 'Registration failed.'));
  }
});

// Logout
document.getElementById('logout-btn')?.addEventListener('click', () => {
  chrome.storage.local.remove(['authToken', 'authUser', 'activeSessionId'], () => showAuthView());
});

function showAuthError(msg) { authError.textContent = msg; authError.style.display = 'block'; }
function showRegError(msg) { regError.textContent = msg; regError.style.display = 'block'; }

// ─── Bootstrap: Check token on popup open ────────────────────────────────────

chrome.storage.local.get(['authToken', 'authUser'], (data) => {
  if (data.authToken && data.authUser) {
    showMainApp(data.authUser);
    bootstrapApp();
  } else {
    showAuthView();
  }
});

function bootstrapApp() {
  // Sync profile XP + Squad from server
  apiFetch('/api/user/profile').then(profile => {
    chrome.storage.local.set({ globalXP: profile.focusXP, activeSquadId: profile.squadId });
    updateXPUI(profile.focusXP);
    const bar = document.getElementById('auth-user-bar');
    if (bar) bar.textContent = `👤 ${profile.username}  •  LVL ${profile.level || 1}  •  ${profile.focusXP} XP`;
    
    // If in a squad, fetch leaderboard/info
    if (profile.squadId) {
      apiFetch(`/api/squads/${profile.squadId}/leaderboard`).then(data => {
        chrome.storage.local.set({ 
          activeSquadInfo: { name: data.squadName, code: data.joinCode },
          squadState: { roomId: data.joinCode, users: data.leaderboard.map(u => ({ name: u.username, xp: u.focusXP, status: u.isLive ? 'focused' : 'idle' })), status: 'active' }
        });
      });
    }
  }).catch(() => {}); // offline-safe

  // Sync blocklist from server, then merge into local storage
  apiFetch('/api/blocklist').then(data => {
    const serverSites = data.blockedSites || [];
    chrome.storage.local.get(['blockedSites'], (local) => {
      const merged = [...new Set([...(local.blockedSites || []), ...serverSites])];
      blockedSites = merged;
      chrome.storage.local.set({ blockedSites: merged }, renderList);
    });
  }).catch(() => {
    chrome.storage.local.get(['blockedSites'], (d) => { blockedSites = d.blockedSites || []; renderList(); });
  });

  loadLocalState();
}

function loadLocalState() {
  chrome.storage.local.get(['blockShorts', 'globalXP', 'isFocusSessionActive', 'lockedDomain',
    'sessionEndTime', 'sessionXP', 'hardModeEnabled', 'sessionDuration', 'xpPenaltyTotal'], (data) => {

      const shortsToggle = document.getElementById('shorts-toggle');
      const shortsSwitch = document.getElementById('shorts-switch');
      if (shortsToggle) {
        shortsToggle.checked = data.blockShorts !== false;
        if (shortsSwitch) shortsToggle.checked ? shortsSwitch.classList.add('active') : shortsSwitch.classList.remove('active');
      }

      const hardModeToggle = document.getElementById('hard-mode-toggle');
      const hardModeSwitch = document.getElementById('hard-mode-switch');
      if (hardModeToggle) {
        hardModeToggle.checked = !!data.hardModeEnabled;
        if (hardModeSwitch) hardModeToggle.checked ? hardModeSwitch.classList.add('active') : hardModeSwitch.classList.remove('active');
      }

      updateXPUI(data.globalXP || 0);
      updateSessionXPUI(data.sessionXP || 0);
      updateSessionUI(data.isFocusSessionActive, data.lockedDomain, data.sessionEndTime,
        !!data.hardModeEnabled, data.sessionDuration || 25, data.sessionXP || 0, data.xpPenaltyTotal || 0);
      updateCurrentSiteLabel();
    });

  chrome.storage.local.get(['squadState'], (data) => updateSquadUI(data.squadState));
}

// ─── Storage Listener ─────────────────────────────────────────────────────────

let blockedSites = [];

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.globalXP) updateXPUI(changes.globalXP.newValue || 0);
  if (changes.sessionXP) updateSessionXPUI(changes.sessionXP.newValue || 0);
  if (changes.squadState) updateSquadUI(changes.squadState.newValue);
  if (changes.isFocusSessionActive || changes.lockedDomain || changes.hardModeEnabled || changes.xpPenaltyTotal) {
    chrome.storage.local.get(['isFocusSessionActive', 'lockedDomain', 'sessionEndTime',
      'hardModeEnabled', 'sessionDuration', 'sessionXP', 'xpPenaltyTotal'], (data) => {
        updateSessionUI(data.isFocusSessionActive, data.lockedDomain, data.sessionEndTime,
          !!data.hardModeEnabled, data.sessionDuration || 25, data.sessionXP || 0, data.xpPenaltyTotal || 0);
      });
  }
});

// ─── Current Site Label ───────────────────────────────────────────────────────

let currentDomain = '';

function updateCurrentSiteLabel() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const label = document.getElementById('current-site-label');
    if (!label) return;
    if (tabs && tabs[0] && tabs[0].url) {
      try {
        currentDomain = new URL(tabs[0].url).hostname.replace('www.', '');
        label.textContent = 'Current Site: ' + currentDomain;
      } catch (e) { label.textContent = 'Current Site: Invalid URL'; }
    } else { label.textContent = 'Current Site: Unknown'; }
  });
}

chrome.tabs.onActivated.addListener(updateCurrentSiteLabel);
chrome.tabs.onUpdated.addListener(updateCurrentSiteLabel);

// ─── Session UI ───────────────────────────────────────────────────────────────

let countdownInterval = null;

function updateSessionUI(isActive, domain, endTime = 0, isHardMode = false, durationMins = 25, currentXP = 0, penaltyTotal = 0) {
  const setupView = document.getElementById('setup-view');
  const activeView = document.getElementById('active-view');
  const domainSpan = document.getElementById('active-session-domain');
  const timerText = document.getElementById('countdown-timer');
  const modeLabel = document.getElementById('session-mode-label');
  if (!setupView || !activeView) return;

  const statusBadge = document.getElementById('status-badge');
  if (statusBadge) {
    statusBadge.textContent = isActive ? 'ACTIVE' : 'IDLE';
    statusBadge.style.color = isActive ? '#4ADE80' : '#FFD500';
  }

  if (isActive) {
    setupView.classList.add('hidden');
    activeView.classList.remove('hidden');
    domainSpan.textContent = domain || 'Free Browsing';
    if (modeLabel) modeLabel.textContent = isHardMode ? 'Locked on' : 'Focusing on';
    clearInterval(countdownInterval);
    updateTimer(endTime, timerText, durationMins, currentXP, penaltyTotal);
    countdownInterval = setInterval(() => updateTimer(endTime, timerText, durationMins, currentXP, penaltyTotal), 1000);
  } else {
    setupView.classList.remove('hidden');
    activeView.classList.add('hidden');
    clearInterval(countdownInterval);
  }
}

function updateTimer(endTime, timerText, durationMins, currentXP, penaltyTotal) {
  const remaining = Math.max(0, endTime - Date.now());
  const durationMs = (durationMins || 25) * 60 * 1000;
  const elapsedMs = Math.max(0, durationMs - remaining);
  const rawXP = elapsedMs / (60 * 1000);
  const smoothXP = Math.max(0, rawXP - (penaltyTotal || 0));

  const xpEl = document.getElementById('session-xp-text');
  if (xpEl) xpEl.textContent = smoothXP.toFixed(2);

  if (remaining <= 0) {
    clearInterval(countdownInterval);
    if (timerText) timerText.textContent = '00:00';
    updateSessionUI(false, '', 0, false, durationMins, 0);
  } else {
    const totalSeconds = Math.floor(remaining / 1000);
    const mins = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const secs = (totalSeconds % 60).toString().padStart(2, '0');
    if (timerText) timerText.textContent = `${mins}:${secs}`;
  }
}

// ─── Hard Mode Toggle ─────────────────────────────────────────────────────────

const hardModeToggle = document.getElementById('hard-mode-toggle');
const hardModeSwitch = document.getElementById('hard-mode-switch');

hardModeSwitch?.addEventListener('click', () => {
  hardModeToggle.checked = !hardModeToggle.checked;
  hardModeToggle.dispatchEvent(new Event('change'));
});

hardModeToggle?.addEventListener('change', (e) => {
  e.target.checked ? hardModeSwitch?.classList.add('active') : hardModeSwitch?.classList.remove('active');
  chrome.storage.local.set({ hardModeEnabled: e.target.checked });
});

// ─── Terminate Button ─────────────────────────────────────────────────────────

document.getElementById('terminate-btn')?.addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'TERMINATE_SESSION' });
  updateSessionUI(false, '');
});

// ─── Start Session ────────────────────────────────────────────────────────────

document.getElementById('start-session-btn')?.addEventListener('click', () => {
  const duration = parseInt(document.getElementById('session-duration').value) || 25;
  const hardMode = document.getElementById('hard-mode-toggle').checked;

  if (hardMode && (!currentDomain || currentDomain === 'Invalid URL' || currentDomain === 'Unknown')) {
    alert('Cannot start Hard Mode on this page.');
    return;
  }

  chrome.runtime.sendMessage({ action: 'startSession', domain: currentDomain, duration, hardModeEnabled: hardMode });
});

// ─── Shorts Toggle ────────────────────────────────────────────────────────────

const shortsToggle = document.getElementById('shorts-toggle');
const shortsSwitch = document.getElementById('shorts-switch');

shortsSwitch?.addEventListener('click', () => {
  shortsToggle.checked = !shortsToggle.checked;
  shortsToggle.dispatchEvent(new Event('change'));
});

shortsToggle?.addEventListener('change', (e) => {
  const blockShorts = e.target.checked;
  blockShorts ? shortsSwitch?.classList.add('active') : shortsSwitch?.classList.remove('active');
  chrome.storage.local.set({ blockShorts }, () => {
    chrome.tabs.query({ url: '*://*.youtube.com/*' }, (tabs) => tabs.forEach(tab => chrome.tabs.reload(tab.id)));
  });
});

// ─── Blocklist — Bidirectional Sync ──────────────────────────────────────────

document.getElementById('add-btn')?.addEventListener('click', () => {
  const input = document.getElementById('site');
  let rawInput = input.value.trim().toLowerCase();
  if (!rawInput) return;
  if (!rawInput.startsWith('http')) rawInput = 'http://' + rawInput;

  let site = '';
  try {
    site = new URL(rawInput).hostname.replace('www.', '');
  } catch (e) {
    site = input.value.trim().toLowerCase().replace(/https?:\/\//g, '').replace('www.', '').split('/')[0];
  }

  if (site && !blockedSites.includes(site)) {
    blockedSites.push(site);
    saveAndRefresh();
    // Sync ADD to server (fire-and-forget)
    apiFetch('/api/blocklist/add', 'POST', { domain: site }).catch(() => { });
    input.value = '';
  }
});

document.getElementById('list')?.addEventListener('click', (e) => {
  if (e.target.classList.contains('remove-btn')) {
    const siteToUnblock = e.target.getAttribute('data-site');
    blockedSites = blockedSites.filter(s => s !== siteToUnblock);
    saveAndRefresh();
    // Sync REMOVE to server (fire-and-forget)
    apiFetch('/api/blocklist/remove', 'DELETE', { domain: siteToUnblock }).catch(() => { });
  }
});

function saveAndRefresh() {
  chrome.storage.local.set({ blockedSites }, renderList);
}

function renderList() {
  const ul = document.getElementById('list');
  const emptyNote = document.getElementById('empty');
  if (!ul) return;
  ul.innerHTML = '';
  if (blockedSites.length === 0) {
    emptyNote?.classList.remove('hidden');
  } else {
    emptyNote?.classList.add('hidden');
    blockedSites.forEach(site => {
      const li = document.createElement('li');
      li.className = 'nb-blocked-item';
      li.innerHTML = `<span class="nb-blocked-site">${site}</span><button class="nb-blocked-remove remove-btn" data-site="${site}">×</button>`;
      ul.appendChild(li);
    });
  }
}

// ─── XP UI ───────────────────────────────────────────────────────────────────

function updateXPUI(xp) {
  const xpText = document.getElementById('xp-text');
  if (xpText) xpText.textContent = `TOTAL FOCUS: ${xp} XP`;
}

function updateSessionXPUI(xp) {
  const xpEl = document.getElementById('session-xp-text');
  if (xpEl) xpEl.textContent = parseFloat(xp).toFixed(2);
}

// ─── Squad UI ─────────────────────────────────────────────────────────────────

const navFocus = document.getElementById('nav-focus');
const navSquad = document.getElementById('nav-squad');
const viewFocus = document.getElementById('view-focus');
const viewSquad = document.getElementById('view-squad');

navFocus?.addEventListener('click', () => {
  navFocus.classList.add('active'); navSquad.classList.remove('active');
  viewFocus.classList.remove('hidden'); viewSquad.classList.add('hidden');
});

navSquad?.addEventListener('click', () => {
  navSquad.classList.add('active'); navFocus.classList.remove('active');
  viewSquad.classList.remove('hidden'); viewFocus.classList.add('hidden');
});

function updateSquadUI(squadState) {
  const setupSquadView = document.getElementById('squad-setup');
  const activeSquadView = document.getElementById('squad-active');
  const activeSquadCode = document.getElementById('active-squad-code');
  const squadMembersList = document.getElementById('squad-members-list');

  if (!setupSquadView || !activeSquadView) return;

  if (squadState && squadState.roomId) {
    setupSquadView.classList.add('hidden');
    activeSquadView.classList.remove('hidden');
    activeSquadCode.textContent = squadState.roomId;

    let totalXP = 0;
    squadMembersList.innerHTML = '';
    if (squadState.users) {
      squadState.users.forEach(user => {
        totalXP += user.xp || 0;
        const statusDot = user.status === 'focused' ? 'green' : 'red';
        const statusLabel = user.status === 'focused' ? 'FOCUSING' : 'IDLE';
        const div = document.createElement('div');
        div.className = 'nb-squad-member';
        div.innerHTML = `
          <div class="nb-avatar">${user.name.charAt(0).toUpperCase()}</div>
          <div class="nb-squad-info">
            <div class="nb-squad-name">${user.name}</div>
            <div class="nb-squad-xp">${user.xp || 0} XP</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;">
            <div class="nb-status-dot ${statusDot}"></div>
            <div style="font-size:10px;margin-top:4px;font-weight:700;color:#555;">${statusLabel}</div>
          </div>`;
        squadMembersList.appendChild(div);
      });
    }
  } else {
    setupSquadView.classList.remove('hidden');
    activeSquadView.classList.add('hidden');
  }
}



document.getElementById('join-squad-btn')?.addEventListener('click', () => {
  chrome.storage.local.get(['authUser'], (data) => {
    const name = data.authUser?.username || 'User';
    const code = document.getElementById('join-code').value.trim().toUpperCase();
    const squadError = document.getElementById('squad-error');
    if (code.length === 5) {
      chrome.runtime.sendMessage({ action: 'JOIN_SQUAD', name, code });
    } else {
      if (squadError) { squadError.textContent = 'Invalid code format'; squadError.style.display = 'block'; }
    }
  });
});

document.getElementById('leave-squad-btn')?.addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'LEAVE_SQUAD' });
});