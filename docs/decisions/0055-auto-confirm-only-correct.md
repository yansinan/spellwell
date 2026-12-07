# ADR-0055：自动确认只判对，错误留给孩子修改

- **状态**：Accepted（D3 的 Check 入口已由 ADR-0056 取代；D1/D2 仍有效）
- **日期**：2026-12-07
- **影响条款**：DESIGN §2.1、§6.2；修订 ADR-0028 D3、ADR-0031 D2、ADR-0003 D6
- **相关**：`PracticeSession.js`、`PracticeScreen.js`、`autoSubmit.js`

## 背景

ADR-0028 的自动判定规则里，T-SEQUENCE/T-FILL 在“所有槽位/空位齐备”时自动提交，
不看答案是否正确。实际使用时出现：

- 孩子刚填满最后一个空位，顺序或组合是错的，界面立即判错并显示答案；
- 孩子本来只差一步就能自己改对，却被先判错，与“允许修改”的目标冲突；
- T-FILL 没有 Check，填满后即使想主动提交也没有入口；
- T-JUDGE-FIX 点 Correct 会立即提交，如果 claim 实际错误，也会先判错而不是让孩子改判；
- T-TYPE/T-CLOZE 的 Check 在模板里固定为 disabled；虽然输入后会被绑定逻辑解禁，
  但规则不直观，也容易在后续改动中失效。

## 决定

### D1：自动提交前必须预览判定

`PracticeSession.preview(events)` 只调用题型 `judge`，不写 `results`、不标记已提交。
`autoSubmit.js` 的 `shouldAutoConfirm(session, events)` 只在预览 `wordCorrect === true` 时返回 true。
任何自动提交都必须经过它；预览异常按“不自动提交”处理，绝不自动判错。

### D2：填满不等于提交

- T-SEQUENCE：填满只等待自动确认；只有顺序正确才自动确认；点已填槽位可清空修改。
- T-FILL：填满只等待自动确认；只有空格内容正确才自动确认；点已填空位可清空重选。
- T-TYPE/T-CLOZE/T-EDIT：输入正确才自动确认。
- T-REORDER/T-SEGMENT/T-MATCH：原本只在“看起来正确”时自动提交，现在统一再经过 preview 守卫。

### D3：显式放弃与 Enter

- 主动提交错误答案的入口由 ADR-0056 的 `Don't know` 承担；不再保留 Check。
- 输入框 Enter 只确认“已经正确”的输入；错误答案不因回车被判错；IME composition 期间仍然不提交。
- T-JUDGE-FIX：选择 Correct 或改正输入后，只有预览会判对才自动提交；
  判断与 claim 矛盾时不自动提交，孩子可以改选 Wrong 或点 Don't know。

## 后果

- 正面：自动确认只发生在答对时，错误不会“抢在修改前”被判错；
- 正面：T-FILL/T-SEQUENCE 填满后仍可修改，符合“允许修改”的交互目标；
- 正面：错误答案不抢在修改前判错，主动放弃由 Don't know 承担；
- 负面：答错时需要孩子自己点 Don't know 或继续修改，少了一次“自动告知错”；
- 负面：每次自动确认前多一次纯函数 judge 预览，但题型判定无副作用，开销可忽略。

## 被否决的方案

- **全部改回手动 Check**：会把“答对自动前进”的便利也去掉，退回 ADR-0003 D6 的问题。
- **填满后延迟更久再判**：只延迟不解决“错误先被判错”，孩子仍然没有修改窗口。
- **UI 自己比较文本**：各题型的正确答案形状不同（vowelSplit、焦点、判断+改错），
  容易和 judge 分叉；统一走 `preview` 才能保证自动确认与硬判定同一套规则。
