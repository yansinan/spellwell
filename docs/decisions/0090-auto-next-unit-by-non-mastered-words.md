# ADR-0090：自动带下一新单元改用“未掌握单元总词数”门槛

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-P9-16、R-P9-35
- 相关文件：`src/ui/unitProgress.js`、`tests/p9/unitProgress.test.js`、`tests/p12/queueComposition.test.js`

## 背景

ADR-0029/0046 的自动带新单元门槛是：

```text
到期复习词数(dueWords) + 本轮新词名额(newSlots) < 目标题量
```

巩固词（已学但今天未到期的词）不参与计算。结果是：只要今天到期词少，
即使已经学了足够多未掌握词可以复习/巩固，系统仍会自动勾选下一个新单元；
孩子几乎每次都要手动取消它。

## 决定

有复习单元（`practiced > 0 && !mastered`）时，改看**所有未掌握单元的总词数**：

```text
reviewWords = sum(unit.count for units with practiced > 0 && !mastered)
```

- `reviewWords < 目标题量` 且存在下一个新单元 → 自动勾选 `nextNews[0]`；
- `reviewWords >= 目标题量` → **不自动勾选**下一个新单元；
- 不再依据 `dueWords + newSlots` 决定是否带下一单元；`dueWords/newSlots/available`
  仍保留在返回值中供预览等既有调用方/测试使用；
- 返回值新增 `nonMasteredWords = reviewWords` 作为语义化别名；
- 无复习单元时保持原有规则：首次使用/有历史时带入下一个新单元；
- 复习单元仍始终选中、只读；新单元仍可手动勾选/取消。

## 验证

- 浏览器（390×844）模拟：
  - review 单元 `count=22, dueCount=3` + new 单元：`selectedUnits=['review']`，
    `newChecked=false`（总词数 22 ≥ 20，不自动带）；
  - review 单元 `count=12, dueCount=18` + new 单元：`selectedUnits=['review','new']`，
    `newChecked=true`（总词数 12 < 20，自动带）；
  - 标签仍为 `Unit 5` / `Unit 1`；
- `tests/p9/unitProgress.test.js` 新增两条门槛测试（22≥20 不带、8<20 带），
  并调整旧自动练习测试目标题量为 10；
- `tests/p12/queueComposition.test.js` busy 场景改为未掌握词 20 达到目标后不带新单元；
- `--phase=p14` 通过。

## 后果

- 只有当前未掌握词总量不足目标题量时才自动推进下一个新单元；
- 复习/巩固词足够时不再默认勾选新单元，减少孩子每次手动取消；
- 新词名额（Scheduler 内 newWordBudget）与题量补足逻辑保持不变。
