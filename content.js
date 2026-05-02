// content.js - Updated to support dynamic overlay triggers.
const questions = [
  { q: "What is the derivative of x^2?", a: "2x" },
  { q: "What logic gate outputs 1 only if both inputs are 1?", a: "AND" },
  { q: "What is the capital of France?", a: "Paris" },
  { q: "What is 15% of 200?", a: "30" },
  { q: "Who wrote 'Hamlet'?", a: "William Shakespeare" }
];

// Message listener for background-triggered overlays
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "SHOW_OVERLAY") {
    if (!document.getElementById('focus-guard-overlay')) {
      injectOverlay();
    }
  }
});

// Check if the current site is blocked on load
chrome.storage.local.get(["blockedSites", "bypassedDomains", "isFocusSessionActive"], (data) => {
  if (!data.isFocusSessionActive) return;
  
  const blockedSites = data.blockedSites || [];
  const bypassed = data.bypassedDomains || {};
  const currentHostname = window.location.hostname.toLowerCase().replace(/^www\./, "");
  
  // Check if blocked or Hard Mode violation
  const isBlocked = blockedSites.some(site => currentHostname.includes(site.toLowerCase()));
  const isBypassed = bypassed[currentHostname] && Date.now() < bypassed[currentHostname];

  if (isBlocked && !isBypassed) {
    if (document.body || document.documentElement) {
      injectOverlay();
    } else {
      document.addEventListener('DOMContentLoaded', injectOverlay);
    }
  }
  
  // If we are currently in a bypass period, show the countdown toast
  if (isBypassed) {
    injectStolenTimeToast(Math.floor((bypassed[currentHostname] - Date.now()) / 1000));
  }
});

function injectOverlay() {
  if (document.getElementById('focus-guard-overlay')) return;

  // Lock scrolling on both elements
  const lockStyles = "overflow: hidden !important; height: 100vh !important;";
  if (document.documentElement) document.documentElement.style.cssText += lockStyles;
  if (document.body) document.body.style.cssText += lockStyles;

  const randomQuestion = questions[Math.floor(Math.random() * questions.length)];
  const siteName = window.location.hostname.replace("www.", "").toUpperCase();

  const overlay = document.createElement('div');
  overlay.id = 'focus-guard-overlay';
  overlay.style.cssText = `
    position: fixed !important;
    top: 0 !important;
    left: 0 !important;
    width: 100vw !important;
    height: 100vh !important;
    background: rgba(0, 0, 0, 0.75) !important;
    backdrop-filter: blur(10px) !important;
    z-index: 2147483647 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    font-family: 'Inter', sans-serif !important;
    margin: 0 !important;
    padding: 20px !important;
    box-sizing: border-box !important;
  `;

  overlay.innerHTML = `
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Montserrat:wght@900&display=swap" rel="stylesheet">
    <style>
      @keyframes fg-shake {
        0%, 100% { transform: translateX(0); }
        25% { transform: translateX(-10px); }
        50% { transform: translateX(10px); }
        75% { transform: translateX(-10px); }
      }
      .fg-modal-shake { animation: fg-shake 0.4s ease-in-out; }
      #fg-modal { 
        transition: transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
      }
      #fg-modal * { box-sizing: border-box !important; }
    </style>
    <div id="fg-modal" style="background: #FFD500 !important; border: 4px solid #000 !important; border-radius: 24px !important; box-shadow: 12px 12px 0px #000 !important; width: 100% !important; max-width: 440px !important; padding: 40px 32px !important; text-align: center !important; color: #000 !important; display: flex !important; flex-direction: column !important; align-items: center !important; position: relative !important;">
      
      <div style="background: #000 !important; color: #FFF !important; font-family: 'Montserrat', sans-serif !important; font-weight: 900 !important; font-size: 11px !important; padding: 8px 16px !important; border-radius: 9999px !important; margin-bottom: 24px !important; letter-spacing: 2px !important; border: 2px solid #FFF !important; display: inline-block !important;">
        ⚠ INTERCEPTED
      </div>
      
      <h1 style="font-family: 'Montserrat', sans-serif !important; font-weight: 900 !important; font-size: 48px !important; margin: 0 0 10px 0 !important; letter-spacing: -2px !important; line-height: 0.8 !important; color: #000 !important; text-transform: uppercase !important;">STOP.</h1>
      
      <p style="font-weight: 700 !important; font-size: 16px !important; margin: 0 0 24px 0 !important; font-family: 'Inter', sans-serif !important; color: #000 !important;">You are drifting from your focus.</p>
      
      <div style="background: #FFF !important; border: 3px solid #000 !important; border-radius: 12px !important; padding: 10px 20px !important; font-weight: 900 !important; font-size: 15px !important; margin-bottom: 12px !important; box-shadow: 4px 4px 0px #000 !important; font-family: 'Montserrat', sans-serif !important; width: 100% !important; overflow: hidden !important; text-overflow: ellipsis !important;">
        ${siteName}
      </div>
      
      <div style="background: #FB7185 !important; border: 3px solid #000 !important; border-radius: 12px !important; padding: 10px 20px !important; font-family: 'Montserrat', sans-serif !important; font-weight: 900 !important; font-size: 12px !important; margin-bottom: 32px !important; box-shadow: 4px 4px 0px #000 !important; width: 100% !important;">
        -5 XP PENALTY APPLIED
      </div>
      
      <div style="background: #FFF !important; border: 4px solid #000 !important; border-radius: 20px !important; padding: 28px !important; width: 100% !important; box-shadow: 6px 6px 0px #000 !important;">
        <div style="font-size: 11px !important; color: #666 !important; font-weight: 800 !important; letter-spacing: 1.5px !important; margin-bottom: 16px !important; text-transform: uppercase !important; font-family: 'Montserrat', sans-serif !important;">MANDATORY QUESTION</div>
        
        <div style="font-weight: 700 !important; font-size: 18px !important; margin-bottom: 24px !important; line-height: 1.4 !important; font-family: 'Inter', sans-serif !important; color: #000 !important;">
          ${randomQuestion.q}
        </div>
        
        <input type="text" id="focus-guard-answer" placeholder="Type your answer..." style="width: 100% !important; padding: 16px !important; background: #F0F0F0 !important; border: 3px solid #000 !important; border-radius: 12px !important; font-size: 16px !important; font-family: 'Inter', sans-serif !important; font-weight: 700 !important; outline: none !important; margin-bottom: 16px !important; text-align: center !important;" autocomplete="off">
        
        <p id="focus-guard-error" style="color: #FB7185 !important; font-size: 14px !important; font-weight: 900 !important; margin: 0 0 16px 0 !important; display: none !important; font-family: 'Montserrat', sans-serif !important;">WRONG. TRY AGAIN.</p>
        <p id="focus-guard-success" style="color: #4ADE80 !important; font-size: 14px !important; font-weight: 900 !important; margin: 0 0 16px 0 !important; display: none !important; font-family: 'Montserrat', sans-serif !important;">CORRECT! UNLOCKING...</p>
        
        <button id="focus-guard-submit" style="width: 100% !important; padding: 16px !important; background: #000 !important; color: #FFD500 !important; border: 3px solid #000 !important; border-radius: 12px !important; font-family: 'Montserrat', sans-serif !important; font-size: 18px !important; font-weight: 900 !important; cursor: pointer !important; box-shadow: 6px 6px 0px #000 !important; transition: all 0.1s !important;">SUBMIT</button>
      </div>
    </div>
  `;

  (document.body || document.documentElement).appendChild(overlay);

  const input = document.getElementById('focus-guard-answer');
  const submitBtn = document.getElementById('focus-guard-submit');
  const errorMsg = document.getElementById('focus-guard-error');
  const successMsg = document.getElementById('focus-guard-success');
  const modal = document.getElementById('fg-modal');

  setTimeout(() => input.focus(), 200);

  submitBtn.onmousedown = () => {
    submitBtn.style.boxShadow = '2px 2px 0px #000';
    submitBtn.style.transform = 'translate(4px, 4px)';
  };
  submitBtn.onmouseup = () => {
    submitBtn.style.boxShadow = '6px 6px 0px #000';
    submitBtn.style.transform = 'translate(0, 0)';
  };

  const handleCorrect = () => {
    errorMsg.style.display = 'none';
    successMsg.style.display = 'block';
    input.disabled = true;
    submitBtn.disabled = true;
    
    setTimeout(() => {
      overlay.style.transition = 'opacity 0.4s ease-out';
      overlay.style.opacity = '0';
      setTimeout(() => {
        overlay.remove();
        // Remove ALL scroll lock styles
        if (document.documentElement) document.documentElement.style.overflow = '';
        if (document.documentElement) document.documentElement.style.height = '';
        if (document.body) document.body.style.overflow = '';
        if (document.body) document.body.style.height = '';
        
        // Save bypass to storage so it survives refreshes/navigation
        const domain = window.location.hostname.toLowerCase().replace(/^www\./, "");
        chrome.storage.local.get("bypassedDomains", (data) => {
          const bypassed = data.bypassedDomains || {};
          bypassed[domain] = Date.now() + 120000; // 2 minutes
          chrome.storage.local.set({ bypassedDomains: bypassed }, () => {
            injectStolenTimeToast(120);
          });
        });
      }, 400);
    }, 1000);
  };

  const injectStolenTimeToast = (secondsLeft) => {
    if (document.getElementById('fg-stolen-toast')) return;

    const toast = document.createElement('div');
    toast.id = 'fg-stolen-toast';
    toast.style.cssText = `
      position: fixed !important;
      bottom: 24px !important;
      right: 24px !important;
      background: #FFD500 !important;
      color: #000 !important;
      border: 3px solid #000 !important;
      border-radius: 9999px !important;
      padding: 12px 24px !important;
      font-family: 'Inter', sans-serif !important;
      font-weight: 800 !important;
      font-size: 18px !important;
      box-shadow: 6px 6px 0px #000 !important;
      z-index: 2147483647 !important;
      display: flex !important;
      align-items: center !important;
      gap: 12px !important;
      pointer-events: none !important;
      transition: all 0.2s ease !important;
    `;
    
    toast.innerHTML = `
      <span style="font-size: 24px !important;">⏳</span>
      <div>
        <div style="font-size: 10px !important; text-transform: uppercase !important; opacity: 0.8 !important; letter-spacing: 1px !important;">Stolen Time</div>
        <div id="fg-stolen-timer">02:00</div>
      </div>
    `;
    
    (document.body || document.documentElement).appendChild(toast);
    
    let timeLeft = secondsLeft;
    const timerText = document.getElementById('fg-stolen-timer');
    
    const updateDisplay = () => {
      const m = Math.floor(timeLeft / 60);
      const s = (timeLeft % 60).toString().padStart(2, '0');
      if (timerText) timerText.textContent = `0${m}:${s}`;
    };

    updateDisplay();
    
    const interval = setInterval(() => {
      timeLeft--;
      if (timeLeft <= 0) {
        clearInterval(interval);
        // Clear bypass from storage before reload
        const domain = window.location.hostname.toLowerCase().replace(/^www\./, "");
        chrome.storage.local.get("bypassedDomains", (data) => {
          const bypassed = data.bypassedDomains || {};
          delete bypassed[domain];
          chrome.storage.local.set({ bypassedDomains: bypassed }, () => {
            window.location.reload();
          });
        });
      } else {
        updateDisplay();
        if (timeLeft <= 10) {
          toast.style.background = timeLeft % 2 === 0 ? '#FF3366' : '#FFD500';
          toast.style.color = timeLeft % 2 === 0 ? '#FFF' : '#000';
          toast.style.transform = `scale(${1 + (10-timeLeft)*0.02})`;
        }
      }
    }, 1000);
  };

  const handleWrong = () => {
    errorMsg.style.display = 'block';
    input.value = '';
    input.focus();
    modal.classList.remove('fg-modal-shake');
    void modal.offsetWidth;
    modal.classList.add('fg-modal-shake');
  };

  const check = () => {
    if (input.value.trim().toLowerCase() === randomQuestion.a.toLowerCase()) {
      handleCorrect();
    } else {
      handleWrong();
    }
  };

  submitBtn.onclick = check;
  input.onkeypress = (e) => { if (e.key === 'Enter') check(); };
}

