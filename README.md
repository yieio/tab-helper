# Tab Helper

Keep tabs on your tabs.

Tab Helper is a Chrome extension that replaces your new tab page with a dashboard of everything you have open. Tabs are grouped by domain, sorted by time, with page screenshots, and browsing time distribution stats. Close tabs with a satisfying swoosh + confetti.

No server. No account. No external API calls. Just a Chrome extension.

---

## Features

- **See all your tabs at a glance** on a clean grid, grouped by domain
- **Time-sorted tabs** &mdash; tabs are ordered by last accessed (newest first)
- **Page screenshots** &mdash; thumbnails of each tab for quick visual recognition
- **Browsing time distribution** &mdash; colorful progress bar showing where you spent your time today
- **Homepages group** pulls Gmail inbox, X home, YouTube, LinkedIn, GitHub homepages into one card
- **Close tabs with style** with swoosh sound + confetti burst
- **Duplicate detection** flags when you have the same page open twice, with one-click cleanup
- **Click any tab to jump to it** across windows, no new tab opened
- **Save for later** bookmark tabs to a checklist before closing them
- **Localhost grouping** shows port numbers next to each tab so you can tell your vibe coding projects apart
- **Expandable groups** show the first 8 tabs with a clickable "+N more"
- **100% local** your data never leaves your machine
- **Pure Chrome extension** no server, no Node.js, no npm, no setup beyond loading the extension

---

## Manual Setup

**1. Clone the repo**

```bash
git clone https://github.com/yieio/tab-helper.git
```

**2. Load the Chrome extension**

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Navigate to the `extension/` folder inside the cloned repo and select it

**3. Open a new tab**

You'll see Tab Helper.

---

## How it works

```
You open a new tab
  -> Tab Helper shows your open tabs grouped by domain, sorted by time
  -> Screenshots appear for recently visited tabs
  -> Time distribution bar shows your browsing stats for today
  -> Click any tab title to jump to it
  -> Close groups you're done with (swoosh + confetti)
  -> Save tabs for later before closing them
```

Everything runs inside the Chrome extension. No external server, no API calls, no data sent anywhere. Saved tabs and time stats are stored in `chrome.storage.local`.

---

## Tech stack

| What | How |
|------|-----|
| Extension | Chrome Manifest V3 |
| Storage | chrome.storage.local |
| Sound | Web Audio API (synthesized, no files) |
| Animations | CSS transitions + JS confetti particles |
| Screenshots | chrome.tabs.captureVisibleTab |
| Time tracking | Chrome idle API + background service worker |

---

## License

MIT

---

Built by [Yieio](https://x.com/yieioo) based on Tab Out by [Zara](https://x.com/zarazhangrui)
