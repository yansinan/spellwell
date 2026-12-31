# ADR-0084：答对复述改为单条 TTS 拼读音频

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-26
- 相关文件：`tools/serve.mjs`、`src/ui/speech.js`、`src/ui/PracticeScreen.js`

## 背景

ADR-0083 采用“speechSynthesis 逐字母（`D, E, S, K`）+ 单词 mp3 两段音频”的复述方式。
用户要求不要分成两段音频：用一段拼读词（例如 `D, E, S, K, desk`）由 TTS 生成**一条**
音频即可，避免两段衔接和 speechSynthesis 不稳定。

## 决定

1. 服务端新增 `/tts/spell?word=desk`：
   - 复用 `/tts/word` 的 Easy TTS 代理与缓存逻辑（`handleWordTts` 增加 `spelling` 选项）；
   - 将单词转为 `${字母大写逗号分隔}, ${word}`（如 `D, E, S, K, desk`）作为一次
     Easy TTS 请求文本，返回单个 mp3；
   - 服务端内存缓存 512、Easy TTS 磁盘缓存、浏览器 `immutable` 长缓存；
   - `/tts/word` 行为不变。
2. 前端 `speech.js`：
   - 新增 `spellAudioUrl(text)`（当前 `/tts/spell?word=...&v=2`，语速调整后递增版本避免旧音频长期缓存）；
   - 音频字节/解码缓存改为按 URL 复用（`getAudioBytes/getAudioBuffer`）；
   - `playWordAudio` 支持 `url`、`fallbackText`、`timeoutMs` 参数；拼读音频仍经过
     首尾静音裁剪与 AnalyserNode 波形/时长看门狗；
   - `speakSpellingWord(text, { onDone })` 只请求/播放一条 `spellAudioUrl` 音频，结束后
     回调 `onDone`；AudioContext 不可用/解码失败时回退**单条** speechSynthesis
     utterance（同一 `D, E, S, K, desk` 文本），不再分两段。
3. `PracticeScreen.#autoSpeakWord()` 在当前题渲染时同时调用
   `preloadSpellingWord(word)` 预取该题拼读音频；答对后 `#speakCorrectWord` 走单条
   拼读音频，播放完成后 250ms 切下一题，原有兜底定时器保留。
4. 顶部 Hear word/语音状态/Hear sentence 复用行保持 ADR-0083 的布局不变。

## 验证

- X1 容器 `/tts/spell?word=desk`：
  - 首次 `time=2.75s`、`size=24768`、HTTP 200；二次（服务端内存缓存）`time=0.001s`；
  - ffprobe 时长 4.128s；
  - `/tts/word?text=desk` 仍 0.013s / 11232 bytes；
- X1 真实 Chrome 两题 `desk`/`cat`：
  - 首题渲染预取请求包含 `/tts/word?text=desk`、`/tts/spell?word=desk`、
    `/tts/word?text=cat`；进入下一题后再预取 `/tts/spell?word=cat`；
  - 答对复述期间 `spoken=[]`（未调用 speechSynthesis），只有单条拼读音频；
  - 复述完成后约 3.29s 自动进入 `2 / 2` 下一题；
- `tests/p14/voiceWordAudio.test.js`：`speakSpellingWord` 请求 `/tts/spell?word=desk&v=2`、
  0 个 utterance、1 个 AudioBufferSource、onended 后 onDone 一次；
- `tests/p14/voiceCoverage.test.js`：`phrase = ...`、`url: spellAudioUrl(clean)`、
  `preloadSpellingWord` 守卫；
- `--phase=p14` 通过。

## 后果

- 答对复述只需一条 TTS 音频，不再依赖 speechSynthesis 字母分段，也避免两段音频衔接；
- 首次生成仍有上游延迟，但当前题渲染时已后台预取拼读音频，答对时通常已缓存；
- 服务端新增 `/tts/spell` 端点，需重建/重启 `spellwell` 容器（已验证）。
