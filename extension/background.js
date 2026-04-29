/**
 * background.js — Service Worker for Tab Out
 *
 * Features:
 * 1. Badge count updates (existing)
 * 2. Capture tab screenshots and summaries
 * 3. Track tab inactive time for visual aging
 * 4. Time distribution tracking for daily browsing stats
 */

// ─── Time Distribution Tracking ────────────────────────────────────────────────

let currentDomain = null;
let startTime = null;
let isIdle = false;

const IDLE_THRESHOLD = 120; // 2 minutes in seconds

function getTodayKey() {
  const today = new Date();
  return `time_stats_${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

function extractDomain(url) {
  try {
    const urlObj = new URL(url);
    let hostname = urlObj.hostname;
    // 移除 www. 前缀
    if (hostname.startsWith('www.')) {
      hostname = hostname.slice(4);
    }
    return hostname;
  } catch {
    return null;
  }
}

async function saveTime() {
  if (!currentDomain || !startTime) return;

  const endTime = Date.now();
  const duration = endTime - startTime;

  if (duration < 1000) return; // 少于1秒不计入

  const key = getTodayKey();
  const result = await chrome.storage.local.get(key);
  const stats = result[key] || {};
  stats[currentDomain] = (stats[currentDomain] || 0) + duration;

  await chrome.storage.local.set({ [key]: stats });
}

function shouldTrackUrl(url) {
  if (!url) return false;
  return (
    !url.startsWith('chrome://') &&
    !url.startsWith('chrome-extension://') &&
    !url.startsWith('about:') &&
    !url.startsWith('edge://') &&
    !url.startsWith('brave://')
  );
}

async function startTracking(tabId) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) return;

    // 排除 newtab 和内部页面
    if (!shouldTrackUrl(tab.url)) {
      await stopTracking();
      return;
    }

    const domain = extractDomain(tab.url);
    if (!domain || domain === '') return;

    // 先保存之前的时间
    await saveTime();

    currentDomain = domain;
    startTime = Date.now();
  } catch (err) {
    console.error('[tab-out] Start tracking failed:', err);
  }
}

async function stopTracking() {
  await saveTime();
  currentDomain = null;
  startTime = null;
}

// ─── Event Listeners for Time Tracking ─────────────────────────────────────────

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  if (isIdle) return;
  await startTracking(activeInfo.tabId);
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await stopTracking();
  } else {
    if (!isIdle) {
      await startTracking();
    }
  }
});

chrome.idle.setDetectionInterval(IDLE_THRESHOLD);
chrome.idle.onStateChanged.addListener(async (newState) => {
  if (newState === 'idle' || newState === 'locked') {
    isIdle = true;
    await stopTracking();
  } else {
    isIdle = false;
    await startTracking();
  }
});

// 初始化时开始跟踪当前标签页
chrome.runtime.onStartup.addListener(() => startTracking());
chrome.runtime.onInstalled.addListener(() => startTracking());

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
