# ADR-0067：Moonshine 字母口述实验后端

- 状态：Accepted（`feat/p14-moonshine`；默认已由 ADR-0069 的 Vosk + Moonshine 聚合替换）
- 日期：2026-12-30
- 影响条款：DESIGN §2.1 语音输入、R-VOICE-10
- 相关文件：`tools/moonshine/**`、`docker-compose.yml`、`tools/serve.mjs`、`src/input/VoiceAdapter.js`、`src/ui/VoiceController.js`、`src/ui/PracticeScreen.js`

## 背景

已放弃 sherpa-onnx English GigaSpeech KWS（ADR-0066）：它对孤立字母识别效果差。
调研确认 Moonshine Voice 提供 AlphanumericListener、spelling-CNN 与
MOONSHINE_FLAG_SPELLING_MODE，适合逐字符口述。需要在独立分支接入并实测。

## 决定

1. 新增项目内 `tools/moonshine/` sidecar：Python 直接调用 Moonshine
   English streaming 模型（默认 `small-streaming`），用 `AlphanumericMatcher.classify_sequence` +
   连续字母兜底拆分产出字符序列；spelling-CNN 默认关闭（`MOONSHINE_SPELLING_MODE=0`，
   因为开启后连续字母行会被拼写融合截断成单字符），服务只监听 Compose 网络/回环
   `127.0.0.1:8768`。
2. **最瘦镜像**：`python:3.11-slim` 只装固定 wheel 依赖（moonshine-voice、
   platformdirs、websockets），wheels 由宿主 `download-deps.sh` 预下载到
   gitignored `tools/moonshine/wheels/`；模型由宿主 `download-model.sh` 下载到
   gitignored `tools/moonshine/models/`；`server.py` 与模型由 Compose 只读挂载，
   改代码/模型只需 `docker compose restart moonshine`。
3. 服务兼容现有 Vosk WebSocket 协议（`start`/`started`、二进制 16k PCM16LE、
   `final`、`stop`/`stopped`），并额外发送 `{type:'letter', letter}`；
   一条文本行可解析出多个连续字母（`A b c` / `Abcde`），按最长公共前缀增量
   逐字符发送（默认消费 `LineTextChanged` + `LineCompleted`，单个字母说完即可
   尽快显示；`MOONSHINE_LINE_COMPLETED_ONLY=1` 可退回整行完成）；单字母仍可识别，
   字母由 `AlphanumericMatcher` 识别。
4. 同源代理 `/moonshine/asr`、`/moonshine/health`；前端默认使用 Moonshine，
   页面加 `?voice=vosk` 可回退 Vosk；不改题型判定、不写学习状态。
5. 延迟调参：`transcription_interval=0.2`、`return_audio_data=false`、
   `decode_incomplete_lines=true`、`use_speculative_decoding=true`，浏览器
   `ScriptProcessor` 降到 1024 samples（约 64ms）；`vad_threshold` 可通过
   `MOONSHINE_VAD_THRESHOLD` 调整。模型支持通过 `MOONSHINE_MODEL_ARCH`
   切换 `tiny-streaming` / `small-streaming` / `medium-streaming`，由
   `download-model.sh` 按同名环境变量下载对应目录。
6. 模型对比默认改为 `small-streaming`，可在 small / medium 间通过环境变量切换；
   small 与 medium 模型已由宿主下载到 gitignored `tools/moonshine/models/`。

## 验证

- 真人 12.2 秒录音通过容器 `/moonshine/asr` 流式输出 `c l b o m`；
- Chrome 假麦克风 + `?voice=moonshine`：T-CLOZE 说 `F` → 输入框 `f`；
- 连续口述测试：`A B C` → `abc`、`A B C D E` → `abcde`（不再要求每字母停顿）；
- 增量测试：浏览器假麦克风连续 `A B C` 时逐字母 final 到达并填入 `abc`；
- 参数默认：transcription_interval=0.2s、浏览器音频块 1024 samples（约 64ms），
  首个字母事件实测约 0.7s 内到达（含模型启动/预热；后续字母随更新到达）；
- `/moonshine/health` 返回 `service: moonshine-letters`；镜像约 294MB（不含模型，
  模型在宿主挂载）；`--phase=p14` 通过。

## 后果 / 限制

- 默认使用 small-streaming Moonshine；可用环境变量切 medium/tiny，或
  `?voice=vosk` 回退旧 Vosk。小模型对儿童字母口述的准确率仍需更多真人样本评估。
- 服务不提供 partial；每个字符以 `final` 发给前端，沿用现有单字符校验。
- KWS 的清理记录见 ADR-0066 与 `docs/LETTER_RECOGNITION_RESEARCH.md`。
