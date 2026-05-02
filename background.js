// background.js — Full backend-integrated version
console.log('Focus Guard running');

// ─── API Helper (inline — service workers cannot import modules in MV3) ────────
const BG_BASE_URL = 'http://localhost:5000';

async function bgApiFetch(endpoint, method = 'GET', body = null) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(['authToken'], async (storage) => {
      const token = storage.authToken || null;
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const opts = { method, headers };
      if (body && method !== 'GET') opts.body = JSON.stringify(body);
      try {
        const res = await fetch(`${BG_BASE_URL}${endpoint}`, opts);
        const json = await res.json();
        if (!res.ok) { reject(new Error(json.message)); return; }
        resolve(json);
      } catch (e) { reject(e); }
    });
  });
}

// --- Squad Sync (WebSocket) Logic ---
let ws = null;
let squadName = "User";
let cachedSquadState = null;

function connectSquadServer() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  
  try {
    ws = new WebSocket('ws://127.0.0.1:8080');
    
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      chrome.storage.local.get(["squadState"], (storage) => {
        let state = cachedSquadState || storage.squadState || {};
        
        if (data.type === 'hosted' || data.type === 'joined') {
          state.roomId = data.roomId;
          state.userId = data.userId;
          state.error = null;
        } else if (data.type === 'room_state') {
          if (data.roomId) state.roomId = data.roomId;
          // Merge Live Status into existing user list
          if (state.users && data.users) {
            state.users = state.users.map(u => {
              const liveUser = data.users.find(lu => lu.name === u.name);
              if (liveUser) {
                return { ...u, status: liveUser.status, xp: Math.max(u.xp, liveUser.xp) };
              }
              return u;
            });
          } else {
            state.users = data.users;
          }
          state.error = null;
        } else if (data.type === 'error') {
          state.error = data.message;
        }
        
        cachedSquadState = state;
        chrome.storage.local.set({ squadState: state });
      });
    };
    
    ws.onclose = () => {
      setTimeout(connectSquadServer, 5000); // Reconnect loop
    };
  } catch(e) {}
}

connectSquadServer();

function sendWebSocketMessage(msgObj) {
  if (!ws) connectSquadServer();
  
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msgObj));
  } else if (ws && ws.readyState === WebSocket.CONNECTING) {
    const onOpen = () => {
      ws.send(JSON.stringify(msgObj));
      ws.removeEventListener('open', onOpen);
    };
    ws.addEventListener('open', onOpen);
  } else {
    chrome.storage.local.set({ squadState: { error: "Server disconnected. Retrying..." } });
    connectSquadServer();
    setTimeout(() => sendWebSocketMessage(msgObj), 1000);
  }
}

function broadcastSquadState() {
  chrome.storage.local.get(["squadState", "isFocusSessionActive", "sessionXP"], (data) => {
    if (data.squadState && data.squadState.roomId) {
      sendWebSocketMessage({
        action: 'update_state',
        status: data.isFocusSessionActive ? 'focused' : 'idle',
        xp: data.sessionXP || 0
      });
    }
  });
}

function syncSquadData() {
  chrome.storage.local.get(['activeSquadId'], (data) => {
    if (data.activeSquadId) {
      bgApiFetch(`/api/squads/${data.activeSquadId}/leaderboard`).then(res => {
        chrome.storage.local.get(['squadState'], (store) => {
          const currentState = store.squadState || { users: [] };
          const updatedUsers = res.leaderboard.map(u => ({
            name: u.username,
            xp: u.focusXP,
            status: u.isLive ? 'focused' : 'idle'
          }));
          chrome.storage.local.set({
            squadState: { ...currentState, roomId: res.joinCode, users: updatedUsers },
            activeSquadInfo: { name: res.squadName, code: res.joinCode }
          });
        });
      }).catch(() => {});
    }
  });
}

// --- Sync Leaderboard from REST API (Live Sync Fix) ---
setInterval(syncSquadData, 15000); // Poll every 15 seconds

// --- AI Roast Generation ---
const GEMINI_API_KEY = "AIzaSyD6ugphh5-2rfTtsGbqONJgIw-EqtMA_u0"; // Hardcoded Gemini API Key

async function generateRoast(reason, siteName = "") {
  return new Promise(async (resolve) => {
    const defaultRoast = "Bro really thought they could sneak away. Get back to work!";
    
    if (!GEMINI_API_KEY || GEMINI_API_KEY === "YOUR_API_KEY_HERE") {
      return resolve(defaultRoast);
    }
    
    try {
      let prompt = "";
      if (reason === "blocked_site_visit") {
        prompt = `The user was supposed to be focusing but just visited ${siteName}. Roast them in a savage, Gen-Z style in under 15 words. No emojis. Random seed: ${Math.random()}`;
      } else if (reason === "idle") {
        prompt = `The user went idle during their focus session. Roast them for slacking off in a savage, Gen-Z style in under 15 words. No emojis. Random seed: ${Math.random()}`;
      } else if (reason === "tab_switch") {
        prompt = `The user was locked onto a task in Hard Mode but switched tabs like a coward. Roast them in a savage, Gen-Z style in under 15 words. No emojis. Random seed: ${Math.random()}`;
      } else {
        prompt = `You are a savage Gen-Z productivity enforcer. The user just failed their focus session. Write exactly one short, hilarious, Gen-Z style roast telling them to get back to work. Keep it under 15 words. No emojis. Random seed: ${Math.random()}`;
      }
        
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${GEMINI_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 1.5 }
        })
      });
      
      const json = await response.json();
      if (json.candidates && json.candidates.length > 0) {
        const roast = json.candidates[0].content.parts[0].text.trim();
        resolve(roast || defaultRoast);
      } else {
        resolve(defaultRoast);
      }
    } catch (e) {
      console.error("Gemini API Error:", e);
      resolve(defaultRoast);
    }
  });
}

let isAIFetching = false;

async function triggerAIPenalty(reason, siteName = "", tabId = null) {
  if (isAIFetching) return;
  isAIFetching = true;

  if (reason === "tab_switch") {
    // Hard Mode failure - Terminate session
    chrome.alarms.clear("xpTick");
    chrome.alarms.clear("sessionComplete");
    chrome.storage.local.get(['sessionXP', 'globalXP'], (data) => {
      const revertedGlobalXP = Math.max(0, (data.globalXP || 0) - (data.sessionXP || 0));
      chrome.storage.local.set({ 
        isFocusSessionActive: false, 
        lockedDomain: "", 
        sessionXP: 0, 
        sessionEndTime: 0,
        globalXP: revertedGlobalXP
      });
    });
  }

  // Fire an INSTANT notification
  const notifId = "focus-fail-" + Date.now();
  chrome.notifications.create(notifId, {
    type: 'basic',
    iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    title: 'Focus Interrupted!',
    message: 'Analyzing your failure... 🤖'
  });

  // Fetch the AI roast in the background
  const roastMessage = await generateRoast(reason, siteName);

  // Clear the original "Analyzing" notification
  chrome.notifications.clear(notifId);

  // Create a brand NEW notification
  chrome.notifications.create("focus-fail-roast-" + Date.now(), {
    type: 'basic',
    iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    title: 'Focus Interrupted!',
    message: roastMessage,
    priority: 2,
    requireInteraction: true
  });

  if ((reason === 'blocked_site_visit' || reason === 'tab_switch') && tabId) {
    chrome.tabs.sendMessage(tabId, { action: 'SHOW_OVERLAY', site: siteName });
  }

  // Log interception to backend (fire-and-forget)
  if (reason === 'blocked_site_visit') {
    bgApiFetch('/api/interceptions/log', 'POST', { domain: siteName, penalty: 5 }).catch(() => {});
  }

  isAIFetching = false;
}

// --- Focus Economy & Focus Lock Logic ---

function deductXP(amount) {
  chrome.storage.local.get(['sessionXP', 'globalXP', 'xpPenaltyTotal'], (data) => {
    let newSession = Math.max(0, (data.sessionXP || 0) - amount);
    let newGlobal = Math.max(0, (data.globalXP || 0) - amount);
    let newPenalty = (data.xpPenaltyTotal || 0) + amount;
    
    chrome.storage.local.set({ 
      sessionXP: newSession, 
      globalXP: newGlobal,
      xpPenaltyTotal: newPenalty
    }, () => {
      broadcastSquadState();
    });
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'xpTick') {
    chrome.storage.local.get(['isFocusSessionActive', 'sessionXP', 'globalXP', 'sessionEndTime', 'serverSessionId'], (data) => {
      if (data.isFocusSessionActive) {
        const newSessionXP = (data.sessionXP || 0) + 1;
        const newGlobalXP  = (data.globalXP  || 0) + 1;
        chrome.storage.local.set({ sessionXP: newSessionXP, globalXP: newGlobalXP });
        broadcastSquadState();

        // Sync XP tick to server (fire-and-forget)
        bgApiFetch('/api/user/add-xp', 'POST', { xp: 1 }).catch(() => {});

        // Fallback completion check
        if (Date.now() >= data.sessionEndTime && data.sessionEndTime > 0) {
          chrome.alarms.clear('xpTick');
          chrome.storage.local.set({ isFocusSessionActive: false, lockedDomain: '', sessionEndTime: 0 });

          // Mark session complete on server
          if (data.serverSessionId) {
            bgApiFetch(`/api/sessions/${data.serverSessionId}/end`, 'PATCH').then(resp => {
              // Trust server for the canonical XP value
              if (resp.focusXP !== undefined) {
                chrome.storage.local.set({ globalXP: resp.focusXP });
              }
              // Reset squad live status
              bgApiFetch('/api/squads/live-status', 'PATCH', { isLive: false }).catch(() => {});
            }).catch(() => {});
          }

          chrome.notifications.create({
            type: 'basic',
            iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
            title: 'Session Complete!',
            message: 'Massive W. Your focus session is complete!'
          });
        }
      }
    });
  } else if (alarm.name === 'hardReset') {
    chrome.storage.local.get(['isFocusSessionActive'], (data) => {
      if (data.isFocusSessionActive) failSession('Idle for too long. Focus broken.');
    });
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'startSession') {
    const sessionEndTime = Date.now() + (request.duration * 60 * 1000);
    chrome.storage.local.set({
      isFocusSessionActive: true,
      lockedDomain:         request.domain,
      hardModeEnabled:      !!request.hardModeEnabled,
      sessionEndTime:       sessionEndTime,
      sessionDuration:      request.duration,
      sessionXP:            0,
      xpPenaltyTotal:       0,
      serverSessionId:      null // will be set after API responds
    }, () => { broadcastSquadState(); });

    // POST session to backend
    bgApiFetch('/api/sessions/start', 'POST', {
      domain:      request.domain,
      durationMins: request.duration,
      hardMode:    !!request.hardModeEnabled
    }).then(data => {
      if (data.sessionId) chrome.storage.local.set({ serverSessionId: data.sessionId });
      // Update squad live status
      bgApiFetch('/api/squads/live-status', 'PATCH', { isLive: true }).catch(() => {});
    }).catch(() => {});

    chrome.alarms.create('xpTick', { periodInMinutes: 1 });
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      title: 'Focus Guard Active',
      message: request.hardModeEnabled ? `Locked onto ${request.domain} (Hard Mode)` : 'Focus session started. Stay away from blocked sites!'
    });
  } else if (request.action === 'TERMINATE_SESSION') {
    failSession("Session manually terminated.");
  } else if (request.action === 'HOST_SQUAD') {
    bgApiFetch('/api/squads/create', 'POST', { name: request.name }).then(squad => {
      chrome.storage.local.set({
        squadState: { roomId: squad.joinCode, users: [], status: 'active' },
        activeSquadId: squad._id,
        activeSquadInfo: { name: squad.name, code: squad.joinCode }
      }, () => { 
        broadcastSquadState();
        syncSquadData(); 
      });
      sendWebSocketMessage({ action: 'host', name: request.name });
    }).catch(err => {
      // Handle error if needed
    });
  } else if (request.action === 'JOIN_SQUAD') {
    bgApiFetch('/api/squads/join', 'POST', { joinCode: request.code }).then(squad => {
      chrome.storage.local.set({
        squadState: { roomId: squad.joinCode, users: [], status: 'active' },
        activeSquadId: squad._id,
        activeSquadInfo: { name: squad.name, code: squad.joinCode }
      }, () => { 
        broadcastSquadState();
        syncSquadData();
      });
      sendWebSocketMessage({ action: 'join', name: request.name, roomId: request.code });
    }).catch(err => {
      // Handle error if needed
    });
  } else if (request.action === 'LEAVE_SQUAD') {
    bgApiFetch('/api/squads/leave', 'DELETE').then(() => {
      chrome.storage.local.set({ squadState: null, activeSquadId: null, activeSquadInfo: null });
      sendWebSocketMessage({ action: 'leave' });
    }).catch(() => {
      // Fallback: clear anyway if API fails
      chrome.storage.local.set({ squadState: null, activeSquadId: null, activeSquadInfo: null });
    });
  }
});

function checkTabSwitch(tabId) {
  chrome.storage.local.get(['isFocusSessionActive', 'lockedDomain', 'blockedSites', 'hardModeEnabled', 'bypassedDomains'], (data) => {
    if (!data.isFocusSessionActive) return;
    
    chrome.tabs.get(tabId, (tab) => {
      const url = tab.url || tab.pendingUrl;
      if (url && !url.startsWith('chrome://') && !url.startsWith('edge://')) {
        try {
          const currentDomain = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
          const lockedDomain = (data.lockedDomain || "").toLowerCase().replace(/^www\./, "");
          const isHardMode = data.hardModeEnabled === true;

          // Check if this domain is temporarily bypassed
          const bypassed = data.bypassedDomains || {};
          if (bypassed[currentDomain] && Date.now() < bypassed[currentDomain]) {
            return; // Site is currently bypassed, let it through
          }

          if (isHardMode) {
            // HARD MODE: Any domain other than the locked one is a violation
            if (lockedDomain && currentDomain !== lockedDomain) {
              triggerAIPenalty("tab_switch", currentDomain, tabId);
            }
          } else {
            // NORMAL MODE: Only block specifically blacklisted sites
            const blockedSites = data.blockedSites || [];
            const isBlocked = blockedSites.some(site => currentDomain.includes(site.toLowerCase()));
            if (isBlocked) {
              deductXP(5);
              triggerAIPenalty("blocked_site_visit", currentDomain, tabId);
            }
          }
        } catch (e) {
          console.error("Tab check error:", e);
        }
      }
    });
  });
}

chrome.tabs.onActivated.addListener((activeInfo) => {
  checkTabSwitch(activeInfo.tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    checkTabSwitch(tabId);
  }
});

function failSession(message = 'Session Failed') {
  chrome.alarms.clear('xpTick');
  chrome.alarms.clear('sessionComplete');
  chrome.storage.local.get(['sessionXP', 'globalXP', 'serverSessionId'], (data) => {
    const revertedGlobalXP = Math.max(0, (data.globalXP || 0) - (data.sessionXP || 0));
    chrome.storage.local.set({
      isFocusSessionActive: false,
      lockedDomain:   '',
      sessionXP:      0,
      sessionEndTime: 0,
      globalXP:       revertedGlobalXP,
      serverSessionId: null
    }, () => { broadcastSquadState(); });

    // Tell server session failed — no XP awarded
    if (data.serverSessionId) {
      bgApiFetch(`/api/sessions/${data.serverSessionId}/fail`, 'PATCH').catch(() => {});
      // Reset squad live status
      bgApiFetch('/api/squads/live-status', 'PATCH', { isLive: false }).catch(() => {});
    }
  });
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    title: 'Focus Broken',
    message
  });
}

chrome.idle.setDetectionInterval(150);
chrome.idle.onStateChanged.addListener((newState) => {
  if (newState === 'idle' || newState === 'locked') {
    chrome.storage.local.get(['isFocusSessionActive'], async (data) => {
      if (data.isFocusSessionActive) {
        const roastMessage = await generateRoast("idle");
        chrome.notifications.create({
          type: 'basic',
          iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
          title: 'Focus Guard Warning',
          message: roastMessage
        });
        chrome.alarms.create("hardReset", { delayInMinutes: 0.5 });
      }
    });
  } else if (newState === 'active') {
    chrome.alarms.clear("hardReset");
  }
});