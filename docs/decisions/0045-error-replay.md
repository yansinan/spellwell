# ADR-0045：错题强化回放真实错误

- **状态**：Accepted
- **日期**：2026-11-19
- **影响条款**：DESIGN §3.4
- **相关**：`src/scheduler/ErrorReplay.js`、`QuestionSpecBuilder`、`Scheduler.buildRepairSpec`、`shared.analyzeTyped`

## 背景

错题强化（T-EDIT / T-JUDGE-FIX）需要一个「错词」作为题面。旧实现：

- `T-EDIT` 的错词由 `distractorPool` 里的第一个组合替换焦点 unit 生成，与孩子的实际错误无关；
- `T-JUDGE-FIX` 的 claim 依赖历史错误，但本轮错误从未写进 attempts，所以首个强化通常退化成「正确词」。

实际观测到的坏结果：

```text
photo → 孩子写成 phowto
下一轮强化题面：phiwso（既不是孩子的错误，也不是英语单词）
```

同时 `analyzeTyped` 把「多打一个字母」判成 `SUBSTITUTION`：

```text
photo vs phowto → t 被换成 w（错误）
应当 → 第 3 位多打了 w（EXTRA）
```

## 决定

1. **错误分类**：`analyzeTyped` 增加插入/漏写识别——删掉一个字符即可对齐时记为 `EXTRA` / `OMISSION`，而不是替换。
2. **可回放错误**：新增 `src/scheduler/ErrorReplay.js`，把 `{type, position, unitId, expected, actual}` 还原成孩子当时写出的错词。
3. **T-EDIT / T-JUDGE-FIX 只使用回放结果**：
   - 本轮强化：`PracticeScreen` 把本次 `firstError` 传给 `buildRepairSpec`，`buildWordSpec` 用 `replayError` 生成题面；
   - 日常队列：使用该词自己的历史错误回放（`errorHistory`），没有历史时 T-JUDGE-FIX 仍按原规则给正确词 / 不生成错词。
4. **兜底不用词表首项**：没有可回放错误时，用相似组合（`confusableGraphemes`）替换焦点 unit，保证结果仍是可解释的拼写错误。
5. **错误历史保留类型与位置**：`ErrorHistory` 记录 `type` 和 `position`，允许 `EXTRA` 带空 `expected`。

## 后果

```text
photo 写成 phowto
→ 强化题面就是 phowto（T-EDIT 预填 / T-JUDGE-FIX claim）
→ 孩子改回 photo
```

- 强化题不再出现词表外的乱码；
- 错误定位更贴近真实输入（多打、漏写、替换、换位分开记）。

## 约束

- 不改 `QuestionSpec` / `AttemptResult` 契约字段；
- 不改题型层的 build/judge 职责；
- 回放结果必须是纯小写字母、与正确词不同、长度受限。
