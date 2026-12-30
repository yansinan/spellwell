# ADR-0070：Moonshine 语音起始第一个字母优化

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-12
- 相关文件：`src/input/VoiceAdapter.js`、`tools/moonshine/app/server.py`、`docker-compose.yml`、`tools/moonshine/README.md`

## 问题

用户实测聚合语音时，Moonshine 在刚开始说话的第一个字母识别不好；常见原因是：
1. 点击语音后麦克风音频已经产生，但 WebSocket 的 `started` 尚未到达，前端丢弃了
   开头音频；
2. Moonshine VAD 的起始窗口/回补不足，首字音被切掉。

## 决定

1. 前端 `VoiceAdapter` 在连接完成（`started`）前缓存最近约 1.5 秒 PCM16 开头音频，
   `started` 到达后按顺序补发再清空；`pause`/停止/清理时丢弃缓存。这样用户
   点击语音后立即说第一个字母也不会丢音。
2. Moonshine sidecar 调整 VAD 默认参数并支持环境变量覆盖：
   - `MOONSHINE_VAD_THRESHOLD=0.45`（更早触发）；
   - `MOONSHINE_VAD_WINDOW_DURATION=0.3`（更短平均窗口，降低起始延迟）；
   - `MOONSHINE_VAD_LOOK_BEHIND_SAMPLES=12288`（约 0.77 秒回补，默认 8192）。
3. Compose 的 `moonshine` 服务同步这些默认值；X1 Tablet 保留
   `MOONSHINE_MODEL_ARCH=medium-streaming` 实测。

## 验证

- `--phase=p14`：437 passed；
- 新增单元测试验证连接前缓存 2 个 PCM chunk，`started` 后补发且缓存清空；
- X1 Tablet 上用去掉开头静音的 `A B C` TTS 音频经 `/ensemble/asr` 测试，
  Moonshine 首个识别事件为 `a`，随后 `b/e/c`；Vosk 仍正常并发返回；
- 旧行为（不缓存）在连接慢时会丢掉开头音频，因此默认启用缓存。

## 后果

- 连接阶段最多多占约 1.5s 音频内存（16k PCM16 约 48KB），代价很小；
- VAD 参数更积极，可能增加极短噪声段的触发概率；如后续觉得误触发多，可通过
  `MOONSHINE_VAD_THRESHOLD` / `MOONSHINE_VAD_WINDOW_DURATION` 回退。
