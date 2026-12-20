# ADR-0058：儿童端锁住浏览器缩放与整页拖动

- **状态**：Accepted
- **日期**：2026-12-14
- **影响条款**：DESIGN §6.2；TRACEABILITY 新增 R-UI-10
- **相关**：`index.html`、`styles/app.css`、`src/ui/viewportLock.js`、`main.js`

## 背景

家长反馈：孩子在浏览器里做练习时会误触捏合/双击，页面被放大后还能把整页拖走，
界面“乱跑”，要家长手动缩回、拖回，练习被打断。

现有实现只有 `width=device-width, initial-scale=1`：没有 `maximum-scale`，
没有手势守卫，`body` 也允许 overscroll 回弹与横向拖动。iOS Safari 从 iOS 10 起
会忽略 `user-scalable=no`，所以只改 meta 不足以修好。

## 决定

### D1：viewport 声明锁住缩放

`index.html` 的 viewport 改为：

```
width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no
```

只对学习端首页生效；后台（`/admin`）、家长页、迁移页的 viewport 不动。

### D2：样式层锁住手势与整页拖动（作用域由 ADR-0059 收紧为触屏粗指针设备）

学习端 `<html>`/`<body>` 加 `sw-kiosk` 类，`styles/app.css` 中（ADR-0059 起整体包在
`@media (hover: none) and (pointer: coarse)` 内，避免影响 PC 浏览器滚动）：

- `html.sw-kiosk, body.sw-kiosk { overscroll-behavior: none; }`：去掉回弹与下拉刷新；
- `touch-action: pan-y`：只放行纵向滚动，禁掉捏合缩放与横向拖动；
- `body.sw-kiosk { overflow-x: clip; user-select: none; -webkit-touch-callout: none; }`：
  窄屏不横向漂移，长按不弹选择/复制菜单；
- `input`/`textarea` 恢复 `user-select: text`，T-TYPE 输入框的光标与选取不受影响。

纵向滚动保留：设计页、考试单元列表、小屏练习页仍然可以上下滚。
题块/槽位的 `touch-action: none` 与祖先取交集后仍是 `none`，拖拽题不受影响。

### D3：脚本层兜住 meta 管不到的手势

新增 `src/ui/viewportLock.js`，在 `main.js` 启动时安装：

- `touchstart`/`touchmove`：两根以上手指时 `preventDefault()`（旧 WebView 忽略 `touch-action` 的情况）；
- `touchend`：320ms、28px 内的第二击 `preventDefault()`，挡双击缩放；
  但第二击落在 `button/a/input/textarea/select/label/[role=button]/[contenteditable]` 上时
  **不**吞掉合成的 click——孩子快速连点同一个按钮时不能丢操作；这些控件上的双击缩放
  由祖先的 `touch-action: pan-y` 兜住；
- `gesturestart`/`gesturechange`/`gestureend`：Safari 专有手势，viewport meta 管不到；
- `wheel`（Ctrl）：桌面触控板捏合等效 Ctrl+滚轮。

所有监听都显式 `passive: false`，否则 `preventDefault()` 无效。
单指纵向滚动、点击、拖拽、输入都不拦；键盘缩放与浏览器菜单缩放保留。

### D4：`?zoom=1` 逃生口

`/?zoom=1` 不安装手势守卫，并把 viewport meta 恢复为 `width=device-width, initial-scale=1`、
移除 `sw-kiosk` 类。家长或需要低视力放大时可以临时用普通网页行为。

### D5：不改题型层、调度层、仓库层

视口锁只在 app/ui 层，不碰 `QuestionSpec`、`PracticeSession` 与存储。

## 后果

- 正面：捏合、双击、触控板捏合、整页拖动都被挡住，孩子不会再让界面“乱跑”；
- 正面：拖拽题、点选、输入、纵向滚动全部保留；
- 负面：iOS Safari 的双指缩放（含部分辅助功能放大）被关闭，需要用 `?zoom=1` 或系统缩放；
- 负面：浏览器若开启系统级“强制缩放”无障碍选项（Android），网页无法阻止，这属于平台行为；
- 负面：document 级非 passive `touchmove` 让滚动经过一次 JS 判定；本应用页面短，实测无可见卡顿。

## 被否决的方案

- **只加 `user-scalable=no`**：iOS Safari 忽略该值，问题仍在；
- **检测 `visualViewport.scale` 后重置**：浏览器没有设置页面缩放比例的 API，无法复位；
- **整页 `position: fixed` + 内部滚动容器**：要重排设计页/考试页/长列表，回归面远大于收益；
- **拦截所有键盘缩放**：会连带关掉家长的无障碍放大，且孩子误按 Ctrl+= 的概率远低于触摸。

## 验证

- `tests/p10/viewportLock.test.js`：双击/捏合判定、真实 touchstart+touchend 序列、拖动/捏合取消
  双击候选、监听注册与卸载、`?zoom=1`、静态声明；
- `node tests/runTests.js --phase=p13` → `PASS p13 gate · 375 passed · 0 failed`；
- Chrome 有头（Xvfb）+ CDP 触摸，`Emulation.setDeviceMetricsOverride` 显式 mobile 仿真：
  - 解锁基线 `/?zoom=1` 捏合（768×1024）：`visualViewport.scale` 1 → 5，证明测试链路确实能触发缩放；
  - 锁定 `/` 捏合：scale 保持 1，双指 `touchmove` 的 `defaultPrevented` 全为 `true`；
  - 锁定 `/` 双击（背景/文字）：第一次 `touchend` 为 `defaultPrevented=false`，第二次为 `true`；
    两次轻点只合成 1 次 click，scale 保持 1；
  - 锁定 `/` 双击 Sound 按钮：两次 `touchend` 都不吞（`else` 分支跳过 preventDefault），
    两次点击都生效（Sound → Muted），scale 保持 1；
  - 横向拖动：`scrollX` 保持 0；768×600 短视口单指上滑：`scrollY` 0 → 135，纵向滚动保留；
  - 触摸 Start 进入练习、点字母块填空（已填槽位 0 → 1）均正常，题块 `touch-action` 仍为 `none`；
  - 桌面 Chrome 仿真下基线本身不触发双击缩放（scale 1 → 1），网页层效果无法在此对比；
    双击路径由守卫的 `defaultPrevented` 证据 + 单元测试覆盖，浏览器层仍需 iOS Safari 真机复核。
