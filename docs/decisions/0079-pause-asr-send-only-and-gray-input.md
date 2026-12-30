# ADR-0079：只暂停 ASR 发送不重建麦克风；新题朗读时输入区灰化保留选项

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-20、R-VOICE-21
- 相关文件：`src/input/VoiceAdapter.js`、`src/ui/PracticeSetupScreen.js`、`src/ui/PracticeScreen.js`、`styles/practice.css`

## 背景

1. 之前为处理 iOS TTS 后麦克风异常，在 `VoiceAdapter.resume()` 里按 iOS/异常状态调用
   `recoverAudio()` 重新 `getUserMedia`；开始练习按钮还会 `primeMicrophone()` 再请求一次
   麦克风。状态机每次从朗读恢复都触发重新请求，浏览器上方不断弹出麦克风权限提示。
2. 新题首次朗读时把整个答题区 `visibility:hidden`，把选项块也一起隐藏了；用户要求：
   不隐藏答题区、不暂停整个麦克风，只暂停“发送给 ASR”；输入区域转灰，下面的选项保留；
   控制由 TTS/ASR 状态机事件驱动。

## 决定

1. **只暂停发送**：`VoiceAdapter.pause()` 只设置 `streaming=false` 并清空 prebuffer，
   保留 `getUserMedia` 音轨、AudioContext 和 WebSocket；`resume()` 只设置
   `streaming=true`，必要时唤醒已有 AudioContext；移除 `recoverAudio()` /
   `audioNeedsRecovery()` / 手势重建逻辑，不再在每次朗读恢复时重新请求麦克风。
2. 移除 `PracticeSetupScreen` 开始按钮的 `primeMicrophone()` 调用（仍保留
   `sharedAudioSession.unlock()` 解锁共享 AudioContext）；麦克风只在启用/启动语音时
   申请一次，之后状态机只切换发送门控。
3. **新题首次朗读输入区灰化**：`.sw-practice__stage.is-reading` 由状态机事件
   （`#questionReading`、speech `onChange`、`onPlaybackIdle`）切换；CSS 仅让
   `.sw-type-row` / `.sw-slots` / `.sw-segments` 的输入控件灰化
   （`--sw-surface` / `--sw-line-strong` / `--sw-ink-faint`）并禁用指针事件；
   `.sw-tiles`（选项块）和 `.sw-match` 选项保持可见、正常颜色和交互；不使用
   `visibility:hidden`/`display:none`，布局高度不变。
4. 成功确认后的复述朗读不设置 `is-reading`，答题区保持原样可见（disabled）。

## 验证

- `tests/p14/voiceAdapter.test.js`：TTS 后 `resume()` 不调用 `getUserMedia`，音轨不
  stop，WebSocket 保持 OPEN；
- `tests/p14/voiceCoverage.test.js`：`primeMicrophone` 不再出现在开始练习；
  `.is-reading` 灰化 CSS、选项区不在灰化选择器内、无 `visibility:hidden`；
- X1 真实 Chrome 假麦克风（上次开启语音进入 T-SEQUENCE `my`）：
  - 朗读中 `.sw-slot` 颜色 `rgb(138,138,147)`（灰）、`.sw-tile` 仍为 `flex` 且
    背景可见；`getUserMedia` 调用 0（此时语音尚未启动），track stop 0；
  - 朗读结束后 `.sw-slot` 恢复 `rgb(68,68,68)`、选项正常，`getUserMedia` 仅 1 次、
    track stop 0，语音状态 `listening`；
  - 高度保持 62px（slot）；
- `--phase=p14` 通过。

## 后果

- 状态机 pause/resume 不再触发重复麦克风权限提示；麦克风采集链路保持常开，只控制
  是否发送 PCM 给 ASR；
- 新题首次朗读期间孩子仍能看到灰化输入区和正常选项区，布局不跳动；成功反馈的复述
  朗读不隐藏任何输入。
