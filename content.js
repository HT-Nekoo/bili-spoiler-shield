/**
 * B站防剧透盾 (Bili Spoiler Shield) - 核心配置同步与视频卡片过滤模块
 * 职责：
 * 1. 管理共享配置读取、持久化变更监听与关键词匹配工具（挂在 window.BiliSpoilerShield 供 comments.js 复用）。
 * 2. 扫描首页、搜索页、推荐流、动态页等视频卡片容器，匹配标题、UP主、简介文本。
 * 3. 支持 blur（毛玻璃遮罩 + 点击显示）与 hide（直接隐藏）两种模式。
 * 4. 可选开启真实 Tag 接口校验，内置内存缓存、并发限制、请求间隔节流、风控退避与视口懒加载触发。
 */

(() => {
  'use strict';

  // 防止重复注入
  if (window.__BILI_SPOILER_SHIELD_LOADED__) {
    return;
  }
  window.__BILI_SPOILER_SHIELD_LOADED__ = true;

  const STORAGE_KEY = 'biliSpoilerShieldConfig';
  const UI_SETTINGS_KEY = 'uiSettings';
  const DEFAULT_KEYWORD_TEXTS = ['剧透', '大结局', '真相', '全剧情', '内鬼', '反转'];

  let currentLang = 'zh-CN';

  function getI18n() {
    return globalThis.BiliSpoilerI18n || null;
  }

  function translate(key, params) {
    const i18n = getI18n();
    if (i18n && typeof i18n.t === 'function') {
      return i18n.t(currentLang, key, params);
    }
    return key;
  }

  /**
   * 生成分组与词条的默认结构
   * @param {string[]} keywordList
   * @returns {Array<{id: string, name: string, enabled: boolean, collapsed: boolean, items: Array<{id: string, text: string, enabled: boolean}>}>}
   */
  function createDefaultGroups(keywordList = DEFAULT_KEYWORD_TEXTS) {
    const seen = new Set();
    const items = [];
    let idx = 1;
    for (const raw of keywordList) {
      if (typeof raw !== 'string') continue;
      const text = raw.trim();
      if (!text) continue;
      const lower = normalizeText(text);
      if (!lower || seen.has(lower)) continue;
      seen.add(lower);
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
    mode: 'blur', // 'blur' | 'hide'
    groups: createDefaultGroups()
  };

  /**
   * 清洗文本：去除零宽字符、折叠多余空白、转小写用于稳定匹配
   * @param {string} raw
   * @returns {string}
   */
  function normalizeText(raw) {
    if (!raw || typeof raw !== 'string') {
      return '';
    }
    return raw
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  /**
   * 规范化分组词库，并兼容旧版扁平 keywords 数组自动迁移
   * @param {any} rawGroups
   * @param {any} legacyKeywords
   * @returns {{ groups: Array, migratedFromLegacy: boolean }}
   */
  function normalizeGroups(rawGroups, legacyKeywords) {
    // 1. 新版 groups 结构（注意：空数组 [] 代表用户主动清空分组，不回退默认）
    if (Array.isArray(rawGroups)) {
      const groups = [];
      for (let gIdx = 0; gIdx < rawGroups.length; gIdx++) {
        const g = rawGroups[gIdx];
        if (!g || typeof g !== 'object') continue;
        const groupId =
          typeof g.id === 'string' && g.id.trim() ? g.id.trim() : `group_${gIdx + 1}`;
        const groupName =
          typeof g.name === 'string' && g.name.trim() ? g.name.trim() : `未命名分组 ${gIdx + 1}`;
        const rawItems = Array.isArray(g.items) ? g.items : [];
        const seenInGroup = new Set();
        const items = [];

        for (let iIdx = 0; iIdx < rawItems.length; iIdx++) {
          const item = rawItems[iIdx];
          if (!item || typeof item !== 'object') continue;
          const text = typeof item.text === 'string' ? item.text.trim() : '';
          if (!text) continue;
          const lower = normalizeText(text);
          if (!lower || seenInGroup.has(lower)) continue;
          seenInGroup.add(lower);
          items.push({
            id:
              typeof item.id === 'string' && item.id.trim()
                ? item.id.trim()
                : `${groupId}_item_${iIdx + 1}`,
            text,
            enabled: typeof item.enabled === 'boolean' ? item.enabled : true
          });
        }

        groups.push({
          id: groupId,
          name: groupName,
          enabled: typeof g.enabled === 'boolean' ? g.enabled : true,
          collapsed: typeof g.collapsed === 'boolean' ? g.collapsed : false,
          items
        });
      }
      return { groups, migratedFromLegacy: false };
    }

    // 2. 旧版兼容：仅有 keywords 数组而没有 groups 时自动迁移为「通用防剧透」分组
    if (Array.isArray(legacyKeywords)) {
      return {
        groups: createDefaultGroups(legacyKeywords),
        migratedFromLegacy: true
      };
    }

    // 3. 首次使用，初始化默认分组
    return {
      groups: createDefaultGroups(DEFAULT_KEYWORD_TEXTS),
      migratedFromLegacy: false
    };
  }

  /**
   * 仅提取「所属分组 enabled 为 true 且词条自身 enabled 为 true」的生效词条
   * @param {Array} groups
   */
  function collectActiveKeywords(groups) {
    const seenLower = new Set();
    const activeKeywords = [];
    const normalizedKeywords = [];

    if (!Array.isArray(groups)) {
      return { activeKeywords, normalizedKeywords };
    }

    for (const group of groups) {
      if (!group || !group.enabled || !Array.isArray(group.items)) continue;
      for (const item of group.items) {
        if (!item || !item.enabled || typeof item.text !== 'string') continue;
        const trimmed = item.text.trim();
        if (!trimmed) continue;
        const lower = normalizeText(trimmed);
        if (!lower || seenLower.has(lower)) continue;
        seenLower.add(lower);
        activeKeywords.push(trimmed);
        normalizedKeywords.push({ raw: trimmed, lower });
      }
    }

    return { activeKeywords, normalizedKeywords };
  }

  /**
   * 规范化配置对象，防御异常或残缺数据，并自动兼容旧版配置
   * @param {any} raw
   */
  function normalizeConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const { groups, migratedFromLegacy } = normalizeGroups(src.groups, src.keywords);
    const { activeKeywords, normalizedKeywords } = collectActiveKeywords(groups);

    const enabled = typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_CONFIG.enabled;
    const filterVideos =
      typeof src.filterVideos === 'boolean' ? src.filterVideos : DEFAULT_CONFIG.filterVideos;
    const enableTagCheck =
      typeof src.enableTagCheck === 'boolean' ? src.enableTagCheck : DEFAULT_CONFIG.enableTagCheck;
    const filterComments =
      typeof src.filterComments === 'boolean' ? src.filterComments : DEFAULT_CONFIG.filterComments;
    const mode = src.mode === 'hide' ? 'hide' : 'blur';

    // 规范化用户自定义白名单短语
    const rawCustomSafe = Array.isArray(src.customSafePhrases) ? src.customSafePhrases : [];
    const customSafePhrases = [];
    const customSafeLower = [];
    const seenCustomSafe = new Set();
    for (const item of rawCustomSafe) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      const lower = normalizeText(trimmed);
      if (!lower || seenCustomSafe.has(lower)) continue;
      seenCustomSafe.add(lower);
      customSafePhrases.push(trimmed);
      customSafeLower.push(lower);
    }

    return {
      enabled,
      filterVideos,
      enableTagCheck,
      filterComments,
      mode,
      groups,
      customSafePhrases,
      _customSafeLower: customSafeLower,
      // 保留一份仅包含当前生效词的只读视图，便于调试和内部匹配
      keywords: activeKeywords,
      _normalizedKeywords: normalizedKeywords,
      _migratedFromLegacy: migratedFromLegacy,
      _signature: JSON.stringify({
        enabled,
        filterVideos,
        enableTagCheck,
        filterComments,
        mode,
        activeKeywords,
        customSafeLower
      })
    };
  }

  // ==================== 否定词容错与安全白名单 ====================
  // 内置常见防误伤安全短语（小写规范化后匹配）
  const SAFE_PHRASES = [
    '无剧透',
    '零剧透',
    '不含剧透',
    '没有剧透',
    '防剧透',
    '不涉及剧透',
    '非剧透',
    '剧透预警',
    '拒绝剧透',
    '禁止剧透',
    '避免剧透',
    '远离剧透',
    '严禁剧透',
    '请勿剧透',
    '不要剧透',
    '别剧透',
    'no spoiler',
    'no spoilers',
    'spoiler free',
    'spoiler-free'
  ];

  // 中文常见否定前缀（长词优先，避免被单字前缀截断）
  const CN_NEGATION_REGEX =
    /(不涉及|不包含|不允许|不打算|不想|不会|不能|不带|不要|请勿|不含|没有|避免|远离|拒绝|禁止|严禁|并非|绝非|毫无|绝不|决不|不是|无|不|非|零|防|没|未|别|勿)(?:[\s:："'“”‘’《》【】\[\]()（）]*(?:任何|丝毫|一点|一丝|什么|过))?[\s:："'“”‘’《》【】\[\]()（）]*$/;

  // 英文常见否定前缀（要求词边界，防止把 piano 结尾的 no 误判为否定词）
  const EN_NEGATION_REGEX = /(?:^|[^a-z0-9])(without|anti-|non-|non|not|no|zero)\s*$/;

  // 双重否定前缀（如“并非无剧透”“不是不剧透”实际表达肯定含义）
  const DOUBLE_NEGATION_REGEX = /(并不是|绝不是|并非是|可不是|不是|并非|绝非|岂非|岂不)[\s]*$/;

  // 伪否定/递进词例外（虽以“不”开头但并非否定，如“不仅剧透”“不止反转”）
  const PSEUDO_NEGATION_REGEX = /(不仅|不止|不只|不但|不光|不单|不免|不禁|不愧)$/;

  // 允许出现在屏蔽词与自定义白名单之间的轻量连接符（不跨越分句标点或实词）
  const ADJACENT_CONNECTOR_REGEX = /^[\s:：\-—_·•"'“”‘’《》【】\[\]()（）]*$/;

  /**
   * 扫描文本中的安全白名单区间（区分内置白名单与用户自定义白名单）
   * @param {string} cleanText
   * @param {string[]} customSafeLower
   * @returns {Array<{start: number, end: number, phrase: string, isCustom: boolean}>}
   */
  function collectSafePhraseRanges(cleanText, customSafeLower = []) {
    const ranges = [];

    const scanList = (list, isCustom) => {
      if (!Array.isArray(list)) return;
      for (const phrase of list) {
        if (!phrase) continue;
        let searchPos = 0;
        while (searchPos < cleanText.length) {
          const idx = cleanText.indexOf(phrase, searchPos);
          if (idx === -1) break;
          const beforeSlice = cleanText.slice(Math.max(0, idx - 6), idx);
          if (!DOUBLE_NEGATION_REGEX.test(beforeSlice)) {
            ranges.push({ start: idx, end: idx + phrase.length, phrase, isCustom });
          }
          searchPos = idx + phrase.length;
        }
      }
    };

    scanList(SAFE_PHRASES, false);
    scanList(customSafeLower, true);
    return ranges;
  }

  /**
   * 判断某次命中 [idx, end) 是否与自定义白名单区间构成“紧邻豁免”
   * 例：自定义白名单含“攻略”，可豁免“白银之城攻略”“白银之城 攻略”“【攻略】白银之城”
   * @param {string} cleanText
   * @param {number} idx
   * @param {number} end
   * @param {{start: number, end: number, phrase: string, isCustom: boolean}} range
   * @returns {boolean}
   */
  function isAdjacentToCustomSafeRange(cleanText, idx, end, range) {
    if (!range.isCustom) return false;

    // 1. 白名单词紧邻在屏蔽词后方（如：白银之城攻略 / 白银之城：攻略）
    if (range.start >= end && range.start - end <= 4) {
      const gap = cleanText.slice(end, range.start);
      if (ADJACENT_CONNECTOR_REGEX.test(gap)) {
        return true;
      }
    }

    // 2. 白名单词紧邻在屏蔽词前方（如：攻略：白银之城 / 【攻略】白银之城）
    if (idx >= range.end && idx - range.end <= 4) {
      const gap = cleanText.slice(range.end, idx);
      if (ADJACENT_CONNECTOR_REGEX.test(gap)) {
        return true;
      }
    }

    return false;
  }

  /**
   * 检查关键词命中位置前是否紧邻有效否定前缀（排除双重否定与伪否定递进词）
   * @param {string} cleanText
   * @param {number} matchIndex
   * @returns {boolean}
   */
  function isNegatedContext(cleanText, matchIndex) {
    if (matchIndex <= 0) return false;

    // 仅检查当前分句内命中位置前的紧邻上下文（不跨越明显分句标点）
    const windowStart = Math.max(0, matchIndex - 16);
    const rawBefore = cleanText.slice(windowStart, matchIndex);
    const clauseParts = rawBefore.split(/[，。！？；、,.!?;\n\r|｜/\\]/);
    const before = clauseParts[clauseParts.length - 1] || '';
    if (!before.trim()) return false;

    // 1. 先检查中文否定前缀
    const cnMatch = before.match(CN_NEGATION_REGEX);
    if (cnMatch) {
      const negWord = cnMatch[1];
      const negStartInBefore = cnMatch.index;
      const beforeNeg = before.slice(0, negStartInBefore);

      // 排除“不仅 / 不止 / 不但”等递进伪否定表达
      if (negWord === '不') {
        const twoChars = before.slice(negStartInBefore, negStartInBefore + 2);
        if (PSEUDO_NEGATION_REGEX.test(twoChars)) {
          return false;
        }
      }

      // 排除“并非无剧透 / 不是没反转”等双重否定表达
      if (DOUBLE_NEGATION_REGEX.test(beforeNeg)) {
        return false;
      }

      return true;
    }

    // 2. 再检查英文否定前缀
    const enMatch = before.match(EN_NEGATION_REGEX);
    if (enMatch) {
      const beforeNeg = before.slice(0, enMatch.index);
      if (DOUBLE_NEGATION_REGEX.test(beforeNeg)) {
        return false;
      }
      return true;
    }

    return false;
  }

  /**
   * 判断某个屏蔽词在文本中是否存在至少一次“未被白名单或否定前缀排除”的有效命中
   * @param {string} cleanText
   * @param {string} kwLower
   * @param {Array<{start: number, end: number, phrase: string}>} safeRanges
   * @returns {boolean}
   */
  function hasValidKeywordMatch(cleanText, kwLower, safeRanges) {
    let pos = 0;
    const kwLen = kwLower.length;

    while (pos <= cleanText.length - kwLen) {
      const idx = cleanText.indexOf(kwLower, pos);
      if (idx === -1) return false;

      const end = idx + kwLen;

      // 1. 检查是否落在更长的安全白名单区间内，或与自定义白名单词紧邻（如“白银之城”紧邻“攻略”）
      let exemptedBySafePhrase = false;
      for (let i = 0; i < safeRanges.length; i++) {
        const range = safeRanges[i];
        if (kwLower === range.phrase) continue;
        if (idx >= range.start && end <= range.end) {
          exemptedBySafePhrase = true;
          break;
        }
        if (isAdjacentToCustomSafeRange(cleanText, idx, end, range)) {
          exemptedBySafePhrase = true;
          break;
        }
      }

      if (exemptedBySafePhrase) {
        pos = idx + 1;
        continue;
      }

      // 2. 检查紧邻上下文是否存在有效否定前缀
      if (isNegatedContext(cleanText, idx)) {
        pos = idx + 1;
        continue;
      }

      // 找到至少一次有效命中
      return true;
    }

    return false;
  }

  /**
   * 在指定文本中查找命中的屏蔽词（带安全白名单与否定前缀容错，供视频卡片与评论区共用）
   * @param {string} text
   * @param {object} config
   * @returns {string[]}
   */
  function findMatchedKeywords(text, config) {
    if (!text || !config || !Array.isArray(config._normalizedKeywords)) {
      return [];
    }
    if (config._normalizedKeywords.length === 0) {
      return [];
    }
    const clean = normalizeText(text);
    if (!clean) {
      return [];
    }

    const safeRanges = collectSafePhraseRanges(clean, config._customSafeLower);
    const matched = [];

    for (const kw of config._normalizedKeywords) {
      if (hasValidKeywordMatch(clean, kw.lower, safeRanges)) {
        matched.push(kw.raw);
      }
    }
    return matched;
  }

  /**
   * 格式化命中的关键词摘要（跟随当前语言）
   * @param {string[]} list
   * @param {number} maxDisplay
   * @returns {string}
   */
  function formatMatchedKeywords(list, maxDisplay = 3) {
    const i18n = getI18n();
    if (i18n && typeof i18n.formatKeywords === 'function') {
      return i18n.formatKeywords(currentLang, list, maxDisplay);
    }
    if (!Array.isArray(list) || list.length === 0) {
      return '';
    }
    const unique = Array.from(new Set(list));
    if (unique.length <= maxDisplay) {
      return unique.join('、');
    }
    return `${unique.slice(0, maxDisplay).join('、')} 等 ${unique.length} 项`;
  }

  // ==================== 共享配置管理 ====================
  let currentConfig = normalizeConfig(DEFAULT_CONFIG);
  let configLoaded = false;
  const configListeners = new Set();

  function emitConfigChange(cfg) {
    for (const listener of configListeners) {
      try {
        listener(cfg);
      } catch (err) {
        console.warn('[BiliSpoilerShield] 配置变更回调执行失败:', err);
      }
    }
  }

  async function loadConfigFromStorage() {
    try {
      if (!chrome || !chrome.storage || !chrome.storage.local) {
        configLoaded = true;
        return currentConfig;
      }
      const data = await chrome.storage.local.get([STORAGE_KEY, UI_SETTINGS_KEY]);
      const rawStored = data ? data[STORAGE_KEY] : null;
      const rawUi = data ? data[UI_SETTINGS_KEY] : null;
      const i18n = getI18n();
      currentLang =
        i18n && typeof i18n.normalizeLanguage === 'function'
          ? i18n.normalizeLanguage(rawUi && rawUi.language)
          : rawUi && rawUi.language === 'en'
            ? 'en'
            : 'zh-CN';

      currentConfig = normalizeConfig(rawStored || DEFAULT_CONFIG);
      configLoaded = true;

      // 若检测到旧版扁平 keywords 配置，自动持久化迁移为新版 groups 结构
      if (currentConfig._migratedFromLegacy) {
        const persisted = {
          enabled: currentConfig.enabled,
          filterVideos: currentConfig.filterVideos,
          enableTagCheck: currentConfig.enableTagCheck,
          filterComments: currentConfig.filterComments,
          mode: currentConfig.mode,
          groups: currentConfig.groups
        };
        chrome.storage.local.set({ [STORAGE_KEY]: persisted }).catch((err) => {
          console.warn('[BiliSpoilerShield] 自动回写迁移后的分组配置失败:', err);
        });
      }

      return currentConfig;
    } catch (err) {
      console.warn('[BiliSpoilerShield] 读取存储配置失败，回退默认配置:', err);
      currentConfig = normalizeConfig(DEFAULT_CONFIG);
      configLoaded = true;
      return currentConfig;
    }
  }

  // 挂载共享命名空间供 comments.js 复用
  const SharedAPI = {
    STORAGE_KEY,
    DEFAULT_CONFIG,
    normalizeText,
    normalizeConfig,
    findMatchedKeywords,
    formatMatchedKeywords,
    getLanguage: () => currentLang,
    t: translate,
    getConfig: () => currentConfig,
    isConfigLoaded: () => configLoaded,
    onConfigChange: (fn) => {
      if (typeof fn !== 'function') return () => {};
      configListeners.add(fn);
      if (configLoaded) {
        try {
          fn(currentConfig);
        } catch (err) {
          console.warn('[BiliSpoilerShield] 配置回调执行异常:', err);
        }
      }
      return () => configListeners.delete(fn);
    }
  };

  window.BiliSpoilerShield = SharedAPI;

  // ==================== 真实 Tag 缓存与节流请求队列 ====================
  class TagRequestManager {
    constructor() {
      this.cache = new Map(); // bvid -> { ok: boolean, tags: string[], expiresAt: number }
      this.inFlight = new Map(); // bvid -> Promise<string[]>
      this.queue = []; // Array<{ bvid: string, resolve: Function }>
      this.queuedSet = new Set();
      this.activeCount = 0;
      this.maxConcurrent = 2; // 最大并发数
      this.minIntervalMs = 350; // 相邻请求最小间隔（毫秒）
      this.lastStartTime = 0;
      this.cooldownUntil = 0; // 触发风控后的冷却截止时间戳
      this.maxCacheSize = 1000;
      this.timerId = null;
    }

    /**
     * 同步读取有效缓存（未过期返回 string[]，未命中返回 null）
     */
    getCachedTags(bvid) {
      const entry = this.cache.get(bvid);
      if (!entry) return null;
      if (Date.now() > entry.expiresAt) {
        this.cache.delete(bvid);
        return null;
      }
      return entry.tags;
    }

    setCache(bvid, tags, ok) {
      if (this.cache.size >= this.maxCacheSize) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey) {
          this.cache.delete(oldestKey);
        }
      }
      // 成功结果缓存 30 分钟；失败结果短暂缓存 60 秒避免反复请求无效接口
      const ttl = ok ? 30 * 60 * 1000 : 60 * 1000;
      this.cache.set(bvid, {
        ok,
        tags: Array.isArray(tags) ? tags : [],
        expiresAt: Date.now() + ttl
      });
    }

    /**
     * 请求视频真实 Tag（自动命中内存缓存、合并并发、进入节流队列）
     * @param {string} bvid
     * @returns {Promise<string[]>}
     */
    fetchTags(bvid) {
      if (!bvid || !/^BV[0-9A-Za-z]{10}$/.test(bvid)) {
        return Promise.resolve([]);
      }

      const cached = this.getCachedTags(bvid);
      if (cached !== null) {
        return Promise.resolve(cached);
      }

      if (this.inFlight.has(bvid)) {
        return this.inFlight.get(bvid);
      }

      const promise = new Promise((resolve) => {
        if (!this.queuedSet.has(bvid)) {
          this.queuedSet.add(bvid);
          this.queue.push({ bvid, resolve });
          this.scheduleDrain();
        } else {
          resolve([]);
        }
      }).finally(() => {
        this.inFlight.delete(bvid);
      });

      this.inFlight.set(bvid, promise);
      return promise;
    }

    /**
     * 清空尚未发出的等待队列（例如用户关闭了 Tag 开关）
     */
    clearPending() {
      while (this.queue.length > 0) {
        const item = this.queue.shift();
        this.queuedSet.delete(item.bvid);
        item.resolve([]);
      }
      if (this.timerId) {
        clearTimeout(this.timerId);
        this.timerId = null;
      }
    }

    scheduleDrain() {
      if (this.timerId) return;
      if (this.queue.length === 0) return;
      if (this.activeCount >= this.maxConcurrent) return;

      const now = Date.now();
      const waitForInterval = Math.max(0, this.lastStartTime + this.minIntervalMs - now);
      const waitForCooldown = Math.max(0, this.cooldownUntil - now);
      const delay = Math.max(waitForInterval, waitForCooldown);

      if (delay <= 0) {
        this.drain();
      } else {
        this.timerId = setTimeout(() => {
          this.timerId = null;
          this.drain();
        }, delay);
      }
    }

    drain() {
      // 如果总开关或 Tag 开关已经关闭，立即清空未执行的请求
      if (!currentConfig.enabled || !currentConfig.filterVideos || !currentConfig.enableTagCheck) {
        this.clearPending();
        return;
      }

      while (this.activeCount < this.maxConcurrent && this.queue.length > 0) {
        const now = Date.now();
        if (now < this.cooldownUntil || now - this.lastStartTime < this.minIntervalMs) {
          this.scheduleDrain();
          return;
        }

        const task = this.queue.shift();
        if (!task) break;
        this.queuedSet.delete(task.bvid);

        this.activeCount += 1;
        this.lastStartTime = Date.now();

        this.requestFromBackend(task.bvid)
          .then((result) => {
            if (result && result.rateLimited) {
              // 触发风控时自动进入 15 秒冷却期，避免继续高频请求
              this.cooldownUntil = Date.now() + 15000;
              console.warn('[BiliSpoilerShield] Tag 接口触发频率限制，已自动进入冷却退避。');
              this.setCache(task.bvid, [], false);
              task.resolve([]);
              return;
            }

            if (result && result.ok && Array.isArray(result.tags)) {
              this.setCache(task.bvid, result.tags, true);
              task.resolve(result.tags);
            } else {
              this.setCache(task.bvid, [], false);
              task.resolve([]);
            }
          })
          .catch(() => {
            this.setCache(task.bvid, [], false);
            task.resolve([]);
          })
          .finally(() => {
            this.activeCount = Math.max(0, this.activeCount - 1);
            this.scheduleDrain();
          });
      }
    }

    /**
     * 优先通过 background.js（Service Worker）发起请求避免跨域拦截，失败时优雅降级
     * @param {string} bvid
     */
    async requestFromBackend(bvid) {
      // 1. 优先通过 MV3 后台代理请求
      try {
        if (chrome && chrome.runtime && chrome.runtime.id) {
          const resp = await chrome.runtime.sendMessage({
            type: 'BSS_FETCH_TAGS',
            bvid
          });
          if (resp && typeof resp === 'object') {
            return resp;
          }
        }
      } catch (_err) {
        // Service Worker 休眠唤醒异常或扩展热重载时尝试直接请求降级
      }

      // 2. 降级方案：直接请求公开 Tag 接口
      try {
        const url = `https://api.bilibili.com/x/tag/archive/tags?bvid=${encodeURIComponent(bvid)}`;
        const res = await fetch(url, {
          method: 'GET',
          credentials: 'omit'
        });
        if (res.status === 412 || res.status === 429) {
          return { ok: false, rateLimited: true, tags: [] };
        }
        if (!res.ok) {
          return { ok: false, tags: [] };
        }
        const json = await res.json();
        if (json && (json.code === -412 || json.code === -799 || json.code === -509)) {
          return { ok: false, rateLimited: true, tags: [] };
        }
        if (json && json.code === 0 && Array.isArray(json.data)) {
          const tags = json.data
            .map((t) => (t && typeof t.tag_name === 'string' ? t.tag_name.trim() : ''))
            .filter(Boolean);
          return { ok: true, tags };
        }
      } catch (_err) {
        // 静默兜底，绝不破坏页面正常浏览
      }
      return { ok: false, tags: [] };
    }
  }

  const tagManager = new TagRequestManager();

  // ==================== 视频卡片扫描与处理 ====================
  // 覆盖首页、搜索页、播放页推荐流、动态页、排行榜与个人空间
  const CARD_SELECTORS = [
    '.feed-card',
    '.bili-video-card',
    '.floor-single-card',
    '.video-page-card-small',
    '.video-page-operator-card-small',
    '.video-list-item',
    '.bili-dyn-list__item',
    '.bili-dyn-card-video',
    '.rank-item',
    '.small-item'
  ];

  const CARD_SELECTOR_COMBINED = CARD_SELECTORS.join(',');

  // 记录当前被处理过的卡片集合，方便配置变化时精准还原
  const managedCards = new Set();
  // 记录用户主动点击「点击显示」恢复的卡片，绑定配置签名
  const revealedCards = new WeakMap();
  // 记录已经通过 IntersectionObserver 监听等待拉取 Tag 的卡片
  const observedForTagCards = new WeakSet();
  // 记录已经完成 Tag 检测的卡片对应 (bvid + configSignature)
  const tagCheckedSignature = new WeakMap();

  /**
   * 判断候选元素是否为合法的单张视频卡片容器（避免误选多卡片大容器或嵌套重复）
   * @param {Element} el
   * @returns {boolean}
   */
  function isValidSingleCard(el) {
    if (!el || !(el instanceof HTMLElement)) return false;
    if (!el.isConnected) return false;

    // 跳过明显包含多张子卡片的聚合容器
    const innerVideoCards = el.querySelectorAll('.bili-video-card, .video-page-card-small');
    if (innerVideoCards.length > 1) {
      return false;
    }

    // 必须包含文本或视频链接，避免误伤空骨架占位节点
    const hasLinkOrText =
      el.querySelector('a[href*="/video/"], .bili-video-card__info--tit, .title, .bili-dyn-card-video__title') !==
        null || (el.textContent && el.textContent.trim().length > 0);
    return hasLinkOrText;
  }

  /**
   * 收集页面上所有去重后的顶层视频卡片元素（确保不会父子双层遮罩）
   * @param {ParentNode} root
   * @returns {HTMLElement[]}
   */
  function collectUniqueCards(root = document) {
    const rawMatches = Array.from(root.querySelectorAll(CARD_SELECTOR_COMBINED));
    if (rawMatches.length === 0) return [];

    const validSet = new Set();
    for (const el of rawMatches) {
      if (isValidSingleCard(el)) {
        validSet.add(el);
      }
    }

    // 如果某个候选元素的祖先也在 validSet 中，只保留外层卡片节点（防止 .feed-card 与 .bili-video-card 双重遮罩）
    const result = [];
    for (const el of validSet) {
      let parent = el.parentElement;
      let hasAncestorCard = false;
      while (parent) {
        if (validSet.has(parent)) {
          hasAncestorCard = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (!hasAncestorCard) {
        result.push(el);
      }
    }
    return result;
  }

  /**
   * 从视频卡片中提取 BV 号
   * @param {HTMLElement} card
   * @returns {string|null}
   */
  function extractBvidFromCard(card) {
    try {
      const dataBvid = card.getAttribute('data-bvid');
      if (dataBvid && /^BV[0-9A-Za-z]{10}$/.test(dataBvid)) {
        return dataBvid;
      }

      const links = card.querySelectorAll('a[href]');
      for (const link of links) {
        const href = link.getAttribute('href') || '';
        const match = href.match(/\/video\/(BV[0-9A-Za-z]{10})/i);
        if (match && match[1]) {
          // BV 号区分大小写，确保开头大写 BV
          return 'BV' + match[1].slice(2);
        }
      }

      // 兜底检查 data-report / data-aid 等属性中偶发携带的 BV 号
      const bvAttrEl = card.querySelector('[data-bvid]');
      if (bvAttrEl) {
        const val = bvAttrEl.getAttribute('data-bvid');
        if (val && /^BV[0-9A-Za-z]{10}$/.test(val)) {
          return val;
        }
      }
    } catch (_err) {
      // 忽略异常 DOM 属性
    }
    return null;
  }

  /**
   * 提取卡片内的标题、UP主、简介文本（排除插件自身注入的遮罩层）
   * @param {HTMLElement} card
   * @returns {string}
   */
  function extractCardText(card) {
    const parts = [];

    try {
      // 1. 优先提取常见标题、UP主、简介属性（某些长标题会被 CSS 截断，完整标题在 title 属性里）
      const titledNodes = card.querySelectorAll(
        'a[title], h3[title], [class*="tit"][title], [class*="title"][title], [class*="author"][title], [class*="desc"][title]'
      );
      for (const node of titledNodes) {
        if (node.closest('.bss-card-overlay')) continue;
        const titleAttr = node.getAttribute('title');
        if (titleAttr) parts.push(titleAttr);
      }

      // 2. 遍历卡片文本节点（严格跳过我们注入的遮罩层）
      const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          if (parent.closest('.bss-card-overlay')) {
            return NodeFilter.FILTER_REJECT;
          }
          const tag = parent.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });

      let current = walker.nextNode();
      while (current) {
        const val = current.nodeValue;
        if (val && val.trim()) {
          parts.push(val);
        }
        current = walker.nextNode();
      }
    } catch (_err) {
      // 兜底直接读取文本
      return card.textContent || '';
    }

    return parts.join(' ');
  }

  /**
   * 清除单个卡片上的防剧透遮罩与隐藏状态
   * @param {HTMLElement} card
   */
  function clearCardShield(card) {
    if (!card) return;
    try {
      card.classList.remove('bss-card-hidden', 'bss-card-blurred', 'bss-card-relative');
      const existingOverlays = card.querySelectorAll(':scope > .bss-card-overlay');
      existingOverlays.forEach((node) => node.remove());
      delete card.dataset.bssShieldState;
      managedCards.delete(card);
    } catch (_err) {
      // 忽略已卸载节点异常
    }
  }

  /**
   * 清除当前页面上所有已施加防剧透效果的卡片
   */
  function clearAllCardShields() {
    for (const card of Array.from(managedCards)) {
      clearCardShield(card);
    }
    managedCards.clear();
  }

  /**
   * 对命中的视频卡片应用毛玻璃遮罩或隐藏
   * @param {HTMLElement} card
   * @param {string[]} matchedKeywords
   * @param {'text'|'tag'} source
   */
  function applyCardShield(card, matchedKeywords, source) {
    if (!card || !card.isConnected) return;
    if (!currentConfig.enabled || !currentConfig.filterVideos) return;

    // 若用户已在当前配置下手动点击过「点击显示」，尊重用户选择不再覆盖
    if (revealedCards.get(card) === currentConfig._signature) {
      return;
    }

    const mode = currentConfig.mode;
    const keywordSummary = formatMatchedKeywords(matchedKeywords);
    const sourceLabel =
      source === 'tag' ? translate('webSourceTag') : translate('webSourceKeyword');
    const nextState = `${currentLang}|${mode}|${sourceLabel}|${keywordSummary}`;

    // 状态完全一致时避免重复操作 DOM 造成闪烁
    if (card.dataset.bssShieldState === nextState) {
      return;
    }

    // 先清理旧状态，再应用新状态
    clearCardShield(card);
    managedCards.add(card);
    card.dataset.bssShieldState = nextState;

    if (mode === 'hide') {
      card.classList.add('bss-card-hidden');
      return;
    }

    // blur 模式：确保宿主具备定位上下文
    try {
      const computedPos = window.getComputedStyle(card).position;
      if (computedPos === 'static') {
        card.classList.add('bss-card-relative');
      }
    } catch (_err) {
      card.classList.add('bss-card-relative');
    }

    card.classList.add('bss-card-blurred');

    // 判断是否为矮小的横向推荐卡片，自动切换紧凑布局
    const rect = card.getBoundingClientRect();
    const isCompact =
      card.matches('.video-page-card-small, .video-page-operator-card-small') ||
      (rect.height > 0 && rect.height < 130);

    const overlay = document.createElement('div');
    overlay.className = isCompact
      ? 'bss-card-overlay bss-card-overlay--compact'
      : 'bss-card-overlay';
    overlay.setAttribute('data-bss-ui', '1');

    // 阻止点击遮罩空白处穿透跳转到视频页
    overlay.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    const header = document.createElement('div');
    header.className = 'bss-card-overlay-header';

    const icon = document.createElement('span');
    icon.className = 'bss-card-overlay-icon';
    icon.textContent = translate('webShieldBadge');

    const titleSpan = document.createElement('span');
    titleSpan.textContent = translate('webVideoShieldTitle');

    header.appendChild(icon);
    header.appendChild(titleSpan);

    const sep = translate('webKeywordSep');
    const kwBadge = document.createElement('div');
    kwBadge.className = 'bss-card-overlay-keywords';
    kwBadge.title = translate('webVideoHitLabel', {
      source: sourceLabel,
      keywords: matchedKeywords.join(sep)
    });
    kwBadge.textContent = translate('webVideoHitLabel', {
      source: sourceLabel,
      keywords: keywordSummary
    });

    const revealBtn = document.createElement('button');
    revealBtn.type = 'button';
    revealBtn.className = 'bss-card-reveal-btn';
    revealBtn.textContent = translate('webVideoRevealBtn');
    revealBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      revealedCards.set(card, currentConfig._signature);
      clearCardShield(card);
    });

    if (isCompact) {
      const metaWrap = document.createElement('div');
      metaWrap.className = 'bss-card-overlay-meta';
      metaWrap.appendChild(header);
      metaWrap.appendChild(kwBadge);
      overlay.appendChild(metaWrap);
      overlay.appendChild(revealBtn);
    } else {
      overlay.appendChild(header);
      overlay.appendChild(kwBadge);
      overlay.appendChild(revealBtn);
    }

    card.appendChild(overlay);
  }

  // 使用 IntersectionObserver 仅对进入/接近视口的卡片发起真实 Tag 请求
  let cardViewportObserver = null;
  if (typeof IntersectionObserver !== 'undefined') {
    cardViewportObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const card = entry.target;
          cardViewportObserver.unobserve(card);
          observedForTagCards.delete(card);
          checkCardTagsIfNeeded(card);
        }
      },
      {
        rootMargin: '240px 0px'
      }
    );
  }

  /**
   * 针对单张卡片异步校验视频真实 Tag
   * @param {HTMLElement} card
   */
  function checkCardTagsIfNeeded(card) {
    if (!card || !card.isConnected) return;
    if (
      !currentConfig.enabled ||
      !currentConfig.filterVideos ||
      !currentConfig.enableTagCheck ||
      currentConfig._normalizedKeywords.length === 0
    ) {
      return;
    }

    // 已经因文本命中或已被用户手动显示，无需再请求 Tag
    if (card.dataset.bssShieldState || revealedCards.get(card) === currentConfig._signature) {
      return;
    }

    const bvid = extractBvidFromCard(card);
    if (!bvid) return;

    const checkKey = `${bvid}|${currentConfig._signature}`;
    if (tagCheckedSignature.get(card) === checkKey) {
      return;
    }
    tagCheckedSignature.set(card, checkKey);

    const requestConfigSig = currentConfig._signature;

    // 优先同步查内存缓存
    const cachedTags = tagManager.getCachedTags(bvid);
    if (cachedTags !== null) {
      const matched = findMatchedKeywords(cachedTags.join(' '), currentConfig);
      if (matched.length > 0) {
        applyCardShield(card, matched, 'tag');
      }
      return;
    }

    // 未命中缓存则进入节流队列异步请求
    tagManager.fetchTags(bvid).then((tags) => {
      if (!card.isConnected) return;
      // 配置期间如果已经发生变化，放弃过期结果（新配置会触发重扫）
      if (currentConfig._signature !== requestConfigSig) return;
      if (!currentConfig.enabled || !currentConfig.filterVideos || !currentConfig.enableTagCheck) {
        return;
      }
      if (!Array.isArray(tags) || tags.length === 0) return;

      const matched = findMatchedKeywords(tags.join(' '), currentConfig);
      if (matched.length > 0) {
        applyCardShield(card, matched, 'tag');
      }
    });
  }

  /**
   * 扫描并评估单张视频卡片
   * @param {HTMLElement} card
   */
  function evaluateCard(card) {
    if (!card || !card.isConnected) return;

    if (
      !currentConfig.enabled ||
      !currentConfig.filterVideos ||
      currentConfig._normalizedKeywords.length === 0
    ) {
      clearCardShield(card);
      return;
    }

    // 1. 优先匹配卡片标题 / UP主 / 简介文本
    const text = extractCardText(card);
    const matchedTextKeywords = findMatchedKeywords(text, currentConfig);

    if (matchedTextKeywords.length > 0) {
      applyCardShield(card, matchedTextKeywords, 'text');
      return;
    }

    // 2. 若开启了真实 Tag 校验
    if (currentConfig.enableTagCheck) {
      const bvid = extractBvidFromCard(card);
      if (bvid) {
        const cachedTags = tagManager.getCachedTags(bvid);
        if (cachedTags !== null) {
          const matchedTagKeywords = findMatchedKeywords(cachedTags.join(' '), currentConfig);
          if (matchedTagKeywords.length > 0) {
            applyCardShield(card, matchedTagKeywords, 'tag');
            return;
          }
        } else {
          // 若此前有旧的遮罩但当前既未命中文本也未命中缓存标签，先恢复展示再异步查 Tag
          clearCardShield(card);
          if (cardViewportObserver) {
            if (!observedForTagCards.has(card)) {
              observedForTagCards.add(card);
              cardViewportObserver.observe(card);
            }
          } else {
            checkCardTagsIfNeeded(card);
          }
          return;
        }
      }
    }

    // 3. 均未命中，确保恢复正常显示
    clearCardShield(card);
  }

  /**
   * 全量扫描页面视频卡片
   */
  function scanAllVideoCards() {
    try {
      if (
        !currentConfig.enabled ||
        !currentConfig.filterVideos ||
        currentConfig._normalizedKeywords.length === 0
      ) {
        clearAllCardShields();
        tagManager.clearPending();
        return;
      }

      // 清理已从 DOM 卸载的旧引用，防止内存泄漏
      for (const card of Array.from(managedCards)) {
        if (!card.isConnected) {
          managedCards.delete(card);
        }
      }

      const cards = collectUniqueCards(document);
      for (const card of cards) {
        evaluateCard(card);
      }
    } catch (err) {
      console.warn('[BiliSpoilerShield] 扫描视频卡片时发生异常:', err);
    }
  }

  // 防抖调度器，避免高频滚动/插入节点引发性能抖动
  let scanTimer = null;
  function scheduleVideoScan(delay = 200) {
    if (scanTimer) {
      clearTimeout(scanTimer);
    }
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanAllVideoCards();
    }, delay);
  }

  /**
   * 监听主文档动态加载的视频卡片
   */
  function setupDocumentObserver() {
    if (!document.body) return;

    const observer = new MutationObserver((mutations) => {
      if (!currentConfig.enabled || !currentConfig.filterVideos) return;

      let shouldScan = false;
      for (const mutation of mutations) {
        if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            // 跳过我们自己插入的遮罩层，防止自我触发死循环
            if (node.getAttribute && node.getAttribute('data-bss-ui') === '1') continue;
            shouldScan = true;
            break;
          }
        }
        if (shouldScan) break;
      }

      if (shouldScan) {
        scheduleVideoScan(200);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  /**
   * 监听 B 站 SPA 路由变化，切换页面后及时重扫
   */
  function setupRouteChangeHook() {
    let lastHref = location.href;
    const onUrlMaybeChanged = () => {
      if (location.href !== lastHref) {
        lastHref = location.href;
        scheduleVideoScan(350);
      }
    };

    window.addEventListener('popstate', onUrlMaybeChanged);
    window.addEventListener('hashchange', onUrlMaybeChanged);

    // 兜底轻量轮询处理未经过 popstate 的 pushState 跳转
    setInterval(onUrlMaybeChanged, 1200);
  }

  /**
   * 监听 chrome.storage.onChanged 实现多标签页配置实时同步
   */
  function setupStorageSync() {
    try {
      if (!chrome || !chrome.storage || !chrome.storage.onChanged) return;
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;

        let shouldRescan = false;

        // 1. 监听外观配置中的 language 变化（切换主题或圆角不触发重扫）
        if (changes[UI_SETTINGS_KEY]) {
          const nextUi = changes[UI_SETTINGS_KEY].newValue;
          const i18n = getI18n();
          const nextLang =
            i18n && typeof i18n.normalizeLanguage === 'function'
              ? i18n.normalizeLanguage(nextUi && nextUi.language)
              : nextUi && nextUi.language === 'en'
                ? 'en'
                : 'zh-CN';
          if (nextLang !== currentLang) {
            currentLang = nextLang;
            shouldRescan = true;
          }
        }

        // 2. 监听过滤配置变化
        if (changes[STORAGE_KEY]) {
          const prevSignature = currentConfig._signature;
          currentConfig = normalizeConfig(changes[STORAGE_KEY].newValue);
          if (!currentConfig.enabled || !currentConfig.filterVideos || !currentConfig.enableTagCheck) {
            tagManager.clearPending();
          }
          if (prevSignature !== currentConfig._signature) {
            shouldRescan = true;
          }
        }

        if (!shouldRescan) {
          return;
        }
        // 配置或语言更新后立即重扫当前页面并通知评论区模块
        scanAllVideoCards();
        emitConfigChange(currentConfig);
      });
    } catch (err) {
      console.warn('[BiliSpoilerShield] 注册存储变更监听失败:', err);
    }
  }

  // ==================== 启动入口 ====================
  async function bootstrap() {
    await loadConfigFromStorage();
    setupStorageSync();
    setupDocumentObserver();
    setupRouteChangeHook();
    scanAllVideoCards();
    emitConfigChange(currentConfig);
  }

  bootstrap().catch((err) => {
    console.warn('[BiliSpoilerShield] 初始化失败:', err);
  });
})();
