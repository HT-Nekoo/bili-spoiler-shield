/**
 * B站防剧透盾 (Bili Spoiler Shield) - 共享多语言词典模块（简体中文 / English）
 * 同时供 popup.html、content.js 与 comments.js 复用。
 */

(() => {
  'use strict';

  const MESSAGES = {
    'zh-CN': {
      // 品牌与顶部栏
      appTitle: 'B站防剧透盾',
      appSubtitle: 'IP 分组词库 · 智能防误伤',
      masterToggleTitle: '开启或暂停插件总开关',
      langSwitchAria: '切换界面语言',

      // 控制区
      toggleVideos: '视频卡片',
      toggleVideosTitle: '过滤首页、搜索页、推荐流与动态页的视频卡片',
      toggleTags: '真实 Tag',
      toggleTagsTitle: '按 BV 号静默查询视频真实 Tag（内置缓存与节流）',
      toggleComments: '评论区',
      toggleCommentsTitle: '穿透新版 Shadow DOM 过滤主评论与楼中楼',

      labelMode: '模式',
      modeBlur: '模糊',
      modeHide: '隐藏',
      labelCorner: '边角',
      cornerRound: '圆角',
      cornerSharp: '直角',
      labelTheme: '外观主题',
      themeLight: '☀ 白天',
      themeDark: '☾ 黑夜',
      themeSystem: '◐ 系统',

      // 分组词库工具栏与新建表单
      groupsTitle: '屏蔽词分组',
      activeCountBadge: '{count} 词生效',
      btnWhitelist: '白名单',
      btnWhitelistWithCount: '白名单 ({count})',
      btnWhitelistTitle: '查看内置防误伤白名单并管理自定义白名单',
      btnNewGroup: '+ 新建分组',
      groupsTip: '点击分组头部快捷开关整组 · 拖拽 ⋮⋮ 可组内排序或跨组移动',
      newGroupPlaceholder: '输入分组名，例如：某游戏 / 某番剧',
      btnCreate: '创建',
      btnCancel: '取消',

      // 白名单面板
      whitelistTitle: '防误伤安全白名单',
      whitelistCountBadge: '{count} 项',
      btnBackGroups: '返回分组',
      whitelistDescHtml:
        '自定义白名单支持<strong>包含或紧邻豁免</strong>（例如填入「攻略」「音乐」，会自动放行「XX攻略」「XX音乐」，若后文夹带其他剧透词仍会拦截）；同时自动容错常见否定前缀。',
      whitelistCustomTitle: '自定义白名单（支持紧邻豁免）',
      whitelistInputPlaceholder: '输入豁免词，如：攻略、音乐、OST（回车添加）',
      btnAdd: '添加',
      whitelistCustomEmpty: '暂无自定义白名单短语，可在上方添加',
      whitelistBuiltinTitle: '内置安全白名单（自动生效）',
      whitelistRemoveTitle: '移除白名单“{phrase}”',

      // 分组卡片与词条
      groupStatusOn: '开启',
      groupStatusOff: '已关',
      groupHeaderTitleOn: '点击头部可快捷关闭整组（双击组名可重命名）',
      groupHeaderTitleOff: '点击头部可快捷开启整组（双击组名可重命名）',
      groupCollapseTitle: '折叠组内词条',
      groupExpandTitle: '展开组内词条',
      groupRenameHint: '{name}（双击重命名）',
      groupCountTitle: '已启用 {enabled} 条 / 共 {total} 条',
      btnRenameGroupTitle: '重命名分组',
      btnDeleteGroupTitle: '删除分组',
      btnConfirmDelete: '确认删除',
      addItemPlaceholder: '添加屏蔽词，回车快速加入',
      groupEmptyHint: '暂无屏蔽词，可输入回车添加或从其他分组拖入',
      dragHandleTitle: '按住拖动：可组内排序或拖入其他分组',
      itemCheckboxTitleOn: '点击关闭该屏蔽词',
      itemCheckboxTitleOff: '点击开启该屏蔽词',
      itemDeleteTitle: '删除此屏蔽词',

      // 空状态与底部
      emptyStateTitle: '还没有任何屏蔽词分组',
      emptyStateDesc: '你可以按游戏、番剧或电影 IP 建立独立分组，一键开关',
      btnLoadDefaultGroups: '加载默认分组',
      btnResetDefault: '恢复默认',
      resetConfirmText: '覆盖现有分组？',
      btnConfirm: '确认',

      // 校验错误与状态提示
      statusLoading: '正在加载配置...',
      statusSaving: '正在同步配置...',
      statusSynced: '已保存并实时同步到 B 站页面',
      statusPausedSynced: '插件总开关已暂停（已同步）',
      statusPaused: '插件总开关已暂停',
      statusRunningSummary: '防护运行中 · {groups} 个分组 / {keywords} 词生效',
      statusMigrated: '已自动迁移至分组词库结构',
      statusSaveError: '保存失败，请检查扩展存储权限',
      statusUiSaveError: '外观保存失败，请检查存储权限',
      statusLoadError: '读取本地配置失败，已展示默认分组',
      statusMasterEnabled: '插件防护已开启',
      statusModeBlur: '已切换为毛玻璃模糊遮挡模式',
      statusModeHide: '已切换为直接隐藏模式',
      statusThemeLight: '已切换为白天清透玻璃主题',
      statusThemeDark: '已切换为黑夜雾面玻璃主题',
      statusThemeSystem: '主题已设为跟随系统自动切换',
      statusCornerRound: '已切换为 iOS 柔和圆角风格',
      statusCornerSharp: '已切换为利落直角风格',
      statusLangChanged: '界面语言已切换为简体中文',

      errGroupNameEmpty: '请输入分组名称，不能为空',
      errGroupNameDup: '已存在同名分组“{name}”',
      errRenameEmpty: '分组名称不能为空，已保留原名称',
      errItemEmpty: '请输入屏蔽词后再添加',
      errItemInvalid: '屏蔽词内容无效，请重新输入',
      errItemDupInGroup: '本组内已存在词条“{text}”',
      errMoveDupInTarget: '目标分组“{group}”内已存在词条“{text}”',
      errWhitelistEmpty: '请输入白名单短语后再添加',
      errWhitelistInvalid: '短语内容无效，请重新输入',
      errWhitelistInBuiltin: '“{phrase}”已在内置安全白名单中，无需重复添加',
      errWhitelistDup: '自定义白名单中已存在“{phrase}”',

      msgGroupCreated: '已新建分组“{name}”',
      msgGroupEnabled: '已开启分组“{name}”',
      msgGroupDisabled: '已关闭分组“{name}”',
      msgGroupCollapsed: '已折叠“{name}”',
      msgGroupExpanded: '已展开“{name}”',
      msgGroupRenamed: '分组已重命名为“{name}”',
      msgGroupDeleted: '已删除分组“{name}”',
      msgItemAdded: '已向“{group}”添加词条“{text}”',
      msgItemEnabled: '已启用词条“{text}”',
      msgItemDisabled: '已停用词条“{text}”',
      msgItemDeleted: '已删除词条“{text}”',
      msgItemReordered: '已调整“{group}”内词条顺序并同步',
      msgItemMoved: '已将“{text}”移入分组“{group}”',
      msgWhitelistAdded: '已添加白名单短语“{phrase}”并同步',
      msgWhitelistRemoved: '已移除白名单短语“{phrase}”',
      msgDefaultLoaded: '已加载默认防剧透分组',
      msgDefaultRestored: '已恢复默认分组“通用防剧透”并同步',

      // B 站网页端视频卡片遮罩 & 评论区折叠条
      webShieldBadge: '盾',
      webVideoShieldTitle: '疑似剧透已屏蔽',
      webSourceKeyword: '关键词',
      webSourceTag: '真实标签',
      webVideoHitLabel: '命中{source}：{keywords}',
      webVideoRevealBtn: '点击显示',
      webCommentShieldPrefix: '疑似剧透（含关键词：',
      webCommentShieldSuffix: '），',
      webCommentViewAction: '点击查看',
      webCommentRevealedText: '已展开剧透评论（含关键词：{keywords}）',
      webCommentHideAction: '点击重新遮挡',
      webKeywordMore: '{items} 等 {total} 项',
      webKeywordSep: '、'
    },

    en: {
      // Brand & header
      appTitle: 'Bili Spoiler Shield',
      appSubtitle: 'IP Groups · Smart Filter',
      masterToggleTitle: 'Enable or pause Bili Spoiler Shield',
      langSwitchAria: 'Switch language',

      // Controls
      toggleVideos: 'Videos',
      toggleVideosTitle: 'Filter video cards on Home, Search, Feeds & Dynamics',
      toggleTags: 'Real Tags',
      toggleTagsTitle: 'Silently fetch video tags by BV ID (cached & throttled)',
      toggleComments: 'Comments',
      toggleCommentsTitle: 'Penetrate Shadow DOM to shield comments & replies',

      labelMode: 'Mode',
      modeBlur: 'Blur',
      modeHide: 'Hide',
      labelCorner: 'Corner',
      cornerRound: 'Round',
      cornerSharp: 'Sharp',
      labelTheme: 'Theme',
      themeLight: '☀ Light',
      themeDark: '☾ Dark',
      themeSystem: '◐ Auto',

      // Groups toolbar & form
      groupsTitle: 'Keyword Groups',
      activeCountBadge: '{count} active',
      btnWhitelist: 'Allowlist',
      btnWhitelistWithCount: 'Allowlist ({count})',
      btnWhitelistTitle: 'View built-in safe phrases and manage custom allowlist',
      btnNewGroup: '+ Group',
      groupsTip: 'Click header to toggle group · Drag ⋮⋮ to reorder or move across groups',
      newGroupPlaceholder: 'Group name, e.g. Game / Anime',
      btnCreate: 'Create',
      btnCancel: 'Cancel',

      // Allowlist panel
      whitelistTitle: 'Safe Allowlist',
      whitelistCountBadge: '{count} items',
      btnBackGroups: 'Back',
      whitelistDescHtml:
        'Custom allowlist supports <strong>exact or adjacent exemption</strong> (e.g. adding "Guide" or "OST" exempts "XX Guide" / "XX OST", while still blocking other spoilers in the text). Common negation prefixes are also ignored automatically.',
      whitelistCustomTitle: 'Custom Allowlist (Adjacent Exemption)',
      whitelistInputPlaceholder: 'Safe word, e.g. Guide, OST, Music (Enter)',
      btnAdd: 'Add',
      whitelistCustomEmpty: 'No custom allowlist phrases yet',
      whitelistBuiltinTitle: 'Built-in Safe Phrases (Always Active)',
      whitelistRemoveTitle: 'Remove "{phrase}" from allowlist',

      // Group cards & items
      groupStatusOn: 'ON',
      groupStatusOff: 'OFF',
      groupHeaderTitleOn: 'Click header to disable group (double-click name to rename)',
      groupHeaderTitleOff: 'Click header to enable group (double-click name to rename)',
      groupCollapseTitle: 'Collapse group',
      groupExpandTitle: 'Expand group',
      groupRenameHint: '{name} (double-click to rename)',
      groupCountTitle: '{enabled} enabled / {total} total',
      btnRenameGroupTitle: 'Rename group',
      btnDeleteGroupTitle: 'Delete group',
      btnConfirmDelete: 'Delete',
      addItemPlaceholder: 'Add keyword, press Enter',
      groupEmptyHint: 'No keywords yet. Type above or drag from another group',
      dragHandleTitle: 'Drag to reorder or move to another group',
      itemCheckboxTitleOn: 'Click to disable keyword',
      itemCheckboxTitleOff: 'Click to enable keyword',
      itemDeleteTitle: 'Delete keyword',

      // Empty state & footer
      emptyStateTitle: 'No keyword groups yet',
      emptyStateDesc: 'Create groups by game, anime, or movie IP and toggle them anytime',
      btnLoadDefaultGroups: 'Load Default',
      btnResetDefault: 'Reset',
      resetConfirmText: 'Reset all groups?',
      btnConfirm: 'Confirm',

      // Errors & status messages
      statusLoading: 'Loading settings...',
      statusSaving: 'Syncing settings...',
      statusSynced: 'Saved & synced to Bilibili tabs',
      statusPausedSynced: 'Extension paused (synced)',
      statusPaused: 'Extension paused',
      statusRunningSummary: 'Active · {groups} groups / {keywords} keywords',
      statusMigrated: 'Migrated legacy keywords to groups',
      statusSaveError: 'Failed to save settings',
      statusUiSaveError: 'Failed to save appearance settings',
      statusLoadError: 'Failed to load settings, using defaults',
      statusMasterEnabled: 'Protection enabled',
      statusModeBlur: 'Switched to Blur mode',
      statusModeHide: 'Switched to Hide mode',
      statusThemeLight: 'Switched to Light Glass theme',
      statusThemeDark: 'Switched to Dark Glass theme',
      statusThemeSystem: 'Theme set to follow system',
      statusCornerRound: 'Switched to Round corners',
      statusCornerSharp: 'Switched to Sharp corners',
      statusLangChanged: 'Language switched to English',

      errGroupNameEmpty: 'Group name cannot be empty',
      errGroupNameDup: 'Group "{name}" already exists',
      errRenameEmpty: 'Group name cannot be empty; reverted',
      errItemEmpty: 'Please enter a keyword first',
      errItemInvalid: 'Invalid keyword text',
      errItemDupInGroup: '"{text}" already exists in this group',
      errMoveDupInTarget: '"{text}" already exists in "{group}"',
      errWhitelistEmpty: 'Please enter a safe phrase first',
      errWhitelistInvalid: 'Invalid phrase text',
      errWhitelistInBuiltin: '"{phrase}" is already in the built-in allowlist',
      errWhitelistDup: '"{phrase}" already exists in custom allowlist',

      msgGroupCreated: 'Created group "{name}"',
      msgGroupEnabled: 'Enabled group "{name}"',
      msgGroupDisabled: 'Disabled group "{name}"',
      msgGroupCollapsed: 'Collapsed "{name}"',
      msgGroupExpanded: 'Expanded "{name}"',
      msgGroupRenamed: 'Renamed group to "{name}"',
      msgGroupDeleted: 'Deleted group "{name}"',
      msgItemAdded: 'Added "{text}" to "{group}"',
      msgItemEnabled: 'Enabled "{text}"',
      msgItemDisabled: 'Disabled "{text}"',
      msgItemDeleted: 'Deleted "{text}"',
      msgItemReordered: 'Reordered keywords in "{group}"',
      msgItemMoved: 'Moved "{text}" to "{group}"',
      msgWhitelistAdded: 'Added "{phrase}" to allowlist',
      msgWhitelistRemoved: 'Removed "{phrase}" from allowlist',
      msgDefaultLoaded: 'Loaded default spoiler group',
      msgDefaultRestored: 'Restored default group & synced',

      // Bilibili page overlays & comment banners
      webShieldBadge: 'S',
      webVideoShieldTitle: 'Spoiler Shielded',
      webSourceKeyword: 'Keyword',
      webSourceTag: 'Video Tag',
      webVideoHitLabel: '{source}: {keywords}',
      webVideoRevealBtn: 'Reveal',
      webCommentShieldPrefix: 'Possible spoiler (Matched: ',
      webCommentShieldSuffix: '), ',
      webCommentViewAction: 'Click to view',
      webCommentRevealedText: 'Spoiler revealed (Matched: {keywords})',
      webCommentHideAction: 'Hide again',
      webKeywordMore: '{items} (+{more} more)',
      webKeywordSep: ', '
    }
  };

  function normalizeLanguage(lang) {
    return lang === 'en' ? 'en' : 'zh-CN';
  }

  function t(lang, key, params) {
    const code = normalizeLanguage(lang);
    const dict = MESSAGES[code] || MESSAGES['zh-CN'];
    let template =
      Object.prototype.hasOwnProperty.call(dict, key)
        ? dict[key]
        : Object.prototype.hasOwnProperty.call(MESSAGES['zh-CN'], key)
          ? MESSAGES['zh-CN'][key]
          : key;

    if (params && typeof params === 'object') {
      template = template.replace(/\{(\w+)\}/g, (_match, name) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : `{${name}}`
      );
    }
    return template;
  }

  function formatKeywords(lang, list, maxDisplay = 3) {
    if (!Array.isArray(list) || list.length === 0) return '';
    const unique = Array.from(new Set(list));
    const sep = t(lang, 'webKeywordSep');
    if (unique.length <= maxDisplay) {
      return unique.join(sep);
    }
    const items = unique.slice(0, maxDisplay).join(sep);
    return t(lang, 'webKeywordMore', {
      items,
      total: unique.length,
      more: unique.length - maxDisplay
    });
  }

  globalThis.BiliSpoilerI18n = {
    MESSAGES,
    normalizeLanguage,
    t,
    formatKeywords
  };
})();
