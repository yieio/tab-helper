/**
 * background.js — Service Worker for Tab Out
 *
 * Features:
 * 1. Badge count updates (existing)
 * 2. Capture tab screenshots and summaries
 * 3. Track tab inactive time for visual aging
 */

// ─── Badge updater ─────────────────────────────────────────────────────────────

/**
 * updateBadge()
 *
 * Counts open real-web tabs and updates the extension's toolbar badge.
 */
async function updateBadge() {
  try {
    const tabs = await chrome.tabs.query({});
    const count = tabs.filter(t => {
      const url = t.url || '';
      return (
        !url.startsWith('chrome://') &&
        !url.startsWith('chrome-extension://') &&
        !url.startsWith('about:') &&
        !url.startsWith('edge://') &&
        !url.startsWith('brave://')
      );
    }).length;

    await chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' });

    if (count === 0) return;

    let color;
    if (count <= 10) color = '#3d7a4a';
    else if (count <= 20) color = '#b8892e';
    else color = '#b35a5a';

    await chrome.action.setBadgeBackgroundColor({ color });
  } catch {
    chrome.action.setBadgeText({ text: '' });
  }
}

// ─── Tab Meta Storage ───────────────────────────────────────────────────────────

const TAB_META_PREFIX = 'tabMeta_';

async function saveTabMeta(tabId, data) {
  const key = TAB_META_PREFIX + tabId;
  const storage = {};
  storage[key] = {
    tabId,
    ...data,
    lastInactiveTime: Date.now()
  };
  await chrome.storage.local.set(storage);
}

async function deleteTabMeta(tabId) {
  const key = TAB_META_PREFIX + tabId;
  await chrome.storage.local.remove(key);
}

// ─── Capture Handler ───────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  if (message.type === 'REQUEST_CAPTURE' && sender.tab && sender.tab.id) {
    try {
      const tabId = sender.tab.id;
      
      let thumbnail = null;
      try {
        thumbnail = await chrome.tabs.captureVisibleTab(sender.tab.windowId, {
          format: 'jpeg',
          quality: 15
        });
      } catch (captureErr) {
        console.log('[tab-out] Screenshot capture skipped:', captureErr.message);
      }

      await saveTabMeta(tabId, {
        url: sender.tab.url,
        title: sender.tab.title,
        summary: message.summary,
        thumbnail
      });
    } catch (err) {
      console.error('[tab-out] Failed to save tab meta:', err);
    }
  }
  sendResponse && sendResponse({});
  return true;
});

// ─── Tab Event Listeners ───────────────────────────────────────────────────────

// Track when tabs become inactive
let previousActiveTabId = null;

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  if (previousActiveTabId !== null) {
    try {
      const key = TAB_META_PREFIX + previousActiveTabId;
      const result = await chrome.storage.local.get(key);
      if (result[key]) {
        result[key].lastInactiveTime = Date.now();
        const update = {};
        update[key] = result[key];
        await chrome.storage.local.set(update);
      }
    } catch (err) {
      console.error('[tab-out] Failed to update inactive time:', err);
    }
  }
  previousActiveTabId = activeInfo.tabId;
  updateBadge();
});

// Cleanup when tab is removed
chrome.tabs.onRemoved.addListener(async (tabId) => {
  try {
    await deleteTabMeta(tabId);
  } catch (err) {
    console.error('[tab-out] Failed to delete tab meta:', err);
  }
  updateBadge();
});

// Update badge on other tab events
chrome.runtime.onInstalled.addListener(updateBadge);
chrome.runtime.onStartup.addListener(updateBadge);
chrome.tabs.onCreated.addListener(updateBadge);
chrome.tabs.onUpdated.addListener(updateBadge);

// Initial run
updateBadge();
