# ADR-0078：朗读期间屏蔽在途识别结果，成功确认时隐藏输入区

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-20
- 相关文件：`src/ui/VoiceController.js`、`src/ui/speech.js`、`src/ui/PracticeScreen.js`、`styles/practice.css`

## 背景

用户反馈偶尔朗读单词后直接判对（例如 `my`）。可能原因：
- TTS 播放前虽已 `VoiceAdapter.pause()`，但服务器/浏览器中已有在途 partial/final；
- WebAudio 播放失败回退 `speechSynthesis` 时，某些浏览器不触发 `start`，此前只在
  `start` 后暂停语音，可能让 TTS 被采集；
- 成功确认朗读期间输入区仍显示（只是 disabled），孩子不清楚此时不需要输入。

## 决定

1. `VoiceController` 在 `speechActive` 为 true 时直接忽略 `onInterim`/`onFinal`，
   不再将朗读期间的识别结果送给 PracticeScreen；朗读结束恢复接收。
2. 单词 WebAudio 播放失败时：
   - AudioContext 仍为 suspended 或 NotAllowedError：不调用 speechSynthesis 回退；
   - 解码/网络失败才回退 speechSynthesis，并在 `synth.speak()` 前同步
     `setSpeaking(true)` 暂停语音（`prepause`），避免无 start 事件时识别到朗读。
3. 成功判定后 stage 增加 `is-correct` 时，CSS 隐藏答案输入区（`.sw-type-row`、
   `.sw-slots`、`.sw-tiles`、`.sw-segments`、`.sw-match`、`.sw-judge`），保留反馈、
   Hear word 与下一题自动切换；答错反馈仍保留输入/重试。
4. 点击题目/反馈区的 Hear word / Hear sentence 时都在手势内调用
   `sharedAudioSession.unlock()`，确保 iOS 上 fallback/播放的音频解锁。

## 验证

- `tests/p14/voiceController.test.js`：`handleSpeechSpeaking(true)` 期间
  emitPartial/emitFinal 被忽略，false 后恢复；
- `tests/p14/voiceWordAudio.test.js`：suspended 上下文不回退 SpeechSynthesis；
- `tests/p14/voiceCoverage.test.js`：成功态隐藏输入区 CSS 守卫；
- 本地 Chromium 实测：输入 `my` 正确后 `stage.is-correct`、`.sw-type-row` 计算
  `display:none`、反馈文案 `Yes! my.`；
- `--phase=p14` 通过。

## 后果

- 朗读期间不会因在途 ASR 或 TTS 回退识别而自动填字/判对；
- 成功确认期间答案区隐藏，任务切换后由新题重新渲染输入区。
