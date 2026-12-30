# ADR-0080：下一题单词音频预取与朗读/语音图标状态

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-22
- 相关文件：`src/ui/speech.js`、`src/ui/PracticeScreen.js`、`styles/app.css`、`styles/practice.css`

## 背景

- 每题首次进入自动朗读当前词时才请求 TTS；如果该词尚未生成，会等待首次合成。
  用户要求在上题答题时提前准备下一题单词音频。
- Hear word 只有耳朵图标，无法看出是在等待音频生成还是已经播放；
  语音按钮也需要通过图标和颜色明确表达状态（如 waiting for voice）。

## 决定

1. 预取下一题：`PracticeScreen.#autoSpeakWord()` 在当前题渲染时：
   - 当前词 `speech.preloadWord(word, { foreground: true })`；
   - 取 `session.specs[currentIndex + 1]` 的目标词，调用 `preloadWord(nextWord)` 后台预取；
   - 预取走 `/tts/word`（服务端内存 + Easy TTS 磁盘 + 浏览器缓存），解码结果按 URL 缓存。
2. 朗读状态机：`speech.js` 新增 `playbackState`（`idle | loading | speaking`）与
   `onPlaybackStateChange`：
   - `preloadWord(...,{foreground:true})` 在未就绪时进入 `loading`；
   - `playWordAudio` 开始等待音频/解码为 `loading`，AudioBufferSource 真正启动为 `speaking`；
   - `source.onended`/失败/停止/`speechSynthesis` 结束回 `idle`。
3. PracticeScreen 接收状态并更新所有 Hear word 按钮：
   - `idle`：耳朵图标；
   - `loading`：沙漏图标 + peach 浅色（`sw-wait-pulse` 轻微呼吸）；
   - `speaking`：耳朵+声波图标 + 主绿色；
   - 更新 `data-speech-state`、`is-loading`/`is-speaking` class。
4. 语音按钮图标/颜色统一：
   - 右上角 `[data-action="voice"]` 改为「图标 + 状态文字」；行内
     `[data-action="voice-status"]` 仍是图标按钮，两者共用 `#voiceStatusIcon(status)`；
   - `listening`：人头+声波（等待用户语音），sky 蓝色；`connecting/retrying`：人头+
     圆点，虚线边框；`heard`：人头+勾；`error`：人头+感叹号 + wrong 色；`off`/
     `unavailable`：斜线；`off` 时行内隐藏。
   - 顶部与行内 listening 背景均为 `--sw-sky`（实测 `rgb(168,216,248)`），与 Hear word
     的主绿色区分。

## 验证

- `tests/p14/voiceCoverage.test.js`：下一题 spec/word 预取、WAIT/EAR_SPEAK 图标、
  `data-speech-state`、voice button 图标；
- `tests/p14/voiceWordAudio.test.js`：`onPlaybackStateChange` 产生 loading/speaking/idle；
- X1 真实 Chrome 假麦克风，构造两题 `giraffe`/`elephant`：
  - 首题渲染即请求 `/tts/word?text=giraffe&v=1` 和 `/tts/word?text=elephant&v=1`；
  - Hear word 状态序列 `loading → speaking → idle`，均有 SVG 图标；
  - 初始语音按钮 off 有耳朵/头部 SVG；开启后顶部与行内均 `listening` + SVG，
    背景 `rgb(168, 216, 248)`；
- `--phase=p14` 通过。

## 后果

- 下一题单词音频在当前题期间预生成/解码，切题时通常已就绪；
- 等待生成、播放中、空闲三种朗读状态和语音各状态有明确图标与颜色反馈；
- 首次遇到的生词仍需上游首次合成，但会显示沙漏等待图标。
