# ADR-0074：iOS TTS 后重建麦克风采集与播放按钮状态

- 状态：Superseded in part（重新 getUserMedia 恢复采集已由 ADR-0079 取消，改为仅暂停 ASR 发送；播放按钮状态修复仍有效）
- 日期：2026-12-30
- 影响条款：R-VOICE-16
- 相关文件：`src/input/VoiceAdapter.js`、`src/ui/PracticeScreen.js`、`styles/app.css`

## 背景

点击 Hear word 播放 TTS 后，语音识别不响应，只能断开/重新开启语音；进入题目时的
自动朗读却不影响识别。用户指出 iOS 需要用户交互才能播放声音。

两条路径的差异：

- 自动朗读 `#autoSpeakWord()` 在渲染后异步执行，不在用户手势内；iOS 可能不真正
  播放，因此不会打断麦克风采集；
- 点击 Hear word 在用户手势内同步触发 `speechSynthesis.speak()`，iOS 会真正播放。
  WebKit bug 218815（PR 79989，2026-11 才有修复）会导致 `speechSynthesis.speak`
  暂停 video 并静音正在采集的 `getUserMedia` 流/打断 PlayAndRecord 音频会话；
  TTS 结束后原采集流已静音/失效，旧代码只恢复 `streaming` 标志和 `context.resume()`，
  因此只能靠断开重开（重新 getUserMedia）恢复。

## 决定

1. `VoiceAdapter.resume()` 检测 `audioNeedsRecovery()`：iOS/iPadOS WebKit、AudioContext
   非 running，或输入音轨 muted/ended 时，调用 `recoverAudio()`；
2. `recoverAudio()` 仅重建采集链路（释放旧 stream/source/processor，重新
   `getUserMedia`，复用现有 AudioContext 并重建音频图），**保留原 WebSocket 和识别流**；
   如果 AudioContext 仍被系统挂起，注册一次性的 pointerdown/touchstart/keydown 手势，
   下一次点击/按键时恢复，不再要求用户断开重连语音按钮；
3. 播放按钮用 `speech` 的 onChange 控制 `.is-speaking`（播放中显示按下态，结束恢复）；
   `:hover` 仅在 `@media (hover: hover)` 生效，避免触摸端 hover 粘滞；`:active` 仅在按下时。
4. 自动朗读与手动 Hear word 仍共用 `speech.speakWord`；差异只在用户手势与 iOS
   是否真正播放，不额外改变自动朗读策略。

## 验证

- `tests/p14/voiceAdapter.test.js` 新增 iPad UA 场景：TTS 后 `getUserMedia` 调用 2 次、
  AudioContext 仍 1 个、WebSocket 保持 OPEN；
- X1 真实 Chrome + 模拟 iPad UA + 真实 TTS：日志出现 `audio-recovery-needed` /
  `audio-recovered`，TTS 结束后音频发送恢复；播放按钮 class 恢复为普通状态；
- `--phase=p14` 通过。
