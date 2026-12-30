# 同步服务接入

## 目录

```text
default-workspace/
  spellwell/                 主应用
  indexDB-snapshot-sync/     自建快照同步服务
```

## 架构

```text
浏览器 A                          浏览器 B
IndexedDB A                       IndexedDB B
    │                                 │
    └──── /sync 同源代理 ──────────────┘
                   │
         https://sync.z-core.cn
         （nginx → 同步服务）
```

- 调度、题型、判定仍然全部在浏览器；
- 服务器只保存 opaque snapshot，不参与业务；
- 浏览器通过同源 `/sync` 代理访问同步服务，避免 CORS；
- 同步失败时主应用继续离线运行。

## 启动

主应用：

```bash
cd default-workspace/spellwell
node tools/serve.mjs
# http://localhost:4173
```

容器部署：

```bash
sudo docker compose up -d
```

`tools/serve.mjs` 的上游由环境变量决定：

| 变量 | 默认 | 含义 |
|---|---|---|
| `SYNC_SERVER_URL` | `https://sync.z-core.cn/sync` | 同步服务上游（可带路径，推荐写全 `/sync`） |
| `SYNC_KEEP_PREFIX` | 未设置 | 兼容旧配置：上游只写域名根时设为 `1` 保留 `/sync` 前缀 |
| `PORT` / `HOST` | `4173` / `0.0.0.0` | 静态服务监听 |

**前缀规则**：

```text
推荐：https://sync.z-core.cn/sync          （上游路径自带 /sync）
旧配置：https://sync.z-core.cn + SYNC_KEEP_PREFIX=1
直连 IP:端口（http://100.66.66.210:4010）→ 去掉 /sync 前缀
```

当前生产配置（`docker-compose.yml`）：

```text
SYNC_SERVER_URL=https://sync.z-core.cn/sync
```

同步服务实际运行在 `dewfor`（tailscale `100.66.66.210:4010`），由 `sync.z-core.cn` 的 nginx 反代；
`helix` 上不再运行 indexDB-snapshot-sync。

## 固定项目

SpellWell 内置固定项目：

```text
proj_ZRzMM2YkwEg8Q3AEDPjs_g
```

定义在 `src/sync/config.js`。Pairing 成功后如果返回其他项目，客户端会拒绝写入 token。

## 首次 enrollment

打开：

```text
http://<spellwell-host>:4173/sync-setup
```

填入：

- Bootstrap Code；
- 用户名；
- 设备名。

成功后 device token 只保存到浏览器 `localStorage`，不会写入同步快照。

本次已经完成首个项目的 enrollment；一次性 code 已轮换。项目凭据保存在工作区外的本机文件：

```text
../sync-enrollment.local.json
```

权限为 600，不进入 Git，也不会被静态服务器提供。

原始 code（已失效，仅记录使用过）：

```text
BOOT-REV41qXQbBbxjxwnhBPAABdDrISGQ4Mm
```

> Bootstrap Code 是一次性的；使用成功后会轮换。不要把 token 或 code 提交到仓库。后续设备使用 `/sync-setup` 的 Pairing Code，或粘贴已有 Device Token。

## 同步账户面板

`/admin` 和 `/sync-setup` 使用同一个同步账户面板：

学习端/练习设置页页眉右上角的同步图标也可点击，直接在弹窗里打开这套完整面板
（配对已有用户、创建用户、导入 token、同步状态、配对码、解除绑定），支持 Esc/遮罩关闭。

未注册：

1. 配对已有用户：输入 Pairing Code；
2. 创建新用户：输入用户名/设备名，使用固定 projectId 创建独立用户；
3. 显示配对码：完成配对/创建后可用。

已注册：

- 显示项目、用户、设备、同步状态；
- 显示服务器 revision、本机上次同步 revision、本地待同步状态；
- 单独显示最后同步日期时间；
- 远端 revision 更新时提示“远端有新版本”。
- 编辑资料暂不可用：服务端没有修改用户名/设备名的 API；
- 生成 10 分钟、一次性的 Pairing Code；
- 显示倒计时，过期后禁用复制，可重新生成。

## deviceToken 的现状

服务端协议：

```text
enroll / pairing → 返回一次 deviceToken，并下发 HttpOnly 会话 cookie（ss_device）
服务端只保存 token hash
```

因此现在有**两种认证方式**，客户端自动选择：

| 模式 | 条件 | 本机保存 |
|---|---|---|
| cookie 会话 | 浏览器持有 `ss_device` HttpOnly cookie | 只记 `spellwell.sync.session = cookie` |
| bearer | 本机有 device token | 保存 `spellwell.sync.deviceToken` |

启动时若本机没有 token，客户端会试一次 `GET /v1/me`：

- 成功 → 切到 cookie 会话模式，继续同步；
- 失败 → 视为未启用同步。

这样清掉浏览器 localStorage 后仍能同步，不必在本机保存 token（ADR-0049）。
老设备仍按 bearer 模式工作。

服务端仍**没有**修改用户名/设备名的接口（`PATCH /v1/me`），后台的「编辑资料」保持禁用。

## 第二台设备

在第一台设备打开 `/sync-setup`，点击“生成配对码”，
在第二台设备的 `/sync-setup`（或学习端页眉同步图标弹窗）使用该 Pairing Code。
配对成功后客户端会立刻做一次首次绑定同步（远端优先），同步成功即整页刷新，
避免页面继续显示配对前的旧内容。

同一项目的新用户可使用 Project ID，但会获得独立用户命名空间。

## 首次绑定与后续同步

`Pairing` 成功后设置一次性 first-bind 标记：

- 第一次同步以远端已有用户数据为准；
- 新设备本地的未绑定数据不参与合并；
- 第一次 push 成功后清除标记；
- 之后所有设备平等：attempts 并集、状态按 updatedAt、meta/speedHistory 合并。

`pairing`、`projectId`、Bootstrap 的区别：

- Pairing：加入已有用户，first-bind 远端优先；
- projectId：创建新用户，不适用 first-bind；
- Bootstrap：创建新项目。

## 同步内容

`StorageAdapter.exportAll()` 的完整快照：

- 内容库：按 contentRevision 取较新一侧；
- 首次绑定：远端优先；
- attempts：绑定后按 id 取并集；
- wordStates / graphemeStates：按 updatedAt 取较新；
- meta：contentVersion/contentRevision/speedHistory 合并。

## 容错

- 初始同步最多等待约 2.5 秒；
- 服务不可用不会阻塞练习；
- 定时同步和 online 事件会重试；
- 409 revision conflict 最多重试 3 次；
- 任何同步错误只记录状态，不写入学习状态。

## 同步时点

一次 `syncOnce()` 固定是「先拉后推」：

```text
GET /v1/snapshots → exportAll → mergeSnapshots → importAll → PUT /v1/snapshots
```

| 时点 | 上传 | 下载 | 位置 |
|---|---|---|---|
| 应用启动（有 deviceToken 时） | ✅ | ✅ | `bootstrap.js` 初始同步 |
| 每答完一题 | ✅ | ✅ | 800ms 防抖，一轮 20 题合并成 1—2 次 |
| 记录速度 | ✅ | ✅ | `bootstrap.js` recordSpeed |
| 定时轮询（30 秒） | ✅ | ✅ | 即使无改动也会全量上传 |
| 网络恢复（online 事件） | ✅ | ✅ | `SyncManager` |
| 页面隐藏 / 关闭前 | ✅ | ✅ | `visibilitychange` / `pagehide` 触发 flush |
| 后台改内容 / 学习状态 / 设置 | ✅ | ✅ | 后台写入后主动请求同步 |
| 后台「立即同步」按钮 | ✅ | ✅ | 之后额外 pull 一次刷新远端 revision |
| 后台打开同步面板 | ❌ | 仅读远端 revision | 用于显示版本 |

不触发的写入：以上未列出的写入不会主动同步；等待下一次轮询或手动同步。

## 生产部署

浏览器所在静态站点需要把 `/sync/*` 反向代理到同步服务；
否则浏览器会因为跨域无法直接访问上游。

示例 Nginx：

```nginx
location /sync/ {
  proxy_pass http://127.0.0.1:4010/;
  proxy_set_header Host $host;
}
```

不要把同步服务直接暴露到公网而不加访问控制。
