# ADR-0081：裁剪 TTS 首尾静音与独立 paused 语音状态

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-23
- 相关文件：`src/ui/speech.js`、`src/ui/PracticeScreen.js`、`styles/app.css`、`styles/practice.css`、`tests/p14/voiceWordAudio.test.js`、`tests/p14/voiceCoverage.test.js`

## 背景

1. 朗读语音结束后约有 1–2 秒没有声音，但朗读状态仍显示 speaking。
   实测 `/tts/word?text=desk` 的 Easy TTS/Edge TTS mp3：总时长 1.872s，
   有效语音约 0.24–0.745s，尾部静音 0.745–1.872s（1.1265s）；WebAudio 直接播放
   整个 AudioBuffer，`source.onended` 到静音结束才触发，因此状态和 ASR 暂停多持续约 1s。
2. 朗读期间语音按钮仍显示 `listening`（因为 VoiceController 的 `status` 仍是 listening，
   只是发送门控暂停），与真正聆听时的图标/颜色无法区分。

## 决定

1. `speech.js` 解码单词音频后执行 `trimSilenceBounds(buffer)`：
   - 阈值 0.006（约 -44dB），扫描所有声道首尾超过阈值的采样；
   - 首尾各保留 40ms 余量；全静音则使用完整缓冲；
   - `playWordAudio` 用 `source.start(0, decoded.offset, decoded.duration)` 只播放有效段，
     `onended` 与真实语音结束对齐；缓存仍缓存原始解码 AudioBuffer + 裁剪元数据。
2. 语音按钮增加独立 `paused` 视觉状态：
   - `#voiceVisualStatus()`：当语音已启用、且
     `inputPaused || speechSpeaking`、且原状态为 `connecting/listening/heard/retrying` 时，
     视觉状态为 `paused`；
   - 顶部与行内语音按钮同步设置 `data-voice-state="paused"`，标签 `Paused`，aria-label
     `Voice input: Paused`；
   - 图标为人头 + 暂停双竖条；颜色为中性 surface/line-strong/ink-soft，与 listening
     的 sky 蓝色 + 声波区分；
   - TTS 播放/答题锁定期间显示 paused；朗读结束且恢复发送后回到 listening（sk y 蓝）。

## 验证

- `tests/p14/voiceWordAudio.test.js`：构造 1kHz 样本 0–2s 静音、2–5s 语音、
  5–10s 静音，断言 `source.start` 参数 offset≈1.96s、duration≈3.08s（各留 40ms）；
- `tests/p14/voiceCoverage.test.js`：`paused` 图标/颜色选择器、`#voiceVisualStatus`、
  trim 调用与 `source.start(0, decoded.offset, decoded.duration)`；
- X1 Chrome 假麦克风实测单词 `desk`（上次开启语音）：
  - 状态时间线：t=16ms loading(paused) → t=76ms speaking(paused) → t=631ms idle(listening)；
    speaking 持续约 555ms（原始 mp3 含尾部静音总长 1.872s）；
  - speaking 期间顶部/行内均为 `data-voice-state="paused"`、label `Paused`、背景中性
    `rgba(255,255,255,.78)`；
  - 结束后顶部/行内均 `listening`、背景 sky `rgb(168,216,248)`，图标有 SVG；
- `--phase=p14` 通过。

## 后果

- 朗读状态与真实语音结束基本同步，减少约 1s 的“无声但朗读中”空白，ASR 也更早恢复；
- 语音按钮明确区分“ASR 暂停（paused）”和“等待用户语音（listening）”；
- 裁剪只影响播放区间，不改变缓存音频文件和服务端缓存。
