/**
 * B站防剧透盾 (Bili Spoiler Shield) - 评论区防剧透模块（兼容新版 Shadow DOM）
 * 职责：
 * 1. 递归穿透 B 站新版评论区 Web Components（<bili-comments>、bili-comment-thread-renderer、
 *    bili-comment-renderer、bili-comment-replies-renderer、bili-comment-reply-renderer、bili-rich-text 等）
 *    的嵌套 shadowRoot，同时兼容旧版 DOM 评论区。
 * 2. 在发现的每个相关 shadowRoot 内部挂载带 200ms 防抖的 MutationObserver，及时响应懒加载评论与展开的楼中楼。
 * 3. 在对应 shadowRoot 内注入独立样式，对命中的评论正文区域叠加毛玻璃遮罩或折叠条，
 *    绝不移动原有 Lit 渲染节点，不破坏头像、点赞、回复等外围布局。
 */

(() => {
  'use strict';

  if (window.__BILI_SPOILER_SHIELD_COMMENTS_LOADED__) {
    return;
  }
  window.__BILI_SPOILER_SHIELD_COMMENTS_LOADED__ = true;

  const DEBOUNCE_MS = 200;

  // 复用 content.js 暴露的共享能力，并提供独立兜底防止极端加载顺序问题
  const FallbackShared = {
    STORAGE_KEY: 'biliSpoilerShieldConfig',
    getConfig: () => {
      const defaults = ['剧透', '大结局', '真相', '全剧情', '内鬼', '反转'];
      return {
        enabled: true,
        filterComments: true,
        mode: 'blur',
        groups: [
          {
            id: 'group_default_general',
            name: '通用防剧透',
            enabled: true,
            collapsed: false,
            items: defaults.map((text, idx) => ({
              id: `item_default_${idx + 1}`,
              text,
              enabled: true
            }))
          }
        ],
        keywords: defaults,
        _normalizedKeywords: defaults.map((k) => ({
          raw: k,
          lower: k
        })),
        _signature: 'fallback'
      };
    },
    findMatchedKeywords: (text, cfg) => {
      if (!text || !cfg || !Array.isArray(cfg._normalizedKeywords)) return [];
      const clean = text.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!clean) return [];
      const safePhrases = [
        '无剧透', '零剧透', '不含剧透', '没有剧透', '防剧透', '不涉及剧透', '非剧透', '剧透预警'
      ];
      const negRe = /(不涉及|不包含|不打算|不想|不会|不能|不带|不要|不含|没有|避免|远离|拒绝|禁止|无|不|非|零|防|没|未)[\s]*$/;
      const res = [];
      for (const kw of cfg._normalizedKeywords) {
        let pos = 0;
        let hit = false;
        while (pos <= clean.length - kw.lower.length) {
          const idx = clean.indexOf(kw.lower, pos);
          if (idx === -1) break;
          const end = idx + kw.lower.length;
          const inSafe = safePhrases.some((p) => {
            const pIdx = clean.indexOf(p);
            return pIdx !== -1 && idx >= pIdx && end <= pIdx + p.length && kw.lower !== p;
          });
          if (!inSafe && !negRe.test(clean.slice(Math.max(0, idx - 8), idx))) {
            hit = true;
            break;
          }
          pos = idx + 1;
        }
        if (hit) res.push(kw.raw);
      }
      return res;
    },
    formatMatchedKeywords: (list, maxDisplay = 3) => {
      const unique = Array.from(new Set(list || []));
      if (unique.length <= maxDisplay) return unique.join('、');
      return `${unique.slice(0, maxDisplay).join('、')} 等 ${unique.length} 项`;
    },
    getLanguage: () => 'zh-CN',
    t: (key) => key,
    onConfigChange: () => () => {}
  };

  function getShared() {
    return window.BiliSpoilerShield || FallbackShared;
  }

  // 注入到各 ShadowRoot（及旧版评论所在 Document）的独立样式
  const SHADOW_COMMENT_STYLE = `
    /* B站防剧透盾 - 评论区独立样式（Shadow DOM 安全隔离） */
    .bss-comment-blurred {
      filter: blur(6px) !important;
      opacity: 0.42 !important;
      user-select: none !important;
      pointer-events: none !important;
      transition: filter 0.18s ease, opacity 0.18s ease !important;
      border-radius: 6px !important;
    }

    .bss-comment-collapsed {
      display: none !important;
    }

    .bss-comment-banner {
      display: inline-flex !important;
      align-items: center !important;
      flex-wrap: wrap !important;
      gap: 6px !important;
      max-width: 100% !important;
      margin: 4px 0 6px 0 !important;
      padding: 5px 10px !important;
      box-sizing: border-box !important;
      border-radius: 8px !important;
      background: rgba(251, 114, 153, 0.12) !important;
      border: 1px solid rgba(251, 114, 153, 0.36) !important;
      backdrop-filter: blur(6px) !important;
      -webkit-backdrop-filter: blur(6px) !important;
      color: var(--text1, #18191c) !important;
      font-size: 12px !important;
      line-height: 1.45 !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
        "Microsoft YaHei", sans-serif !important;
      cursor: pointer !important;
      user-select: none !important;
      vertical-align: middle !important;
      transition: background-color 0.15s ease, border-color 0.15s ease !important;
    }

    .bss-comment-banner:hover {
      background: rgba(251, 114, 153, 0.2) !important;
      border-color: rgba(251, 114, 153, 0.6) !important;
    }

    .bss-comment-banner--reply {
      margin: 2px 6px 2px 2px !important;
      padding: 3px 8px !important;
      font-size: 12px !important;
    }

    .bss-comment-banner--revealed {
      background: rgba(148, 153, 160, 0.12) !important;
      border-color: rgba(148, 153, 160, 0.3) !important;
      color: var(--text3, #9499a0) !important;
      padding: 2px 8px !important;
      font-size: 11px !important;
    }

    .bss-comment-banner--revealed:hover {
      background: rgba(148, 153, 160, 0.22) !important;
      border-color: rgba(148, 153, 160, 0.5) !important;
    }

    .bss-comment-badge {
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      width: 16px !important;
      height: 16px !important;
      border-radius: 50% !important;
      background: #fb7299 !important;
      color: #ffffff !important;
      font-size: 10px !important;
      font-weight: 700 !important;
      flex-shrink: 0 !important;
    }

    .bss-comment-banner--revealed .bss-comment-badge {
      background: #9499a0 !important;
    }

    .bss-comment-text {
      word-break: break-word !important;
    }

    .bss-comment-kw {
      color: #fb7299 !important;
      font-weight: 600 !important;
    }

    .bss-comment-action {
      color: #00aeec !important;
      font-weight: 600 !important;
      text-decoration: underline !important;
      text-underline-offset: 2px !important;
      margin-left: 2px !important;
    }

    @media (prefers-color-scheme: dark) {
      .bss-comment-banner {
        color: var(--text1, #e7e9ec) !important;
        background: rgba(251, 114, 153, 0.18) !important;
      }
      .bss-comment-banner--revealed {
        color: var(--text3, #a2a7ae) !important;
      }
    }
  `;

  // 记录已挂载 MutationObserver 的 ShadowRoot，防止重复监听
  const observedShadowRoots = new WeakSet();
  // 记录已注入样式的 ShadowRoot / Document
  const styledRoots = new WeakSet();
  // 记录当前处于插件管理下的评论正文节点集合，用于配置变化时统一清理或刷新
  const managedTargets = new Set();
  // 记录每个目标正文节点对应的提示条元素
  const targetBannerMap = new WeakMap();
  // 记录每个目标正文节点最新的命中元数据，避免复用提示条时事件闭包过期
  const targetMetaMap = new WeakMap();
  // 记录用户手动点击「点击查看」的状态（绑定 configSignature + 文本指纹，防止虚拟列表复用错乱）
  const revealedTargets = new WeakMap();
  // 记录已发现的评论相关 shadowRoot（便于配置更新时精准重扫）
  const knownShadowRoots = new Set();

  // 需要深入监听子 DOM 变化的自定义元素标签特征
  const COMMENT_HOST_TAGS = new Set([
    'bili-comments',
    'bili-comment-thread-renderer',
    'bili-comment-renderer',
    'bili-comment-replies-renderer',
    'bili-comment-reply-renderer',
    'bili-rich-text'
  ]);

  // 防抖调度器（约 200ms），合并来自 document 与多个 shadowRoot 的高频变更
  const pendingScanRoots = new Set();
  let commentScanTimer = null;

  function scheduleCommentScan(rootNode = null, delay = DEBOUNCE_MS) {
    if (rootNode) {
      pendingScanRoots.add(rootNode);
    } else {
      pendingScanRoots.add(document);
    }

    if (commentScanTimer) {
      clearTimeout(commentScanTimer);
    }

    commentScanTimer = setTimeout(() => {
      commentScanTimer = null;
      const roots = Array.from(pendingScanRoots);
      pendingScanRoots.clear();

      if (roots.includes(document)) {
        scanAllComments();
        return;
      }

      for (const root of roots) {
        try {
          if (root && (root.isConnected || root === document || (root.host && root.host.isConnected))) {
            traverseAndProcess(root);
          }
        } catch (err) {
          console.warn('[BiliSpoilerShield] 局部扫描评论区失败:', err);
        }
      }
    }, delay);
  }

  /**
   * 为指定 ShadowRoot 或 Document 注入独立防剧透样式（仅注入一次）
   * @param {ShadowRoot|Document} rootNode
   */
  function ensureStylesInjected(rootNode) {
    if (!rootNode) return;
    if (styledRoots.has(rootNode)) return;

    try {
      const existing = rootNode.querySelector && rootNode.querySelector('style[data-bss-style="comment"]');
      if (existing) {
        styledRoots.add(rootNode);
        return;
      }

      const styleEl = document.createElement('style');
      styleEl.setAttribute('data-bss-style', 'comment');
      styleEl.setAttribute('data-bss-ui', '1');
      styleEl.textContent = SHADOW_COMMENT_STYLE;

      if (rootNode instanceof Document) {
        (rootNode.head || rootNode.documentElement).appendChild(styleEl);
      } else {
        rootNode.appendChild(styleEl);
      }
      styledRoots.add(rootNode);
    } catch (err) {
      console.warn('[BiliSpoilerShield] 注入评论区样式失败:', err);
    }
  }

  /**
   * 递归提取节点及其内部 Shadow DOM 的纯文本内容（跳过插件自建 UI）
   * @param {Node} node
   * @returns {string}
   */
  function extractDeepText(node) {
    if (!node) return '';
    const chunks = [];

    function walk(curr) {
      if (!curr) return;

      if (curr.nodeType === Node.TEXT_NODE) {
        const val = curr.nodeValue;
        if (val && val.trim()) {
          chunks.push(val);
        }
        return;
      }

      if (curr.nodeType !== Node.ELEMENT_NODE && curr.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
        return;
      }

      if (curr.nodeType === Node.ELEMENT_NODE) {
        if (curr.getAttribute && curr.getAttribute('data-bss-ui') === '1') {
          return;
        }
        const tag = curr.tagName;
        if (tag === 'STYLE' || tag === 'SCRIPT' || tag === 'NOSCRIPT') {
          return;
        }
        // 提取表情或图片上的替代文本（如 [剧透] 等）
        if (tag === 'IMG') {
          const alt = curr.getAttribute('alt') || curr.getAttribute('title');
          if (alt) chunks.push(alt);
          return;
        }
      }

      // 穿透 Shadow DOM
      if (curr.shadowRoot) {
        walk(curr.shadowRoot);
      }

      // 遍历普通子节点
      const children = curr.childNodes;
      if (children && children.length > 0) {
        for (let i = 0; i < children.length; i++) {
          walk(children[i]);
        }
      }
    }

    try {
      walk(node);
    } catch (_err) {
      return node.textContent || '';
    }

    return chunks.join(' ');
  }

  /**
   * 生成轻量文本指纹，用于区分复用的评论组件是否已更换为新评论内容
   * @param {string} text
   * @returns {string}
   */
  function computeTextFingerprint(text) {
    const clean = (text || '').trim();
    let hash = 0;
    const len = Math.min(clean.length, 300);
    for (let i = 0; i < len; i++) {
      hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
    }
    return `${clean.length}:${hash}`;
  }

  /**
   * 清除单条评论正文上的遮罩与折叠条
   * @param {HTMLElement} target
   */
  function clearCommentShield(target) {
    if (!target) return;
    try {
      target.classList.remove('bss-comment-blurred', 'bss-comment-collapsed');
      delete target.dataset.bssCommentState;
      const banner = targetBannerMap.get(target);
      if (banner && banner.parentNode) {
        banner.remove();
      }
      targetBannerMap.delete(target);
      managedTargets.delete(target);
    } catch (_err) {
      // 忽略已卸载节点
    }
  }

  /**
   * 清除所有受控评论的防剧透状态
   */
  function clearAllCommentShields() {
    for (const target of Array.from(managedTargets)) {
      clearCommentShield(target);
    }
    managedTargets.clear();
  }

  /**
   * 渲染或更新评论正文对应的防剧透提示条与正文遮挡状态
   * @param {HTMLElement} contentTarget
   * @param {string[]} matchedKeywords
   * @param {string} textFingerprint
   * @param {boolean} isReply
   */
  function applyCommentShield(contentTarget, matchedKeywords, textFingerprint, isReply) {
    if (!contentTarget || !contentTarget.isConnected || !contentTarget.parentNode) return;

    const shared = getShared();
    const config = shared.getConfig();
    if (!config.enabled || !config.filterComments) {
      clearCommentShield(contentTarget);
      return;
    }

    const rootNode = contentTarget.getRootNode();
    ensureStylesInjected(rootNode);

    const revealKey = `${config._signature}|${textFingerprint}`;
    const isRevealed = revealedTargets.get(contentTarget) === revealKey;
    const mode = config.mode === 'hide' ? 'hide' : 'blur';
    const lang = typeof shared.getLanguage === 'function' ? shared.getLanguage() : 'zh-CN';
    const kwSummary = shared.formatMatchedKeywords(matchedKeywords);
    const nextState = `${lang}|${mode}|${isRevealed ? 'open' : 'shield'}|${kwSummary}`;

    if (contentTarget.dataset.bssCommentState === nextState && targetBannerMap.has(contentTarget)) {
      return;
    }

    managedTargets.add(contentTarget);
    targetMetaMap.set(contentTarget, { matchedKeywords, textFingerprint, isReply });
    contentTarget.dataset.bssCommentState = nextState;

    // 切换正文容器样式（不移动原有节点，确保兼容 B 站 Lit 组件树）
    contentTarget.classList.remove('bss-comment-blurred', 'bss-comment-collapsed');
    if (!isRevealed) {
      if (mode === 'hide') {
        contentTarget.classList.add('bss-comment-collapsed');
      } else {
        contentTarget.classList.add('bss-comment-blurred');
      }
    }

    // 创建或复用紧邻正文前方的折叠提示条
    let banner = targetBannerMap.get(contentTarget);
    if (!banner || !banner.isConnected || banner.parentNode !== contentTarget.parentNode) {
      if (banner && banner.parentNode) {
        banner.remove();
      }
      banner = document.createElement('div');
      banner.setAttribute('data-bss-ui', '1');
      banner.setAttribute('role', 'button');
      banner.setAttribute('tabindex', '0');

      const toggleReveal = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const meta = targetMetaMap.get(contentTarget);
        if (!meta) return;
        const latestCfg = getShared().getConfig();
        const currentKey = `${latestCfg._signature}|${meta.textFingerprint}`;
        if (revealedTargets.get(contentTarget) === currentKey) {
          revealedTargets.delete(contentTarget);
        } else {
          revealedTargets.set(contentTarget, currentKey);
        }
        applyCommentShield(
          contentTarget,
          meta.matchedKeywords,
          meta.textFingerprint,
          meta.isReply
        );
      };

      banner.addEventListener('click', toggleReveal);
      banner.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          toggleReveal(e);
        }
      });

      // 将提示条插入在正文容器紧前方，保持头像/昵称/点赞/回复栏完全不受影响
      contentTarget.parentNode.insertBefore(banner, contentTarget);
      targetBannerMap.set(contentTarget, banner);
    }

    banner.className = [
      'bss-comment-banner',
      isReply ? 'bss-comment-banner--reply' : '',
      isRevealed ? 'bss-comment-banner--revealed' : ''
    ]
      .filter(Boolean)
      .join(' ');

    banner.textContent = '';

    const tr = (key, params) =>
      typeof shared.t === 'function' ? shared.t(key, params) : key;

    const badge = document.createElement('span');
    badge.className = 'bss-comment-badge';
    badge.textContent = tr('webShieldBadge');

    const textSpan = document.createElement('span');
    textSpan.className = 'bss-comment-text';

    if (isRevealed) {
      textSpan.textContent = tr('webCommentRevealedText', { keywords: kwSummary });
      const actionSpan = document.createElement('span');
      actionSpan.className = 'bss-comment-action';
      actionSpan.textContent = tr('webCommentHideAction');
      banner.appendChild(badge);
      banner.appendChild(textSpan);
      banner.appendChild(actionSpan);
    } else {
      const prefix = document.createTextNode(tr('webCommentShieldPrefix'));
      const kwEl = document.createElement('span');
      kwEl.className = 'bss-comment-kw';
      kwEl.textContent = kwSummary;
      const suffix = document.createTextNode(tr('webCommentShieldSuffix'));
      const actionSpan = document.createElement('span');
      actionSpan.className = 'bss-comment-action';
      actionSpan.textContent = tr('webCommentViewAction');

      textSpan.appendChild(prefix);
      textSpan.appendChild(kwEl);
      textSpan.appendChild(suffix);
      textSpan.appendChild(actionSpan);

      banner.appendChild(badge);
      banner.appendChild(textSpan);
    }
  }

  /**
   * 定位新版 Web Component 评论组件内部的正文元素
   * 仅作用于正文节点，避免波及头像、昵称、点赞与回复按钮
   * @param {HTMLElement} rendererEl
   * @returns {HTMLElement|null}
   */
  function findCommentContentTarget(rendererEl) {
    if (!rendererEl) return null;
    const sr = rendererEl.shadowRoot;
    if (!sr) return null;

    // 优先精准命中 <bili-rich-text>（主评论与楼中楼均使用该组件渲染正文）
    const richText =
      sr.querySelector('#content bili-rich-text') ||
      sr.querySelector('#main bili-rich-text') ||
      sr.querySelector('bili-rich-text');
    if (richText) return richText;

    // 兜底适配 B 站可能调整的局部 DOM 结构
    const fallback = sr.querySelector('#content, .reply-content, .content');
    return fallback || null;
  }

  /**
   * 评估单条评论节点（主评论或楼中楼回复）
   * @param {HTMLElement} contentTarget
   * @param {boolean} isReply
   */
  function evaluateCommentTarget(contentTarget, isReply) {
    if (!contentTarget || !contentTarget.isConnected) return;

    const shared = getShared();
    const config = shared.getConfig();

    if (
      !config.enabled ||
      !config.filterComments ||
      !Array.isArray(config._normalizedKeywords) ||
      config._normalizedKeywords.length === 0
    ) {
      clearCommentShield(contentTarget);
      return;
    }

    const fullText = extractDeepText(contentTarget);
    if (!fullText || !fullText.trim()) {
      clearCommentShield(contentTarget);
      return;
    }

    const matched = shared.findMatchedKeywords(fullText, config);
    if (matched.length > 0) {
      const fp = computeTextFingerprint(fullText);
      applyCommentShield(contentTarget, matched, fp, isReply);
    } else {
      clearCommentShield(contentTarget);
    }
  }

  /**
   * 为 ShadowRoot 挂载带防抖（200ms）的 MutationObserver
   * @param {ShadowRoot} shadowRoot
   */
  function observeShadowRoot(shadowRoot) {
    if (!shadowRoot || observedShadowRoots.has(shadowRoot)) return;
    observedShadowRoots.add(shadowRoot);
    knownShadowRoots.add(shadowRoot);

    try {
      const observer = new MutationObserver((mutations) => {
        const cfg = getShared().getConfig();
        if (!cfg.enabled || !cfg.filterComments) return;

        let hasRelevantChange = false;
        for (const mutation of mutations) {
          if (mutation.type === 'characterData') {
            hasRelevantChange = true;
            break;
          }
          if (mutation.type === 'childList') {
            const added = mutation.addedNodes;
            for (let i = 0; i < added.length; i++) {
              const node = added[i];
              if (node.nodeType === Node.ELEMENT_NODE) {
                if (node.getAttribute && node.getAttribute('data-bss-ui') === '1') {
                  continue;
                }
                hasRelevantChange = true;
                break;
              }
              if (node.nodeType === Node.TEXT_NODE && node.nodeValue && node.nodeValue.trim()) {
                hasRelevantChange = true;
                break;
              }
            }
          }
          if (hasRelevantChange) break;
        }

        if (hasRelevantChange) {
          // 如果是 bili-rich-text 内部文本更新，触发其外层评论渲染器所在 shadowRoot 扫描
          const host = shadowRoot.host;
          if (host && host.tagName && host.tagName.toLowerCase() === 'bili-rich-text') {
            const outerRoot = host.getRootNode();
            scheduleCommentScan(outerRoot || shadowRoot, DEBOUNCE_MS);
          } else {
            scheduleCommentScan(shadowRoot, DEBOUNCE_MS);
          }
        }
      });

      observer.observe(shadowRoot, {
        childList: true,
        subtree: true,
        characterData: true
      });
    } catch (err) {
      console.warn('[BiliSpoilerShield] 挂载 shadowRoot 监听器失败:', err);
    }
  }

  /**
   * 判断一个带 shadowRoot 的元素是否与评论区链路相关
   * @param {Element} el
   * @returns {boolean}
   */
  function isCommentRelatedHost(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    if (COMMENT_HOST_TAGS.has(tag)) return true;
    // 兼容未来可能新增的评论区/动态评论 Web Components
    if (tag.includes('comment') || tag.includes('reply') || tag.startsWith('bili-dyn')) {
      return true;
    }
    return false;
  }

  /**
   * 递归穿透给定根节点下的所有 Shadow DOM，挂接监听并扫描评论项
   * @param {Document|ShadowRoot|Element} root
   * @param {number} depth
   */
  function traverseAndProcess(root, depth = 0) {
    if (!root || depth > 12) return;

    try {
      // 如果当前根本身就是某条评论渲染器或富文本的 ShadowRoot，检查宿主并处理
      if (root instanceof ShadowRoot) {
        observeShadowRoot(root);
        const host = root.host;
        if (host && host.tagName) {
          const hostTag = host.tagName.toLowerCase();
          if (hostTag === 'bili-comment-renderer' || hostTag === 'bili-comment-reply-renderer') {
            const target = findCommentContentTarget(host);
            if (target) {
              if (target.shadowRoot) {
                observeShadowRoot(target.shadowRoot);
              }
              evaluateCommentTarget(target, hostTag === 'bili-comment-reply-renderer');
            }
          }
        }
      }

      // 扫描当前作用域内所有元素，重点识别自定义 Web Components 与旧版评论元素
      const elements = root.querySelectorAll ? root.querySelectorAll('*') : [];
      for (let i = 0; i < elements.length; i++) {
        const el = elements[i];
        const tag = el.tagName ? el.tagName.toLowerCase() : '';

        // 跳过我们自身插入的 UI 元素
        if (el.getAttribute && el.getAttribute('data-bss-ui') === '1') {
          continue;
        }

        // 1. 新版评论渲染节点（主评论 / 楼中楼回复）
        if (tag === 'bili-comment-renderer' || tag === 'bili-comment-reply-renderer') {
          if (el.shadowRoot) {
            observeShadowRoot(el.shadowRoot);
            const target = findCommentContentTarget(el);
            if (target) {
              if (target.shadowRoot) {
                observeShadowRoot(target.shadowRoot);
              }
              evaluateCommentTarget(target, tag === 'bili-comment-reply-renderer');
            }
            // 继续深入以防内部嵌套子组件
            traverseAndProcess(el.shadowRoot, depth + 1);
          }
          continue;
        }

        // 2. 其他拥有 shadowRoot 的元素（如 <bili-comments>、<bili-comment-thread-renderer>、<bili-comment-replies-renderer> 等）
        if (el.shadowRoot) {
          if (isCommentRelatedHost(el) || el.shadowRoot.querySelector('bili-comments, bili-comment-renderer')) {
            observeShadowRoot(el.shadowRoot);
            traverseAndProcess(el.shadowRoot, depth + 1);
          } else if (tag.includes('-')) {
            // 对未知自定义组件做浅层探测，防止 B 站外层包装变更导致漏掉 <bili-comments>
            traverseAndProcess(el.shadowRoot, depth + 1);
          }
        }
      }

      // 3. 兼容旧版非 Shadow DOM 评论区（兜底）
      if (root === document && !document.querySelector('bili-comments')) {
        const legacyContents = document.querySelectorAll(
          '.reply-item .reply-content, .sub-reply-item .reply-content, .root-reply-container .reply-content'
        );
        for (const el of legacyContents) {
          const isReply = Boolean(el.closest('.sub-reply-item'));
          evaluateCommentTarget(el, isReply);
        }
      }
    } catch (err) {
      console.warn('[BiliSpoilerShield] 遍历评论区 Shadow DOM 异常:', err);
    }
  }

  /**
   * 全量扫描当前页面所有评论区（包括已发现的所有 ShadowRoot）
   */
  function scanAllComments() {
    try {
      const cfg = getShared().getConfig();
      if (
        !cfg.enabled ||
        !cfg.filterComments ||
        !Array.isArray(cfg._normalizedKeywords) ||
        cfg._normalizedKeywords.length === 0
      ) {
        clearAllCommentShields();
        return;
      }

      // 清理已断开连接的历史引用
      for (const target of Array.from(managedTargets)) {
        if (!target.isConnected) {
          managedTargets.delete(target);
        }
      }
      for (const sr of Array.from(knownShadowRoots)) {
        if (!sr.host || !sr.host.isConnected) {
          knownShadowRoots.delete(sr);
        }
      }

      traverseAndProcess(document, 0);
    } catch (err) {
      console.warn('[BiliSpoilerShield] 全量扫描评论区异常:', err);
    }
  }

  /**
   * 监听主文档动态挂载 <bili-comments> 等评论区容器
   */
  function setupMainDocumentObserver() {
    if (!document.body) return;

    const observer = new MutationObserver((mutations) => {
      const cfg = getShared().getConfig();
      if (!cfg.enabled || !cfg.filterComments) return;

      let shouldScan = false;
      for (const mutation of mutations) {
        if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (node.getAttribute && node.getAttribute('data-bss-ui') === '1') continue;
            shouldScan = true;
            break;
          }
        }
        if (shouldScan) break;
      }

      if (shouldScan) {
        scheduleCommentScan(document, DEBOUNCE_MS);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  /**
   * 监听配置同步与页面路由切换
   */
  function initCommentShield() {
    const shared = getShared();

    // 订阅共享配置变更（首次加载与后续修改均会自动回调）
    shared.onConfigChange(() => {
      scanAllComments();
    });

    // 监听 SPA 路由切换（视频页切换分集/相关推荐跳转时评论区会异步重建）
    let lastHref = location.href;
    const checkUrl = () => {
      if (location.href !== lastHref) {
        lastHref = location.href;
        scheduleCommentScan(document, 400);
      }
    };
    window.addEventListener('popstate', checkUrl);
    window.addEventListener('hashchange', checkUrl);
    setInterval(checkUrl, 1500);

    setupMainDocumentObserver();
    scheduleCommentScan(document, 250);
  }

  initCommentShield();
})();
