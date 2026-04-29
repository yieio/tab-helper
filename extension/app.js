/* ================================================================
   Tab Out — Dashboard App (Pure Extension Edition)
   ================================================================ */

'use strict';


/* ----------------------------------------------------------------
   TIME DISTRIBUTION HELPERS
   ---------------------------------------------------------------- */

const TIME_COLORS = [
  '#c8713a', '#5a7a62', '#5a6b7a', '#b35a5a',
  '#8aaa92', '#8a9baa', '#d4b896', '#e8a070'
];

function getTodayKey() {
  const today = new Date();
  return `time_stats_${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

function formatDuration(ms) {
  const minutes = Math.floor(ms / 60000);
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (hours > 0) {
    if (remainingMinutes > 0) {
      return `${hours}h ${remainingMinutes}m`;
    }
    return `${hours}h`;
  }
  return `${remainingMinutes}m`;
}

function generateInsight(stats) {
  const entries = Object.entries(stats).sort((a, b) => b[1] - a[1]);
  const totalMs = Object.values(stats).reduce((sum, val) => sum + val, 0);

  if (totalMs === 0) {
    return "☕ No browsing history today, start your focus time!";
  }

  const topDomain = entries[0][0];
  const topDuration = entries[0][1];
  const topPercent = Math.round((topDuration / totalMs) * 100);

  const totalHours = Math.floor(totalMs / 3600000);
  const totalMinutes = Math.floor((totalMs % 3600000) / 60000);
  let totalStr = '';
  if (totalHours > 0) {
    totalStr = `${totalHours} hour${totalHours !== 1 ? 's' : ''}`;
    if (totalMinutes > 0) {
      totalStr += ` ${totalMinutes} minute${totalMinutes !== 1 ? 's' : ''}`;
    }
  } else {
    totalStr = `${totalMinutes} minute${totalMinutes !== 1 ? 's' : ''}`;
  }

  const insights = [
    `☕ Great job! You've been browsing for ${totalStr} today, spending the most time on ${friendlyDomain(topDomain)}.`,
    `⏰ Today you spent ${formatDuration(topDuration)} on ${friendlyDomain(topDomain)}, which is ${topPercent}% of your browsing time.`,
    `📊 Today's focus time: ${totalStr}, ${friendlyDomain(topDomain)} is your time sink (${topPercent}%).`,
    `🌟 What a day! You've browsed for ${totalStr}, and ${friendlyDomain(topDomain)} takes the lead.`
  ];

  return insights[Math.floor(Math.random() * insights.length)];
}

async function renderTimeDistribution() {
  const key = getTodayKey();
  const result = await chrome.storage.local.get(key);
  const stats = result[key] || {};

  // 过滤掉小于1分钟的时间
  const filteredStats = {};
  Object.entries(stats).forEach(([domain, ms]) => {
    if (ms >= 60000) { // 至少1分钟
      filteredStats[domain] = ms;
    }
  });

  const insightEl = document.getElementById('time-insight');
  const colorBarEl = document.getElementById('color-bar');
  const colorBarContainer = document.getElementById('color-bar-container');
  const tooltipEl = document.getElementById('color-bar-tooltip');

  // 渲染箴言
  insightEl.textContent = generateInsight(filteredStats);

  // 渲染彩色进度条
  const entries = Object.entries(filteredStats).sort((a, b) => b[1] - a[1]);
  const totalMs = Object.values(filteredStats).reduce((sum, val) => sum + val, 0);

  if (totalMs === 0) {
    colorBarEl.innerHTML = '';
    colorBarEl.style.display = 'none';
    return;
  }

  colorBarEl.style.display = 'flex';

  let segmentsHtml = '';
  entries.forEach(([domain, ms], index) => {
    const percent = (ms / totalMs) * 100;
    const color = TIME_COLORS[index % TIME_COLORS.length];
    segmentsHtml += `<div class="color-segment" data-domain="${domain}" data-duration="${ms}" style="width: ${percent}%; background-color: ${color};"></div>`;
  });

  colorBarEl.innerHTML = segmentsHtml;

  // 添加悬停效果
  const segments = colorBarEl.querySelectorAll('.color-segment');
  segments.forEach(segment => {
    segment.addEventListener('mouseenter', (e) => {
      const domain = e.target.dataset.domain;
      const duration = parseInt(e.target.dataset.duration);
      tooltipEl.innerHTML = `<strong>${friendlyDomain(domain)}</strong>: ${formatDuration(duration)}`;
      tooltipEl.style.display = 'block';
    });

    segment.addEventListener('mouseleave', () => {
      tooltipEl.style.display = 'none';
    });
  });
}


/* ----------------------------------------------------------------
   CHROME TABS — Direct API Access
   ---------------------------------------------------------------- */

let openTabs = [];
let tabMetaCache = {};

async function fetchOpenTabs() {
  try {
    const extensionId = chrome.runtime.id;
    const newtabUrl = `chrome-extension://${extensionId}/index.html`;

    const tabs = await chrome.tabs.query({});
    openTabs = tabs.map(t => ({
      id:           t.id,
      url:          t.url,
      title:        t.title,
      windowId:     t.windowId,
      active:       t.active,
      lastAccessed: t.lastAccessed || 0, // 保存Chrome的lastAccessed
      isTabOut:     t.url === newtabUrl || t.url === 'chrome://newtab/',
    }));
  } catch {
    openTabs = [];
  }
}

async function loadTabMeta() {
  try {
    const result = await chrome.storage.local.get();
    tabMetaCache = {};
    for (const key in result) {
      if (key.startsWith('tabMeta_')) {
        const tabId = parseInt(key.replace('tabMeta_', ''), 10);
        tabMetaCache[tabId] = result[key];
      }
    }
  } catch (err) {
    console.error('[tab-out] Failed to load tab meta:', err);
    tabMetaCache = {};
  }
}

async function closeTabsByUrls(urls) {
  if (!urls || urls.length === 0) return;

  const targetHostnames = [];
  const exactUrls = new Set();

  for (const u of urls) {
    if (u.startsWith('file://')) {
      exactUrls.add(u);
    } else {
      try { targetHostnames.push(new URL(u).hostname); }
      catch {}
    }
  }

  const allTabs = await chrome.tabs.query({});
  const toClose = allTabs
    .filter(tab => {
      const tabUrl = tab.url || '';
      if (tabUrl.startsWith('file://') && exactUrls.has(tabUrl)) return true;
      try {
        const tabHostname = new URL(tabUrl).hostname;
        return tabHostname && targetHostnames.includes(tabHostname);
      } catch { return false; }
    })
    .map(tab => tab.id);

  if (toClose.length > 0) await chrome.tabs.remove(toClose);
  await fetchOpenTabs();
}

async function closeTabsExact(urls) {
  if (!urls || urls.length === 0) return;
  const urlSet = new Set(urls);
  const allTabs = await chrome.tabs.query({});
  const toClose = allTabs.filter(t => urlSet.has(t.url)).map(t => t.id);
  if (toClose.length > 0) await chrome.tabs.remove(toClose);
  await fetchOpenTabs();
}

async function focusTab(url) {
  if (!url) return;
  const allTabs = await chrome.tabs.query({});
  const currentWindow = await chrome.windows.getCurrent();

  let matches = allTabs.filter(t => t.url === url);

  if (matches.length === 0) {
    try {
      const targetHost = new URL(url).hostname;
      matches = allTabs.filter(t => {
        try { return new URL(t.url).hostname === targetHost; }
        catch { return false; }
      });
    } catch {}
  }

  if (matches.length === 0) return;

  const match = matches.find(t => t.windowId !== currentWindow.id) || matches[0];
  await chrome.tabs.update(match.id, { active: true });
  await chrome.windows.update(match.windowId, { focused: true });
}

async function closeDuplicateTabs(urls, keepOne = true) {
  const allTabs = await chrome.tabs.query({});
  const toClose = [];

  for (const url of urls) {
    const matching = allTabs.filter(t => t.url === url);
    if (keepOne) {
      const keep = matching.find(t => t.active) || matching[0];
      for (const tab of matching) {
        if (tab.id !== keep.id) toClose.push(tab.id);
      }
    } else {
      for (const tab of matching) toClose.push(tab.id);
    }
  }

  if (toClose.length > 0) await chrome.tabs.remove(toClose);
  await fetchOpenTabs();
}

async function closeTabOutDupes() {
  const extensionId = chrome.runtime.id;
  const newtabUrl = `chrome-extension://${extensionId}/index.html`;

  const allTabs = await chrome.tabs.query({});
  const currentWindow = await chrome.windows.getCurrent();
  const tabOutTabs = allTabs.filter(t =>
    t.url === newtabUrl || t.url === 'chrome://newtab/'
  );

  if (tabOutTabs.length <= 1) return;

  const keep =
    tabOutTabs.find(t => t.active && t.windowId === currentWindow.id) ||
    tabOutTabs.find(t => t.active) ||
    tabOutTabs[0];
  const toClose = tabOutTabs.filter(t => t.id !== keep.id).map(t => t.id);
  if (toClose.length > 0) await chrome.tabs.remove(toClose);
  await fetchOpenTabs();
}


/* ----------------------------------------------------------------
   SAVED FOR LATER — chrome.storage.local
   ---------------------------------------------------------------- */

async function saveTabForLater(tab) {
  const { deferred = [] } = await chrome.storage.local.get('deferred');
  deferred.push({
    id:        Date.now().toString(),
    url:       tab.url,
    title:     tab.title,
    savedAt:   new Date().toISOString(),
    completed: false,
    dismissed: false,
  });
  await chrome.storage.local.set({ deferred });
}

async function getSavedTabs() {
  const { deferred = [] } = await chrome.storage.local.get('deferred');
  const visible = deferred.filter(t => !t.dismissed);
  return {
    active:   visible.filter(t => !t.completed),
    archived: visible.filter(t => t.completed),
  };
}

async function checkOffSavedTab(id) {
  const { deferred = [] } = await chrome.storage.local.get('deferred');
  const tab = deferred.find(t => t.id === id);
  if (tab) {
    tab.completed = true;
    tab.completedAt = new Date().toISOString();
    await chrome.storage.local.set({ deferred });
  }
}

async function dismissSavedTab(id) {
  const { deferred = [] } = await chrome.storage.local.get('deferred');
  const tab = deferred.find(t => t.id === id);
  if (tab) {
    tab.dismissed = true;
    await chrome.storage.local.set({ deferred });
  }
}


/* ----------------------------------------------------------------
   UI HELPERS
   ---------------------------------------------------------------- */

function playCloseSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const t = ctx.currentTime;

    const duration = 0.25;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < data.length; i++) {
      const pos = i / data.length;
      const env = pos < 0.1 ? pos / 0.1 : Math.pow(1 - (pos - 0.1) / 0.9, 1.5);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.0;
    filter.frequency.setValueAtTime(4000, t);
    filter.frequency.exponentialRampToValueAtTime(400, t + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(t);

    setTimeout(() => ctx.close(), 500);
  } catch {}
}

function shootConfetti(x, y) {
  const colors = [
    '#c8713a', '#e8a070', '#5a7a62', '#8aaa92', '#5a6b7a',
    '#8a9baa', '#d4b896', '#b35a5a'
  ];
  const particleCount = 17;

  for (let i = 0; i < particleCount; i++) {
    const el = document.createElement('div');
    const isCircle = Math.random() > 0.5;
    const size = 5 + Math.random() * 6;
    const color = colors[Math.floor(Math.random() * colors.length)];

    el.style.cssText = `
      position: fixed;
      left: ${x}px;
      top: ${y}px;
      width: ${size}px;
      height: ${size}px;
      background: ${color};
      border-radius: ${isCircle ? '50%' : '2px'};
      pointer-events: none;
      z-index: 9999;
      transform: translate(-50%, -50%);
      opacity: 1;
    `;
    document.body.appendChild(el);

    const angle   = Math.random() * Math.PI * 2;
    const speed   = 60 + Math.random() * 120;
    const vx      = Math.cos(angle) * speed;
    const vy      = Math.sin(angle) * speed - 80;
    const gravity = 200;
    const startTime = performance.now();
    const duration  = 700 + Math.random() * 200;

    function frame(now) {
      const elapsed  = (now - startTime) / 1000;
      const progress = elapsed / (duration / 1000);

      if (progress >= 1) { el.remove(); return; }

      const px = vx * elapsed;
      const py = vy * elapsed + 0.5 * gravity * elapsed * elapsed;
      const opacity = progress < 0.5 ? 1 : 1 - (progress - 0.5) * 2;
      const rotate  = elapsed * 200 * (isCircle ? 0 : 1);

      el.style.transform = `translate(calc(-50% + ${px}px), calc(-50% + ${py}px)) rotate(${rotate}deg)`;
      el.style.opacity = opacity;

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
}

function animateCardOut(card) {
  if (!card) return;

  const rect = card.getBoundingClientRect();
  shootConfetti(rect.left + rect.width / 2, rect.top + rect.height / 2);

  card.classList.add('closing');
  setTimeout(() => {
    card.remove();
    checkAndShowEmptyState();
  }, 300);
}

function showToast(message) {
  const toast = document.getElementById('toast');
  document.getElementById('toastText').textContent = message;
  toast.classList.add('visible');
  setTimeout(() => toast.classList.remove('visible'), 2500);
}

function checkAndShowEmptyState() {
  const missionsEl = document.getElementById('openTabsMissions');
  if (!missionsEl) return;

  const remaining = missionsEl.querySelectorAll('.mission-card:not(.closing)').length;
  if (remaining > 0) return;

  missionsEl.innerHTML = `
    <div class="missions-empty-state">
      <div class="empty-checkmark">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />
        </svg>
      </div>
      <div class="empty-title">Inbox zero, but for tabs.</div>
      <div class="empty-subtitle">You're free.</div>
    </div>`;

  const countEl = document.getElementById('openTabsSectionCount');
  if (countEl) countEl.textContent = '0 domains';
}

function timeAgo(dateStr) {
  if (!dateStr) return '';
  const then = new Date(dateStr);
  const now = new Date();
  const diffMins = Math.floor((now - then) / 60000);
  const diffHours = Math.floor((now - then) / 3600000);
  const diffDays = Math.floor((now - then) / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return diffMins + ' min ago';
  if (diffHours < 24) return diffHours + ' hr' + (diffHours !== 1 ? 's' : '') + ' ago';
  if (diffDays === 1) return 'yesterday';
  return diffDays + ' days ago';
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getDateDisplay() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}


/* ----------------------------------------------------------------
   DOMAIN & TITLE CLEANUP HELPERS
   ---------------------------------------------------------------- */

const FRIENDLY_DOMAINS = {
  'github.com': 'GitHub', 'www.github.com': 'GitHub',
  'gist.github.com': 'GitHub Gist',
  'youtube.com': 'YouTube', 'www.youtube.com': 'YouTube', 'music.youtube.com': 'YouTube Music',
  'x.com': 'X', 'www.x.com': 'X', 'twitter.com': 'X', 'www.twitter.com': 'X',
  'reddit.com': 'Reddit', 'www.reddit.com': 'Reddit', 'old.reddit.com': 'Reddit',
  'substack.com': 'Substack', 'www.substack.com': 'Substack',
  'medium.com': 'Medium', 'www.medium.com': 'Medium',
  'linkedin.com': 'LinkedIn', 'www.linkedin.com': 'LinkedIn',
  'stackoverflow.com': 'Stack Overflow', 'www.stackoverflow.com': 'Stack Overflow',
  'news.ycombinator.com': 'Hacker News',
  'google.com': 'Google', 'www.google.com': 'Google',
  'mail.google.com': 'Gmail', 'docs.google.com': 'Google Docs', 'drive.google.com': 'Google Drive',
  'calendar.google.com': 'Google Calendar', 'meet.google.com': 'Google Meet',
  'gemini.google.com': 'Gemini',
  'chatgpt.com': 'ChatGPT', 'www.chatgpt.com': 'ChatGPT', 'chat.openai.com': 'ChatGPT',
  'claude.ai': 'Claude', 'www.claude.ai': 'Claude', 'code.claude.ai': 'Claude Code',
  'notion.so': 'Notion', 'www.notion.so': 'Notion',
  'figma.com': 'Figma', 'www.figma.com': 'Figma',
  'slack.com': 'Slack', 'app.slack.com': 'Slack',
  'discord.com': 'Discord', 'www.discord.com': 'Discord',
  'wikipedia.org': 'Wikipedia', 'en.wikipedia.org': 'Wikipedia',
  'amazon.com': 'Amazon', 'www.amazon.com': 'Amazon',
  'netflix.com': 'Netflix', 'www.netflix.com': 'Netflix',
  'spotify.com': 'Spotify', 'open.spotify.com': 'Spotify',
  'vercel.com': 'Vercel', 'www.vercel.com': 'Vercel',
  'npmjs.com': 'npm', 'www.npmjs.com': 'npm',
  'developer.mozilla.org': 'MDN',
  'arxiv.org': 'arXiv', 'www.arxiv.org': 'arXiv',
  'huggingface.co': 'Hugging Face', 'www.huggingface.co': 'Hugging Face',
  'producthunt.com': 'Product Hunt', 'www.producthunt.com': 'Product Hunt',
  'xiaohongshu.com': 'RedNote', 'www.xiaohongshu.com': 'RedNote',
  'local-files': 'Local Files',
};

function friendlyDomain(hostname) {
  if (!hostname) return '';
  if (FRIENDLY_DOMAINS[hostname]) return FRIENDLY_DOMAINS[hostname];
  if (hostname.endsWith('.substack.com') && hostname !== 'substack.com') {
    return capitalize(hostname.replace('.substack.com', '')) + "'s Substack";
  }
  if (hostname.endsWith('.github.io')) {
    return capitalize(hostname.replace('.github.io', '')) + ' (GitHub Pages)';
  }
  let clean = hostname
    .replace(/^www\./, '')
    .replace(/\.(com|org|net|io|co|ai|dev|app|so|me|xyz|info|us|uk|co\.uk|co\.jp)$/, '');
  return clean.split('.').map(part => capitalize(part)).join(' ');
}

function getBaseDomain(hostname) {
  if (!hostname) return '';
  
  // 特殊处理已知的常见子域名
  if (hostname === 'local-files') return hostname;
  
  // 处理常见的二级域名
  const secondLevelTlds = [
    '.co.uk', '.co.jp', '.com.br', '.com.au', '.co.nz', '.co.za',
    '.net.au', '.org.au', '.gov.uk', '.ac.uk', '.me.uk',
    '.com.cn', '.net.cn', '.org.cn', '.gov.cn', '.ac.cn',
    '.com.hk', '.net.hk', '.org.hk', '.com.tw', '.net.tw', '.org.tw'
  ];
  
  let baseDomain = hostname;
  let hasTld = false;
  
  // 先检查二级域名
  for (const tld of secondLevelTlds) {
    if (hostname.endsWith(tld)) {
      const withoutTld = hostname.slice(0, -tld.length);
      const parts = withoutTld.split('.');
      baseDomain = (parts.length > 0 ? parts[parts.length - 1] : '') + tld;
      hasTld = true;
      break;
    }
  }
  
  // 如果不是二级域名，处理普通域名
  if (!hasTld) {
    const parts = hostname.split('.');
    if (parts.length > 2) {
      // 有多个部分，取最后两个部分作为主域名
      baseDomain = parts.slice(-2).join('.');
    }
    // 否则，直接返回 hostname
  }
  
  return baseDomain;
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function stripTitleNoise(title) {
  if (!title) return '';
  title = title.replace(/^\(\d+\+?\)\s*/, '');
  title = title.replace(/\s*\([\d,]+\+?\)\s*/g, ' ');
  title = title.replace(/\s*[\-\u2010-\u2015]\s*[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g, '');
  title = title.replace(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g, '');
  title = title.replace(/\s+on X:\s*/, ': ');
  title = title.replace(/\s*\/\s*X\s*$/, '');
  return title.trim();
}

function cleanTitle(title, hostname) {
  if (!title || !hostname) return title || '';

  const friendly = friendlyDomain(hostname);
  const domain = hostname.replace(/^www\./, '');
  const seps = [' - ', ' | ', ' — ', ' · ', ' – '];

  for (const sep of seps) {
    const idx = title.lastIndexOf(sep);
    if (idx === -1) continue;
    const suffix = title.slice(idx + sep.length).trim();
    const suffixLow = suffix.toLowerCase();
    if (
      suffixLow === domain.toLowerCase() ||
      suffixLow === friendly.toLowerCase() ||
      suffixLow === domain.replace(/\.\w+$/, '').toLowerCase() ||
      domain.toLowerCase().includes(suffixLow) ||
      friendly.toLowerCase().includes(suffixLow)
    ) {
      const cleaned = title.slice(0, idx).trim();
      if (cleaned.length >= 5) return cleaned;
    }
  }
  return title;
}

function smartTitle(title, url) {
  if (!url) return title || '';
  let pathname = '', hostname = '';
  try { const u = new URL(url); pathname = u.pathname; hostname = u.hostname; } catch { return title || ''; }
  const titleIsUrl = !title || title === url || title.startsWith(hostname) || title.startsWith('http');

  if ((hostname === 'x.com' || hostname === 'twitter.com' || hostname === 'www.x.com') && pathname.includes('/status/')) {
    const username = pathname.split('/')[1];
    if (username) return titleIsUrl ? `Post by @${username}` : title;
  }

  if (hostname === 'github.com' || hostname === 'www.github.com') {
    const parts = pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const [owner, repo, ...rest] = parts;
      if (rest[0] === 'issues' && rest[1]) return `${owner}/${repo} Issue #${rest[1]}`;
      if (rest[0] === 'pull' && rest[1]) return `${owner}/${repo} PR #${rest[1]}`;
      if (rest[0] === 'blob' || rest[0] === 'tree') return `${owner}/${repo} — ${rest.slice(2).join('/')}`;
      if (titleIsUrl) return `${owner}/${repo}`;
    }
  }

  if ((hostname === 'www.youtube.com' || hostname === 'youtube.com') && pathname === '/watch') {
    if (titleIsUrl) return 'YouTube Video';
  }

  if ((hostname === 'www.reddit.com' || hostname === 'reddit.com' || hostname === 'old.reddit.com') && pathname.includes('/comments/')) {
    const parts = pathname.split('/').filter(Boolean);
    const subIdx = parts.indexOf('r');
    if (subIdx !== -1 && parts[subIdx + 1]) {
      if (titleIsUrl) return `r/${parts[subIdx + 1]} post`;
    }
  }

  return title || url;
}


/* ----------------------------------------------------------------
   SVG ICON STRINGS
   ---------------------------------------------------------------- */
const ICONS = {
  tabs: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M3 8.25V18a2.25 2.25 0 0 0 2.25 2.25h13.5A2.25 2.25 0 0 0 21 18V8.25m-18 0V6a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 6v2.25m-18 0h18" /></svg>`,
  close: `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>`,
};


/* ----------------------------------------------------------------
   VISUAL AGING HELPERS
   ---------------------------------------------------------------- */
function getAgingLevel(lastInactiveTime) {
  const now = Date.now();
  const inactiveDuration = now - lastInactiveTime;
  const HOUR = 3600 * 1000;
  const DAY = 24 * HOUR;

  if (inactiveDuration < 2 * HOUR) return 0;
  if (inactiveDuration < DAY) return 1;
  return 2;
}

function formatInactiveTime(lastInactiveTime) {
  const now = Date.now();
  const diffMs = now - lastInactiveTime;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 2) return 'just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hr${diffHours !== 1 ? 's' : ''} ago`;
  if (diffDays === 1) return 'half a day ago';
  return `${diffDays} day${diffDays !== 1 ? 's' : ''} ago`;
}


/* ----------------------------------------------------------------
   IN-MEMORY STORE FOR OPEN-TAB GROUPS
   ---------------------------------------------------------------- */
let domainGroups = [];


/* ----------------------------------------------------------------
   HELPER: filter out browser-internal pages
   ---------------------------------------------------------------- */
function getRealTabs() {
  return openTabs.filter(t => {
    const url = t.url || '';
    return (
      !url.startsWith('chrome://') &&
      !url.startsWith('chrome-extension://') &&
      !url.startsWith('about:') &&
      !url.startsWith('edge://') &&
      !url.startsWith('brave://')
    );
  });
}

function checkTabOutDupes() {
  const tabOutTabs = openTabs.filter(t => t.isTabOut);
  const banner = document.getElementById('tabOutDupeBanner');
  const countEl = document.getElementById('tabOutDupeCount');
  if (!banner) return;

  if (tabOutTabs.length > 1) {
    if (countEl) countEl.textContent = tabOutTabs.length;
    banner.style.display = 'flex';
  } else {
    banner.style.display = 'none';
  }
}


/* ----------------------------------------------------------------
   OVERFLOW CHIPS
   ---------------------------------------------------------------- */
function buildOverflowChips(hiddenTabs, urlCounts = {}) {
  const hiddenChips = hiddenTabs.map(tab => {
    const label = cleanTitle(smartTitle(stripTitleNoise(tab.title || ''), tab.url), '');
    const count = urlCounts[tab.url] || 1;
    const dupeTag = count > 1 ? ` <span class="chip-dupe-badge">(${count}x)</span>` : '';
    const chipClass = count > 1 ? ' chip-has-dupes' : '';
    const safeUrl = (tab.url || '').replace(/"/g, '&quot;');
    const safeTitle = label.replace(/"/g, '&quot;');
    let domain = '';
    try { domain = new URL(tab.url).hostname; } catch {}
    const faviconUrl = domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=16` : '';
    return `<div class="page-chip clickable${chipClass}" data-action="focus-tab" data-tab-url="${safeUrl}" title="${safeTitle}">
      ${faviconUrl ? `<img class="chip-favicon" src="${faviconUrl}" alt="" onerror="this.style.display='none'">` : ''}
      <span class="chip-text">${label}</span>${dupeTag}
      <div class="chip-actions">
        <button class="chip-action chip-save" data-action="defer-single-tab" data-tab-url="${safeUrl}" data-tab-title="${safeTitle}" title="Save for later">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z" /></svg>
        </button>
        <button class="chip-action chip-close" data-action="close-single-tab" data-tab-url="${safeUrl}" title="Close this tab">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
        </button>
      </div>
    </div>`;
  }).join('');

  return `
    <div class="page-chips-overflow" style="display:none">${hiddenChips}</div>
    <div class="page-chip page-chip-overflow clickable" data-action="expand-chips">
      <span class="chip-text">+${hiddenTabs.length} more</span>
    </div>`;
}


/* ----------------------------------------------------------------
   TAB CARD RENDERER (New with thumbnail and aging)
   ---------------------------------------------------------------- */
function renderTabCard(tab, urlCount) {
  const meta = tabMetaCache[tab.id] || {};
  const agingLevel = meta.lastInactiveTime ? getAgingLevel(meta.lastInactiveTime) : 0;
  const label = cleanTitle(smartTitle(stripTitleNoise(tab.title || ''), tab.url), '');
  const safeUrl = (tab.url || '').replace(/"/g, '&quot;');
  const safeTitle = label.replace(/"/g, '&quot;');
  let domain = '';
  try { domain = new URL(tab.url).hostname; } catch {}
  const faviconUrl = domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=32` : '';
  const dupeTag = urlCount > 1 ? ` <span class="chip-dupe-badge">(${urlCount}x)</span>` : '';
  const agingClass = `aging-level-${agingLevel}`;
  const inactiveLabel = meta.lastInactiveTime ? formatInactiveTime(meta.lastInactiveTime) : '';

  return `
    <div class="tab-card clickable ${agingClass}" data-action="focus-tab" data-tab-url="${safeUrl}" data-tab-id="${tab.id}">
      <div class="tab-top-bar">
        ${inactiveLabel ? `<div class="tab-time-label">${inactiveLabel}</div>` : ''}
        <div class="tab-card-actions">
          <button class="tab-save-btn" data-action="defer-single-tab" data-tab-url="${safeUrl}" data-tab-title="${safeTitle}" title="Save for later">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z" /></svg>
          </button>
          <button class="tab-close-btn" data-action="close-single-tab" data-tab-url="${safeUrl}" title="Close">
            ${ICONS.close}
          </button>
        </div>
      </div>
      ${meta.thumbnail ? `<div class="tab-thumbnail" style="background-image:url('${meta.thumbnail}')"></div>` : ''}
      <div class="tab-header">
        ${faviconUrl ? `<img class="tab-favicon" src="${faviconUrl}" alt="" onerror="this.style.display='none'">` : ''}
        <span class="tab-title">${label}${dupeTag}</span>
      </div>
      ${meta.summary ? `<div class="tab-summary">${meta.summary}</div>` : ''}
    </div>`;
}


/* ----------------------------------------------------------------
   Small thumbnail tab item renderer
   ---------------------------------------------------------------- */
function renderSmallThumbnailTab(tab, urlCount) {
  const meta = tabMetaCache[tab.id] || {};
  const label = cleanTitle(smartTitle(stripTitleNoise(tab.title || ''), tab.url), '');
  const safeUrl = (tab.url || '').replace(/"/g, '&quot;');
  const safeTitle = label.replace(/"/g, '&quot;');
  let domain = '';
  try { domain = new URL(tab.url).hostname; } catch {}
  const faviconUrl = domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=16` : '';
  const dupeTag = urlCount > 1 ? `<span class="chip-dupe-badge">(${urlCount}x)</span>` : '';
  
  return `
    <div class="small-thumbnail-tab clickable" data-action="focus-tab" data-tab-url="${safeUrl}">
      ${faviconUrl ? `<img class="small-favicon" src="${faviconUrl}" alt="" onerror="this.style.display='none'">` : ''}
      <span class="small-tab-title">${label}${dupeTag}</span>
      <div class="tab-card-actions">
        <button class="tab-save-btn" data-action="defer-single-tab" data-tab-url="${safeUrl}" data-tab-title="${safeTitle}" title="Save for later">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z" /></svg>
        </button>
        <button class="tab-close-btn" data-action="close-single-tab" data-tab-url="${safeUrl}" title="Close">
          ${ICONS.close}
        </button>
      </div>
      ${meta.thumbnail ? `<div class="thumbnail-tooltip"><div class="tooltip-thumbnail" style="background-image:url('${meta.thumbnail}')"></div></div>` : ''}
    </div>`;
}

/* ----------------------------------------------------------------
   DOMAIN CARD RENDERER (Updated)
   ---------------------------------------------------------------- */
function renderDomainCard(group) {
  const tabs = group.tabs || [];
  const tabCount = tabs.length;
  const isLanding = group.domain === '__landing-pages__';
  const stableId = 'domain-' + group.domain.replace(/[^a-z0-9]/g, '-');
  
  // 从 originalHostnames 中选择最合适的 hostname 用于显示
  let displayHostname = group.domain;
  if (group.originalHostnames && group.originalHostnames.size > 0) {
    const hostnames = Array.from(group.originalHostnames);
    // 优先选择不带子域名的或 www. 开头的，因为它们通常有更好的友好显示名称
    for (const h of hostnames) {
      if (!h.includes('.') || h.startsWith('www.')) {
        displayHostname = h;
        break;
      }
    }
    // 如果找不到，就用第一个
    if (displayHostname === group.domain) {
      displayHostname = hostnames[0];
    }
  }

  const urlCounts = {};
  for (const tab of tabs) urlCounts[tab.url] = (urlCounts[tab.url] || 0) + 1;
  const dupeUrls = Object.entries(urlCounts).filter(([, c]) => c > 1);
  const hasDupes = dupeUrls.length > 0;
  const totalExtras = dupeUrls.reduce((s, [, c]) => s + c - 1, 0);

  const tabBadge = `<span class="open-tabs-badge">${ICONS.tabs} ${tabCount} tab${tabCount !== 1 ? 's' : ''} open</span>`;
  const dupeBadge = hasDupes ? `<span class="open-tabs-badge" style="color:var(--accent-amber);background:rgba(200,113,58,0.08)">${totalExtras} duplicate${totalExtras !== 1 ? 's' : ''}</span>` : '';

  const seen = new Set();
  const uniqueTabs = [];
  for (const tab of tabs) { if (!seen.has(tab.url)) { seen.add(tab.url); uniqueTabs.push(tab); } }

  let tabsHtml = '';
  
  if (uniqueTabs.length > 0) {
    // Render first (latest) tab as large card
    tabsHtml += renderTabCard(uniqueTabs[0], urlCounts[uniqueTabs[0].url]);
    
    // Render remaining tabs as small thumbnails
    if (uniqueTabs.length > 1) {
      const remainingTabs = uniqueTabs.slice(1);
      tabsHtml += `<div class="small-thumbnails-list">`;
      for (const tab of remainingTabs) {
        tabsHtml += renderSmallThumbnailTab(tab, urlCounts[tab.url]);
      }
      tabsHtml += `</div>`;
    }
  }

  let actionsHtml = `<button class="action-btn close-tabs" data-action="close-domain-tabs" data-domain-id="${stableId}">${ICONS.close} Close all ${tabCount} tab${tabCount !== 1 ? 's' : ''}</button>`;

  if (hasDupes) {
    const dupeUrlsEncoded = dupeUrls.map(([url]) => encodeURIComponent(url)).join(',');
    actionsHtml += `<button class="action-btn" data-action="dedup-keep-one" data-dupe-urls="${dupeUrlsEncoded}">Close ${totalExtras} duplicate${totalExtras !== 1 ? 's' : ''}</button>`;
  }

  return `
    <div class="mission-card domain-card ${hasDupes ? 'has-amber-bar' : 'has-neutral-bar'}" data-domain-id="${stableId}">
      <div class="status-bar"></div>
      <div class="mission-content">
        <div class="mission-top">
          <span class="mission-name">${isLanding ? 'Homepages' : (group.label || friendlyDomain(displayHostname))}</span>
          ${tabBadge}${dupeBadge}
        </div>
        <div class="mission-tabs">${tabsHtml}</div>
        <div class="actions">${actionsHtml}</div>
      </div>
      <div class="mission-meta">
        <div class="mission-page-count">${tabCount}</div>
        <div class="mission-page-label">tabs</div>
      </div>
    </div>`;
}


/* ----------------------------------------------------------------
   SAVED FOR LATER — Render Checklist Column
   ---------------------------------------------------------------- */
async function renderDeferredColumn() {
  const column = document.getElementById('deferredColumn');
  const list = document.getElementById('deferredList');
  const empty = document.getElementById('deferredEmpty');
  const countEl = document.getElementById('deferredCount');
  const archiveEl = document.getElementById('deferredArchive');
  const archiveCountEl = document.getElementById('archiveCount');
  const archiveList = document.getElementById('archiveList');

  if (!column) return;

  try {
    const { active, archived } = await getSavedTabs();

    if (active.length === 0 && archived.length === 0) { column.style.display = 'none'; return; }

    column.style.display = 'block';

    if (active.length > 0) {
      countEl.textContent = `${active.length} item${active.length !== 1 ? 's' : ''}`;
      list.innerHTML = active.map(item => renderDeferredItem(item)).join('');
      list.style.display = 'block';
      empty.style.display = 'none';
    } else {
      list.style.display = 'none';
      countEl.textContent = '';
      empty.style.display = 'block';
    }

    if (archived.length > 0) {
      archiveCountEl.textContent = `(${archived.length})`;
      archiveList.innerHTML = archived.map(item => renderArchiveItem(item)).join('');
      archiveEl.style.display = 'block';
    } else {
      archiveEl.style.display = 'none';
    }
  } catch (err) {
    console.warn('[tab-out] Could not load saved tabs:', err);
    column.style.display = 'none';
  }
}

function renderDeferredItem(item) {
  let domain = '';
  try { domain = new URL(item.url).hostname.replace(/^www\./, ''); } catch {}
  const faviconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=16`;
  const ago = timeAgo(item.savedAt);

  return `
    <div class="deferred-item" data-deferred-id="${item.id}">
      <input type="checkbox" class="deferred-checkbox" data-action="check-deferred" data-deferred-id="${item.id}">
      <div class="deferred-info">
        <a href="${item.url}" target="_blank" rel="noopener" class="deferred-title" title="${(item.title || '').replace(/"/g, '&quot;')}">
          <img src="${faviconUrl}" alt="" style="width:14px;height:14px;vertical-align:-2px;margin-right:4px" onerror="this.style.display='none'">${item.title || item.url}
        </a>
        <div class="deferred-meta"><span>${domain}</span><span>${ago}</span></div>
      </div>
      <button class="deferred-dismiss" data-action="dismiss-deferred" data-deferred-id="${item.id}" title="Dismiss">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
      </button>
    </div>`;
}

function renderArchiveItem(item) {
  const ago = item.completedAt ? timeAgo(item.completedAt) : timeAgo(item.savedAt);
  return `
    <div class="archive-item">
      <a href="${item.url}" target="_blank" rel="noopener" class="archive-item-title" title="${(item.title || '').replace(/"/g, '&quot;')}">
        ${item.title || item.url}
      </a>
      <span class="archive-item-date">${ago}</span>
    </div>`;
}


/* ----------------------------------------------------------------
   MAIN DASHBOARD RENDERER
   ---------------------------------------------------------------- */
async function renderStaticDashboard() {
  const greetingEl = document.getElementById('greeting');
  const dateEl = document.getElementById('dateDisplay');
  if (greetingEl) greetingEl.textContent = getGreeting();
  if (dateEl) dateEl.textContent = getDateDisplay();

  await Promise.all([fetchOpenTabs(), loadTabMeta()]);
  const realTabs = getRealTabs();

  const LANDING_PAGE_PATTERNS = [
    { hostname: 'mail.google.com', test: (p, h) => !h.includes('#inbox/') && !h.includes('#sent/') && !h.includes('#search/') },
    { hostname: 'x.com', pathExact: ['/home'] },
    { hostname: 'www.linkedin.com', pathExact: ['/'] },
    { hostname: 'github.com', pathExact: ['/'] },
    { hostname: 'www.youtube.com', pathExact: ['/'] },
    ...(typeof LOCAL_LANDING_PAGE_PATTERNS !== 'undefined' ? LOCAL_LANDING_PAGE_PATTERNS : []),
  ];

  function isLandingPage(url) {
    try {
      const parsed = new URL(url);
      return LANDING_PAGE_PATTERNS.some(p => {
        const hostnameMatch = p.hostname ? parsed.hostname === p.hostname : (p.hostnameEndsWith ? parsed.hostname.endsWith(p.hostnameEndsWith) : false);
        if (!hostnameMatch) return false;
        if (p.test) return p.test(parsed.pathname, url);
        if (p.pathPrefix) return parsed.pathname.startsWith(p.pathPrefix);
        if (p.pathExact) return p.pathExact.includes(parsed.pathname);
        return parsed.pathname === '/';
      });
    } catch { return false; }
  }

  domainGroups = [];
  const groupMap = {};
  const landingTabs = [];

  const customGroups = typeof LOCAL_CUSTOM_GROUPS !== 'undefined' ? LOCAL_CUSTOM_GROUPS : [];

  function matchCustomGroup(url) {
    try {
      const parsed = new URL(url);
      return customGroups.find(r => {
        const hostMatch = r.hostname ? parsed.hostname === r.hostname : (r.hostnameEndsWith ? parsed.hostname.endsWith(r.hostnameEndsWith) : false);
        if (!hostMatch) return false;
        if (r.pathPrefix) return parsed.pathname.startsWith(r.pathPrefix);
        return true;
      }) || null;
    } catch { return null; }
  }

  // Helper function to get tab time (use lastInactiveTime from meta if available, otherwise Chrome's lastAccessed)
  const getTabTime = (tab) => {
    // 如果标签是活动的，返回当前时间（最新）
    if (tab.active) {
      return Date.now();
    }
    const meta = tabMetaCache[tab.id];
    // 优先用我们自己记录的lastInactiveTime
    if (meta && meta.lastInactiveTime) {
      return meta.lastInactiveTime;
    }
    // 如果Chrome的lastAccessed存在，用它（注意：Chrome的lastAccessed是微秒，要除以1000）
    if (tab.lastAccessed) {
      // Chrome的lastAccessed可能是微秒，检查一下是否大于某个阈值
      // 如果大于 1e12，说明是微秒，转换成毫秒
      const lastAccessedMs = tab.lastAccessed > 1e12 ? tab.lastAccessed / 1000 : tab.lastAccessed;
      return lastAccessedMs;
    }
    // 最后的回退：很早的时间
    return 0;
  };

  // Sort tabs within each domain by time (latest first)
  for (const tab of realTabs) {
    try {
      if (isLandingPage(tab.url)) { landingTabs.push(tab); continue; }
      const customRule = matchCustomGroup(tab.url);
      if (customRule) {
        const key = customRule.groupKey;
        if (!groupMap[key]) groupMap[key] = { domain: key, label: customRule.groupLabel, tabs: [] };
        groupMap[key].tabs.push(tab);
        continue;
      }

      let hostname;
      if (tab.url && tab.url.startsWith('file://')) { hostname = 'local-files'; }
      else { hostname = new URL(tab.url).hostname; }
      if (!hostname) continue;

      const baseDomain = getBaseDomain(hostname);
      
      if (!groupMap[baseDomain]) {
        groupMap[baseDomain] = { domain: baseDomain, originalHostnames: new Set(), tabs: [] };
      }
      groupMap[baseDomain].originalHostnames.add(hostname);
      groupMap[baseDomain].tabs.push(tab);
    } catch {}
  }

  // Sort each group's tabs by time (latest first)
  for (const key in groupMap) {
    groupMap[key].tabs.sort((a, b) => getTabTime(b) - getTabTime(a));
  }
  // Sort landing tabs as well
  landingTabs.sort((a, b) => getTabTime(b) - getTabTime(a));

  if (landingTabs.length > 0) {
    groupMap['__landing-pages__'] = { domain: '__landing-pages__', tabs: landingTabs };
  }

  const landingHostnames = new Set(LANDING_PAGE_PATTERNS.map(p => p.hostname).filter(Boolean));
  const landingSuffixes = LANDING_PAGE_PATTERNS.map(p => p.hostnameEndsWith).filter(Boolean);

  function isLandingDomain(domain) {
    if (landingHostnames.has(domain)) return true;
    return landingSuffixes.some(s => domain.endsWith(s));
  }

  // Helper function to get the latest time from a group
  const getGroupLatestTime = (group) => {
    if (!group.tabs || group.tabs.length === 0) return 0;
    // Since tabs are already sorted by time, first tab is latest
    const firstTab = group.tabs[0];
    return getTabTime(firstTab);
  };
 

  domainGroups = Object.values(groupMap).sort((a, b) => {
    // 不再强制让landing pages排第一，全部按时间排序
    // Sort by latest tab time (newest first)
    const aLatest = getGroupLatestTime(a);
    const bLatest = getGroupLatestTime(b);
    if (aLatest !== bLatest) return bLatest - aLatest;

    // Fallback: if times are same, sort by priority (landing domain优先)
    const aIsPriority = a.domain === '__landing-pages__' || isLandingDomain(a.domain);
    const bIsPriority = b.domain === '__landing-pages__' || isLandingDomain(b.domain);
    if (aIsPriority !== bIsPriority) return aIsPriority ? -1 : 1;

    // Final fallback: sort by number of tabs
    return b.tabs.length - a.tabs.length;
  });
 

  const openTabsSection = document.getElementById('openTabsSection');
  const openTabsMissionsEl = document.getElementById('openTabsMissions');
  const openTabsSectionCount = document.getElementById('openTabsSectionCount');
  const openTabsSectionTitle = document.getElementById('openTabsSectionTitle');

  if (domainGroups.length > 0 && openTabsSection) {
    if (openTabsSectionTitle) openTabsSectionTitle.textContent = 'Open tabs';
    openTabsSectionCount.innerHTML = `${domainGroups.length} domain${domainGroups.length !== 1 ? 's' : ''} &nbsp;&middot;&nbsp; <button class="action-btn close-tabs" data-action="close-all-open-tabs" style="font-size:11px;padding:3px 10px;">${ICONS.close} Close all ${realTabs.length} tabs</button>`;
    openTabsMissionsEl.innerHTML = domainGroups.map(g => renderDomainCard(g)).join('');
    openTabsSection.style.display = 'block';
  } else if (openTabsSection) {
    openTabsSection.style.display = 'none';
  }

  const statTabs = document.getElementById('stat-tabs');
  if (statTabs) statTabs.textContent = openTabs.length;

  checkTabOutDupes();
  await renderDeferredColumn();
}

async function renderDashboard() {
  await renderStaticDashboard();
  await renderTimeDistribution();
}


/* ----------------------------------------------------------------
   EVENT HANDLERS
   ---------------------------------------------------------------- */
function updateCardStats(card) {
  if (!card) return;

  const missionTabs = card.querySelector('.mission-tabs');
  const missionPages = card.querySelector('.mission-pages');
  
  let tabCount = 0;
  
  if (missionTabs) {
    const tabCards = missionTabs.querySelectorAll('.tab-card:not(.closing)');
    const smallThumbnailTabs = missionTabs.querySelectorAll('.small-thumbnail-tab:not(.closing)');
    tabCount = tabCards.length + smallThumbnailTabs.length;
  } else if (missionPages) {
    const pageChips = missionPages.querySelectorAll('.page-chip[data-action="focus-tab"]:not(.closing)');
    tabCount = pageChips.length;
  }

  // 更新 "x tabs open"
  const openTabsBadge = card.querySelector('.open-tabs-badge');
  if (openTabsBadge) {
    openTabsBadge.innerHTML = `${ICONS.tabs} ${tabCount} tab${tabCount !== 1 ? 's' : ''} open`;
  }

  // 更新 "Close all x tabs"
  const closeAllBtn = card.querySelector('.action-btn.close-tabs');
  if (closeAllBtn) {
    closeAllBtn.innerHTML = `${ICONS.close} Close all ${tabCount} tab${tabCount !== 1 ? 's' : ''}`;
  }

  // 更新卡片右侧的数字
  const missionMeta = card.querySelector('.mission-meta');
  if (missionMeta) {
    const pageCount = missionMeta.querySelector('.mission-page-count');
    if (pageCount) pageCount.textContent = tabCount;
  }

  // 如果没有标签了，移除整个卡片
  if (tabCount === 0) {
    animateCardOut(card);
  }

  // 更新顶部的总数量
  updateTotalStats();
}

function updateTotalStats() {
  const realTabs = getRealTabs();
  
  // 更新 "x domains · Close all y tabs"
  const openTabsSectionCount = document.getElementById('openTabsSectionCount');
  const missionCards = document.querySelectorAll('.mission-card:not(.closing)');
  
  if (openTabsSectionCount) {
    openTabsSectionCount.innerHTML = `${missionCards.length} domain${missionCards.length !== 1 ? 's' : ''} &nbsp;&middot;&nbsp; <button class="action-btn close-tabs" data-action="close-all-open-tabs" style="font-size:11px;padding:3px 10px;">${ICONS.close} Close all ${realTabs.length} tab${realTabs.length !== 1 ? 's' : ''}</button>`;
  }

  // 更新统计数字
  const statTabs = document.getElementById('statTabs');
  if (statTabs) statTabs.textContent = openTabs.length;
}

document.addEventListener('click', async (e) => {
  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) return;

  const action = actionEl.dataset.action;

  if (action === 'close-tabout-dupes') {
    await closeTabOutDupes();
    playCloseSound();
    const banner = document.getElementById('tabOutDupeBanner');
    if (banner) {
      banner.style.transition = 'opacity 0.4s';
      banner.style.opacity = '0';
      setTimeout(() => { banner.style.display = 'none'; banner.style.opacity = '1'; }, 400);
    }
    showToast('Closed extra Tab Out tabs');
    return;
  }

  const card = actionEl.closest('.mission-card');

  if (action === 'expand-chips') {
    const overflowContainer = actionEl.parentElement.querySelector('.page-chips-overflow');
    if (overflowContainer) { overflowContainer.style.display = 'contents'; actionEl.remove(); }
    return;
  }

  if (action === 'focus-tab') {
    const tabUrl = actionEl.dataset.tabUrl;
    if (tabUrl) await focusTab(tabUrl);
    return;
  }

  if (action === 'close-single-tab') {
    e.stopPropagation();
    const tabUrl = actionEl.dataset.tabUrl;
    if (!tabUrl) return;

    const allTabs = await chrome.tabs.query({});
    const match = allTabs.find(t => t.url === tabUrl);
    if (match) await chrome.tabs.remove(match.id);
    await fetchOpenTabs();

    playCloseSound();

    const chip = actionEl.closest('.page-chip');
    const tabCard = actionEl.closest('.tab-card');
    const smallThumbnailTab = actionEl.closest('.small-thumbnail-tab');

    // 获取父容器
    const parentCard = actionEl.closest('.mission-card');

    if (chip) {
      const rect = chip.getBoundingClientRect();
      shootConfetti(rect.left + rect.width / 2, rect.top + rect.height / 2);
      chip.style.transition = 'opacity 0.2s, transform 0.2s';
      chip.style.opacity = '0';
      chip.style.transform = 'scale(0.8)';
      setTimeout(() => {
        chip.remove();
        updateCardStats(parentCard);
      }, 200);
    } else if (tabCard) {
      const rect = tabCard.getBoundingClientRect();
      shootConfetti(rect.left + rect.width / 2, rect.top + rect.height / 2);
      tabCard.style.transition = 'opacity 0.2s, transform 0.2s';
      tabCard.style.opacity = '0';
      tabCard.style.transform = 'scale(0.8)';
      setTimeout(() => {
        tabCard.remove();
        updateCardStats(parentCard);
      }, 200);
    } else if (smallThumbnailTab) {
      const rect = smallThumbnailTab.getBoundingClientRect();
      shootConfetti(rect.left + rect.width / 2, rect.top + rect.height / 2);
      smallThumbnailTab.style.transition = 'opacity 0.2s, transform 0.2s';
      smallThumbnailTab.style.opacity = '0';
      smallThumbnailTab.style.transform = 'scale(0.8)';
      setTimeout(() => {
        smallThumbnailTab.remove();
        updateCardStats(parentCard);
      }, 200);
    }

    showToast('Tab closed');
    return;
  }

  if (action === 'defer-single-tab') {
    e.stopPropagation();
    const tabUrl = actionEl.dataset.tabUrl;
    const tabTitle = actionEl.dataset.tabTitle || tabUrl;
    if (!tabUrl) return;

    try { await saveTabForLater({ url: tabUrl, title: tabTitle }); }
    catch (err) { console.error('[tab-out] Failed to save tab:', err); showToast('Failed to save tab'); return; }

    const allTabs = await chrome.tabs.query({});
    const match = allTabs.find(t => t.url === tabUrl);
    if (match) await chrome.tabs.remove(match.id);
    await fetchOpenTabs();

    const chip = actionEl.closest('.page-chip');
    const tabCard = actionEl.closest('.tab-card');
    const smallThumbnailTab = actionEl.closest('.small-thumbnail-tab');
    const parentCard = actionEl.closest('.mission-card');
    
    if (chip) {
      chip.style.transition = 'opacity 0.2s, transform 0.2s';
      chip.style.opacity = '0';
      chip.style.transform = 'scale(0.8)';
      setTimeout(() => {
        chip.remove();
        updateCardStats(parentCard);
      }, 200);
    } else if (tabCard) {
      tabCard.style.transition = 'opacity 0.2s, transform 0.2s';
      tabCard.style.opacity = '0';
      tabCard.style.transform = 'scale(0.8)';
      setTimeout(() => {
        tabCard.remove();
        updateCardStats(parentCard);
      }, 200);
    } else if (smallThumbnailTab) {
      smallThumbnailTab.style.transition = 'opacity 0.2s, transform 0.2s';
      smallThumbnailTab.style.opacity = '0';
      smallThumbnailTab.style.transform = 'scale(0.8)';
      setTimeout(() => {
        smallThumbnailTab.remove();
        updateCardStats(parentCard);
      }, 200);
    }

    showToast('Saved for later');
    await renderDeferredColumn();
    return;
  }

  if (action === 'check-deferred') {
    const id = actionEl.dataset.deferredId;
    if (!id) return;

    await checkOffSavedTab(id);

    const item = actionEl.closest('.deferred-item');
    if (item) {
      item.classList.add('checked');
      setTimeout(() => { item.classList.add('removing'); setTimeout(() => { item.remove(); renderDeferredColumn(); }, 300); }, 800);
    }
    return;
  }

  if (action === 'dismiss-deferred') {
    const id = actionEl.dataset.deferredId;
    if (!id) return;

    await dismissSavedTab(id);
    const item = actionEl.closest('.deferred-item');
    if (item) { item.classList.add('removing'); setTimeout(() => { item.remove(); renderDeferredColumn(); }, 300); }
    return;
  }

  if (action === 'close-domain-tabs') {
    const domainId = actionEl.dataset.domainId;
    const group = domainGroups.find(g => 'domain-' + g.domain.replace(/[^a-z0-9]/g, '-') === domainId);
    if (!group) return;

    const urls = group.tabs.map(t => t.url);
    const useExact = group.domain === '__landing-pages__' || !!group.label;

    if (useExact) { await closeTabsExact(urls); }
    else { await closeTabsByUrls(urls); }

    if (card) { 
      playCloseSound(); 
      animateCardOut(card); 
    }

    const idx = domainGroups.indexOf(group);
    if (idx !== -1) domainGroups.splice(idx, 1);

    const groupLabel = group.domain === '__landing-pages__' ? 'Homepages' : (group.label || friendlyDomain(group.domain));
    showToast(`Closed ${urls.length} tab${urls.length !== 1 ? 's' : ''} from ${groupLabel}`);

    updateTotalStats();
    return;
  }

  if (action === 'dedup-keep-one') {
    const urlsEncoded = actionEl.dataset.dupeUrls || '';
    const urls = urlsEncoded.split(',').map(u => decodeURIComponent(u)).filter(Boolean);
    if (urls.length === 0) return;

    await closeDuplicateTabs(urls, true);
    playCloseSound();

    actionEl.style.transition = 'opacity 0.2s';
    actionEl.style.opacity = '0';
    
    setTimeout(() => {
      actionEl.remove();
      if (card) {
        card.querySelectorAll('.chip-dupe-badge').forEach(b => {
          b.remove();
        });
        card.querySelectorAll('.open-tabs-badge').forEach(badge => {
          if (badge.textContent.includes('duplicate')) {
            badge.remove();
          }
        });
        card.classList.remove('has-amber-bar');
        card.classList.add('has-neutral-bar');
        // 更新卡片统计
        updateCardStats(card);
      }
    }, 200);

    showToast('Closed duplicates, kept one copy each');
    return;
  }

  if (action === 'close-all-open-tabs') {
    const allUrls = openTabs.filter(t => t.url && !t.url.startsWith('chrome') && !t.url.startsWith('about:')).map(t => t.url);
    await closeTabsByUrls(allUrls);
    playCloseSound();

    document.querySelectorAll('#openTabsMissions .mission-card').forEach(c => {
      shootConfetti(
        c.getBoundingClientRect().left + c.offsetWidth / 2,
        c.getBoundingClientRect().top + c.offsetHeight / 2
      );
      animateCardOut(c);
    });
    updateTotalStats();
    showToast('All tabs closed. Fresh start.');
    return;
  }
});

document.addEventListener('click', (e) => {
  const toggle = e.target.closest('#archiveToggle');
  if (!toggle) return;
  toggle.classList.toggle('open');
  const body = document.getElementById('archiveBody');
  if (body) body.style.display = body.style.display === 'none' ? 'block' : 'none';
});

document.addEventListener('input', async (e) => {
  if (e.target.id !== 'archiveSearch') return;
  const q = e.target.value.trim().toLowerCase();
  const archiveList = document.getElementById('archiveList');
  if (!archiveList) return;

  try {
    const { archived } = await getSavedTabs();
    if (q.length < 2) {
      archiveList.innerHTML = archived.map(item => renderArchiveItem(item)).join('');
      return;
    }

    const results = archived.filter(item =>
      (item.title || '').toLowerCase().includes(q) || (item.url || '').toLowerCase().includes(q)
    );
    archiveList.innerHTML = results.map(item => renderArchiveItem(item)).join('')
      || '<div style="font-size:12px;color:var(--muted);padding:8px 0">No results</div>';
  } catch (err) {
    console.warn('[tab-out] Archive search failed:', err);
  }
});


/* ----------------------------------------------------------------
   Thumbnail tooltip smart positioning
   ---------------------------------------------------------------- */
function setupTooltipPositioning() {
  document.addEventListener('mouseover', (e) => {
    const tab = e.target.closest('.small-thumbnail-tab');
    if (!tab) return;
    
    const tooltip = tab.querySelector('.thumbnail-tooltip');
    if (!tooltip) return;
    
    // Reset position class first
    tooltip.classList.remove('tooltip-bottom');
    
    // Check if tooltip would go off the top of the viewport
    const tabRect = tab.getBoundingClientRect();
    const tooltipHeight = 170; // Approximate height including margin
    
    if (tabRect.top - tooltipHeight < 10) {
      tooltip.classList.add('tooltip-bottom');
    }
  });
}

/* ----------------------------------------------------------------
   INITIALIZE
   ---------------------------------------------------------------- */
renderDashboard();
setupTooltipPositioning();

/* ----------------------------------------------------------------
   时间显示自动刷新定时器
   ---------------------------------------------------------------- */
function refreshTimeLabels() {
  const tabCards = document.querySelectorAll('.tab-card');
  const smallThumbnailTabs = document.querySelectorAll('.small-thumbnail-tab');
  
  tabCards.forEach(card => {
    const tabId = card.dataset.tabId;
    if (!tabId) return;
    
    const meta = tabMetaCache[parseInt(tabId)] || {};
    if (!meta.lastInactiveTime) return;
    
    const timeLabel = card.querySelector('.tab-time-label');
    if (timeLabel) {
      timeLabel.textContent = formatInactiveTime(meta.lastInactiveTime);
    }
    
    const oldAgingLevel = card.className.match(/aging-level-(\d)/);
    if (oldAgingLevel) {
      card.classList.remove(`aging-level-${oldAgingLevel[1]}`);
    }
    const newAgingLevel = getAgingLevel(meta.lastInactiveTime);
    card.classList.add(`aging-level-${newAgingLevel}`);
  });
}

setInterval(refreshTimeLabels, 60000);
