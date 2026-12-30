# ADR-0082：基于真实音量的朗读/语音波形动画

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-24
- 相关文件：`src/input/VoiceAdapter.js`、`src/ui/VoiceController.js`、`src/ui/speech.js`、`src/ui/PracticeScreen.js`、`styles/app.css`

## 背景

用户希望在说话（麦克风采集）和朗读播放时显示随音量变化的波形，并询问是否有现成动画。
项目铁律不新增依赖/不引入框架；没有引入第三方动画库，直接用现有 WebAudio 数据自绘
4/5 柱波形（CSS transform + currentColor），不新增资源文件。

## 决定

1. **语音采集波形**：
   - `VoiceAdapter.handleAudio` 对原始麦克风 Float32 PCM 计算 RMS，归一化
     `min(1, rms * 5)`，通过 `onLevel(level)` 发出（仅 streaming 时；pause/stop 发 0）；
   - `VoiceController` 增加 `onLevel` 选项与 `level` getter，透传 adapter 音量；
   - `PracticeScreen` 监听 `onLevel` 更新 `#voiceLevel`；
   - `listening` 状态图标改为 `sw-waveform--voice`（4 柱），顶部和行内语音按钮同步；
     柱高按 `0.18 + level * weight * 0.82` 做 scaleY，CSS transition 90ms；
   - `paused` 仍显示暂停双竖条图标（不显示波形），`heard/error/off` 保持原图标。
2. **朗读播放波形**：
   - `speech.js` 在 `playWordAudio` 创建 `AnalyserNode`（fftSize 32）连接
     `AudioBufferSourceNode`，用 requestAnimationFrame 读取 time-domain 数据计算 RMS，
     归一化 `min(1, rms * 4)`，通过 `onLevelChange` 发出；播放结束/停止时 cancelAnimationFrame
     并复位 0；
   - `PracticeScreen` 监听 `onLevelChange` 更新 `#speechLevel`；
   - `speaking` 状态 Hear word 按钮图标改为 `sw-waveform--speech`（5 柱），颜色沿用
     speaking 主绿色；`loading` 沙漏、`idle` 耳朵不变。
3. **实现说明**：
   - 所有波形使用 `currentColor`，颜色完全由按钮状态 token 决定；不新增颜色/资源/依赖；
   - 无 `requestAnimationFrame`（Node/测试环境）或 `createAnalyser` 时自动跳过，
     不影响播放状态与测试；
   - `prefers-reduced-motion` 下关闭波形 transition。

## 验证

- X1 真实 Chrome（fake mic 440Hz 音调，单词 `desk`）：
  - Hear word 状态 `speaking → idle`，speaking 期间 `sw-waveform--speech` 柱子实际高度最高
    18px（基准柱高 18px 缩放到满幅），结束后波形消失回耳朵；
  - 开启语音后顶部与行内共 2 个 `sw-waveform--voice`；采集音调期间 4 柱高度持续变化
    （约 5.1–6.8px，非静止），状态 `listening`；
  - 朗读期间语音按钮为 `paused`（暂停双竖条+中性色），结束后回到 `listening`（sky 色波形）。
- `tests/p14/voiceCoverage.test.js`：`#waveformHtml('voice'...)`、
  `#waveformHtml('speech'...)`、`data-waveform`、`#applyWaveLevel`、paused 图标；
- `--phase=p14` 通过。

## 状态数量（供 UI 使用）

- 朗读播放状态：**3 种** — `idle`、`loading`、`speaking`（`speech.js playbackState`）。
- 语音底层状态：**7 种** — `off`、`connecting`、`listening`、`heard`、`retrying`、`error`、`unavailable`
  （`VoiceController` status）。
- 语音显示状态：在 7 种之上，ASR 发送被 TTS/锁定暂停时覆盖为 `paused`，共 **8 种视觉状态**。
