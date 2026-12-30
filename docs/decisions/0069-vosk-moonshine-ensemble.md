# ADR-0069：Vosk + Moonshine 聚合语音后端

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：DESIGN §2.1 语音输入、R-VOICE-11
- 相关文件/服务：`tools/ensemble/**`、`docker-compose.yml`、`tools/serve.mjs`、`VoiceAdapter.js`、`VoiceController.js`、`PracticeScreen.js`

## 背景

Vosk 与 Moonshine 都已接入，单引擎各有识别优势和差异；放在 X1 Tablet 后
两个 sidecar 都在同一台机器运行。用户希望把两个引擎聚合使用，提升单字母/
整词识别覆盖，同时保留单独回退能力。

## 决定

1. 新增 `tools/ensemble/app/server.py` 聚合 sidecar：浏览器只连
   `/ensemble/asr`；服务端把同一份 16k PCM16LE 音频同时发给
   `vosk`（`:8767`）和 `moonshine`（`:8768`），把两边的 `partial` / `final`
   合并回同一个 WebSocket。
2. Compose 新增 `ensemble` 服务（`spellwell-ensemble`，端口
   `127.0.0.1:8769`，复用 `spellwell-moonshine:local` 镜像，代码只读挂载
   `./tools/ensemble/app:/app/ensemble:ro`）；`/ensemble/health` 只有两个
   上游都健康才返回 200 + `status: ok`。
3. `tools/serve.mjs` 增加 `/ensemble/asr`、`/ensemble/health` 同源代理；
   `VoiceAdapter` 增加 `backend: 'ensemble'` 并作为默认；`VoiceController` 默认
   `ensemble`；`PracticeScreen` 默认 `ensemble`，可用 `?voice=vosk` 或
   `?voice=moonshine` 单独回退。前端现有的“只接受目标当前位置字母”规则继续
   过滤重复/错误字母；服务端只合并事件，不判定答案。
4. 聚合服务不存储状态、不改题型判定；上游健康检查要求两个引擎都在线，
   避免只启动一半时无法开始录音。

## 验证

- 在 X1 Tablet 部署后通过 `http://127.0.0.1:4173/ensemble/health` 检查两个
  上游均为 `ok`；
- 通过 `/ensemble/asr` 用真人 12.2 秒录音测试，同时收到 Vosk 与 Moonshine
  的 `final` 事件（两个 `source` 均有结果），`/partial` 正常转发；
- 通过 SSH 本地端口转发在 Chromium 中打开默认 `http://127.0.0.1:4273/`，
  假麦克风说 `F`，T-CLOZE 输入框得到 `f`，证明默认路径走聚合后端；
- `--phase=p14` 通过。

## 后果

- 默认每次会话同时连接 Vosk 与 Moonshine，识别负载和 WebSocket 会话数增加，
  但 X1 Tablet 当前 8 线程 CPU 可同时承载；单引擎仍可通过 URL 参数对照；
- 两个引擎可能给出不同/重复字母，前端只接受期待位置字母，错误/重复被忽略；
- 聚合 sidecar 依赖 `spellwell-moonshine:local` 镜像（含 Python websockets），
  代码不打包，改聚合逻辑只需重启 `ensemble` 容器。
