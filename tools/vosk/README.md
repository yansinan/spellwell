# SpellWell Vosk sidecar

本项目自带的受限词表字母识别服务，**不再放在 `funASR.docker` 仓库**。

- WebSocket：`/vosk/asr`（同源代理后浏览器只看到 `wss://<站点>/vosk/asr`）
- 健康检查：`/vosk/health`
- 默认端口：`8767`，默认只监听 `127.0.0.1`；容器内由 Compose 网络访问。
- 协议：`start(stream_id, grammar)` → `ready`/`started` → 二进制 16k PCM16LE →
  `partial`（流式过程文本）→ `final` → `stop` → `stopped`；换题可发 `set_grammar`。
- grammar 固定含 26 个小写字母与 `[unk]`，并接受受限目标词/多字母单位/可见选项整词；
  客户端把识别结果拆成单字符流，按当前期待位置校验（ADR-0065）。

## 本地运行

```bash
# 模型约 40MB；下载到 tools/vosk/models/
tools/vosk/download-model.sh
# 若本机已有临时模型：
# VOSK_MODEL_DIR=/tmp/vosk-model/vosk-model-small-en-us-0.15

/home/dr/workspace/pipecat/.venv/bin/python tools/vosk/server.py
# HTTP: http://127.0.0.1:8767/vosk/health
```

测试（Python 单测，不依赖 Node 门禁）：

```bash
cd tools/vosk
PYTHONPATH=. /home/dr/workspace/pipecat/.venv/bin/python -m unittest test_vosk.py
```

Node 开发服务器需要把 `/vosk` 代理指向该服务：

```bash
ASR_VOSK_URL=ws://127.0.0.1:8767/vosk/asr \
ASR_VOSK_HEALTH_URL=http://127.0.0.1:8767/vosk/health \
node tools/serve.mjs
```

## Docker Compose

根 `docker-compose.yml` 的 `vosk` 服务构建本目录，并把
`tools/vosk/models` 只读挂载到 `/app/models`；`spellwell` 通过服务名
`ws://vosk:8767/vosk/asr` 访问。生产部署前需先完成模型下载和
`spellwell.z-core.cn` 的验收；`wx.z-core.cn` 仍保持冻结。

## 资源与安全

- 模型：`vosk-model-small-en-us-0.15`（Apache 2.0，约 40MB）。
- 单会话 PCM16 16k；音频不上传第三方，服务只在 SpellWell 后端/tailnet 内。
- `VOSK_MAX_SESSIONS`（默认 8）、`VOSK_MAX_SESSION_SECONDS`（默认 900）。
- 不在浏览器直接暴露服务端口；生产只经同源代理；`wx.z-core.cn` 不接 ASR。
