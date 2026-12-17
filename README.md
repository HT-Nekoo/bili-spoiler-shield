<div align="center">

<img src="icons/icon128.png" width="76" height="76" alt="Bili Spoiler Shield Logo" />

# B站防剧透盾 (Bili Spoiler Shield)

**一款轻量、隐私优先的 Bilibili 网页端防剧透浏览器扩展（Manifest V3）**

支持多场景视频卡片屏蔽 · 穿透新版 Shadow DOM 评论区 · IP 分组拖拽词库 · 否定词防误伤 · iOS 液态玻璃双主题

![Manifest V3](https://img.shields.io/badge/Manifest-V3-00AEEC?style=flat-square)
![Browser](https://img.shields.io/badge/Browser-Edge%20%7C%20Chrome-FB7299?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-22B85C?style=flat-square)
![Language](https://img.shields.io/badge/Language-简体中文%20%7C%20English-7C5CFF?style=flat-square)

**简体中文** | [English](./README_EN.md)

</div>

---

## ✨ 核心特性

- **🎯 多场景视频卡片防剧透**
  - 覆盖 B 站首页、搜索结果页、视频播放页相关推荐流、动态页等常见视频卡片容器（自动防嵌套重复遮罩，持续监听动态加载与 SPA 路由切换）。
  - 匹配视频标题、UP 主名称、简介/描述文本，不区分大小写并自动去除零宽字符干扰。
  - 提供 **毛玻璃遮罩（`blur`，默认，点击可恢复显示）** 与 **直接隐藏（`hide`）** 两种模式。
- **🏷️ 可选真实 Tag 接口校验**
  - 提取卡片链接中的 BV 号，静默查询 `https://api.bilibili.com/x/tag/archive/tags?bvid=...` 获取真实视频标签参与匹配。
  - 内置本地内存缓存、视口懒触发（`IntersectionObserver`）、最大并发限制（2 路）、请求间隔节流（350ms）与风控自动冷却退避。
- **💬 深度兼容 B 站新版 Shadow DOM 评论区**
  - 递归穿透 `<bili-comments>`、`<bili-comment-thread-renderer>`、`<bili-comment-renderer>`、`<bili-comment-replies-renderer>`、`<bili-comment-reply-renderer>` 与 `<bili-rich-text>` 等多层嵌套 Shadow DOM（同时兜底兼容旧版评论区）。
  - 在每个评论相关 `shadowRoot` 内部挂载 200ms 防抖 `MutationObserver`，及时捕获懒加载评论与展开的楼中楼。
  - 在 `shadowRoot` 内注入独立样式，仅对评论正文区域叠加毛玻璃遮罩或折叠条，不移动原有组件节点，不破坏头像、点赞与回复按钮布局。
- **🧠 智能否定词容错 & 安全白名单**
  - 自动跳过「无剧透」「不含剧透」「零剧透」「防剧透」「剧透预警」等安全短语，以及紧邻否定前缀（无、不、非、零、防、没、未、不含、没有、避免、远离、拒绝、禁止等）的表达；同时精准拦截后文转折、双重否定与伪否定递进表达中的真实剧透。
  - 支持在弹窗中查看内置安全白名单并管理**自定义白名单**（支持**包含与紧邻豁免**，例如填入「攻略」「音乐」即可放行「XX攻略」「XX音乐」，若后文夹带其他剧透词仍会拦截）。
- **🗂️ IP 分组拖拽词库 & iOS 液态玻璃面板**
  - 按游戏 / 番剧 / 电影 IP 自由创建、重命名、折叠或删除（二次确认）屏蔽词分组，点击分组头部即可一键开关整组。
  - 支持单条词条独立开关、原生 HTML5 拖拽**组内排序与跨组移动**（支持直接拖入空分组与已折叠分组，并支持列表边缘自动滚屏）。
  - 内置 **白天 / 黑夜 / 跟随系统** 三态 iOS 液态玻璃主题、**圆角 / 直角** 边角切换，以及 **简体中文 / English** 一键双语切换（网页端遮罩文案同步切换）。

---

## 🔒 隐私与权限声明

本插件坚持**零收集、纯本地、最小权限**原则：

- **100% 本地运行**：所有分组词库、白名单与外观设置仅保存在浏览器本地 `chrome.storage.local` 中，不包含任何第三方统计、广告或远程后端服务器。
- **不读取登录态 / Cookie**：当开启「真实 Tag 接口校验」时，请求 B 站公开 Tag 接口强制使用 `credentials: 'omit'`，绝不携带或读取你的 B 站 Cookie。
- **最小权限范围**：仅申请 `storage`（本地持久化配置）与 `*://*.bilibili.com/*`（仅在 B 站网页生效并代理查询公开 Tag 接口）。

---

## 📦 安装方法（Microsoft Edge / Chrome）

### 方式一：从 Releases 下载（推荐普通用户）
1. 前往本仓库右侧的 **[Releases](../../releases)** 页面，下载最新版本的 `bili-spoiler-shield-vX.Y.Z.zip`。
2. 将压缩包解压到一个**固定、不会被随意删除或移动**的本地文件夹中。
3. 在浏览器地址栏打开扩展管理页：
   - Microsoft Edge：`edge://extensions/`
   - Google Chrome：`chrome://extensions/`
4. 开启 **「开发人员模式」** 开关。
5. 点击 **「加载解压缩的扩展」**，选中解压后直接包含 `manifest.json` 的文件夹。
6. 建议在浏览器工具栏右上角将 **B站防剧透盾** 固定，随时一键调整分组与外观。

### 方式二：从源码安装（适合开发者）
```bash
git clone https://github.com/HT-Nekoo/bili-spoiler-shield.git
```
然后在 `edge://extensions/` 或 `chrome://extensions/` 中加载克隆下来的项目根目录即可。

> **本地打包分发包**：Windows 下可直接在项目根目录执行 `.\scripts\build-zip.ps1`，自动按 `manifest.json` 版本号生成纯净的 `.zip` 发布包。

---

## 📁 目录结构

```text
bili-spoiler-shield/
├── manifest.json                 # Manifest V3 扩展清单（最小权限声明）
├── i18n.js                       # 共享双语词典模块（简体中文 / English）
├── background.js                 # Service Worker：默认配置初始化、旧数据迁移与 Tag 代理请求
├── content.js                    # 视频卡片扫描、否定词容错引擎、Tag 缓存节流队列与配置同步
├── comments.js                   # 评论区 Shadow DOM 递归穿透、样式注入与防抖监听
├── styles.css                    # 视频卡片毛玻璃遮罩与隐藏样式
├── popup.html                    # 设置弹窗结构（液态玻璃、分组词库、白名单与外观切换）
├── popup.css                     # iOS 液态玻璃浅色/深色主题与圆角/直角变量样式表
├── popup.js                      # 弹窗交互、分组拖拽、边缘滚屏与存储同步逻辑
├── icons/                        # 插件图标（16 / 48 / 128 px）
├── scripts/build-zip.ps1         # 本地一键打包脚本
├── .github/                      # GitHub Actions 自动校验发版与 Issue 模板
├── CHANGELOG.md                  # 版本更新日志
├── LICENSE                       # MIT 开源协议
└── README.md / README_EN.md      # 中英文说明文档
```

---

## 🛠️ 调试与测试建议

- **视频卡片过滤**：在 B 站首页或搜索页中，向任意启用分组添加一个当前页面已出现的测试词，卡片会立即应用毛玻璃遮罩，点击「点击显示」即可恢复。
- **真实 Tag 校验**：开启「真实 Tag」开关后，可在 `edge://extensions/` 点击本扩展下的 **Service Worker** 查看 Network 面板，滚动页面可验证带并发与间隔节流的 `tags?bvid=...` 请求及内存缓存效果。
- **Shadow DOM 评论区**：在视频播放页滚动加载新评论或点击展开楼中楼，验证命中评论正文被精准遮挡且头像、点赞、回复按钮保持原样。
- **热重载**：修改源码后，在 `edge://extensions/` 点击扩展卡片的 **刷新** 按钮并刷新 B 站标签页即可生效。

---

## 🗺️ 后续计划 (Roadmap)

- [ ] 词库分组 JSON 一键导出 / 导入（便于玩家与社区分享单作品防剧透词库）
- [ ] 工具栏图标显示当前页面已拦截条数角标
- [ ] 支持单条词条开启正则表达式 / 严格匹配模式
- [ ] 上架 Microsoft Edge 加载项商店

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源，欢迎提 Issue 反馈 B 站页面适配问题或提交 Pull Request！
