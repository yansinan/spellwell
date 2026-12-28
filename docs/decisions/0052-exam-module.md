# ADR-0052：考试模块（P13，先于自适应队列）

- **状态**：Accepted（2026-12-02，已实现）
- **执行顺序**：P13 = 考试，原 P13「运行中自适应队列」顺延为 P14（ADR-0047 内容不变）；
  后因 P14 语音输入插入，自适应队列再顺延为 **P15**（见 ADR-0061）
- **影响条款**：DESIGN §2.1、AGENTS §4 第 2/3/5/7 条
- **相关**：`ExamPlanBuilder`、`Scheduler.buildExamQueue`、`Scheduler.recordAttempt`、`PracticeScreen`（variant）、`HistoryAnalytics`

## 背景

产品要一个「考试」入口：默认考以往错题，也可按单元/整学期；目的是错题本回顾 + 单元测试。
要求：逻辑与练习一致（同一套题型与判定），但**不写学习状态**，考试结果在后台与练习同列表、样式区分。

## 决定

### D1 入口

设计页主按钮下方一个 ghost 按钮「考试 · 错题回顾」→ 独立设置页（`/?exam=1` 可直达）。
考试是低频动作，做成与 Start 平级的 tab 会让孩子误点。

### D2 范围与上限

- 范围只有两个：**错题回顾**（默认）与**指定单元 / 学期**。整学期并进单元选择，不再单独一项。
- 单元按学期折叠，每个学期标题前有复选框：勾上 = 选中该学期全部单元；展开还能单独勾单元。
- 单元列表局部滚动（`max-height: 240px`），页面不随单元数量变长。
- **50 只是多选上限**：第一个选择（一个学期或一个单元）不限词数；再叠加时累计超过 50 的选项置灰。
- 错题池可能长期大于 50，取排序前 50（唯一硬截断）。
- 不设"题量"：**范围内选中的词全考**。

### D2b 考试日入口（节奏）

- 练满 **3 个练习日**（不含考试当天与考试场次）→ 进主界面时**不再显示练习设置**，
  而是独立的考试日入口页（`ExamDueScreen`），只有两个按钮：
  - **好的，现在测试** → 直接进错题考试（`scope: 'mistakes'`）；
  - **明天再考** → 跳过今天，回到练习设置页。
- 跳过次数存 `meta.examCadence`，**最多 3 次**；当天跳过不重复提醒。
- 第 3 次跳过之后（第 4 次到期）**隐藏「明天再考」**，只剩「好的，现在测试」。
- 开考即把跳过计数归零（`resetExamCadence`）。
- 边界：若没有错题，进考试后 `EXAM_SCOPE_EMPTY`，回落到考试设置页让孩子选范围。
- 计算是纯函数 `src/core/examCadence.js`，不写学习状态。

### D3 出题复用

`Scheduler.#buildSpecForWord()` 从 `buildDailyQueue` 抽出，练习与考试共用同一套题型选择。
考试不补 padding、不推新词、不插修复题；单元/学期考按单元交错，避免同单元连坐。

### D4 不写学习状态，但错次照记（核心）

```js
scheduler.recordAttempt({ ...result, sessionId, sessionKind: 'exam', examScope }, { updateState: false })
```

- 不更新 `dueDate/status/intervalIndex/errorProfile/consecutiveCorrect`；
- 但 attempts 里多一条 `wordCorrect:false`，`buildExamIndex` 累计错次 → 影响下次考试排序与后台统计；
- 副作用（有意）：错次进入 `errorHistory`，日练排序会略偏向这些词，总量不变。

### D5 attempts 新增可选字段

`sessionId` / `sessionKind`（practice|exam）/ `examScope`（mistakes|words|units|term）。
`validateAttemptResult` 做可选枚举校验，旧记录缺省视为 practice；**不改 schema 版本**。

### D6 错题排序：三档 + wordProgress + 冷却

| 档 | 条件 | 位置 |
|---|---|---|
| 0 | 上次考试答对且 < 14 天 | 不选（冷却） |
| 1 | 上次考试答错 | 最前，直到考试答对 |
| 2 | 从没考试过 | 次之 |
| 3 | 考试答对且 ≥ 14 天 | 最后 |

档内按 `wordProgress` 升序（0–1 记忆曲线：间隔 55% + 连对 45% + 错误惩罚，再按样本量用实测准确率校准），并列时「错次多 → 最近错 → wordId」。
`wordProgress` 从 `src/ui/masteryProgress.js` 原样搬到 `src/core/mastery.js`，ui 层 re-export，p9 测试一行未改。

- 拒绝自造加权公式：错误频次是代理指标，`wordProgress` 才是掌握度。
- 拒绝"轮换层/配额"：冷却本身就是轮换，答对即让位 14 天。
- 练习答对**不解除**第 1 档（只有考试答对才解除）。

### D7 成绩页

整数百分数（`Math.round`），不给等级；错词列表含"你写的 X"；「只考这 N 个」直接以 `scope:'words'` 重考；考试不计入速度记录。

### D8 后台

场次归组：有 `sessionId` 按它，旧数据回退 30 分钟间隔；考试场次带 `考试` 标签、左侧竖条与浅底。

### D9 后台"需要关注"列表

同一口径：扇出改为 `wordProgress` 升序（已掌握的词即使错次多也沉底），错次只作并列次序。

## 非目标

- 单元完成自动开考（后续）。
- 考试成绩改变 mastery / dueDate。
- 自选题量。
- 试卷导出/打印。

## 后果

- 考试与练习共用题型、判定、掌握度三处实现，不会漂移。
- 考试不改学习计划，孩子无法靠反复考试刷掉复习任务。
- 错题池永久累积，靠 50 上限 + 冷却 + 三档控制体积。

## 验证

- `node tests/runTests.js --phase=p13`：332 passed（契约/排序/队列/记账/会话/后台）。
- `--phase=p12` 303、`--phase=p9` 249 不回归。
- 浏览器 360px：设置页（3 个错题 → 开始考试（3 题））、考试页（EXAM 标记、1/3、只有 Sound）、成绩页（0%、3 个错词、Retest these 3），无 console 错误。
