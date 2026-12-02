# ADR-0053：学习进度页（只读分析）与后台设置页修复

- **状态**：Accepted（2026-12-02）
- **影响条款**：DESIGN §2.1（学习端入口）、AGENTS §4 第 7 条
- **相关**：`analytics.html`、`src/admin/ProgressPage.js`、`src/ui/PracticeSetupScreen.js`、`src/admin/settings.html`

## 背景

1. 家长端"做题分析"只在 `/admin` 里，孩子看不到自己的进度；这部分数据是只读的，适合在学习端开一个入口。
2. 后台「学习设置」从 `/admin` 点进去一直停在"加载中"：页面经 `/admin/settings.html` 打开时，
   相对导入 `../storage/...` 解析到 `/storage/...`，模块 404，脚本静默失败。

## 决定

### D1 学习端新增「学习进度」入口

- 设计页底部与「考试 · 错题回顾」并排一个文字入口「学习进度」→ `./analytics.html`。
- `analytics.html` 只有面包屑「← 回到练习」+ 做题分析（`renderHistoryAnalytics` 同一份渲染）。
- 数据直接读 IndexedDB（attempts / wordStates / words），**只读**，不写状态、不改调度。
- 页面放 `src/admin/ProgressPage.js`（复用 admin 层渲染，遵守依赖只能向下），
  学习端只提供 URL 入口，不 import admin 模块。

### D1b 一个页面，两处入口

- 做题分析只有一份实现：根目录 `analytics.html` + `src/admin/ProgressPage.js`。
- 后台导航与学习端「学习进度」都指向它；后台进来时带 `?from=admin`，返回链接变成「← 返回后台」。
- 后台首页不再内嵌分析区块，避免"同一份数据两处渲染"。

### D2 设置页修复

- `src/admin/settings.html` 增加 `<base href="/src/admin/" />`，与 `index.html`、`sync/setup.html` 一致。
- 后台入口链接由 `/admin/settings.html` 改为相对路径 `./settings.html`，
  本地（`/src/admin/`）与线上（`/en/rNN/src/admin/`）都成立。

### D3 后台顶栏统一

`src/admin/nav.js` 输出四项，顺序为 **做题分析 / 学习设置 / 内容库 / 同步**，
各页注入并标记 `is-active`；根目录页面用 `fromRoot` 的一套相对路径。

- **后台默认页 = 做题分析**：`/admin`（`src/admin/index.html`）直接跳到
  `../../analytics.html?from=admin`；内容库移到 `src/admin/library.html`。
- 从后台进入分析页时不再显示「返回后台」（顶栏已表明位置，返回自身会变成死循环）。
- **顶栏只给后台**：`analytics.html?from=admin` 才渲染后台导航并去掉 hero 的返回链接；
  学习端（`analytics.html`）不渲染后台导航，只保留 hero 里的一个「← 返回练习」。
  早先在两处都渲染，导致学习端同时出现两个「返回练习」，还把后台四页签暴露给孩子。
- 同步从首页内嵌改成独立页 `src/admin/sync.html`（`mountSyncAdmin` + 独立的 SyncManager）。

### D4 学习设置页视觉

- 表单拆成 `练习` / `考试` 两个 fieldset，行式字段（左标题 + 右控件）。
- 右列固定 160px、`justify-content: flex-end`，数字框 / 下拉 / 开关右边缘严格对齐。
- 考试开关用滑块 + 右侧「已开启 / 已关闭」，状态随勾选即时更新，不再写进说明句。
- **没有「保存设置」按钮**：三个控件都在 `change` 时直接保存并请求同步；
  底部一行状态提示（`改动会自动保存` → `已保存` / `保存失败`）。
- 非法输入不落库：题量超出 5—30 时提示中文错误并把输入框还原为上次保存值。

### D5 窄屏布局规则

- 顶栏拆成「页签层（可横向滚动）+ 返回按钮（固定右端）」两层，**任何宽度都不换行**：
  页签 `overflow-x: auto` 且隐藏滚动条，返回按钮 `flex: none`。
- ≤430px 收紧页签内边距与字号；≤380px 隐藏返回按钮的「←」（保留文字）。
- ≤560px 设置字段改为上下两行（标题在上、控件在下整行），避免说明文字被 160px 控件列挤成竖条。
- 桌面端字段标题列 `flex: 1`：说明文案单行显示，不再按内容宽度折行。

## 后果

- 孩子/家长可以直接看进度，不用进后台；后台仍保留同一份分析（同一实现，不会两套口径）。
- 两个 admin 子页都带 `<base>`，经任何前缀访问都不会再出现相对导入 404。
- 分析页是孩子端可见的中文页面，与 ADR-0051「设计页中文」一致；做题页仍全英文。

## 验证

- `/admin` → 点「学习设置」→ 表单渲染、开关可见，无 404。
- `/` → 点「学习进度」→ `/analytics.html` 渲染 3 场（含 1 场考试）、筛选三档、关注列表 4 条。
- 门禁：p13 339 passed；p0 88 / p9 249 / p12 303 不回归。
