# ADR-0088：iOS 动态视口高度与底部安全区

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-P9-31、R-P9-33
- 相关文件：`styles/app.css`、`styles/practice.css`

## 背景

iPhone Safari 截图显示：首界面出现「一年级上/一年级下」时，内容块下方大片空白，
「开始练习/开始挑战」按钮被推到浏览器底部工具栏后面不可见。原因是：
- 触屏 kiosk 的 `html/body/#app` 固定 `height:100%` 使用布局视口高度（Safari 会包含
  底部工具栏区域），而实际可见动态视口更小；
- `.sw-practice` 也按 `100%` 计算，整个 flex 列高度大于可见区域，底部 actions 溢出。

## 决定

1. 触屏 kiosk 的 `html.sw-kiosk, body.sw-kiosk` 和 `body.sw-kiosk` fixed 元素：
   - 保留 `height:100%` 作为旧浏览器回退；
   - 追加 `height:100dvh`（动态视口高度，跟随 Safari 工具栏显示/隐藏）。
2. `.sw-practice` 与 `.sw-practice.sw-setup` 同样使用 `height:100%; height:100dvh`；
   `#app` 继续 `height:100%`，flex 列按动态可视区分配。
3. `.sw-practice.sw-setup` 底部 padding 使用
   `calc(12px + env(safe-area-inset-bottom, 0px))`，兼顾刘海/底部 Home Indicator。
4. 保留 ADR-0087 的 `.sw-setup__terms` 单一内部滚动容器和自然高度收缩。

## 验证

- 390×760 移动 Chromium（isMobile/hasTouch，模拟 Safari 可视区）注入第二个完整
  「一年级下」块并全部展开：
  - 文档高度 760 = innerHeight，root 高 760；
  - 两个 details 高 90px、overflow visible；terms 高 441、overflow-y auto；
  - 开始按钮区域 bottom=687、底部链接 bottom=737，均小于 760，全部可见；
- 390×844 与 360×640 场景仍保持单屏、单元区内部滚动；
- `--phase=p14` 通过。

## 后果

- iOS Safari 工具栏下首界面按钮和链接不再被遮挡，动态视口变化时内容随 dvh 重新分配；
- 底部安全区不再贴边，仍保持页面不滚动、仅学期列表内部滚动。
