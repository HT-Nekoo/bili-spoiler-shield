/**
 * 后台 Service Worker
 * 职责：
 * 1. 安装或更新时初始化默认配置，并自动迁移旧版 keywords 数组为新版 groups 分组结构。
 * 2. 代理请求 B 站视频真实 Tag 接口，借助 host_permissions 避免不同子域下的 CORS 限制。
 */

const STORAGE_KEY = 'biliSpoilerShieldConfig';
const UI_SETTINGS_KEY = 'uiSettings';
const DEFAULT_KEYWORD_TEXTS = ['剧透', '大结局', '真相', '全剧情', '内鬼', '反转'];

const DEFAULT_UI_SETTINGS = {
  theme: 'system', // 'light' | 'dark' | 'system'
  cornerStyle: 'round', // 'round' | 'sharp'
  language: 'zh-CN' // 'zh-CN' | 'en'
};

/**
 * 构建默认分组结构
 * @param {string[]} keywordList
 * @returns {Array}
 */
function createDefaultGroups(keywordList = DEFAULT_KEYWORD_TEXTS) {
  const seen = new Set();
  const items = [];
  let idx = 1;
  for (const raw of keywordList) {
    if (typeof raw !== 'string') continue;
    const text = raw.trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: `item_default_${idx++}`,
      text,
      enabled: true
    });
  }

  return [
    {
      id: 'group_default_general',
      name: '通用防剧透',
      enabled: true,
      collapsed: false,
      items
    }
  ];
}

const DEFAULT_CONFIG = {
  enabled: true,
  filterVideos: true,
  enableTagCheck: false,
  filterComments: true,
  mode: 'blur',
  groups: createDefaultGroups()
};

// 安装或更新时确保配置与外观配置存在，并自动迁移旧版扁平 keywords 数据
chrome.runtime.onInstalled.addListener(async () => {
  try {
    const stored = await chrome.storage.local.get([STORAGE_KEY, UI_SETTINGS_KEY]);
    const existing = stored && stored[STORAGE_KEY];
    const toSave = {};

    if (!stored || !stored[UI_SETTINGS_KEY] || typeof stored[UI_SETTINGS_KEY] !== 'object') {
      toSave[UI_SETTINGS_KEY] = DEFAULT_UI_SETTINGS;
    }

    if (!existing || typeof existing !== 'object') {
      toSave[STORAGE_KEY] = DEFAULT_CONFIG;
    } else if (!Array.isArray(existing.groups)) {
      // 旧版兼容：仅有 keywords 数组而没有 groups 时自动迁移为「通用防剧透」分组
      const legacyKeywords = Array.isArray(existing.keywords)
        ? existing.keywords
        : DEFAULT_KEYWORD_TEXTS;
      toSave[STORAGE_KEY] = {
        enabled: typeof existing.enabled === 'boolean' ? existing.enabled : DEFAULT_CONFIG.enabled,
        filterVideos:
          typeof existing.filterVideos === 'boolean'
            ? existing.filterVideos
            : DEFAULT_CONFIG.filterVideos,
        enableTagCheck:
          typeof existing.enableTagCheck === 'boolean'
            ? existing.enableTagCheck
            : DEFAULT_CONFIG.enableTagCheck,
        filterComments:
          typeof existing.filterComments === 'boolean'
            ? existing.filterComments
            : DEFAULT_CONFIG.filterComments,
        mode: existing.mode === 'hide' ? 'hide' : 'blur',
        groups: createDefaultGroups(legacyKeywords)
      };
    }

    if (Object.keys(toSave).length > 0) {
      await chrome.storage.local.set(toSave);
    }
  } catch (err) {
    console.warn('[BiliSpoilerShield] 初始化或迁移配置失败:', err);
  }
});

/**
 * 校验 BV 号格式，防止异常输入拼入接口地址
 * @param {string} bvid
 * @returns {boolean}
 */
function isValidBvid(bvid) {
  return typeof bvid === 'string' && /^BV[0-9A-Za-z]{10}$/.test(bvid);
}

// 监听来自 content script 的真实 Tag 查询请求
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== 'BSS_FETCH_TAGS') {
    return false;
  }

  const bvid = message.bvid;
  if (!isValidBvid(bvid)) {
    sendResponse({ ok: false, error: 'INVALID_BVID', tags: [] });
    return false;
  }

  const url = `https://api.bilibili.com/x/tag/archive/tags?bvid=${encodeURIComponent(bvid)}`;

  fetch(url, {
    method: 'GET',
    credentials: 'omit',
    headers: {
      Accept: 'application/json'
    }
  })
    .then(async (res) => {
      // 命中风控或频率限制时返回明确状态，供前端队列做冷却退避
      if (res.status === 412 || res.status === 429) {
        sendResponse({
          ok: false,
          rateLimited: true,
          status: res.status,
          tags: []
        });
        return;
      }

      if (!res.ok) {
        sendResponse({
          ok: false,
          status: res.status,
          tags: []
        });
        return;
      }

      const json = await res.json();
      if (!json || typeof json !== 'object') {
        sendResponse({ ok: false, error: 'INVALID_JSON', tags: [] });
        return;
      }

      // B 站接口常见风控/限流错误码
      if (json.code === -412 || json.code === -799 || json.code === -509) {
        sendResponse({
          ok: false,
          rateLimited: true,
          code: json.code,
          tags: []
        });
        return;
      }

      if (json.code !== 0 || !Array.isArray(json.data)) {
        sendResponse({
          ok: false,
          code: json.code,
          tags: []
        });
        return;
      }

      const tags = json.data
        .map((item) => (item && typeof item.tag_name === 'string' ? item.tag_name.trim() : ''))
        .filter(Boolean);

      sendResponse({ ok: true, tags });
    })
    .catch((err) => {
      sendResponse({
        ok: false,
        error: err && err.message ? err.message : 'FETCH_ERROR',
        tags: []
      });
    });

  // 返回 true 表示异步调用 sendResponse
  return true;
});
