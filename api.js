// api.js — Central API service layer (reference / importable in non-module contexts)
// Both popup.js and background.js include inline copies of apiFetch for MV3 compatibility.
// This file is the canonical documented version; import it in future module-based contexts.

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

        // Token expired or invalid — clear auth state
        if (response.status === 401) {
          chrome.storage.local.remove(['authToken', 'authUser']);
          reject(new Error('SESSION_EXPIRED'));
          return;
        }

        const json = await response.json();

        if (!response.ok) {
          reject(new Error(json.message || `HTTP ${response.status}`));
          return;
        }

        resolve(json);
      } catch (err) {
        // Network error — backend unreachable, fail silently
        reject(new Error('NETWORK_ERROR: ' + err.message));
      }
    });
  });
}

// ─── Auth ────────────────────────────────────────────────────────────────────

export async function apiLogin(identifier, password) {
  return apiFetch('/api/auth/login', 'POST', { identifier, password });
}

export async function apiRegister(username, email, password) {
  return apiFetch('/api/auth/register', 'POST', { username, email, password });
}

export async function apiGetProfile() {
  return apiFetch('/api/user/profile');
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

export async function apiStartSession(domain, durationMins, hardMode) {
  return apiFetch('/api/sessions/start', 'POST', { domain, durationMins, hardMode });
}

export async function apiEndSession(sessionId) {
  return apiFetch(`/api/sessions/${sessionId}/end`, 'PATCH');
}

export async function apiFailSession(sessionId) {
  if (!sessionId) return; // no session id means we weren't synced — skip silently
  return apiFetch(`/api/sessions/${sessionId}/fail`, 'PATCH');
}

export async function apiGetSessionHistory() {
  return apiFetch('/api/sessions/history');
}

// ─── Blocklist ────────────────────────────────────────────────────────────────

export async function apiGetBlocklist() {
  return apiFetch('/api/blocklist');
}

export async function apiAddBlock(domain) {
  return apiFetch('/api/blocklist/add', 'POST', { domain });
}

export async function apiRemoveBlock(domain) {
  return apiFetch('/api/blocklist/remove', 'DELETE', { domain });
}

export async function apiReplaceBlocklist(blockedSites) {
  return apiFetch('/api/blocklist', 'PUT', { blockedSites });
}

// ─── Interceptions ────────────────────────────────────────────────────────────

export async function apiLogInterception(domain, penalty = 5) {
  return apiFetch('/api/interceptions/log', 'POST', { domain, penalty, timestamp: new Date().toISOString() });
}

export async function apiGetRecentInterceptions() {
  return apiFetch('/api/interceptions/recent');
}

// ─── XP ──────────────────────────────────────────────────────────────────────

export async function apiAddXP(xp) {
  return apiFetch('/api/user/add-xp', 'POST', { xp });
}

export async function apiDeductXP(xp) {
  return apiFetch('/api/user/deduct-xp', 'POST', { xp });
}
