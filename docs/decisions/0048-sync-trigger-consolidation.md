# ADR-0048：同步时点收敛

- **状态**：Accepted
- **日期**：2026-12-01
- **影响条款**：DESIGN §5.3
- **相关**：`src/sync/SyncManager.js`、`src/ui/bootstrap.js`、`src/admin/AdminApp.js`、`src/admin/PracticeSettingsApp.js`、ADR-0041

## 背景

同步时点盘点后发现四类问题：

1. **配置与现实脱节**：`docker-compose.yml` 写的是直连 `http://100.66.66.210:4010`，
   而实际运行的容器用 `https://sync.z-core.cn` + `SYNC_KEEP_PREFIX=1`。
   文档 `docs/SYNC.md` 仍写 `http://helix:4010`（该主机已不再运行同步服务）。
   下次 `docker compose up -d` 会把上游切回直连并丢掉 `SYNC_KEEP_PREFIX`，导致 `/sync` 前缀错误。

2. **启动同步跑两次**：`bootstrap.js` 先 `await sync.syncOnce()`，随后 `sync.start()` 内部又
   `requestSync(0)`，多推一次完整快照。

3. **没有离开页面时的 flush**：只有 30 秒轮询和答题后防抖。
   孩子答完立刻切走或关页面，最后几题可能还没上传。

4. **后台写入不同步**：后台改词库、例句、组合库、学习状态、练习设置后，
   只能等下一次 30 秒轮询或手动点「立即同步」。

## 决定

### 1. 配置与文档对齐

```text
docker-compose.yml:
  SYNC_SERVER_URL=https://sync.z-core.cn/sync
```

前缀规则写进 compose 注释与 `docs/SYNC.md`：

```text
上游推荐写全       → https://sync.z-core.cn/sync（路径自带 /sync）
旧域名根配置       → https://sync.z-core.cn + SYNC_KEEP_PREFIX=1（兼容保留）
直连 IP:端口       → 去掉 /sync 前缀
```

> 2026-12-29 补充：`tools/serve.mjs` 之前忽略 `SYNC_SERVER_URL` 的路径部分，
> 所以只能写域名根再用 `SYNC_KEEP_PREFIX` 补前缀。现在上游地址由
> `tools/sync-upstream.mjs` 统一解析，`SYNC_SERVER_URL` 可直接写
> `https://sync.z-core.cn/sync`；旧的域名根 + `SYNC_KEEP_PREFIX=1` 仍兼容。

`docs/SYNC.md` 增加「同步时点」一节，列出全部触发点。

### 2. 启动只同步一次

`SyncManager.start()` 不再调用 `requestSync(0)`，只安装定时器与事件监听。
初始同步由 `bootstrap.js` 负责，且只做一次。

### 3. 页面隐藏/关闭时 flush

新增 `SyncManager.flush()`：

```text
无待同步内容 → 直接返回 false，不发请求
有待同步内容 → 取消等待中的防抖计时器，立刻 syncOnce()
```

监听两个事件：

```text
visibilitychange（visibilityState === 'hidden'）→ flush
pagehide                                        → flush
```

`stop()` 会移除这两个监听，避免重复挂载。

### 4. 后台写入主动同步

`AdminApp` 与 `PracticeSettingsApp` 各自持有一个 `SyncManager`，
在以下写入成功后调用 `requestSync()`：

| 写入 | 位置 |
|---|---|
| 内容保存（词库/例句/组合库/混淆项） | `persistContent()` |
| 单元学习状态 | `setUnitStatus()` 之后 |
| 单词学习状态 | `setWordStatus()` 之后 |
| 教材切换 | `saveActiveTextbook()` 之后 |
| 练习设置 | `savePracticeSettings()` 之后 |

未启用同步时（没有 deviceToken）`requestSync()` 是空操作。

## 后果

| 场景 | 变化 |
|---|---|
| 应用启动 | 从 2 次同步降为 1 次 |
| 孩子答完切走/关页面 | 立刻上传，不再等 30 秒 |
| 后台改完内容 | 立刻上传，不再等 30 秒 |
| 容器重建 | compose 与实际运行一致，不会切错上游 |

## 约束

- 不改同步协议、不改服务端；
- 不引入增量同步（仍是全量快照），属于后续独立阶段；
- 后台不直接写学习状态的既有约束不变（仍走 `LearningStateService`）。
