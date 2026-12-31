# ADR-0086：手机端整页拖动锁定、音标独立行与拼读语速优化

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30（2026-12-31 调整拼读语速）
- 影响条款：R-P9-31、R-VOICE-27
- 相关文件：`styles/app.css`、`styles/practice.css`、`tools/serve.mjs`、`docker-compose.yml`

## 背景

1. 首界面仍可上下拖动，主面板被拉伸。`.sw-practice` 使用 `100dvh`，body 仍可滚动/回弹；
   触摸拖动会改变视口高度或触发页面橡皮筋。
2. 中文翻译拼音加入后，音标 `/bʊk/` 与拼音在同一行（`.sw-practice__prompt` 是横向
   flex/wrap），视觉拥挤。
3. 答对拼读 `/tts/spell` 原用 `D, E, S, K, desk`（逗号）与 `rate=-10`，desk 音频 4.128s，
   字母间停顿偏长。

## 决定

1. **整页拖动锁定（仅触屏 kiosk）**：
   - 在既有 `@media (hover: none) and (pointer: coarse)` 内增加
     `html.sw-kiosk, body.sw-kiosk { height:100%; overflow:hidden; overscroll-behavior:none; }`；
     `body.sw-kiosk { position:fixed; inset:0; width:100%; overflow-x:clip; }`；
     `html.sw-kiosk #app { height:100%; overflow:hidden; }`；
   - `.sw-practice`（含 `.sw-setup`）改为 `height:100%`；随后 ADR-0088 进一步改为 `100dvh` 以适配 iOS Safari 动态工具栏。
   - 单元区 `.sw-setup__terms` 与练习 stage 仍内部 `overflow-y:auto`，只有内部滚动，
     页面本身不滚动；桌面端（非粗指针）保持原滚动行为（ADR-0059）。
2. **音标移到中文下一行**：
   - `.sw-practice__prompt.is-translation` 改为 `flex-direction:column; align-items:center; row-gap:4px;`；
   - `.sw-practice__prompt.is-translation .sw-practice__prompt-secondary` 作为块单独一行，
     font-size 16px；音标位于拼音/汉字下方、Hear word 与提示语上方。
3. **拼读更连续**：
   - 服务端 `/tts/spell` 拼读文本改为空格分隔 `D E S K, desk`（不再每个字母后逗号停顿）；
   - 新增 `TTS_SPELL_RATE`（默认 `-20`，即正常语速的 80%；单词朗读仍 `TTS_WORD_RATE=-10`），缓存 key 包含
     实际 rate 与 phrase；`docker-compose.yml` 增加 `TTS_SPELL_RATE=-20`；
   - 前端 `/tts/spell` URL/预取/播放逻辑不变，只取更快更连续的音频。

## 验证

- 390×844 真实移动 Chromium（`isMobile:true, hasTouch:true`）首界面 CDP 触摸从 y=130 拖到
  y=360：拖动前后 `scrollY=0`、stage `y=49 h=783` 不变；`body` computed
  `position:fixed; overflow:clip hidden; height:844px`；页面 `scrollHeight=844=innerHeight`。
- 答题页：`.sw-pinyin-text` bottom=282，`.sw-practice__prompt-secondary` top=286，
  音标确认在中文/拼音下方独立一行。
- Easy TTS 实测 desk：
  - `D, E, S, K, desk` + rate -10 → 4.128s；
  - `D E S K, desk` + rate 0 → 2.616s；
  - `D E S K, desk` + rate -50（半速）→ 5.184s；
  - `D E S K, desk` + rate -10（正常语速 90%）→ 2.904s；
  - `D E S K, desk` + rate -20（正常语速 80%）→ 3.264s；
- X1 `/tts/spell?word=desk` 返回 15696 bytes、ffprobe 2.616s；缓存命中 0.001s；
  rate -20 后 `/tts/spell` 重新生成，ffprobe 3.264s；
  已重建 X1 `spellwell` 容器使新 env/端点生效。
- `--phase=p14` 通过。

## 后果

- 手机上首界面不能再被拖动/拉伸，只有单元列表内部滚动；
- 翻译、音标、操作按钮层级更清晰；
- 答对拼读字母更紧凑，单条音频时长从 4.128s 降到 2.616s；随后按用户要求调整到 rate -50（半速，约 5.184s），再调整到 rate -10（正常语速 90%，约 2.904s），最终调整到 rate -20（正常语速 80%，约 3.264s）。
