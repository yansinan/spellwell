# ADR-0064：公网 wx 启用 Vosk 语音并迁移到 Helix

- 状态：Accepted
- 日期：2026-12-29
- 影响条款：DESIGN §2.1 语音输入、发布与部署
- 相关文件：`tools/release.mjs`、`docs/WX_FUNASR_ACCESS.md`、`docs/VOICE_DEPLOY.md`、ADR-0062、ADR-0063

## 背景

P14 Vosk 语音已在 tailnet `spellwell.z-core.cn` 验收通过，所有者明确要求：

1. 公网 `wx.z-core.cn` 可以发布使用；
2. 将 SpellWell 项目和容器从 x1tablet 迁移到 Helix（`100.66.66.102`）；
3. 先配置 Nginx（tailnet 生产端改指 Helix），最后再移动项目文件夹，以免当前会话中途失效。

此前 `tools/release.mjs` 对 wx 有冻结守卫（防止在无 ASR 访问方案时发布 P14）。现在所有者已批准公网发布。

## 决定

1. **公网 wx 发布 P14**：解除 `tools/release.mjs` 的 `assertWxFrozen` 守卫，按原发布脚本
   将 `main` 构建发布到 dewfor 的 `~/workspace/amberHomework/en`，保留旧版本备份。
2. **公网 ASR 路由**：在 dewfor nginx 的 `static-app.conf` 中精确增加
   `/vosk/health` 与 `/vosk/asr`，反代到 Helix 的 SpellWell 后端
   `100.66.66.102:4173`（再由后端转到项目内 `vosk` 容器）。只暴露 Vosk 字母服务，
   不暴露 FunASR；使用现有 `req_per_ip` 限流，不新增前端依赖。
3. **Tailnet 生产端迁移**：在 serverhome nginx 的 `00-http-common.conf` 中把
   `spellwell`/`spellwell.local` 上游由 `100.66.66.249:4173` 改为
   `100.66.66.102:4173`；确认 Helix 容器和真实语音链路后再停止 x1tablet 容器。
4. **项目迁移**：把 `/home/dr/workspace/spellwell` 完整复制到 Helix
   `~/workspace/spellwell`（含 git 仓库与 gitignore 的 Vosk 模型），构建/加载
   `spellwell-vosk:local` 并启动 Compose 服务；最终再删除 x1tablet 原项目目录
   （所有者将新开会话）。

## 后果

- 公网 wx 可直接使用单字母流式 Vosk 语音；公网 ASR 无应用级登录，依赖
  `req_per_ip` 限流与 Vosk 自身会话上限，属于所有者接受的可用性取舍。
- Tailnet 和公网都依赖 Helix 上的两个容器；x1tablet 只保留旧备份/镜像直到清理。
- 若 Helix 不可用，公网与 tailnet 语音都会失败；`/vosk` 路由可回退到
  serverhome 旧配置，但项目文件夹最终迁走后不再回退 x1。
