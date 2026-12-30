# ADR-0091：PWA 独立应用模式与主屏幕图标

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-P9-36
- 相关文件：`index.html`、`manifest.webmanifest`、`icons/*`、`tools/serve.mjs`、`tools/deploy-en.mjs`、`tests/p9/pwa.test.js`

## 背景

iOS Safari 通过“添加到主屏幕”安装后仍以普通网页模式打开（有地址栏/工具栏），
快捷方式只显示字母 `S`，不易识别。原因是页面缺少：
- `apple-mobile-web-app-capable` / `mobile-web-app-capable` meta；
- `apple-touch-icon`（PNG）及 manifest；
- 明确的 `display: standalone` 配置与图标文件。

## 决定

1. **独立模式**：
   - `index.html` 增加：
     - `<meta name="apple-mobile-web-app-capable" content="yes" />`
     - `<meta name="mobile-web-app-capable" content="yes" />`
     - `<meta name="apple-mobile-web-app-status-bar-style" content="default" />`
     - `<meta name="apple-mobile-web-app-title" content="SpellWell" />`
     - `<link rel="manifest" href="./manifest.webmanifest" />`
     - `<link rel="apple-touch-icon" sizes="180x180" href="./icons/icon-180.png" />`
     - `<link rel="icon" type="image/svg+xml" href="./icons/icon.svg" />`
2. **Manifest**：`manifest.webmanifest`
   - `name: SpellWell 拼写小屋`、`short_name: SpellWell`、`display: standalone`、
     `start_url: ./`、`scope: ./`、`theme_color/background_color: #FBFAFF`；
   - 192/512 PNG 图标（512 标记 any maskable）。
3. **图标**：设计简洁的薄荷绿背景 + 白色圆底 + 深绿房子 + 铅笔，替代仅字母 `S`；
   - 生成 `icons/icon.svg`、`icon-180.png`、`icon-192.png`、`icon-512.png`；
   - 不引入运行时依赖/构建工具，图标是静态资源。
4. **部署/服务**：
   - `tools/serve.mjs` 增加 `.webmanifest` MIME
     (`application/manifest+json; charset=utf-8`)；
   - `tools/deploy-en.mjs` 的 `git archive` 加入 `icons manifest.webmanifest`，
     生产 `/en/` 才会带上 manifest 与图标（相对路径 + `<base>` 注入仍有效）；
   - 无 Service Worker（iOS 主屏幕独立模式由 apple meta + manifest 决定，不要求 SW）。
5. 测试 `tests/p9/pwa.test.js` 守卫 meta/manifest/图标/部署资源。

## 验证

- 本地 Chromium（390×844 mobile）读取页面：
  - `apple-mobile-web-app-capable=yes`、`mobile-web-app-capable=yes`、
    `apple-mobile-web-app-title=SpellWell`；
  - manifest 响应 `application/manifest+json; charset=utf-8`，`display=standalone`，
    `start_url=./`，图标 192/512 均 200 image/png；
  - apple-touch-icon 200 image/png（6600 bytes）；
  - favicon SVG 200；
- `--phase=p14` 通过；
- 同步 X1 后验证 `/manifest.webmanifest`、图标与 meta 可用。

## 后果

- iOS Safari 添加到主屏幕后以独立窗口运行（无 Safari 地址栏），主屏幕显示房子+铅笔图标；
- 部署生产 `/en` 时必须把 icons/manifest 一起归档，已纳入部署脚本；
- 如果以后要支持离线启动，再单独引入 Service Worker（本 ADR 不做）。
