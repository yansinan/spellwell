# ADR-0068：SpellWell 整站迁回 X1 Tablet

- 状态：Accepted
- 日期：2026-12-30
- 影响：运行部署拓扑（不改变 DESIGN 的产品行为）
- 相关文件/主机：X1 Tablet `/home/dr/workspace/spellwell`、serverhome nginx、fa nginx、dewfor nginx、Helix 旧 SpellWell 容器

## 背景

Helix 上运行 `spellwell` + `spellwell-vosk` + `spellwell-moonshine` 时，语音识别链路
需要经过网络到 Helix；在 X1 Tablet 浏览器上使用 Moonshine 的延迟偏高，且 Helix 上
medium 模型实时处理会积压。用户要求把整个 SpellWell 放到 X1 Tablet，由 X1 Tablet
本机提供应用与 ASR，并把各 nginx 反代指向 X1 Tablet。

## 决定

1. X1 Tablet（tailnet `100.66.66.249`，LAN `192.168.1.104`）的
   `/home/dr/workspace/spellwell` 运行完整 Compose：`spellwell`（4173）、
   `spellwell-vosk`（127.0.0.1:8767）、`spellwell-moonshine`（127.0.0.1:8768）。
   当前运行模型为 `medium-streaming`；仓库 compose 默认仍为 `small-streaming`，可用
   `MOONSHINE_MODEL_ARCH` 切换。
2. serverhome nginx 的 `spellwell` / `spellwell.local` 上游改为
   `http://100.66.66.249:4173`；fa nginx 的 `spellwell.fa.z-core.cn` 上游改为
   `http://192.168.1.104:4173`。dewfor 公网 `wx.z-core.cn` 的 `/en`、`/vosk`
   不再反代或提供静态站，改为 **302 跳转到 `https://spellwell.fa.z-core.cn`**
   （由 EdgeOne→fa→X1 Tablet 承载），后续只改 fa/X1，不再改 dewfor，也避开
   dewfor 上的 SpellWell 流量。
3. 清理 Helix 上旧 SpellWell 部署：移除 `spellwell`/`spellwell-vosk`/
   `spellwell-moonshine` 容器、Compose 网络和 `spellwell-vosk:local`/
   `spellwell-moonshine:local` 镜像；保留 Helix 工作区源码、模型与共享
   `node:24-alpine`（`indexdb-snapshot-sync` 仍在用）。

## 验证

- serverhome：`Host: spellwell.z-core.cn` 的 `/moonshine/health` 返回 X1 的
  `moonshine-letters`，首页 HTTP 200；
- fa：`https://spellwell.fa.z-core.cn/moonshine/health` 返回 X1 的
  `moonshine-letters`，首页 HTTP 200（nginx 配置 `nginx -t` 后 reload）；
- dewfor：`/en`、`/en/`、`/en/admin`、`/en/admin/settings`、`/en/sync-setup`、
  `/vosk/health`、`/vosk/asr` 均 302 到 `https://spellwell.fa.z-core.cn/...`，
  跟随跳转后 `/en/admin` 等返回 200；
- X1 Tablet：`spellwell`、`spellwell-vosk`、`spellwell-moonshine` 均 healthy；
  同段 12.2 秒真实录音 X1 上 small/medium 均能实时处理，medium 约 3.2 核、
  约 709 MiB 内存，首个事件约 1.5 秒。

## 后果

- SpellWell 的应用和语音完全由 X1 Tablet 提供，浏览器在 X1 Tablet 本机使用
  `http://127.0.0.1:4173/` 时不再经过 Helix 网络；
- Helix 不再承担 SpellWell 运行时；若 X1 Tablet 不可用，tailnet `spellwell.z-core.cn`
  与公网 `wx.z-core.cn` 的语音都会失败；
- 公网 `wx.z-core.cn` 的静态首页仍由 dewfor 提供，但 SpellWell 的 `/en` 与 `/vosk`
  只做跳转到 `spellwell.fa.z-core.cn`，不再经过 dewfor 反代/流量；
- Helix 工作区保留用于开发和构建，不属于“运行时垃圾”。
