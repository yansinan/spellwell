---
name: spellwell-release
description: SpellWell 日常常用操作与发布：本地预览、测试门禁、语音 sidecar 挂载与重启、日志排查，以及用一条命令完成提交、推送、生产部署与线上校验。用户要求开发验证、排查语音服务、提交/推送/上线/发版时使用，不要手敲 ssh/scp 或逐条 git 命令。
---

# SpellWell 常用操作与发布技能

适用于本仓库的日常开发验证、语音 sidecar 运维，以及提交、推送与生产发布。
优先调用仓库脚本 / `tools/release.mjs`，不要手工拼 `ssh`/`scp`/`git push` 命令。

## 日常开发

```bash
# 本地预览（必须 HTTP；默认 4173）
node tools/serve.mjs
# → http://127.0.0.1:4173

# 阶段门禁（当前 P14；改动后先跑）
node tests/runTests.js --phase=p14
node tests/runTests.js --phase=p0   # 改文档版本/追溯矩阵时也要跑
```

- 系统 PATH 无 `node` 时使用实际可执行文件路径（当前主机常用 `/home/dr/.hermes/node/bin/node`）。
- 改完代码后 grep 目标文件确认新代码在、旧代码已删；按 `AGENTS.md` 同步 `TRACEABILITY` / `CHANGELOG` / ADR / DESIGN。
- 学习端界面不出现中文；不新增依赖、不引入构建工具；内容改动才需要 bump `CLEAN_VERSION`。

## Docker / 语音 sidecar

- `spellwell` 与 `vosk` 都把宿主代码只读 bind mount 到 `/app`：
  - 改 `src/**`、`styles/**`、`tools/serve.mjs`：刷新浏览器即可，无需重建容器；如改服务端代理配置，重启 `spellwell` 容器。
  - 改 `tools/vosk/server.py` / `vosk_service.py`：**只需重启容器**，不重建镜像：
    ```bash
    docker compose up -d --force-recreate vosk   # 或 docker compose restart vosk
    ```
  - 只有 `tools/vosk/Dockerfile` / `requirements.txt` 依赖变化时才需要 `docker compose build vosk`。
- 模型在宿主 `tools/vosk/models/vosk-model-small-en-us-0.15`（gitignore），随 `/app` 只读挂载。
- 实验 Moonshine sidecar（`feat/p14-moonshine` 分支）：`./tools/moonshine/app:/app/src:ro`
  与 `./tools/moonshine/models:/app/models:ro` 挂载；依赖 wheel 由
  `tools/moonshine/download-deps.sh` 预下载（gitignore），模型由 `download-model.sh` 下载；
  改 server.py/模型只需 `docker compose restart moonshine`，仅 Dockerfile 变化才 build。
  端口 `127.0.0.1:8768`，同源 `/moonshine/asr`、`/moonshine/health`；
  `spellwell-ensemble` 聚合服务（127.0.0.1:8769，`/ensemble/asr`、`/ensemble/health`）
  同时使用 Vosk + Moonshine；前端默认聚合，`?voice=vosk` / `?voice=moonshine` 单独对照；
  用 `MOONSHINE_MODEL_ARCH` 切模型；Moonshine 起始首字优化见 ADR-0070（前端 1.5s prebuffer + VAD 0.45/0.3/12288）；TTS 状态轮询与 ensemble Vosk 先行见 ADR-0071；单词朗读缓存见 ADR-0076（`/tts/word` 经 Easy TTS，需 spellwell 容器能访问 100.66.66.102:4011）；共享 AudioContext/手势解锁/语音状态图标见 ADR-0077；TTS/ASR 状态机、朗读期间忽略语音结果见 ADR-0078；只暂停 ASR 发送、新题输入区灰化见 ADR-0079；下一题音频预取与图标状态见 ADR-0080；TTS 静音裁剪与 paused 语音状态见 ADR-0081；音量驱动波形见 ADR-0082；答对逐字母复述与顶部操作行复用见 ADR-0083；单条 TTS 拼读音频 `/tts/spell` 见 ADR-0084（改 serve.mjs 需重建/重启 spellwell 容器）；手机单屏/开始按钮合并/翻译拼音见 ADR-0085；触屏整页拖动锁定/音标位置/拼读 80% 语速 `TTS_SPELL_RATE=-20` 见 ADR-0086（改 serve.mjs 需重建/重启 spellwell）；朗读结束 300ms ASR 守卫与不可用隐藏语音按钮见 ADR-0093；学期块折叠收缩与共享滚动见 ADR-0087；iOS 动态视口 100dvh/safe-area 见 ADR-0088；单元进度/自动勾选门槛/Unit N 见 ADR-0089；自动带下一新单元按未掌握单元总词数门槛见 ADR-0090；PWA standalone/主屏幕图标见 ADR-0091（deploy-en 必须带上 icons 与 manifest.webmanifest）。
- 健康检查与排查：
  ```bash
  curl -s http://127.0.0.1:8767/vosk/health
  curl -s http://127.0.0.1:4173/vosk/health
  docker logs --tail 100 spellwell-vosk
  docker logs --tail 100 spellwell
```
- 当前整站运行在 X1 Tablet（`100.66.66.249:4173`），X1 的 `/home/dr/workspace/spellwell`
  同时保留源码与模型；Helix 上旧 SpellWell 容器和自定义镜像已清理（工作区源码仍保留）。
  serverhome/fa nginx 反代均指向 X1 Tablet；dewfor 公网 `wx.z-core.cn` 的 `/en`
  与 `/vosk` 只做 302 跳转到 `spellwell.fa.z-core.cn`，以后不再改 dewfor。
- Vosk grammar：只含 26 字母 + `[unk]`；客户端整词/单位/选项会被忽略，只做逐字母拼写（ADR-0072）。
  Moonshine 不把普通整词拆成字母；错误字母直接显示在文本输入框值内并以警示色区分，
  正确字母到来后替换；T-SEQUENCE/T-FILL/T-SEGMENT 的错误字母显示在答案槽位；600ms hold 且 ensemble 只显示 Moonshine 错误（ADR-0073/0075）；iOS TTS 后重建麦克风采集
  （ADR-0074），播放按钮按 speech 状态恢复。
- 浏览器验证可用 Chromium 假麦克风 + 真实 Vosk：`--use-fake-device-for-media-stream
  --use-fake-ui-for-media-stream --use-file-for-fake-audio-capture=<16k mono wav>`；
  测试临时文件/容器用完即删，不要留在生产目录。

## 发布前

- 先看 `git status --short`，确认改动范围；按 `AGENTS.md` 同步 `CHANGELOG.md` / `TRACEABILITY.md` / ADR。
- 提交说明写清对应 R-*、门禁与已知限制。
- 生产目标：`https://wx.z-core.cn/en/`（dewfor `~/workspace/amberHomework/en`）；x1tablet 的 `spellwell` 容器通过 bind mount 直接使用当前工作区。
- 通常只改动应用代码/文档；`--release` 自动递增 `r14-N`，不要手改远端 `en/index.html`。

## 一条命令

```bash
# 门禁 → 提交（-m 必填）→ 推送 GitHub → 备份 → 部署生产 → 校验线上
node tools/release.mjs release -m "fix(ui): 提交说明"

# 分步
node tools/release.mjs commit -m "fix(ui): 提交说明"   # 只跑门禁并提交
node tools/release.mjs push                           # 只推送 origin/main
node tools/release.mjs deploy                         # 只部署（自动递增版本）
node tools/release.mjs deploy --release r14-13        # 指定版本
node tools/release.mjs release -m "..." --dry-run     # 只演练，不改动
```

## 脚本行为与注意

- 门禁固定跑 `node tests/runTests.js --phase=p14`；失败会阻止提交/部署。可用 `--no-gate` 跳过（不建议）。
- `commit` 使用 `git add -A` 提交当前工作区全部改动；未提供 `-m` 且有改动时失败。
- `push` 先试 HTTPS；本机无 HTTPS 凭据时自动改用 GitHub SSH，并在需要时加 `ssh -F /dev/null` 绕过本机损坏的 `/etc/ssh/ssh_config.d` 权限问题。若 SSH 主机密钥未知，先确认 `~/.ssh/known_hosts`，或传 `--ssh-config <path>` / 设置 `SPELLWELL_SSH_CONFIG`。
- `deploy`/`release` 只允许在 `main` 分支且工作区干净时执行；部署前自动在 dewfor 生成 `en-backup-<旧版本>-<时间戳>.tgz`，随后运行 `tools/deploy-en.mjs` 并校验线上 base、`practice.css?v=<release>` 与版本化入口 `/en/<release>/`。
- 部署失败会保留远端备份路径；回滚时在 dewfor `~/workspace/amberHomework` 解压对应 `en-backup-*.tgz` 覆盖 `en/`（需用户确认后再执行）。
- 脚本不会自动改 `CHANGELOG.md` 或创建 release commit 后的文档提交；发布记录请在 `release` 前写好，或部署后单独补文档提交并运行 `push`。
- 生产发布输出以 `==` 开头；失败以非零退出码结束，不要忽略。
