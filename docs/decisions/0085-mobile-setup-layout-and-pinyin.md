# ADR-0085：手机单屏布局、开始按钮合并与中文翻译拼音

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-P9-02、R-P9-30
- 相关文件：`src/ui/PracticeSetupScreen.js`、`src/ui/PracticeScreen.js`、`src/ui/pinyinData.js`、`styles/practice.css`

## 背景

- 首界面顶部的「准备好拼写了吗？」标题无用；「简单/挑战」与「开始练习」三按钮可合并为
  两个直接开始按钮，且两者都必须在用户手势内解锁共享 AudioContext。
- 年级/单元多时内容撑出手机视口；单元按钮重复「一年级上」前缀，按钮过大。
- 答题界面存在 `TYPE THE WORD` / `1 review` 等多余标题；中文翻译需要逐字上方显示拼音。

## 决定

1. **首界面**：
   - 删除 `sw-setup__title` 大标题；
   - 删除模式选择区，改为两个并排按钮 `data-setup-start="review"`（开始练习）与
     `data-setup-start="effort"`（开始挑战）；点击时先设置 mode，再同步调用
     `sharedAudioSession.unlock()`，两者走同一处理器；
   - 单元按钮使用 `shortUnitLabel()` 去掉 `${term.label} ·` 前缀（如显示「第1单元」）；
   - 单元区 `.sw-setup__section--units` 占据剩余高度，`.sw-setup__terms` 内部
     `overflow-y:auto`（`overscroll-behavior:contain`）；`.sw-practice.sw-setup`
     固定 `height:100%; overflow:hidden`（触屏 body fixed，由 ADR-0086 进一步锁定拖动），页面本身不纵向滚动；
   - 单元按钮改为 `repeat(auto-fill, minmax(88px, 1fr))` 网格，两行紧凑布局（复选框+
     单元名+进度），缩小开关与字号。
2. **答题界面**：
   - 移除 `.sw-practice__kind`（题型标题）与 `.sw-practice__mix`（本轮组成）；
   - 中文翻译（单词 prompt 的 translation 与 T-CLOZE `sentenceTranslation`）由
     `#pinyinTextHtml()` 渲染为逐字列：上方拼音、下方汉字，非中文占位保留高度对齐；
   - `pinyinData.js` 为静态预生成表（`PINYIN_PHRASES` / `PINYIN_CHARS`），按完整翻译
     短语保留多音字语境，未知文本回退逐字表；运行时不引入依赖/外部请求。
3. `.sw-practice` 固定 `height:100dvh; overflow:hidden`，练习 stage 内部
   `overflow-y:auto`，整个 APP 不在手机页面上滚。

## 验证

- 390×844 真实 Chromium 首界面：`document.scrollHeight=844`、root 高 844、无大标题、
  按钮为「开始练习」「开始挑战」；分别点击两按钮后 `sharedAudioSession` 的
  AudioContext 状态均为 `running`、采样率 16000；
- 360×640 注入 31 个单元：页面文档高度保持 640，`.sw-setup__terms` 内部
  `scrollHeight=610 > clientHeight=321` 且 `overflow-y:auto`；
- 答题页截图/断言：无 `.sw-practice__kind` / `.sw-practice__mix`；中文翻译
  「书，书籍」上方显示 `shū / shū / jí`；`pinyinForText('我喜欢苹果。')` 为
  `['wǒ','xǐ','huān','píng','guǒ','']`；
- `tests/p9/setupPinyinUi.test.js` 覆盖标题/按钮/媒体解锁/单元短标签/内部滚动/拼音；
- X1 真实 Chrome 390×844：两按钮分别点击后 AudioContext 均 `running`、文档高度 844、无标题、单元短标签「第1单元」、答题页无 kind/mix 且翻译拼音 `shū shū jí`；
- `--phase=p14` 通过。

## 后果

- 首界面在常见手机屏幕单屏充满，单元多时仅单元区内部滚动；
- 开始按钮直接表达练习/挑战模式，不再需要先选模式再点开始；
- 答题页更简洁，中文翻译逐字带拼音，便于低年级阅读。
