# ADR-0093：朗读结束后的 ASR 守卫与 ASR 不可用时隐藏语音按钮

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-31
- 影响条款：R-VOICE-20、R-VOICE-21、R-VOICE-28
- 相关文件：`src/ui/VoiceController.js`、`src/input/VoiceAdapter.js`、`src/ui/PracticeScreen.js`、`styles/app.css`

## 背景

1. 用户反馈朗读刚结束、还没有说话就识别出第一个字母。原因可能在朗读结束瞬间立即恢复
   ASR 发送：扬声器尾音、麦克风/音频管线延迟以及服务端在途 partial/final 都可能被当成新答案；
   也不排除环境音被 Vosk/Moonshine 识别成字母。
2. 当 ASR sidecar 当前不可连接时，语音按钮仍显示，点击后才进入错误状态，容易误以为功能可用。

## 决定

1. **朗读期间不处理/不发送音频**：`VoiceAdapter.pause()` 将 `streaming=false`，`handleAudio`
   在计算 RMS、重采样和发送前直接返回；同时清空 prebuffer、重采样余量并复位音量。
   按 ADR-0079 仍保留麦克风音轨/WebSocket，不在每次朗读时重新申请权限。
2. **朗读结束后的 ASR 守卫**：`VoiceController` 新增 `VOICE_SPEECH_GUARD_MS=300`。
   朗读结束后 300ms 内继续暂停发送，并忽略该窗口内的 partial/final；守卫到期才恢复
   `adapter.resume()`。朗读再次开始会取消旧守卫，`disable/suspend/destroy` 清理守卫定时器。
   这样丢掉扬声器尾音、输入管线延迟和在途结果；环境音仍可能被识别，属于 ASR 侧误触发。
3. **ASR 可用性检查**：`VoiceController.checkAvailability()` 调用当前后端的 health
   （默认 `ensemble`）；`init()` 在未启用时也会检查。`onStateChange` 增加 `available`；
   健康检查失败或连接错误时 `available=false`，重连进入 listening 或健康恢复后为 true。
4. **隐藏语音按钮**：`PracticeScreen` 根据 `available` 给顶部 `[data-action="voice"]` 和
   行内 `[data-action="voice-status"]` 设置 `hidden`；不可用时按钮不显示。模板初次渲染
   也带 `hidden`，`styles/app.css` 增加 `.sw-voice[hidden] { display:none; }`。

## 验证

- `tests/p14/voiceController.test.js`：朗读结束后 300ms 守卫内 partial/final 被忽略、
  `resume` 不提前调用；守卫到期后恢复；健康检查失败 `available=false`、恢复后为 true；
- `tests/p14/voiceCoverage.test.js`：按钮 hidden/可用性模板与 CSS 规则存在；
- `--phase=p14` 通过；
- X1 线上 `/ensemble/health` 200，页面加载后语音按钮显示；真实链路验证新 JS 已生效。

## 后果

- 朗读期间不会向 ASR 发送音频，朗读结束后的 300ms 内也不会误收尾音/在途结果；
- ASR 服务不可用时语音按钮隐藏，避免展示不可用入口；
- 环境音导致的 ASR 误识别不在采集门控范围内，若仍出现需从 ASR/VAD 侧处理。
