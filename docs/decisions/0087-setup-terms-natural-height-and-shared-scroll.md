# ADR-0087：年级学期块按内容高度收缩并共用同一内部滚动区

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-P9-32
- 相关文件：`styles/practice.css`、`tests/p9/setupPinyinUi.test.js`

## 背景

首界面同时出现「一年级上」「一年级下」时，两个 `<details>` 内容块看起来是固定高度，
折叠后也不缩小，导致内容超出手机可视范围。根因：
- `.sw-setup__terms` 是 `display:grid` 且作为 flex 子项占满剩余高度，
  `align-content` 默认 `normal` 对自动行按 stretch 分配空间，两个 details 被拉伸成
  等高的大块；
- 即使 details 折叠，grid 行仍保留拉伸高度。

## 决定

1. `.sw-setup__terms` 增加：
   - `align-content: start;`
   - `align-items: start;`
   - `grid-auto-rows: max-content;`
2. `.sw-setup__term` 增加 `align-self: start;`，让每个 details 高度由自身内容决定。
3. 所有年级/学期块仍都放在同一个 `.sw-setup__terms` 容器中，只有这个容器设置
   `overflow-y:auto`；每个 `.sw-setup__term` 不单独滚动（`overflow: visible`），
   因此滚动是全部年级学期块一起滚动，而不是每个块各自滚动。
4. 页面级锁定保持 ADR-0086：触屏 kiosk body fixed/100%，页面不滚动。

## 验证

- 390×844 移动 Chromium（isMobile/hasTouch）实际首界面注入第二个「一年级下」块：
  - 一年级上 open：高 90px；一年级下 collapsed：高 38px，二者不再等高；
  - 两个都折叠：分别为 38px / 38px（y=186 / y=230），立即收缩；
  - `.sw-setup__terms` `overflow-y: auto`，每个 `.sw-setup__term` computed
    `overflowY: visible`；页面 `doc scrollHeight=844`、stage 高 783 不变；
- `tests/p9/setupPinyinUi.test.js` 静态守卫 `align-content: start`、
  `grid-auto-rows: max-content`、`align-self: start`；
- `--phase=p14`/p9 通过。

## 后果

- 折叠的学期块只占摘要一行高度，多个学期块不会互相拉成固定大块；
- 所有年级/学期块共用一个内部滚动区域，页面整体仍保持手机单屏不滚动。
