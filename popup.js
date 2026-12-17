/**
 * B站防剧透盾 (Bili Spoiler Shield) - 分组词库、白名单、外观与多语言管理面板
 * 职责：
 * 1. 读取 chrome.storage.local，自动兼容迁移旧版 keywords 数组到新版 groups 分组结构。
 * 2. 管理 uiSettings（白天/黑夜/跟随系统、圆角/直角、简体中文/English）并实时生效。
 * 3. 支持新建/重命名/二次确认删除分组、点击头部快捷开关整组、折叠/展开组内列表。
 * 4. 支持组内添加词条、独立启停、删除、组内与跨分组拖拽排序（含边缘自动滚屏）及白名单管理。
 * 5. 任何配置变更即时写入 chrome.storage.local，实时同步所有已打开的 B 站标签页。
 */

(() => {
  'use strict';

  const STORAGE_KEY = 'biliSpoilerShieldConfig';
  const UI_SETTINGS_KEY = 'uiSettings';
  const DEFAULT_KEYWORD_TEXTS = ['剧透', '大结局', '真相', '全剧情', '内鬼', '反转'];

  // 与 content.js 保持一致的内置安全白名单短语
  const BUILTIN_SAFE_PHRASES = [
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

  const DEFAULT_UI_SETTINGS = {
    theme: 'system', // 'light' | 'dark' | 'system'
    cornerStyle: 'round', // 'round' | 'sharp'
    language: 'zh-CN' // 'zh-CN' | 'en'
  };

  // ==================== 多语言与基础工具 ====================
  function tr(key, params) {
    const i18n = globalThis.BiliSpoilerI18n;
    if (i18n && typeof i18n.t === 'function') {
      return i18n.t(uiSettings.language, key, params);
    }
    return key;
  }

  function normalizeUiSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const theme =
      src.theme === 'light' || src.theme === 'dark' || src.theme === 'system'
        ? src.theme
        : DEFAULT_UI_SETTINGS.theme;
    const cornerStyle =
      src.cornerStyle === 'sharp' || src.cornerStyle === 'round'
        ? src.cornerStyle
        : DEFAULT_UI_SETTINGS.cornerStyle;
    const language = src.language === 'en' ? 'en' : 'zh-CN';
    return { theme, cornerStyle, language };
  }

  function createId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function normalizeText(raw) {
    if (!raw || typeof raw !== 'string') return '';
    return raw
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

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

  function createDefaultConfig() {
    return {
      enabled: true,
      filterVideos: true,
      enableTagCheck: false,
      filterComments: true,
      mode: 'blur',
      groups: createDefaultGroups(),
      customSafePhrases: []
    };
  }

  /**
   * 规范化配置并兼容旧版 keywords 自动迁移
   * @param {any} raw
   * @returns {{ config: object, needPersist: boolean }}
   */
  function normalizeAndMigrate(raw) {
    if (!raw || typeof raw !== 'object') {
      return { config: createDefaultConfig(), needPersist: true };
    }

    let groups = [];
    let needPersist = false;

    if (Array.isArray(raw.groups)) {
      for (let gIdx = 0; gIdx < raw.groups.length; gIdx++) {
        const g = raw.groups[gIdx];
        if (!g || typeof g !== 'object') continue;
        const groupId =
          typeof g.id === 'string' && g.id.trim() ? g.id.trim() : createId('group');
        const groupName =
          typeof g.name === 'string' && g.name.trim() ? g.name.trim() : `Group ${gIdx + 1}`;
        const rawItems = Array.isArray(g.items) ? g.items : [];
        const seen = new Set();
        const items = [];
        for (const it of rawItems) {
          if (!it || typeof it !== 'object') continue;
          const text = typeof it.text === 'string' ? it.text.trim() : '';
          if (!text) continue;
          const lower = normalizeText(text);
          if (!lower || seen.has(lower)) continue;
          seen.add(lower);
          items.push({
            id: typeof it.id === 'string' && it.id.trim() ? it.id.trim() : createId('item'),
            text,
            enabled: typeof it.enabled === 'boolean' ? it.enabled : true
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
    } else if (Array.isArray(raw.keywords)) {
      groups = createDefaultGroups(raw.keywords);
      needPersist = true;
    } else {
      groups = createDefaultGroups();
      needPersist = true;
    }

    const rawCustomSafe = Array.isArray(raw.customSafePhrases) ? raw.customSafePhrases : [];
    const customSafePhrases = [];
    const seenSafe = new Set();
    for (const phrase of rawCustomSafe) {
      if (typeof phrase !== 'string') continue;
      const trimmed = phrase.trim();
      const lower = normalizeText(trimmed);
      if (!lower || seenSafe.has(lower)) continue;
      seenSafe.add(lower);
      customSafePhrases.push(trimmed);
    }

    const config = {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      filterVideos: typeof raw.filterVideos === 'boolean' ? raw.filterVideos : true,
      enableTagCheck: typeof raw.enableTagCheck === 'boolean' ? raw.enableTagCheck : false,
      filterComments: typeof raw.filterComments === 'boolean' ? raw.filterComments : true,
      mode: raw.mode === 'hide' ? 'hide' : 'blur',
      groups,
      customSafePhrases
    };

    return { config, needPersist };
  }

  function countActiveKeywords(groups) {
    const activeSet = new Set();
    let activeGroupCount = 0;
    for (const g of groups) {
      if (!g.enabled) continue;
      activeGroupCount += 1;
      for (const item of g.items) {
        if (!item.enabled) continue;
        const lower = normalizeText(item.text);
        if (lower) activeSet.add(lower);
      }
    }
    return {
      activeKeywordCount: activeSet.size,
      activeGroupCount,
      totalGroupCount: groups.length
    };
  }

  // ==================== 状态与 DOM 引用 ====================
  let state = createDefaultConfig();
  let uiSettings = { ...DEFAULT_UI_SETTINGS };
  const darkMediaQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  let isWhitelistOpen = false;
  let editingGroupId = null;
  let confirmingDeleteGroupId = null;
  let dragState = null; // { groupId: string, itemId: string }
  let dropIndicator = null; // { el: HTMLElement, position: 'before' | 'after' }
  let dropTargetCard = null;
  let autoScrollRafId = null;
  let autoScrollVelocity = 0;
  let pendingFocusTarget = null;
  const groupInputDrafts = new Map();
  const groupErrorMessages = new Map();

  const els = {
    langZh: document.getElementById('lang-zh'),
    langEn: document.getElementById('lang-en'),
    enabled: document.getElementById('toggle-enabled'),
    filterVideos: document.getElementById('toggle-videos'),
    enableTagCheck: document.getElementById('toggle-tag-check'),
    filterComments: document.getElementById('toggle-comments'),
    modeBlur: document.getElementById('mode-blur'),
    modeHide: document.getElementById('mode-hide'),
    cornerRound: document.getElementById('corner-round'),
    cornerSharp: document.getElementById('corner-sharp'),
    themeLight: document.getElementById('theme-light'),
    themeDark: document.getElementById('theme-dark'),
    themeSystem: document.getElementById('theme-system'),
    settingsBody: document.getElementById('settings-body'),
    activeCountBadge: document.getElementById('active-count-badge'),
    btnToggleWhitelist: document.getElementById('btn-toggle-whitelist'),
    btnNewGroup: document.getElementById('btn-new-group'),
    groupsTip: document.getElementById('groups-tip'),
    newGroupForm: document.getElementById('new-group-form'),
    newGroupInput: document.getElementById('new-group-input'),
    newGroupError: document.getElementById('new-group-error'),
    btnConfirmNewGroup: document.getElementById('btn-confirm-new-group'),
    btnCancelNewGroup: document.getElementById('btn-cancel-new-group'),
    whitelistPanel: document.getElementById('whitelist-panel'),
    whitelistCountBadge: document.getElementById('whitelist-count-badge'),
    btnCloseWhitelist: document.getElementById('btn-close-whitelist'),
    whitelistInput: document.getElementById('whitelist-input'),
    btnAddWhitelist: document.getElementById('btn-add-whitelist'),
    whitelistError: document.getElementById('whitelist-error'),
    customWhitelistChips: document.getElementById('custom-whitelist-chips'),
    builtinWhitelistChips: document.getElementById('builtin-whitelist-chips'),
    groupsList: document.getElementById('groups-list'),
    statusDot: document.getElementById('status-dot'),
    statusText: document.getElementById('status-text'),
    btnResetDefault: document.getElementById('btn-reset-default'),
    resetConfirmBox: document.getElementById('reset-confirm-box'),
    btnConfirmReset: document.getElementById('btn-confirm-reset'),
    btnCancelReset: document.getElementById('btn-cancel-reset')
  };

  // ==================== 主题、边角与语言控制 ====================
  function resolveAppliedTheme(themePref) {
    if (themePref === 'light' || themePref === 'dark') {
      return themePref;
    }
    return darkMediaQuery && darkMediaQuery.matches ? 'dark' : 'light';
  }

  /**
   * 批量刷新 HTML 中带有 data-i18n* 属性的静态文案
   */
  function applyLanguageToStaticDOM() {
    document.documentElement.lang = uiSettings.language;
    document.title = tr('appTitle');

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = tr(key);
    });

    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const key = el.getAttribute('data-i18n-html');
      if (key) el.innerHTML = tr(key);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', tr(key));
    });

    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (key) el.setAttribute('title', tr(key));
    });

    document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      const key = el.getAttribute('data-i18n-aria');
      if (key) el.setAttribute('aria-label', tr(key));
    });
  }

  function applyUiSettingsToDOM() {
    const resolvedTheme = resolveAppliedTheme(uiSettings.theme);
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.setAttribute('data-corner', uiSettings.cornerStyle);
    applyLanguageToStaticDOM();
  }

  function renderUiSettingsControls() {
    els.langZh.checked = uiSettings.language !== 'en';
    els.langEn.checked = uiSettings.language === 'en';
    els.themeLight.checked = uiSettings.theme === 'light';
    els.themeDark.checked = uiSettings.theme === 'dark';
    els.themeSystem.checked = uiSettings.theme === 'system';
    els.cornerRound.checked = uiSettings.cornerStyle !== 'sharp';
    els.cornerSharp.checked = uiSettings.cornerStyle === 'sharp';
    applyUiSettingsToDOM();
  }

  async function persistUiSettings(feedbackText, rerenderDynamic = false) {
    applyUiSettingsToDOM();
    if (rerenderDynamic) {
      updateSummaryUI();
      renderWhitelistPanel();
      renderGroups();
    }
    try {
      await chrome.storage.local.set({ [UI_SETTINGS_KEY]: uiSettings });
      if (feedbackText) {
        setStatus(feedbackText, state.enabled ? 'active' : 'paused');
      }
    } catch (err) {
      console.error('[BiliSpoilerShield] 保存外观配置失败:', err);
      setStatus(tr('statusUiSaveError'), 'paused');
    }
  }

  // ==================== 状态条与持久化 ====================
  function setStatus(text, kind = 'active') {
    els.statusText.textContent = text;
    els.statusDot.classList.remove('is-paused', 'is-saving');
    if (kind === 'paused') {
      els.statusDot.classList.add('is-paused');
    } else if (kind === 'saving') {
      els.statusDot.classList.add('is-saving');
    }
  }

  async function persistState(feedbackText) {
    const msg = feedbackText || tr('statusSynced');
    try {
      setStatus(tr('statusSaving'), 'saving');
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
      updateSummaryUI();
      if (!state.enabled) {
        setStatus(tr('statusPausedSynced'), 'paused');
      } else {
        setStatus(msg, 'active');
      }
    } catch (err) {
      console.error('[BiliSpoilerShield] 保存分组配置失败:', err);
      setStatus(tr('statusSaveError'), 'paused');
    }
  }

  function updateSummaryUI() {
    const { activeKeywordCount } = countActiveKeywords(state.groups);
    els.activeCountBadge.textContent = tr('activeCountBadge', { count: activeKeywordCount });
    els.settingsBody.classList.toggle('is-disabled', !state.enabled);
  }

  function renderTopControls() {
    els.enabled.checked = state.enabled;
    els.filterVideos.checked = state.filterVideos;
    els.enableTagCheck.checked = state.enableTagCheck;
    els.filterComments.checked = state.filterComments;
    els.modeBlur.checked = state.mode !== 'hide';
    els.modeHide.checked = state.mode === 'hide';
    updateSummaryUI();
  }

  // ==================== 防误伤白名单面板控制 ====================
  function showWhitelistError(msg) {
    if (!msg) {
      els.whitelistError.textContent = '';
      els.whitelistError.classList.add('is-hidden');
    } else {
      els.whitelistError.textContent = msg;
      els.whitelistError.classList.remove('is-hidden');
    }
  }

  function renderWhitelistPanel() {
    const customList = Array.isArray(state.customSafePhrases) ? state.customSafePhrases : [];
    const totalCount = BUILTIN_SAFE_PHRASES.length + customList.length;
    els.whitelistCountBadge.textContent = tr('whitelistCountBadge', { count: totalCount });
    els.btnToggleWhitelist.textContent =
      customList.length > 0
        ? tr('btnWhitelistWithCount', { count: totalCount })
        : tr('btnWhitelist');

    els.customWhitelistChips.textContent = '';
    if (customList.length === 0) {
      const tip = document.createElement('span');
      tip.className = 'whitelist-empty-tip';
      tip.textContent = tr('whitelistCustomEmpty');
      els.customWhitelistChips.appendChild(tip);
    } else {
      for (const phrase of customList) {
        const chip = document.createElement('span');
        chip.className = 'whitelist-chip whitelist-chip--custom';

        const text = document.createElement('span');
        text.textContent = phrase;

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'whitelist-chip-del';
        delBtn.title = tr('whitelistRemoveTitle', { phrase });
        delBtn.textContent = '×';
        delBtn.addEventListener('click', () => removeCustomWhitelistPhrase(phrase));

        chip.appendChild(text);
        chip.appendChild(delBtn);
        els.customWhitelistChips.appendChild(chip);
      }
    }

    els.builtinWhitelistChips.textContent = '';
    for (const phrase of BUILTIN_SAFE_PHRASES) {
      const chip = document.createElement('span');
      chip.className = 'whitelist-chip';
      chip.textContent = phrase;
      els.builtinWhitelistChips.appendChild(chip);
    }
  }

  function openWhitelistPanel() {
    closeNewGroupForm();
    isWhitelistOpen = true;
    els.btnToggleWhitelist.classList.add('is-active');
    els.whitelistPanel.classList.remove('is-hidden');
    els.groupsList.classList.add('is-hidden');
    els.groupsTip.classList.add('is-hidden');
    showWhitelistError('');
    renderWhitelistPanel();
  }

  function closeWhitelistPanel() {
    isWhitelistOpen = false;
    els.btnToggleWhitelist.classList.remove('is-active');
    els.whitelistPanel.classList.add('is-hidden');
    els.groupsList.classList.remove('is-hidden');
    els.groupsTip.classList.remove('is-hidden');
    showWhitelistError('');
  }

  function addCustomWhitelistPhrase(rawValue) {
    const phrase = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!phrase) {
      showWhitelistError(tr('errWhitelistEmpty'));
      els.whitelistInput.focus();
      return;
    }

    const lower = normalizeText(phrase);
    if (!lower) {
      showWhitelistError(tr('errWhitelistInvalid'));
      els.whitelistInput.focus();
      return;
    }

    if (BUILTIN_SAFE_PHRASES.includes(lower)) {
      showWhitelistError(tr('errWhitelistInBuiltin', { phrase }));
      els.whitelistInput.focus();
      return;
    }

    if (!Array.isArray(state.customSafePhrases)) {
      state.customSafePhrases = [];
    }

    const exists = state.customSafePhrases.find((p) => normalizeText(p) === lower);
    if (exists) {
      showWhitelistError(tr('errWhitelistDup', { phrase: exists }));
      els.whitelistInput.focus();
      return;
    }

    state.customSafePhrases.push(phrase);
    els.whitelistInput.value = '';
    showWhitelistError('');
    renderWhitelistPanel();
    els.whitelistInput.focus();
    persistState(tr('msgWhitelistAdded', { phrase }));
  }

  function removeCustomWhitelistPhrase(phrase) {
    if (!Array.isArray(state.customSafePhrases)) return;
    const idx = state.customSafePhrases.indexOf(phrase);
    if (idx === -1) return;
    state.customSafePhrases.splice(idx, 1);
    renderWhitelistPanel();
    persistState(tr('msgWhitelistRemoved', { phrase }));
  }

  // ==================== 新建分组表单控制 ====================
  function showNewGroupError(msg) {
    if (!msg) {
      els.newGroupError.textContent = '';
      els.newGroupError.classList.add('is-hidden');
    } else {
      els.newGroupError.textContent = msg;
      els.newGroupError.classList.remove('is-hidden');
    }
  }

  function openNewGroupForm() {
    if (isWhitelistOpen) {
      closeWhitelistPanel();
    }
    confirmingDeleteGroupId = null;
    editingGroupId = null;
    els.newGroupForm.classList.remove('is-hidden');
    els.newGroupInput.value = '';
    showNewGroupError('');
    els.newGroupInput.focus();
  }

  function closeNewGroupForm() {
    els.newGroupForm.classList.add('is-hidden');
    els.newGroupInput.value = '';
    showNewGroupError('');
  }

  function submitNewGroup() {
    const name = els.newGroupInput.value.trim();
    if (!name) {
      showNewGroupError(tr('errGroupNameEmpty'));
      els.newGroupInput.focus();
      return;
    }

    const lowerName = normalizeText(name);
    const duplicated = state.groups.find((g) => normalizeText(g.name) === lowerName);
    if (duplicated) {
      showNewGroupError(tr('errGroupNameDup', { name: duplicated.name }));
      els.newGroupInput.focus();
      els.newGroupInput.select();
      return;
    }

    const newGroup = {
      id: createId('group'),
      name,
      enabled: true,
      collapsed: false,
      items: []
    };

    state.groups.unshift(newGroup);
    closeNewGroupForm();
    pendingFocusTarget = { type: 'add-item', groupId: newGroup.id };
    renderGroups();
    els.groupsList.scrollTop = 0;
    persistState(tr('msgGroupCreated', { name }));
  }

  // ==================== 拖拽高亮与边缘自动滚动工具 ====================
  function stopDragAutoScroll() {
    autoScrollVelocity = 0;
    if (autoScrollRafId !== null) {
      cancelAnimationFrame(autoScrollRafId);
      autoScrollRafId = null;
    }
  }

  function runDragAutoScrollLoop() {
    if (!dragState || autoScrollVelocity === 0) {
      stopDragAutoScroll();
      return;
    }

    const container = els.groupsList;
    if (container && container.scrollHeight > container.clientHeight) {
      container.scrollTop += autoScrollVelocity;
    }

    autoScrollRafId = requestAnimationFrame(runDragAutoScrollLoop);
  }

  function updateDragAutoScroll(clientY) {
    if (!dragState || !els.groupsList) {
      stopDragAutoScroll();
      return;
    }

    const container = els.groupsList;
    if (container.scrollHeight <= container.clientHeight) {
      stopDragAutoScroll();
      return;
    }

    const rect = container.getBoundingClientRect();
    const edgeZone = 48;
    const minSpeed = 2.5;
    const maxSpeed = 13;

    let velocity = 0;
    if (clientY < rect.top + edgeZone) {
      const intensity = Math.min(1.4, Math.max(0, (rect.top + edgeZone - clientY) / edgeZone));
      velocity = -(minSpeed + (maxSpeed - minSpeed) * Math.min(1, intensity));
    } else if (clientY > rect.bottom - edgeZone) {
      const intensity = Math.min(1.4, Math.max(0, (clientY - (rect.bottom - edgeZone)) / edgeZone));
      velocity = minSpeed + (maxSpeed - minSpeed) * Math.min(1, intensity);
    }

    autoScrollVelocity = velocity;
    if (autoScrollVelocity !== 0 && autoScrollRafId === null) {
      autoScrollRafId = requestAnimationFrame(runDragAutoScrollLoop);
    } else if (autoScrollVelocity === 0) {
      stopDragAutoScroll();
    }
  }

  function clearDropIndicator() {
    if (dropIndicator && dropIndicator.el) {
      dropIndicator.el.classList.remove('drop-before', 'drop-after');
    }
    dropIndicator = null;
    if (dropTargetCard) {
      dropTargetCard.classList.remove('is-drop-target');
      dropTargetCard = null;
    }
    stopDragAutoScroll();
  }

  function highlightDropTargetCard(cardEl) {
    if (dropTargetCard === cardEl) return;
    if (dropTargetCard) {
      dropTargetCard.classList.remove('is-drop-target');
    }
    dropTargetCard = cardEl;
    if (dropTargetCard) {
      dropTargetCard.classList.add('is-drop-target');
    }
  }

  // ==================== 渲染分组卡片与组内词条 ====================
  function renderGroups() {
    const prevScrollTop = els.groupsList.scrollTop;
    els.groupsList.textContent = '';
    updateSummaryUI();

    if (state.groups.length === 0) {
      const emptyBox = document.createElement('div');
      emptyBox.className = 'empty-state';

      const title = document.createElement('div');
      title.className = 'empty-state-title';
      title.textContent = tr('emptyStateTitle');

      const desc = document.createElement('div');
      desc.className = 'empty-state-desc';
      desc.textContent = tr('emptyStateDesc');

      const actions = document.createElement('div');
      actions.className = 'empty-state-actions';

      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'primary-btn';
      createBtn.textContent = tr('btnNewGroup');
      createBtn.addEventListener('click', openNewGroupForm);

      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'ghost-btn';
      restoreBtn.textContent = tr('btnLoadDefaultGroups');
      restoreBtn.addEventListener('click', () => {
        state.groups = createDefaultGroups();
        renderGroups();
        persistState(tr('msgDefaultLoaded'));
      });

      actions.appendChild(createBtn);
      actions.appendChild(restoreBtn);
      emptyBox.appendChild(title);
      emptyBox.appendChild(desc);
      emptyBox.appendChild(actions);
      els.groupsList.appendChild(emptyBox);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const group of state.groups) {
      fragment.appendChild(buildGroupCardElement(group));
    }

    els.groupsList.appendChild(fragment);
    els.groupsList.scrollTop = prevScrollTop;

    if (pendingFocusTarget) {
      const target = pendingFocusTarget;
      pendingFocusTarget = null;
      if (target.type === 'add-item') {
        const input = els.groupsList.querySelector(
          `input.add-item-input[data-group-id="${CSS.escape(target.groupId)}"]`
        );
        if (input) input.focus();
      } else if (target.type === 'rename') {
        const input = els.groupsList.querySelector(
          `input.group-rename-input[data-group-id="${CSS.escape(target.groupId)}"]`
        );
        if (input) {
          input.focus();
          input.select();
        }
      }
    }
  }

  function buildGroupCardElement(group) {
    const card = document.createElement('article');
    card.className = [
      'group-card',
      group.enabled ? '' : 'is-group-disabled',
      group.collapsed ? 'is-collapsed' : ''
    ]
      .filter(Boolean)
      .join(' ');
    card.dataset.groupId = group.id;

    // ---------- 卡片头部 ----------
    const header = document.createElement('div');
    header.className = 'group-header';
    header.title = group.enabled ? tr('groupHeaderTitleOn') : tr('groupHeaderTitleOff');

    let nameClickTimer = null;

    header.addEventListener('click', (e) => {
      if (e.target.closest('button, input, .inline-confirm')) {
        return;
      }
      if (e.target.closest('.group-name')) {
        if (nameClickTimer) {
          clearTimeout(nameClickTimer);
          nameClickTimer = null;
          return;
        }
        nameClickTimer = setTimeout(() => {
          nameClickTimer = null;
          toggleGroupEnabled(group.id);
        }, 210);
        return;
      }
      toggleGroupEnabled(group.id);
    });

    const headerLeft = document.createElement('div');
    headerLeft.className = 'group-header-left';

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'group-collapse-btn';
    collapseBtn.title = group.collapsed ? tr('groupExpandTitle') : tr('groupCollapseTitle');
    collapseBtn.setAttribute('aria-expanded', String(!group.collapsed));
    collapseBtn.textContent = '▾';
    collapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      group.collapsed = !group.collapsed;
      renderGroups();
      persistState(
        group.collapsed
          ? tr('msgGroupCollapsed', { name: group.name })
          : tr('msgGroupExpanded', { name: group.name })
      );
    });

    const statusPill = document.createElement('span');
    statusPill.className = 'group-status-pill';
    const statusDot = document.createElement('span');
    statusDot.className = 'group-status-dot';
    const statusLabel = document.createElement('span');
    statusLabel.textContent = group.enabled ? tr('groupStatusOn') : tr('groupStatusOff');
    statusPill.appendChild(statusDot);
    statusPill.appendChild(statusLabel);

    headerLeft.appendChild(collapseBtn);
    headerLeft.appendChild(statusPill);

    if (editingGroupId === group.id) {
      const renameInput = document.createElement('input');
      renameInput.type = 'text';
      renameInput.className = 'group-rename-input';
      renameInput.dataset.groupId = group.id;
      renameInput.maxLength = 40;
      renameInput.value = group.name;

      let committed = false;
      const finishRename = (save) => {
        if (committed) return;
        committed = true;
        if (!save) {
          editingGroupId = null;
          groupErrorMessages.delete(group.id);
          renderGroups();
          return;
        }
        const nextName = renameInput.value.trim();
        if (!nextName) {
          const msg = tr('errRenameEmpty');
          editingGroupId = null;
          groupErrorMessages.set(group.id, msg);
          renderGroups();
          setStatus(msg, 'paused');
          return;
        }
        const lowerNext = normalizeText(nextName);
        const duplicated = state.groups.find(
          (g) => g.id !== group.id && normalizeText(g.name) === lowerNext
        );
        if (duplicated) {
          const msg = tr('errGroupNameDup', { name: duplicated.name });
          editingGroupId = null;
          groupErrorMessages.set(group.id, msg);
          renderGroups();
          setStatus(msg, 'paused');
          return;
        }
        const changed = group.name !== nextName;
        group.name = nextName;
        editingGroupId = null;
        groupErrorMessages.delete(group.id);
        renderGroups();
        if (changed) {
          persistState(tr('msgGroupRenamed', { name: nextName }));
        }
      };

      renameInput.addEventListener('click', (e) => e.stopPropagation());
      renameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finishRename(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finishRename(false);
        }
      });
      renameInput.addEventListener('blur', () => finishRename(true));
      headerLeft.appendChild(renameInput);
    } else {
      const nameEl = document.createElement('span');
      nameEl.className = 'group-name';
      nameEl.textContent = group.name;
      nameEl.title = tr('groupRenameHint', { name: group.name });
      nameEl.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        if (nameClickTimer) {
          clearTimeout(nameClickTimer);
          nameClickTimer = null;
        }
        startRenameGroup(group.id);
      });
      headerLeft.appendChild(nameEl);

      const enabledItemsCount = group.items.filter((i) => i.enabled).length;
      const countEl = document.createElement('span');
      countEl.className = 'group-count';
      countEl.textContent = `${enabledItemsCount}/${group.items.length}`;
      countEl.title = tr('groupCountTitle', {
        enabled: enabledItemsCount,
        total: group.items.length
      });
      headerLeft.appendChild(countEl);
    }

    const headerActions = document.createElement('div');
    headerActions.className = 'group-header-actions';

    if (confirmingDeleteGroupId === group.id) {
      const confirmWrap = document.createElement('div');
      confirmWrap.className = 'inline-confirm';

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = 'danger-mini-btn';
      confirmBtn.textContent = tr('btnConfirmDelete');
      confirmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteGroup(group.id);
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'ghost-mini-btn';
      cancelBtn.textContent = tr('btnCancel');
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        confirmingDeleteGroupId = null;
        renderGroups();
      });

      confirmWrap.appendChild(confirmBtn);
      confirmWrap.appendChild(cancelBtn);
      headerActions.appendChild(confirmWrap);
    } else {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'icon-btn';
      editBtn.title = tr('btnRenameGroupTitle');
      editBtn.textContent = '✎';
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startRenameGroup(group.id);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn icon-btn--danger';
      delBtn.title = tr('btnDeleteGroupTitle');
      delBtn.textContent = '×';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        editingGroupId = null;
        confirmingDeleteGroupId = group.id;
        renderGroups();
      });

      headerActions.appendChild(editBtn);
      headerActions.appendChild(delBtn);
    }

    header.appendChild(headerLeft);
    header.appendChild(headerActions);
    card.appendChild(header);

    // ---------- 卡片主体 ----------
    const body = document.createElement('div');
    body.className = 'group-body';

    const addRow = document.createElement('div');
    addRow.className = 'add-item-row';

    const addInput = document.createElement('input');
    addInput.type = 'text';
    addInput.className = 'text-input add-item-input';
    addInput.dataset.groupId = group.id;
    addInput.maxLength = 60;
    addInput.placeholder = tr('addItemPlaceholder');
    addInput.value = groupInputDrafts.get(group.id) || '';

    addInput.addEventListener('input', () => {
      groupInputDrafts.set(group.id, addInput.value);
      if (groupErrorMessages.has(group.id)) {
        groupErrorMessages.delete(group.id);
        const errEl = body.querySelector('.inline-error');
        if (errEl) {
          errEl.textContent = '';
          errEl.classList.add('is-hidden');
        }
      }
    });

    addInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addKeywordToGroup(group.id, addInput.value);
      }
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'add-item-btn';
    addBtn.textContent = tr('btnAdd');
    addBtn.addEventListener('click', () => {
      addKeywordToGroup(group.id, addInput.value);
    });

    addRow.appendChild(addInput);
    addRow.appendChild(addBtn);
    body.appendChild(addRow);

    const errText = groupErrorMessages.get(group.id) || '';
    const errBox = document.createElement('div');
    errBox.className = errText ? 'inline-error' : 'inline-error is-hidden';
    errBox.textContent = errText;
    body.appendChild(errBox);

    if (group.items.length === 0) {
      const emptyHint = document.createElement('div');
      emptyHint.className = 'group-empty-hint';
      emptyHint.textContent = tr('groupEmptyHint');
      body.appendChild(emptyHint);
    } else {
      const listEl = document.createElement('div');
      listEl.className = 'keyword-list';
      listEl.dataset.groupId = group.id;

      for (const item of group.items) {
        listEl.appendChild(buildKeywordItemElement(group, item, card));
      }

      body.appendChild(listEl);
    }

    card.appendChild(body);

    // 卡片级跨组拖拽落点（支持空分组、空白区与已折叠分组头部）
    card.addEventListener('dragover', (e) => {
      if (!dragState || dragState.groupId === group.id) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'move';
      }
      if (dropIndicator && dropIndicator.el) {
        dropIndicator.el.classList.remove('drop-before', 'drop-after');
        dropIndicator = null;
      }
      highlightDropTargetCard(card);
    });

    card.addEventListener('dragleave', (e) => {
      if (!card.contains(e.relatedTarget) && dropTargetCard === card) {
        card.classList.remove('is-drop-target');
        dropTargetCard = null;
      }
    });

    card.addEventListener('drop', (e) => {
      if (!dragState || dragState.groupId === group.id) return;
      e.preventDefault();
      const { groupId: sourceGroupId, itemId: sourceItemId } = dragState;
      clearDropIndicator();
      dragState = null;
      moveItemBetweenOrWithinGroups(sourceGroupId, sourceItemId, group.id, null, 'after');
    });

    return card;
  }

  function buildKeywordItemElement(group, item, cardEl) {
    const row = document.createElement('div');
    row.className = item.enabled ? 'keyword-item' : 'keyword-item is-item-disabled';
    row.dataset.groupId = group.id;
    row.dataset.itemId = item.id;
    row.draggable = false;

    const handle = document.createElement('span');
    handle.className = 'drag-handle';
    handle.title = tr('dragHandleTitle');
    handle.textContent = '⋮⋮';
    handle.addEventListener('mousedown', () => {
      row.draggable = true;
    });
    handle.addEventListener('mouseup', () => {
      row.draggable = false;
    });

    row.addEventListener('dragstart', (e) => {
      dragState = { groupId: group.id, itemId: item.id };
      row.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
      }
    });

    row.addEventListener('dragover', (e) => {
      if (!dragState) return;
      if (dragState.groupId === group.id && dragState.itemId === item.id) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'move';
      }

      const rect = row.getBoundingClientRect();
      const position = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';

      if (dropIndicator && dropIndicator.el !== row) {
        dropIndicator.el.classList.remove('drop-before', 'drop-after');
      }
      if (!dropIndicator || dropIndicator.el !== row || dropIndicator.position !== position) {
        row.classList.remove('drop-before', 'drop-after');
        row.classList.add(position === 'before' ? 'drop-before' : 'drop-after');
        dropIndicator = { el: row, position };
      }

      if (dragState.groupId !== group.id) {
        highlightDropTargetCard(cardEl);
      } else if (dropTargetCard) {
        dropTargetCard.classList.remove('is-drop-target');
        dropTargetCard = null;
      }
    });

    row.addEventListener('dragleave', (e) => {
      if (!row.contains(e.relatedTarget) && dropIndicator && dropIndicator.el === row) {
        row.classList.remove('drop-before', 'drop-after');
        dropIndicator = null;
      }
    });

    row.addEventListener('drop', (e) => {
      if (!dragState) return;
      if (dragState.groupId === group.id && dragState.itemId === item.id) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const position =
        dropIndicator && dropIndicator.el === row ? dropIndicator.position : 'before';
      const { groupId: sourceGroupId, itemId: sourceItemId } = dragState;
      clearDropIndicator();
      dragState = null;
      moveItemBetweenOrWithinGroups(sourceGroupId, sourceItemId, group.id, item.id, position);
    });

    row.addEventListener('dragend', () => {
      row.draggable = false;
      row.classList.remove('is-dragging');
      clearDropIndicator();
      dragState = null;
    });

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'item-checkbox';
    checkbox.checked = item.enabled;
    checkbox.title = item.enabled ? tr('itemCheckboxTitleOn') : tr('itemCheckboxTitleOff');
    checkbox.addEventListener('change', () => {
      item.enabled = checkbox.checked;
      renderGroups();
      persistState(
        item.enabled
          ? tr('msgItemEnabled', { text: item.text })
          : tr('msgItemDisabled', { text: item.text })
      );
    });

    const textEl = document.createElement('span');
    textEl.className = 'item-text';
    textEl.textContent = item.text;
    textEl.title = item.text;
    textEl.addEventListener('click', () => {
      item.enabled = !item.enabled;
      renderGroups();
      persistState(
        item.enabled
          ? tr('msgItemEnabled', { text: item.text })
          : tr('msgItemDisabled', { text: item.text })
      );
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'item-delete-btn';
    delBtn.title = tr('itemDeleteTitle');
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => {
      deleteKeywordFromGroup(group.id, item.id);
    });

    row.appendChild(handle);
    row.appendChild(checkbox);
    row.appendChild(textEl);
    row.appendChild(delBtn);
    return row;
  }

  // ==================== 分组与词条数据操作 ====================
  function toggleGroupEnabled(groupId) {
    const group = state.groups.find((g) => g.id === groupId);
    if (!group) return;
    group.enabled = !group.enabled;
    confirmingDeleteGroupId = null;
    renderGroups();
    persistState(
      group.enabled
        ? tr('msgGroupEnabled', { name: group.name })
        : tr('msgGroupDisabled', { name: group.name })
    );
  }

  function startRenameGroup(groupId) {
    confirmingDeleteGroupId = null;
    editingGroupId = groupId;
    pendingFocusTarget = { type: 'rename', groupId };
    renderGroups();
  }

  function deleteGroup(groupId) {
    const idx = state.groups.findIndex((g) => g.id === groupId);
    if (idx === -1) return;
    const removedName = state.groups[idx].name;
    state.groups.splice(idx, 1);
    confirmingDeleteGroupId = null;
    if (editingGroupId === groupId) editingGroupId = null;
    groupInputDrafts.delete(groupId);
    groupErrorMessages.delete(groupId);
    renderGroups();
    persistState(tr('msgGroupDeleted', { name: removedName }));
  }

  function addKeywordToGroup(groupId, rawValue) {
    const group = state.groups.find((g) => g.id === groupId);
    if (!group) return;

    const text = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!text) {
      groupErrorMessages.set(groupId, tr('errItemEmpty'));
      pendingFocusTarget = { type: 'add-item', groupId };
      renderGroups();
      return;
    }

    const lower = normalizeText(text);
    if (!lower) {
      groupErrorMessages.set(groupId, tr('errItemInvalid'));
      pendingFocusTarget = { type: 'add-item', groupId };
      renderGroups();
      return;
    }

    const duplicated = group.items.find((it) => normalizeText(it.text) === lower);
    if (duplicated) {
      groupErrorMessages.set(groupId, tr('errItemDupInGroup', { text: duplicated.text }));
      pendingFocusTarget = { type: 'add-item', groupId };
      renderGroups();
      return;
    }

    group.items.push({
      id: createId('item'),
      text,
      enabled: true
    });
    groupInputDrafts.delete(groupId);
    groupErrorMessages.delete(groupId);
    pendingFocusTarget = { type: 'add-item', groupId };
    renderGroups();
    persistState(tr('msgItemAdded', { group: group.name, text }));
  }

  function deleteKeywordFromGroup(groupId, itemId) {
    const group = state.groups.find((g) => g.id === groupId);
    if (!group) return;
    const idx = group.items.findIndex((it) => it.id === itemId);
    if (idx === -1) return;
    const removedText = group.items[idx].text;
    group.items.splice(idx, 1);
    renderGroups();
    persistState(tr('msgItemDeleted', { text: removedText }));
  }

  function moveItemBetweenOrWithinGroups(
    sourceGroupId,
    sourceItemId,
    targetGroupId,
    targetItemId,
    position
  ) {
    const sourceGroup = state.groups.find((g) => g.id === sourceGroupId);
    const targetGroup = state.groups.find((g) => g.id === targetGroupId);
    if (!sourceGroup || !targetGroup) return;

    const fromIndex = sourceGroup.items.findIndex((it) => it.id === sourceItemId);
    if (fromIndex === -1) return;

    if (sourceGroupId === targetGroupId) {
      if (!targetItemId || sourceItemId === targetItemId) return;
      const targetIndexOriginal = sourceGroup.items.findIndex((it) => it.id === targetItemId);
      if (targetIndexOriginal === -1) return;

      const [moved] = sourceGroup.items.splice(fromIndex, 1);
      let insertIndex = sourceGroup.items.findIndex((it) => it.id === targetItemId);
      if (insertIndex === -1) {
        sourceGroup.items.push(moved);
      } else {
        if (position === 'after') {
          insertIndex += 1;
        }
        sourceGroup.items.splice(insertIndex, 0, moved);
      }

      renderGroups();
      persistState(tr('msgItemReordered', { group: sourceGroup.name }));
      return;
    }

    const sourceItem = sourceGroup.items[fromIndex];
    const sourceLower = normalizeText(sourceItem.text);
    const duplicated = targetGroup.items.find((it) => normalizeText(it.text) === sourceLower);
    if (duplicated) {
      const msg = tr('errMoveDupInTarget', { group: targetGroup.name, text: duplicated.text });
      groupErrorMessages.set(targetGroup.id, msg);
      renderGroups();
      setStatus(msg, 'paused');
      return;
    }

    const [moved] = sourceGroup.items.splice(fromIndex, 1);
    if (targetItemId) {
      let insertIndex = targetGroup.items.findIndex((it) => it.id === targetItemId);
      if (insertIndex === -1) {
        targetGroup.items.push(moved);
      } else {
        if (position === 'after') {
          insertIndex += 1;
        }
        targetGroup.items.splice(insertIndex, 0, moved);
      }
    } else {
      targetGroup.items.push(moved);
    }

    groupErrorMessages.delete(sourceGroup.id);
    groupErrorMessages.delete(targetGroup.id);
    renderGroups();
    persistState(tr('msgItemMoved', { text: moved.text, group: targetGroup.name }));
  }

  // ==================== 全局事件绑定 ====================
  function bindGlobalEvents() {
    // 语言切换（简体中文 / English）
    [els.langZh, els.langEn].forEach((radio) => {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        uiSettings.language = radio.value === 'en' ? 'en' : 'zh-CN';
        groupErrorMessages.clear();
        showNewGroupError('');
        showWhitelistError('');
        persistUiSettings(tr('statusLangChanged'), true);
      });
    });

    els.enabled.addEventListener('change', () => {
      state.enabled = els.enabled.checked;
      persistState(state.enabled ? tr('statusMasterEnabled') : tr('statusPaused'));
    });

    els.filterVideos.addEventListener('change', () => {
      state.filterVideos = els.filterVideos.checked;
      persistState();
    });

    els.enableTagCheck.addEventListener('change', () => {
      state.enableTagCheck = els.enableTagCheck.checked;
      persistState();
    });

    els.filterComments.addEventListener('change', () => {
      state.filterComments = els.filterComments.checked;
      persistState();
    });

    els.modeBlur.addEventListener('change', () => {
      if (els.modeBlur.checked) {
        state.mode = 'blur';
        persistState(tr('statusModeBlur'));
      }
    });

    els.modeHide.addEventListener('change', () => {
      if (els.modeHide.checked) {
        state.mode = 'hide';
        persistState(tr('statusModeHide'));
      }
    });

    // 外观主题切换
    const themeFeedbackKey = {
      light: 'statusThemeLight',
      dark: 'statusThemeDark',
      system: 'statusThemeSystem'
    };
    [els.themeLight, els.themeDark, els.themeSystem].forEach((radio) => {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        uiSettings.theme = radio.value;
        persistUiSettings(tr(themeFeedbackKey[uiSettings.theme]));
      });
    });

    // 边角样式切换
    els.cornerRound.addEventListener('change', () => {
      if (!els.cornerRound.checked) return;
      uiSettings.cornerStyle = 'round';
      persistUiSettings(tr('statusCornerRound'));
    });

    els.cornerSharp.addEventListener('change', () => {
      if (!els.cornerSharp.checked) return;
      uiSettings.cornerStyle = 'sharp';
      persistUiSettings(tr('statusCornerSharp'));
    });

    // 监听操作系统浅色/深色模式切换
    if (darkMediaQuery) {
      const handleSystemThemeChange = () => {
        if (uiSettings.theme === 'system') {
          applyUiSettingsToDOM();
        }
      };
      if (typeof darkMediaQuery.addEventListener === 'function') {
        darkMediaQuery.addEventListener('change', handleSystemThemeChange);
      } else if (typeof darkMediaQuery.addListener === 'function') {
        darkMediaQuery.addListener(handleSystemThemeChange);
      }
    }

    // 白名单面板交互
    els.btnToggleWhitelist.addEventListener('click', () => {
      if (isWhitelistOpen) {
        closeWhitelistPanel();
      } else {
        openWhitelistPanel();
      }
    });

    els.btnCloseWhitelist.addEventListener('click', closeWhitelistPanel);

    els.btnAddWhitelist.addEventListener('click', () => {
      addCustomWhitelistPhrase(els.whitelistInput.value);
    });

    els.whitelistInput.addEventListener('input', () => showWhitelistError(''));
    els.whitelistInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addCustomWhitelistPhrase(els.whitelistInput.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeWhitelistPanel();
      }
    });

    // 新建分组交互
    els.btnNewGroup.addEventListener('click', () => {
      if (els.newGroupForm.classList.contains('is-hidden')) {
        openNewGroupForm();
      } else {
        els.newGroupInput.focus();
      }
    });

    els.btnConfirmNewGroup.addEventListener('click', submitNewGroup);
    els.btnCancelNewGroup.addEventListener('click', closeNewGroupForm);

    els.newGroupInput.addEventListener('input', () => showNewGroupError(''));
    els.newGroupInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitNewGroup();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeNewGroupForm();
      }
    });

    // 捕获阶段监听全局 dragover 实现边缘自动滚屏
    document.addEventListener(
      'dragover',
      (e) => {
        if (!dragState) return;
        updateDragAutoScroll(e.clientY);
        if (!els.groupsList.contains(e.target)) {
          e.preventDefault();
          if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'move';
          }
        }
      },
      true
    );

    document.addEventListener('dragend', () => stopDragAutoScroll(), true);
    document.addEventListener('drop', () => stopDragAutoScroll(), true);

    document.addEventListener('mouseup', () => {
      if (dragState) return;
      const activeRows = els.groupsList.querySelectorAll('.keyword-item[draggable="true"]');
      activeRows.forEach((node) => {
        node.draggable = false;
      });
    });

    // 底部恢复默认分组
    els.btnResetDefault.addEventListener('click', () => {
      els.btnResetDefault.classList.add('is-hidden');
      els.resetConfirmBox.classList.remove('is-hidden');
    });

    els.btnCancelReset.addEventListener('click', () => {
      els.resetConfirmBox.classList.add('is-hidden');
      els.btnResetDefault.classList.remove('is-hidden');
    });

    els.btnConfirmReset.addEventListener('click', () => {
      els.resetConfirmBox.classList.add('is-hidden');
      els.btnResetDefault.classList.remove('is-hidden');
      state.groups = createDefaultGroups();
      editingGroupId = null;
      confirmingDeleteGroupId = null;
      groupInputDrafts.clear();
      groupErrorMessages.clear();
      renderGroups();
      persistState(tr('msgDefaultRestored'));
    });
  }

  // ==================== 初始化 ====================
  async function init() {
    applyUiSettingsToDOM();
    bindGlobalEvents();

    try {
      const stored = await chrome.storage.local.get([STORAGE_KEY, UI_SETTINGS_KEY]);
      const { config, needPersist } = normalizeAndMigrate(stored ? stored[STORAGE_KEY] : null);
      const hasStoredUi = Boolean(stored && stored[UI_SETTINGS_KEY]);

      state = config;
      uiSettings = normalizeUiSettings(stored ? stored[UI_SETTINGS_KEY] : null);

      renderUiSettingsControls();
      renderTopControls();
      renderWhitelistPanel();
      renderGroups();

      const toSave = {};
      if (needPersist) {
        toSave[STORAGE_KEY] = state;
      }
      if (!hasStoredUi) {
        toSave[UI_SETTINGS_KEY] = uiSettings;
      }
      if (Object.keys(toSave).length > 0) {
        await chrome.storage.local.set(toSave);
      }

      if (needPersist) {
        setStatus(tr('statusMigrated'), 'active');
      } else {
        const { activeKeywordCount, activeGroupCount } = countActiveKeywords(state.groups);
        setStatus(
          state.enabled
            ? tr('statusRunningSummary', {
                groups: activeGroupCount,
                keywords: activeKeywordCount
              })
            : tr('statusPaused'),
          state.enabled ? 'active' : 'paused'
        );
      }
    } catch (err) {
      console.error('[BiliSpoilerShield] 初始化加载配置失败:', err);
      state = createDefaultConfig();
      uiSettings = { ...DEFAULT_UI_SETTINGS };
      renderUiSettingsControls();
      renderTopControls();
      renderWhitelistPanel();
      renderGroups();
      setStatus(tr('statusLoadError'), 'paused');
    }
  }

  init();
})();
