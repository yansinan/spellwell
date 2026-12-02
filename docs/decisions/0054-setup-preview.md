# ADR-0054 · 练习设置页「本次练习」与真实队列同源

- 日期：2026-12-02
- 状态：已采纳
- 相关：ADR-0046（跨单元补足）、ADR-0051（设置页中文）

## 背景

设置页顶部的「本次练习 X 题 · 复习/新词/巩固」是**估算**的：
`PracticeSetupScreen` 在构造函数里用 `autoSelection()` 算一次，之后
换模式、勾单元都不会重算；而且估算公式（到期词 + 新词 + 全部已学词）与
`Scheduler.buildDailyQueue` 的实际规则并不一致，预览数字和开练后的题数对不上。

孩子切换简单/挑战后页面毫无反应，看起来像坏了。

## 决定

1. **预览与开练共用一条计算路径**：`bootstrap.js` 抽出 `buildQueueFor({ units, mode })`，
   `startPractice` 与新的 `previewPractice` 都调它；种子、题量、单元过滤、模式完全一致。
2. **预览按 `params.plan.reason` 归并**：`new-word` → 新词；
   `due-review` / `due-error:*` / `probe` → 复习；其余（`filler` / `padding` / 练习）→ 巩固。
3. **模式与单元任何改动都重算**：改模式时用 `autoSelection(target, mode)` 重算自动选择并重置
   选中单元，再异步拉一次 `previewPractice`，只改数字不重建 DOM（`data-plan-total` /
   `data-stat-value`）。
4. **有新词就带下一个新单元**：`selectAutoUnits` 按缺口估算，实际预算还会按正确率打折，
   两者可能差一个单元；设置页在 `newSlots > 0` 时把 `nextNew` 一起选中，避免「挑战模式反而没有新单元」。
5. 未选任何单元时预览返回 0，不显示「全库 20 题」。

## 影响

- 预览数字 = 开练后的题数（实测 17 题 ↔ `1 / 17`）。
- 简单 / 挑战在「复习题接近题量」时数字不同（实测 17 题/新词 2 ↔ 19 题/新词 4）。
- 完全新词的一轮里两种模式仍然相同 —— 这是既定规则（首练新单元按题量出题），
  差异体现在模式按钮上的新词上限文案（最多 4 / 8）。

## 验证

- `tests/p13/setupPreview.test.js`：同一批到期词下挑战模式新词数 ≥ 简单模式；
  无到期词时两种模式结果一致。
- 浏览器实测：模式切换、单元勾选都会刷新数字；console 0 error。
