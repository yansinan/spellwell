# ADR-0076：单词朗读缓存与 iOS 自动播放策略

- 状态：Superseded in part（HTMLAudioElement 与 iOS 关闭自动朗读部分由 ADR-0077 取代；缓存/预取仍有效）
- 日期：2026-12-30
- 影响条款：R-VOICE-18
- 相关文件：`tools/serve.mjs`、`docker-compose.yml`、`src/ui/speech.js`、`src/ui/PracticeScreen.js`

## 背景

1. 浏览器原生 `speechSynthesis` 首次合成慢、偶发读不全；iOS 进入新题时自动朗读会被
   自动播放策略拦截，没有声音，但旧代码在调用前就通知暂停语音，用户马上开始拼写时
   第一个字母被丢掉。
2. 用户要求增加单词音频缓存（浏览器或服务端），并解决进入新题自动播放问题；如果
   无法在 iOS 自动播放，就先不自动播放。

## 决定

1. `tools/serve.mjs` 增加 `/tts/word?text=word`：代理到项目既有 Easy TTS
   （`TTS_WORD_URL`，默认 `http://100.66.66.102:4011/api/tts`，Edge TTS
   `en-US-JennyNeural`，`rate=-10`），服务端内存缓存最多 512 个 word；Easy TTS
   自身也有磁盘缓存；响应带 `Cache-Control: public, max-age=31536000, immutable`，
   浏览器长期缓存。
2. 前端单词朗读优先用单个 `HTMLAudioElement` 播放 `/tts/word?text=...`；失败时回退
   原生 `speechSynthesis`；例句/字母仍走 `speechSynthesis`。
3. 题目渲染时调用 `speech.preloadWord(word)` 预取当前词音频（fetch 不会要求手势）；
   `speakWord` 在点击手势中同步 `audio.play()`，保证 iOS 手势上下文。
4. iOS/iPadOS 不调用自动朗读（`#autoSpeakWord` 提前返回），但仍预取音频；用户点击
   Hear word 时同步播放。桌面端仍尝试自动朗读；若音频或语音实际未开始，不通知
   VoiceController 暂停麦克风。
5. `speech.js` 改为在 utterance `start` 事件或 `audio playing` 事件后才
   `setSpeaking(true)`，在 `end`/`ended`/超时后 `setSpeaking(false)`；被自动播放策略
   拒绝（NotAllowedError）不暂停语音、不回退合成。
6. 点击播放后 iOS 音频会话异常仍由 ADR-0074 的 `recoverAudio()` 兜底。

## 验证

- X1 上 `/tts/word?text=desk` 首次（Easy TTS 缓存已有）约 57ms，二次 11ms；未缓存
  词首次约 2.2s（上游首次合成），二次 11ms；不同 word 返回不同 mp3（md5 不同）；
- `tests/p14/voiceWordAudio.test.js` 验证 `/tts/word` 预取/播放/暂停门控、
  NotAllowedError 不暂停语音、服务端缓存端点；
- `tests/p14/voiceSpeechHook.test.js` 验证 TTS 未真正开始时不触发暂停；
- `--phase=p14` 通过。

## 后果

- 单词朗读使用完整 mp3，不再受原生语音合成截断/慢的问题影响；重复播放走缓存。
- iOS 不自动朗读，避免无声 TTS 和开头丢字；用户主动点 Hear word 才播放。
- 首次遇到一个从未合成过的词仍会上游合成约 2s；可在后续通过批量预热进一步改善。
