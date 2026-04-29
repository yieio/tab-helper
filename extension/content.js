
let debounceTimer = null;
const DEBOUNCE_DELAY = 1000;

function extractPageSummary() {
  let summary = '';
  
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc && metaDesc.content) {
    summary = metaDesc.content.trim();
  }
  
  if (!summary) {
    const h1 = document.querySelector('h1');
    if (h1 && h1.textContent) {
      summary = h1.textContent.trim();
    }
  }
  
  return summary;
}

function triggerCapture() {
  if (document.visibilityState !== 'visible') {
    return;
  }
  
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
    return;
  }
  
  const summary = extractPageSummary();
  
  try {
    chrome.runtime.sendMessage({
      type: 'REQUEST_CAPTURE',
      summary: summary
    });
  } catch (err) {
    console.error('[tab-out] Failed to send message:', err);
  }
}

function debounceCapture() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(triggerCapture, DEBOUNCE_DELAY);
}

const events = ['scroll', 'click', 'keyup', 'mousemove'];
events.forEach(event => {
  document.addEventListener(event, debounceCapture, { passive: true });
});

document.addEventListener('DOMContentLoaded', () => {
  debounceCapture();
});

