# P14 语音输入部署与验收记录

**更新：2026-12-30**

## 当前部署：X1 Tablet 整站（2026-12-30）

- X1 Tablet（tailnet `100.66.66.249`，LAN `192.168.1.104`）的
  `/home/dr/workspace/spellwell` 运行完整 Compose：`spellwell` 4173、
  `spellwell-vosk` 127.0.0.1:8767、`spellwell-moonshine` 127.0.0.1:8768、
  `spellwell-ensemble` 127.0.0.1:8769。当前 X1 运行 Moonshine
  `medium-streaming`，前端默认走 Vosk + Moonshine 聚合 `/ensemble/asr`；
  仓库 compose 默认 Moonshine `small-streaming`。
- serverhome nginx：`spellwell` / `spellwell.local` → `100.66.66.249:4173`；
  fa nginx：`spellwell.fa.z-core.cn` → `192.168.1.104:4173`；
  dewfor nginx：`wx.z-core.cn` 的 `/en`、`/en/...`、`/vosk/health`、
  `/vosk/asr` → **302 跳转到 `https://spellwell.fa.z-core.cn`**
  （由 EdgeOne→fa→X1 Tablet 承载，不再反代，后续不再改 dewfor）。
- Moonshine 起始首字优化（ADR-0070）：VoiceAdapter 在连接前缓存 1.5s 音频；
  Moonshine VAD 使用 threshold=0.45、window=0.3、lookbehind=12288。
- TTS 后语音恢复与 Vosk 先行（ADR-0071）：`speech.js` 轮询 synth 状态，
  end 丢失也能约 0.5s 恢复；ensemble 首个引擎 started 即放行音频。
- 逐字母拼写（ADR-0072）：Vosk/Moonshine 不再使用整词热词；错误识别字母在答案输入框内
  以警示色+图标显示，正确字母到来后清除替换（ADR-0073）。
- Helix 上的旧 SpellWell 三个容器、Compose 网络和 `spellwell-vosk:local`、
  `spellwell-moonshine:local` 镜像已清理；Helix 工作区源码/模型保留用于开发。
- 验证：`/ensemble/health` 两个上游均 ok；serverhome/fa 的 `/moonshine/health` 返回 X1 的 `moonshine-letters`；
  `https://wx.z-core.cn/en/`、`/en/admin`、`/vosk/health` 均 302 到
  `spellwell.fa.z-core.cn`，跟随跳转后首页/后台 HTTP 200。

## 公网发布与 Helix 迁移（2026-12-29，历史）

- `wx.z-core.cn` 解除冻结，公网发布 `r14-13`（dewfor `~/workspace/amberHomework/en`，
  发布前保留 `en-backup-r14-12-*.tgz`）；公网 `/vosk/health`、`/vosk/asr` 由 dewfor
  nginx 反代到 Helix `100.66.66.102:4173`，再走项目内 `vosk` 容器。
- Tailnet `spellwell.z-core.cn` 的 serverhome nginx 上游从 x1tablet `100.66.66.249:4173`
  改为 Helix `100.66.66.102:4173`；Helix 运行 `spellwell` + `spellwell-vosk` 容器。
- 最后一步删除 x1tablet 原项目目录并停止旧容器（之后本会话工作目录失效）。

## Vosk 实验分支（2026-12-29，已部署 tailnet）

- 分支：SpellWell `feat/p14-voice-vosk`；**本项目已移除 FunASR 实现与回退**，语音只走
  项目内 `tools/vosk/` sidecar（Compose 的 `vosk` 服务）。
- 服务：`/vosk/asr`、`/vosk/health`，默认端口 8767；模型放在
  `tools/vosk/models/vosk-model-small-en-us-0.15`（已 gitignore，需要下载）；依赖
  `vosk==0.3.45`。本次未构建/启动生产 `vosk` 容器、未部署生产模型、未重启生产。
- 客户端只调用 Vosk；Vosk 服务不可用时语音进入 error，不再回退旧 `/asr`。
- 部署完成（2026-12-29）：模型已放到 `tools/vosk/models/vosk-model-small-en-us-0.15`
  （gitignore），`docker compose build vosk` 构建 `spellwell-vosk:local`；x1tablet 上
  `docker compose up -d vosk` 启动 sidecar 并重建 `spellwell`。`/vosk/health` 返回
  `{"status":"ok","service":"vosk-letters","model_loaded":true,...}`（HTTP 200）。
- 生产真实链路：`https://spellwell.z-core.cn` 上 Chrome 假麦克风成人 `b` 输出
  `interim b` → T-TYPE `b`（partial 即填）；T-SEQUENCE 连续字母用模拟 Vosk 验证。
  2026-12-29 进一步改为 grammar 仅 26 字母 + `[unk]`、逐字母流式校验，并重建 Vosk sidecar；
  不再支持一次说整词直接完成。
- `wx.z-core.cn` 仍冻结在 `r14-11`，没有增加任何 ASR/语音反代。
- 2026-12-29 后续修复（ADR-0065）：grammar 恢复受限整词（目标词/多字母单位/可见选项），
  客户端仍拆成单字符流逐字符校验，因此说整词（如 `fish`）也会立即填入；文本输入不依赖
  输入框焦点；T-SEGMENT 接入语音单位流。本地真实 Vosk + Chrome 假麦克风验证
  `fish` → T-CLOZE `fish`（焦点在/不在输入框）与 T-SEGMENT 间隙 1、2 判对。
  `docker-compose.yml` 已把 `./tools/vosk` 只读挂载到 `/app`：本地 sidecar 已用挂载代码
  重启验证（`grammar=["fish"]` 返回 partial `fish`），改 Python 只需
  `docker compose up -d --force-recreate vosk`，不再重建镜像；生产生效仍需部署静态文件并同步
  更新目标主机上的 compose 挂载配置。
- 2026-12-30 实验：letter-KWS 已放弃并清理（ADR-0066）；`feat/p14-moonshine`
  新增 `tools/moonshine`（English tiny-streaming + `spelling_cnn.ort` +
  AlphanumericListener），端口 8768，同源 `/moonshine/asr`、`/moonshine/health`；
  当时前端默认使用 Moonshine（现已由 ADR-0069 聚合取代），`?voice=vosk` 可回退。真实 12.2 秒录音容器输出
  `c,l,b,o,m`；Chrome 假麦克风 `F` → T-CLOZE `f`。

> 下面“当前状态/FunASR 网关”等章节是 2026-12-28 FunASR 旧方案的部署记录，
> 当前 `feat/p14-voice-vosk` 分支已不再使用 FunASR；保留作为历史与回退参考。

## 当前状态

- FunASR 网关已重启（`docker compose restart funasr`），只加载新 `app/`；
  `/asr?language=en` 经 `funasr.z-core.cn` 返回 `B.`，默认 `/asr` 仍按 zh 返回 `B。`，
  `/v2/health` 正常。
- SpellWell 后端已重建并配置为走 `funasr.z-core.cn`：
  `docker-compose.yml` 的 `ASR_LEGACY_URL=ws://funasr.z-core.cn/asr?language=en`，
  `ASR_LEGACY_HEALTH_URL=http://funasr.z-core.cn/health`，
  `ASR_WS_URL=ws://funasr.z-core.cn/v2/asr`，`ASR_HEALTH_URL=http://funasr.z-core.cn/v2/health`。
- 经 `http://spellwell.z-core.cn` 验证：`/health`、`/v2/health` 正常；
  Python WebSocket 客户端经后端 `/asr?language=en` 收到 `B.`。
- **`wx.z-core.cn` 未增加 `/asr`、`/health` 或任何 ASR 反代**；该站继续保持静态发布，
  不把共享 ASR 暴露到公网。
- **wx 生产冻结（2026-12-28 晚）**：核对 `wx.z-core.cn/en` 仍为 `r14-11`
  （2026-12-24，语音输入之前），无 VoiceController/VoiceAdapter；未运行
  `tools/release.mjs` 向其发布 P14。后续安全访问方案见 `docs/WX_FUNASR_ACCESS.md`。
- serverhome 已安装 `*.z-core.cn` wildcard 证书；**通配 A 记录保持
  `100.66.66.203`（tailnet）**，`spellwell` 的临时 A 记录已删除。节点级 Tailscale
  Serve 的 443 映射已关闭（`tailscale serve --https=443 off`），nginx 容器已重建并
  绑定 `100.66.66.203:443`；`https://spellwell.z-core.cn` 经真实通配 DNS 校验通过，
  生产真实音频 E2E 通过。Tailscale Services（`svc:*`）仍保留，不占用该节点 443。

### 2026-12-28 生产复测补记（用户反馈“完全没识别出来”后）

- 核对生产：`/health`、`/v2/health` 正常；Chrome（真实 DNS `spellwell.z-core.cn`，
  假麦克风播放成人 `en-us-b` 真人录音）走 `wss://spellwell.z-core.cn/asr?language=en`
  收到 `B.`，T-TYPE 输入框得到字母 `b`；整词 `book` 录音也得到 `book` 并自动提交。
  用 Flite 合成的孤立 `B` 会被旧 `/asr` 听成 `He`/`E`，这是识别质量问题，不是链路
  断掉。
- 发现并修复三个移动端/真实浏览器隐患：
  1. `VoiceAdapter.primeAudio()` 在点击手势内先创建并 `resume()` AudioContext，避免
     iOS/Safari 在权限弹窗后拒绝晚创建的音频上下文；`start()` 复用同一个上下文。
  2. `getUserMedia` 的 `channelCount`/`sampleRate` 从精确值改为 `{ideal: ...}`，
     避免部分移动浏览器报 `OverconstrainedError`。
  3. `speech.js` 增加 TTS 看门狗（最长 2—20 秒）并在 `synth.speak` 抛错时复位；
     移动端/后台标签不触发 `end`/`error` 时，语音不会永远停在“被朗读暂停”状态。
- 补充单测：`p14` 门禁 **418 passed**；另用“永不出声的 TTS”模拟确认语音仍能恢复并
  写入答案。
- 仍待确认：用户实际设备/浏览器、出问题时的按钮状态（Connecting/Listening/
  Heard/Voice error）以及所在题型（T-SEQUENCE/T-FILL 需要逐块念，T-TYPE 等键盘
  题型才接受整词）。这些信息决定是否还有设备侧问题。

## 架构

```
浏览器（https://spellwell.z-core.cn，安全上下文）
  → spellwell.z-core.cn（SpellWell 后端同源 /asr、/health）
  → tools/serve.mjs 反代
  → funasr.z-core.cn（旧 /asr?language=en 或可选 /v2/asr）
  → FunASR 网关
```

前端不直连内网 ASR；所有 ASR 请求由 SpellWell 后端同源转发。

## 1. FunASR 网关（x1tablet）

改动：`app/runtime_proxy.py`（可选 `?profile=letters`）、`app/engine.py`、
`app/session.py`、`app/server.py`（旧 `/asr` 可选 `language` 参数）；Runtime 不改；
不带 `language` 与默认 `/v2/asr` 行为不变。

```bash
cd ~/workspace/funASR.docker
docker compose restart funasr
curl -sS http://funasr.z-core.cn/health
curl -sS http://funasr.z-core.cn/v2/health
```

验证：

- `ws://funasr.z-core.cn/asr?language=en` 对成人 `B` 样本返回 `B.`；
- `ws://funasr.z-core.cn/asr`（不带参数）仍按 `ASR_LANGUAGE=zh` 工作；
- 旧客户端 `script-practicing` 的一次真实识别无回归；
- `?profile=letters` 只做字符白名单清洗。

回滚：恢复旧 `app/` 文件（或切回改动前提交）后再次
`docker compose restart funasr`。

## 2. SpellWell 后端（x1tablet）

`tools/serve.mjs` 已实现同源 `/asr`、`/health`、`/v2/asr`、`/v2/health` 转发。
生产环境变量在项目 `docker-compose.yml` 中，上游统一走 `funasr.z-core.cn`。

```bash
cd ~/workspace/spellwell
docker compose up -d
docker inspect spellwell --format '{{json .Config.Env}}'
curl -sS http://spellwell.z-core.cn/health
curl -sS http://spellwell.z-core.cn/v2/health
```

WebSocket 验证（应返回 `B.`）：

```bash
/home/dr/workspace/pipecat/.venv/bin/python /tmp/sw-v0/run_legacy_asr.py \
  /tmp/sw-v0/human/b.pcm --url 'ws://spellwell.z-core.cn/asr?language=en'
```

回滚：把 `docker-compose.yml` 中的 ASR 上游恢复为旧值（内网 IP 或上一版配置）并
`docker compose up -d`。SpellWell 容器只读挂载工作区，代码回退同样通过恢复文件完成。

## 3. 生产链路验收

### 已做

- 生产 FunASR 网关重启后，HTTP 健康检查与 Python WebSocket 直连通过。
- 经 SpellWell 后端 `/asr?language=en` 的 Python WebSocket 得到 `B.`。
- 本地真实音频 E2E 与生产后端 WebSocket/健康检查通过；Chrome 加测试用 host-resolver
  指向 `192.168.1.202` 时 HTTPS 证书与链路也通过（历史验证，不是当前方案）。
- 当前方案：通配 A `100.66.66.203` → serverhome nginx（`100.66.66.203:443`）→
  SpellWell 后端；Chrome 假麦克风 `B` → T-TYPE 输入得到 `b`（实际 DNS，无 host 覆盖）。

### 待做（在安全上下文站点上）

1. 打开 SpellWell 页面，开始练习；Voice 在 Sound 旁，初始 `Voice off`。
2. 开启并允许麦克风：`Connecting`→`Listening`；开始提示音正常。
3. 念字母/整词/选项：T-TYPE 等键盘题型一次只写入白名单字符；完整正确拼写/整词自动判对；
   选项/字母块题型念完整选项可选中；错误内容不进入输入。
4. 朗读期间不把 TTS 识别进答案；识别结束有提示音；提示音不跟随静音。
5. 换题保持开关；关闭、页面隐藏/后台、离开页面释放麦克风；刷新按缓存恢复。
6. 断网/重启 FunASR/占满路由时显示 Retry/Error 并恢复。
7. 旧 `/asr` 客户端（script-practicing）回归通过。

## 4. 已知限制与后续

- **`*.z-core.cn` 通配 A 记录必须保持 `100.66.66.203`（tailnet）**，不得改成 LAN IP；
  不为单个子域加 LAN A 记录。节点级 Tailscale Serve 443 已关闭，nginx 绑定
  `100.66.66.203:443`；`https://spellwell.z-core.cn` 已可用。Tailscale Services
  （`svc:*`）仍在各自 Service VIP 上运行，不受影响。公网 `wx.z-core.cn` 仍不提供 ASR。
- serverhome nginx 的 `run.sh` 已加预检守卫（2026-12-28）：若 `nginx` 容器正在运行，
  直接 `docker exec nginx nginx -t` 检测已经 bind mount 进来的候选配置；失败直接退出，
  **不会停/删现有 nginx**；通过后才进入原来的 stop/rm/start 流程（不额外启动临时容器）。
  守卫只安装并做过 `nginx -t` 验证，没有借此重建 nginx。此前 `listen 443 ssl` 与旧明文
  `listen 443` 冲突曾导致 nginx 重启循环，已由修复方移除 `11-tailscale-site.conf`
  的明文 443 行并恢复。
- V0 样本仍以成人为主；`c` 在部分 VAD 切片下会被识别成 `s`，需真机/儿童样本复测。
- SenseVoice 旧 `/asr` 不支持热词；`/v2/asr` 当前 LM 关闭；热词等迁移后再评估。
- 旧 `/asr` 的 WebSocket 协议后续迁移到官方 C++ Runtime；**本阶段不替换**。
- `ScriptProcessorNode` 当前会产生浏览器弃用警告，功能正常；后续可评估 AudioWorklet。
