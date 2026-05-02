// youtube.js

const SHORTS_FILTER_STYLE_ID = 'focus-guard-surgical-filters';

const SHORTS_CSS = `
  /* Sidebar 'Shorts' button (full guide) */
  ytd-guide-entry-renderer:has(a[title="Shorts"]),
  /* Sidebar 'Shorts' button (mini guide) */
  ytd-mini-guide-entry-renderer[aria-label="Shorts"],
  ytd-mini-guide-entry-renderer:has(a[title="Shorts"]),
  /* Shorts shelf on Homepage */
  ytd-rich-shelf-renderer[is-shorts],
  ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]),
  ytd-reel-shelf-renderer,
  /* Mobile bottom bar shorts button */
  ytd-pivot-bar-item-renderer:has(a[href*="/shorts"]) {
    display: none !important;
  }
`;

function injectStyles() {
  if (document.getElementById(SHORTS_FILTER_STYLE_ID)) {
    return; // Already injected
  }

  const styleEl = document.createElement('style');
  styleEl.id = SHORTS_FILTER_STYLE_ID;
  styleEl.textContent = SHORTS_CSS;

  // Ensure head exists, if not, append to documentElement
  const target = document.head || document.documentElement;
  if (target) {
    target.appendChild(styleEl);
  }
}

chrome.storage.local.get("blockShorts", (data) => {
  // If explicitly set to false, do not block shorts
  if (data.blockShorts === false) {
    return;
  }

  // Initial injection
  injectStyles();

  // YouTube is an SPA, so the head might be modified or recreated.
  // Use a MutationObserver to ensure our style tag persists.
  const observer = new MutationObserver((mutations) => {
    // Instead of checking every mutation deeply, just check if our style element is still in the DOM
    if (!document.getElementById(SHORTS_FILTER_STYLE_ID)) {
      injectStyles();
    }
  });

  // Start observing the document for structural changes
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
});
