# ADR-0059：PC 滚动回归、同步面板与配对后整页刷新

- **状态**：Accepted
- **日期**：2026-12-20
- **影响条款**：DESIGN §2.1、§5.3、§6.2；ADR-0058
- **相关**：`styles/app.css`、`styles/practice.css`、`src/ui/SyncStatus.js`、`src/admin/SyncAdmin.js`、`main.js`

## 背景

1. ADR-0058 的视口锁把 `touch-action: pan-y`、`overscroll-behavior: none`、
   `overflow-x: clip` 加到了学习端 `html`/`body` 上，没有区分输入设备。PC 浏览器上出现整页无法滚动。
2. 页眉右上角的同步图标只是 `role="img"` 的 `span`，点不开任何东西；家长要配对/看同步状态
   只能手动打开 `/sync-setup` 或后台同步页。
3. 新设备用配对码 enroll 后只写入了注册信息和 `firstBind` 标记，没有立即同步，
   也没有刷新页面；用户当前页仍显示配对前的旧内容。

## 决定

### D1：视口锁只作用于触屏（粗指针）设备

`styles/app.css` 中 ADR-0058 的 `sw-kiosk` 规则整体包进
`@media (hover: none) and (pointer: coarse)`。桌面（鼠标/触控板）不再吃到
`touch-action`/`overscroll-behavior`/`overflow-x: clip`，滚动行为恢复浏览器默认。
触摸设备仍是原来的 pan-y 纵向滚动 + 禁缩放。`viewportLock.js` 手势守卫不变，
`?zoom=1` 逃生口不变。

### D2：页眉同步图标可点击，弹出完整同步小面板

- `SyncStatus.syncBadgeMarkup` 从 `span[role=img]` 改为 `<button type="button">`，
  带 `data-sync-action="open-panel"` 与 `aria-haspopup="dialog"`；文案仍只用英文。
- `main.js` 用 document 级点击委托打开 `openSyncPanel()`（各屏重绘图标后仍有效）。
- `SyncAdmin.openSyncPanel()` 在遮罩层里挂载完整 `SyncAdmin`（配对已有用户、创建新用户、
  导入 token、同步状态/revision、生成配对码、立即同步、清除 token），支持关闭按钮、
  遮罩点击与 Esc 关闭，关闭时清理倒计时定时器。
- 样式走 `styles/app.css` 的 `--sw-*` token（`.sw-sync-modal*`），`styles/practice.css`
  把 `.sw-sync` 重置成按钮样式并补 hover/focus-visible。

### D3：配对码配对完成后，首次同步成功即整页刷新

- 抽出 `pairAndSync()`：`enroll` → 校验 projectId → 写入注册信息与 `firstBind` →
  立刻 `syncOnce()`（首次绑定远端优先）→ 成功后 `location.reload()`。
- 同步失败（离线/服务不可达）不刷新，抛错后切到已注册面板；用户可稍后点「立即同步」重试，
  不会停在已失效的配对表单上。

## 后果

- PC 浏览器滚动不再被儿童端视口锁影响；触摸设备保持 ADR-0058 的缩放/拖动拦截。
- 家长在学习端任意页面点同步图标即可完成配对、查看状态、生成配对码。
- 新设备配对并同步后整页重新加载，单元进度/设置/内容直接反映远端数据。
- `/sync-setup` 与 `/admin/sync` 页面行为不变（复用同一 `SyncAdmin`）。

## 验证

- `tests/p10/viewportLock.test.js`：断言 kiosk 规则位于粗指针媒体查询内；
- `tests/p12/syncPanel.test.js`：同步按钮语义、main.js 委托接线、面板复用 SyncAdmin、
  配对顺序 enroll → first-bind sync → reload、同步失败不刷新；
- Chrome 158（Xvfb/CDP）实测：1280px 桌面 body `touch-action:auto`/`overflow-x:visible`，
  滚轮可滚动；390px mobile 仿真仍为 `pan-y`/`clip`；点击页眉同步按钮弹出面板并可用 Esc 关闭。
