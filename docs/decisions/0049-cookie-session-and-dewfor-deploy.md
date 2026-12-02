# ADR-0049：cookie 会话与部署到 dewfor

- **状态**：Accepted
- **日期**：2026-12-02
- **影响条款**：DESIGN §5.3
- **相关**：`src/sync/client.js`、`src/sync/SyncManager.js`、`src/ui/bootstrap.js`、ADR-0041、ADR-0048

## 背景

同步服务已迁移到 dewfor（`100.66.66.210:4010`），经 `sync.z-core.cn` 的 nginx 反代对外提供。
部署时发现服务端的协议已经比 SpellWell 侧 vendored 的 SDK 更新：

```text
服务端 commit 92f3bd7 "docs: document SDK, cookie auth, and idempotent bootstrap"
服务端 sdk/client.js   → 新增 credentials 选项
服务端 sdk/browser.js  → 支持 HttpOnly 会话 cookie、detectCookieSession
```

服务端在 enroll 时会下发 `Set-Cookie: ss_device=...; HttpOnly; SameSite=Lax`，
因此「deviceToken 必须存在本机」这个前提已经不成立——**服务端已支持 cookie 会话**，
但 SpellWell 侧还没接上。

## 决定

### 1. vendored client 跟上服务端

`src/sync/client.js` 同步服务端 `sdk/client.js` 的 `credentials` 选项，默认 `same-origin`。
这样浏览器请求会带上 HttpOnly cookie。

### 2. SyncManager 支持 cookie 会话

新增存储键 `spellwell.sync.session`，值为 `cookie` 表示当前是 cookie 会话模式。

```text
configured  = 有 device token  或  已确认 cookie 会话
detectSession()
  → 无 token 时试一次 GET /v1/me
  → 成功则切到 cookie 会话模式并记住
  → 失败返回 false（不抛错）
```

### 3. 启动时也要探测

```text
bootstrap:
  if (sync.configured || await sync.detectSession()) { 初始同步 + start() }
```

只靠 `configured` 会在「本机没有 token 但浏览器有 cookie」时完全跳过同步。

## 后果

```text
浏览器清掉 localStorage 后
  → 仍能用 HttpOnly cookie 同步
  → 本机不再需要保存 device token
```

这解决了 ADR-0041 记录的第一个服务端能力缺口（「deviceToken 不保存」）。

## 部署事实（2026-12-02）

```text
同步服务：dewfor 100.66.66.210:4010，容器 indexdb-snapshot-sync
对外入口：https://sync.z-core.cn/sync/*（nginx 反代，仅该路径）
SpellWell：容器 spellwell，SYNC_SERVER_URL=https://sync.z-core.cn + SYNC_KEEP_PREFIX=1
```

端到端实测（真实 dewfor 服务，非 mock）：

```text
enroll              → 201，Set-Cookie ss_device=...; HttpOnly
GET /v1/me          → 200（Bearer 与 cookie 均可）
GET /v1/snapshots   → 404（新用户无快照）
PUT /v1/snapshots   → 201 revision 1
浏览器清空 localStorage 后重载
  → GET /v1/me 200 → 自动切 cookie 会话
  → GET /v1/snapshots 404 → PUT /v1/snapshots 201
  → localStorage 无 deviceToken，session=cookie，lastRevision=1
dewfor 落盘快照：1.5 MB / 7735 词 / 5868 unit
```

## 约束

- 服务端协议不变；客户端只跟随已有能力；
- 不再依赖 `localStorage` 里的 token，但保留它（老设备仍是 bearer 模式）；
- 仍未解决：编辑用户资料没有 `PATCH /v1/me`。
