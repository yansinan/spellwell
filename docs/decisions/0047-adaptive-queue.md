# ADR-0047：运行中自适应队列（P15，先于 P12；原 P14）

- **状态**：Accepted（2026-11-19；**尚未实现**，P14 语音输入之后实施）
- **执行顺序**：本阶段提前到 P12 之前，P12（Node 平移准备）顺延
  （原编号 P13，因考试模块插入为 P13 而顺延为 P14；后因语音输入插入为 P14，
  再顺延为 **P15**，见 ADR-0052、ADR-0061）
- **影响条款**：DESIGN §2.1、§3.3
- **相关**：`Scheduler.buildDailyQueue`、`PracticeSession`、`PracticeScreen`、ADR-0044、ADR-0046

## 背景

产品期望：如果孩子这一轮答得差，就**立刻停止推新词**，把剩下的题换成复习/巩固。
当前实现是「开始时预计算整轮题目」，正确率只影响**下一轮**的新词预算。

## 为什么不能在预计算队列上直接改一行

一轮题目在 `Scheduler.buildDailyQueue` 里一次性生成，`PracticeSession` 把它当固定数组使用：

1. **进度显示**：`1 / 20` 的 `N` 会随丢弃变化，完成页题数与速度记录 `secondsPerQuestion` 口径也会变；
2. **强化题插入**：`insertRepair` 依赖 `specs.length` 算中点，长度变化后插入位置需要重新定义；
3. **题型轮转**：`variedType(index, seed)` 依赖下标，删除元素会改变后续题型；
4. **队列能力缺失**：`PracticeSession` 目前只有 `insertRepair`，没有删除/替换后续 spec 的 API；
5. **替换题需要异步构建**：丢弃新词后要补复习题，得再走一次 `buildRepairSpec` 类似的构建流程；
6. **跨三层**：`Scheduler`（数据）、`PracticeSession`（队列）、`PracticeScreen`（交互与显示）都要改。

## 决定（方案 B）

保留「开始时预计算」，但允许**一次**运行中调整：命中触发条件后，把尚未出场的 `new` 题
替换成等量的 `review`/`padding` 题，题量不变。

### 触发规则

```text
本轮已答 ≥ 5 题，且（累计答错 ≥ 2 次 或 当前正确率 < 70%）
  → 停止后续新词（只调整一次，避免反复抖动）
```

- 已出场的题不回收，已记录的结果不回滚；
- 阈值常量放 `src/core/practiceLimits.js`，可配置；
- 每轮最多触发一次。

### 实现设计

1. **Scheduler**：新增 `buildReplacementSpecs({ units, mode, count, excludeWordIds, seed })`，
   复用现有 `buildDailyQueue` 的选词与构建逻辑，只挑「已学未掌握、不是本轮已用、今天没练过」的词，
   生成 `phase: 'padding'`（无到期词）或 `phase: 'review'`（到期词）的 spec；不足 `count` 时返回已有的。
2. **PracticeSession**：
   - `removeUpcoming(predicate)`：删除 `#index` 之后满足条件的 spec，返回删除数量；
   - `replaceUpcoming(predicate, specs)`：删除后把新 spec 插回原位（保持顺序与题型轮转稳定）；
   - `insertRepair` 的中点计算改为基于「当前长度」，不再假设初始长度。
3. **PracticeScreen**：
   - 每次记录结果后统计本轮已答数与错题数；
   - 命中触发条件时调用 `replaceUpcoming`，并把 `#mix` 重算成新的构成；
   - 没有任何可替换题（例如全是新词且没有已学词）时，退化为「只丢弃」，本轮提前结束。
4. **显示与统计**：
   - 进度 `1 / N` 用 `session.size`，天然跟随变化；
   - 速度记录用实际完成题数（本来就是 `results.length`）；
   - 完成页题数同样取实际结果。

### 验收标准

- 触发后到本轮结束不再出现 `phase === 'new'` 的题；
- 题量保持不变（除非没有可替换的词）；
- 进度、完成页题数、速度记录三者一致；
- 强化题插入位置仍在当前题之后、不插到已答题目之前；
- 题量构成显示随调整更新；
- `node tests/runTests.js --phase=p15` PASS，低阶段无回退。

### 需要改的文件

```text
src/core/practiceLimits.js     触发阈值常量
src/scheduler/Scheduler.js     buildReplacementSpecs
src/ui/PracticeSession.js      removeUpcoming / replaceUpcoming / insertRepair 中点
src/ui/PracticeScreen.js       触发判断、替换调用、构成显示
tests/p15/adaptiveQueue.test.js
```

## 备选方案（未采用）

- **A. 只丢弃不补题**：改动最小，但一轮可能从 20 缩到 12，与「题量稳定」冲突；
- **C. 每 5 题重新规划**：最灵活，但把「预计算」彻底改成「滚动规划」，改动与测试成本最大。

## 在实现之前

当前行为不变：这一轮题目在开始时确定，最近 20 题正确率只影响**下一轮**新词预算（ADR-0046）。
