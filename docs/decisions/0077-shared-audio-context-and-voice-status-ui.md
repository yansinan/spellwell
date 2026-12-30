# ADR-0077：共享 AudioContext、手势解锁与语音状态按钮

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-18、R-VOICE-19
- 相关文件：`src/input/audioSession.js`、`src/input/VoiceAdapter.js`、`src/ui/speech.js`、`src/ui/PracticeScreen.js`、`src/ui/PracticeSetupScreen.js`、`src/ui/VoiceController.js`、`styles/app.css`

## 背景

此前单词 TTS 用 `HTMLAudioElement` 播放 `/tts/word`，麦克风采集另建 AudioContext；
iOS 上两套媒体通道来回切换容易造成媒体上下文/权限混乱（script-practicing 已踩过坑）。
同时需要：
- 用户手势处提前解锁媒体上下文，保留自动朗读单词；
- 在 Hear word 同行显示与右上角语音按钮同步的图标状态按钮；
- Hear word 改为耳朵图标、去掉文字。

## 决定

1. 新增 `src/input/audioSession.js`：整场练习共享单个 AudioContext；
   `unlock()` 创建/resume 上下文并播放 1 sample 静音 buffer；`primeMicrophone()` 在
   手势内请求并立即释放麦克风权限。
2. `VoiceAdapter` 接受 `audioSession`，复用共享上下文且不关闭它；`speech.js` 的单词
   播放改为同一 AudioContext 的 `decodeAudioData` + `AudioBufferSourceNode`，彻底移除
   `HTMLAudioElement`/`new Audio`；仍在 `/tts/word` 上做浏览器/服务器缓存与预取。
3. 手势解锁点：
   - 右上角语音按钮启用时 `VoiceController -> VoiceAdapter.primeAudio()` 调用共享
     `unlock()`；
   - 开始练习按钮点击时同步 `sharedAudioSession.unlock()`；若本地记录
     `spellwell.voice.enabled=1`，同时调用 `primeMicrophone()` 请求麦克风授权。
   因此有共享已解锁 AudioContext 时，进入新题仍可自动朗读单词；iOS 不再直接关闭自动朗读。
4. `PracticeScreen` 把共享 `audioSession` 传给 VoiceController 与 speech service；
   speech 只在真正开始播放（utterance `start` 或 WebAudio source 启动）后暂停语音。
5. UI：
   - Hear word 按钮只保留耳朵图标（`EAR_ICON`），去掉文字；
   - 语音开启时，在 Hear word 后同一 `.sw-speech-actions` 行显示
     `data-action="voice-status"` 图标按钮；sky 蓝色 pill 风格，人头说话图标按状态
     附加符号（listening 波纹、heard 勾、connecting 圆点、error 感叹号、unavailable 斜线）；
   - `#updateVoiceButton()` 同步右上角 `[data-action="voice"]` 与所有
     `[data-action="voice-status"]` 的 `data-voice-state`/aria-label，并控制显隐；
   - 点击行内状态按钮也执行语音开关。

## 验证

- X1 真实 Chrome 假麦克风 + 共享 AudioContext：
  - 自动朗读 `cat` 请求 `/tts/word?text=cat&v=1`，`AudioContext.createBufferSource().start`
    被调用，`window.Audio` 次数 0，页面无 `<audio>`；
  - Hear word 文本为空且包含耳朵 SVG；
  - 开启语音后行内状态按钮显示，右上角与行内均 `listening`，图标存在，
    背景为 sky 蓝色 `rgb(168, 216, 248)`；
- `tests/p14/voiceWordAudio.test.js` 与 `voiceCoverage.test.js` 覆盖共享上下文、
  手势解锁/权限预取、无 HTMLAudioElement、图标按钮和状态同步；
- `--phase=p14` 通过。

## 后果

- 播放与采集共用同一媒体上下文，iOS 音频会话不再被两套通道反复切换；
- 自动朗读在共享上下文解锁后可继续使用；若上下文未解锁，播放失败会回退且不提前暂停语音；
- 行内语音状态按钮只展示/切换语音，不改变任何判定或学习状态。
