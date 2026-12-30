# SpellWell Moonshine sidecar（实验分支）

基于 [Moonshine Voice](https://github.com/moonshine-ai/moonshine) 的英文
逐字母口述实验服务，替代已放弃的 sherpa-onnx KWS 方案。

- 模型：English `small-streaming`（默认，约 137MB）+ `spelling_cnn.ort`；
  也可切换 `tiny-streaming` / `medium-streaming`；模型不提交，由
  `download-model.sh` 按 `MOONSHINE_MODEL_ARCH` 下载到 `tools/moonshine/models/`。
- 依赖：`moonshine-voice==0.1.6` + `platformdirs` + `websockets`；镜像基于
  `python:3.11-slim`，只装依赖；`app/server.py` 与 `models/` 由 Compose 只读挂载。
- 端口：`127.0.0.1:8768`；同源代理 `/moonshine/asr`、`/moonshine/health`。
- 协议兼容现有 Vosk adapter：`start` → `started` → 二进制 16k PCM16LE →
  `final`（小写单字母）→ `stop` → `stopped`；同时输出 `{type:'letter'}`。
- 识别链路：Moonshine `Transcriber` + `AlphanumericMatcher.classify_sequence`；
  一行可以包含多个单字母/字母名（如 `A b c`），服务端拆成多个 `final`
  发给前端；普通多字母单词（如 `Desk`）不再拆分，避免把整词当成热词/识别对象。
  默认关闭 `MOONSHINE_FLAG_SPELLING_MODE`（它会将连续字母行截断成首字母），
  单字母仍可识别。需要试 spelling 融合时设置 `MOONSHINE_SPELLING_MODE=1`。
- 默认消费 `LineTextChanged` + `LineCompleted`，按最长公共前缀增量发送新增字母，
  说完一个字母即可尽快显示；Moonshine 中间结果可能回改，错误字母由前端
  “只接受目标当前位置”过滤。若只想整行完成后再发，设置
  `MOONSHINE_LINE_COMPLETED_ONLY=1`。
- 可调参数：`MOONSHINE_MODEL_ARCH`（`tiny-streaming` / `small-streaming` /
  `medium-streaming`，需先用同名环境变量跑 `download-model.sh`）、
  `MOONSHINE_TRANSCRIPTION_INTERVAL`（默认 0.2）、`MOONSHINE_VAD_THRESHOLD`
  （默认 0.45）、`MOONSHINE_VAD_WINDOW_DURATION`（默认 0.3）、
  `MOONSHINE_VAD_LOOK_BEHIND_SAMPLES`（默认 12288，约 0.77s）；后两项让
  VAD 更早检测到说话起点并向前回补更多音频，改善第一个字母被截掉的问题。
  浏览器音频块为 1024 samples（约 64ms）；前端在连接 `started` 前缓存最多 1.5s 音频并在连接后补发，改善开口第一个字母丢失。

## 使用

```bash
tools/moonshine/download-deps.sh    # 宿主预下载固定 wheel（不提交）
tools/moonshine/download-model.sh   # 宿主下载模型（不提交）
docker compose build moonshine
docker compose up -d moonshine
```

改 `server.py`（挂载在 `/app/src`）后只需 `docker compose restart moonshine`；
模型目录变化也只需重启，不重建镜像。只有 `Dockerfile` 依赖变化才 build。

切换 small / medium 做对比：

```bash
MOONSHINE_MODEL_ARCH=small-streaming docker compose up -d --force-recreate moonshine
MOONSHINE_MODEL_ARCH=medium-streaming docker compose up -d --force-recreate moonshine
```

前端默认使用 Vosk + Moonshine 聚合后端；URL 加 `?voice=moonshine` 可单独使用本服务做对照。

本地无需容器时：

```bash
MOONSHINE_MODEL_DIR=$PWD/tools/moonshine/models/tiny-streaming-en \
MOONSHINE_PORT=8768 \
PYTHONPATH=... python3 tools/moonshine/app/server.py
```

## 当前实测

- 真人 12.2 秒录音（“字母/单词”测试）在 `tiny-streaming` + spelling 模式下
  输出 `c l b o m`；非 spelling 行输出更接近自然句子但含噪声。
- 单字母识别质量与小模型大小/录音有关，需用更多儿童样本对比 Vosk；
  当前只作为实验分支，不替换默认 Vosk。
