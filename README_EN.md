<div align="center">

<img src="icons/icon128.png" width="76" height="76" alt="Bili Spoiler Shield Logo" />

# Bili Spoiler Shield

**A lightweight, privacy-first spoiler blocker for Bilibili web (Manifest V3)**

Video Card Filtering · Shadow DOM Comment Shielding · Drag-and-Drop IP Groups · Smart Negation Tolerance · iOS Liquid Glass UI

![Manifest V3](https://img.shields.io/badge/Manifest-V3-00AEEC?style=flat-square)
![Browser](https://img.shields.io/badge/Browser-Edge%20%7C%20Chrome-FB7299?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-22B85C?style=flat-square)
![Language](https://img.shields.io/badge/Language-简体中文%20%7C%20English-7C5CFF?style=flat-square)

[简体中文](./README.md) | **English**

</div>

---

## ✨ Features

- **🎯 Multi-Page Video Card Filtering**
  - Covers Home, Search, Video Recommendation Feeds, and Dynamics cards with automatic anti-nesting protection and live dynamic/SPA monitoring.
  - Matches titles, uploader names, and descriptions (case-insensitive with zero-width character normalization).
  - Supports **Blur mode** (frosted glass overlay with matched keywords and one-click `Reveal`) and **Hide mode**.
- **🏷️ Optional Real Video Tag Verification**
  - Extracts BV IDs from cards and silently fetches tags via `https://api.bilibili.com/x/tag/archive/tags?bvid=...`.
  - Built-in memory caching, `IntersectionObserver` viewport lazy-triggering, concurrency limit (2), interval throttling (350ms), and automatic rate-limit cooldown.
- **💬 Modern Shadow DOM Comment Shielding**
  - Recursively penetrates nested Web Components (`<bili-comments>`, `bili-comment-renderer`, `bili-comment-reply-renderer`, `bili-rich-text`, etc.) with legacy DOM fallback.
  - Attaches debounced (200ms) `MutationObserver` instances inside each comment `shadowRoot` to catch lazy-loaded comments and expanded sub-replies.
  - Injects isolated styles inside each `shadowRoot` and shields only the comment text without breaking avatars, likes, or reply buttons.
- **🧠 Smart Negation Tolerance & Safe Allowlist**
  - Automatically skips safe phrases (`无剧透`, `no spoiler`, `spoiler-free`, etc.) and common negation prefixes, while still catching true spoilers after contrastive turns or double negations.
  - View built-in safe phrases and manage **custom allowlist words** directly in the popup with **exact and adjacent exemption** (e.g., adding `Guide` or `OST` exempts `XX Guide` / `XX OST` while still blocking other spoiler terms in the same sentence).
- **🗂️ IP Keyword Groups & iOS Liquid Glass UI**
  - Organize keywords into per-IP groups with one-click header toggling, inline renaming, collapse/expand, and HTML5 drag-and-drop sorting (within and across groups, with smooth edge auto-scrolling).
  - Features **Light / Dark / System** Liquid Glass themes, **Round / Sharp** corner styles, and one-click **Chinese / English** language switching synced across both popup and Bilibili page overlays.

---

## 🔒 Privacy & Permissions

- **100% Local**: All keyword groups, allowlists, and UI preferences stay locally in `chrome.storage.local`. Zero telemetry, zero analytics, no third-party servers.
- **No Cookies Sent**: Real Tag API requests strictly use `credentials: 'omit'` and never access your Bilibili login session.
- **Minimal Permissions**: Only requests `storage` and `*://*.bilibili.com/*`.

---

## 📦 Installation (Microsoft Edge / Chrome)

1. Download the latest `bili-spoiler-shield-vX.Y.Z.zip` from **[Releases](../../releases)** and extract it to a permanent folder.
2. Open `edge://extensions/` (or `chrome://extensions/`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
5. Pin **Bili Spoiler Shield** to your toolbar and switch language via **`中 / EN`** anytime.

---

## 🗺️ Roadmap

- [ ] JSON Import / Export for easy community keyword pack sharing
- [ ] Toolbar badge showing blocked count on the active tab
- [ ] Optional Regex / exact match toggle per keyword
- [ ] Microsoft Edge Add-ons Store listing

---

## 📄 License

Released under the [MIT License](./LICENSE). Issues and Pull Requests are welcome!
