# ADR-0050：同步时机修正、页眉同步状态与部署版本指纹

- **状态**：Accepted
- **日期**：2026-12-02
- **影响条款**：DESIGN §2.1、§5.3
- **相关**：`src/sync/SyncManager.js`、`src/sync/mergeSnapshots.js`、`src/ui/bootstrap.js`、`src/ui/SyncStatus.js`、`src/ui/PracticeScreen.js`、`src/ui/PracticeSetupScreen.js`、`tools/deploy-en.mjs`、ADR-0048、ADR-0049

## 背景

用户反馈三个现象：打开页面有时没有同步；两个客户端要手动刷新才一致；
感觉同步了但页面内容没更新。检查代码后定位到四条具体原因：

1. `createPracticeWorkspace` 在渲染前 `await sync.syncOnce()`，最坏情况
   （探测 2.5s + 同步 2.5s）要 5 秒才出首屏，看起来像「没同步」。
2. `start()` 和 `requestSync()` 都以 `configured` 为前提；一旦启动时
   `detectSession()` 失败，这个页面会话**再也不同步**，也不会重试。
3. `syncOnce()` 每 30 秒无条件整库 `exportAll → importAll → push`，
   同步期间的答题写入可能被随后的 `importAll` 覆盖。
4. `mergeMeta` 对 `contentVersion` 取两边最大值，而内容按 `contentRevision`
   取一边；两者不一致时会出现「meta=13 但库里是旧切分」，启动时又因版本
   相同跳过重导入。

另外站点没有构建步骤，模块 URL 不含指纹，nginx 改成 `no-cache` 只能防止
将来发生，无法让已经缓存了旧响应的客户端立即更新。

## 决定

### D1：首次同步不阻塞首屏，探测失败可重试

- `createPracticeWorkspace` 先渲染，再 `void sync.syncOnce()`；`sync.start()`
  无条件调用。
- `start()` 不再因未配置直接返回：未配置时每 8 秒重试探测 cookie 会话，
  最多 4 次；探测成功自动接管为定时同步。
- `requestSync()` 未配置也记 `pending`，不再把早期写入直接丢掉。
- `detectCookieSession()` 失败后 60 秒内不再重试，避免未绑定设备反复打 `/v1/me`。

### D2：没有变化就不做全量同步

`syncOnce()` 拉到远端后，如果 `remote.revision === lastRevision`、本地没有
`pending`、本轮也没有新写入 → 只刷新「最后同步时间」，不导出、不导入、不推送。
这既省掉每 30 秒一次的全库写，也缩小覆盖并发写入的窗口。

同步过程中又发生写入（答题/记速）时，`pendingSeq` 变化会让本轮结束后
立刻再排一轮，而不是等下一次 30 秒轮询。

### D3：版本号跟着内容来源走

`mergeMeta` 的 `contentVersion` / `contentRevision` 取自实际采用内容的
那一侧，不再两边取最大。避免「版本已更新、内容没更新、启动还跳过重导入」。

### D4：页眉显示同步状态

`src/ui/SyncStatus.js` 提供 `syncBadgeMarkup` / `updateSyncBadges`，
练习屏与设计页页眉各挂一个徽标：

```text
Syncing        同步中（蓝，脉动点）
Synced 09:31   已完成 + 本地时间（绿）
Offline        失败，会重试（灰）
Local          未绑定同步账户
```

学习端不出现中文；窄屏（≤560px）隐藏时间只留状态词，给 Units/Stats/Sound 让位。
每次状态变化就地更新，不重绘整页。

### D5：同步落地后刷新设计页

`createPracticeWorkspace` 暴露 `onSyncApplied(fn)`；同步确实带回远端改动时
（`changed === true`）先刷新内存快照再通知。`main.js` 只在**设计页**且用户
没有焦点在控件上时重绘，绝不打断正在做的题。

### D6：部署用版本化 base 绕过旧缓存

站点没有构建指纹，所以把版本放进部署路径：

- `tools/deploy-en.mjs` 从 HEAD 打包，给 `index.html`、`src/admin/index.html`、
  `src/sync/setup.html` 注入 `<base href="/en/<release>/">`；
- nginx 一条前缀重写把 `/en/rNN/*` 映射回 `/en/*`，并对该前缀设 30 天缓存
  （URL 每次发版都变，缓存是安全的）；
- 仓库里的 `base href` 保持 `/src/admin/`、`/src/sync/`（本地 `serve.mjs`
  的 `/admin`、`/sync-setup` 短地址依赖它），只在部署产物里替换。

## 后果

- 首屏不再等网络；同步失败会在本次会话内自愈，不再需要刷新页面。
- 30 秒轮询从「整库写」降为「一次 GET」，答题后的同步更不容易丢。
- 页眉能直接看出是「同步中 / 已同步到几点 / 离线 / 未绑定」，
  「同步了但没更新」变成「徽标显示已同步，设计页自动重绘」。
- 发版必须带新的 `--release`（URL 变才会击穿缓存）；回滚 = 重新部署旧提交 +
  新 release id。

## 部署事实（2026-12-02，dewfor nginx）

```text
wx.z-core.cn 443 server 块       gzip on; gzip_types application/json; gzip_proxied any;
                                 （整库快照 1.5 MB → ~150 KB，words.json 1.1 MB → 93 KB）
/en/ 入口 HTML                   Cache-Control: no-cache（否则启发式缓存会让旧 base 存活）
/en/*.js|css                     Cache-Control: no-cache（未版本化兜底路径）
/en/rNN/*                        expires 30d + 重写回 /en/*（发版换 URL，缓存安全）
```

客户端超时：读 10s、上传 45s、会话探测 3s（`/v1/me` 很小，没网时尽快显示 Offline）。

## 已知限制

- `pagehide` 时的 `flush()` 仍是普通 fetch，浏览器可能在请求完成前终止页面；
  该次写入会保留在 `pending`，下次打开补传。
- 徽标是状态指示，不做历史记录；排查细节看后台同步面板（R-SYNC-05）。
