# SpellWell Vosk + Moonshine 聚合 sidecar

浏览器只连接 `/ensemble/asr`；本服务把同一份 16k PCM16LE 音频同时发给
Vosk 与 Moonshine，并把两边的 `partial`/`final` 合并回同一条 WebSocket。
前端现有的“只接受目标当前位置字母”规则会过滤重复/错误字母，两个引擎的结果
可以互补。

- 端口：`127.0.0.1:8769`
- 入口：`/ensemble/asr`、`/ensemble/health`
- 复用 `spellwell-moonshine:local` 镜像（已包含 `websockets`），代码由
  Compose 只读挂载：`tools/ensemble/app -> /app/ensemble:ro`
- 上游：`VOSK_ASR_URL` / `MOONSHINE_ASR_URL`（默认 Compose 服务名）
- `/ensemble/health` 只有两个上游都健康才返回 200 + `status: ok`
- 任一个引擎 `started` 即向浏览器放行音频（通常 Vosk 先就绪）；两个上游仍都接收同一份音频
- 前端默认后端为 `ensemble`；调试时可用 `?voice=vosk` / `?voice=moonshine`
  单独回退到某一个引擎。
