# ADR-0057：自动确认同源、触摸即时处理与焦点环修复

- **状态**：Accepted
- **日期**：2026-12-08
- **影响条款**：DESIGN §2.1、§6.2；修订 ADR-0055、ADR-0056
- **相关**：`PracticeScreen.js`、`answerEvents.js`、`TReorder.js`、`practice.css`

## 背景

线上反馈三类问题：

1. 选择/排列题有时已经选对，却没有自动确认；
2. 另一个操作按钮在真实触摸设备上偶尔失灵；
3. 焦点仍会停在异常位置，或无法用键盘到达放弃按钮。

排查结果：

- 自动确认的“看起来正确”逻辑散落在 UI 各题型分支里，与题型 judge 不同源。
  T-SEQUENCE 的拖拽路径没有触发检查；T-REORDER 用拼接文本判断，
  但 judge 按 unitId 判断，遇到 `dad` 这类重复字母词会出现“可见文本已正确但不确认”。
- 当前 Chrome 的 CDP 触摸测试没有复现“点击完全丢失”，因此不能把 300ms 合成 click
  当作已证实的唯一原因；但真实设备反馈表明，继续依赖合成 click 仍有兼容性风险。
- 已确认 `Don't know` 没有 `data-focus-key`，不在方向键焦点环内。
- 已确认同一 root 反复 mount 会叠加旧 `PracticeScreen` 的 root 监听；
  旧视图可能继续处理点击/键盘，造成重复提交或焦点被旧视图抢走。

## 决定

### D1：所有自动确认共用同一份答案事件

- 新增 `answerEvents.js` 的 `buildAnswerEvents()`，把当前输入、判断和选择状态
  转成提交/预览共用的 `InputEvent[]`；答案不完整返回 `null`。
- 每次答案变化（点选、拖拽、交换、切分、分类、判断、输入）都安排自动确认；
  是否确认完全由 `PracticeSession.preview()` 的 `wordCorrect` 决定。
- 删除 T-SEQUENCE/T-FILL/T-REORDER/T-SEGMENT/T-MATCH 各自的 UI“看起来正确”启发式。
- 最终提交也使用同一个事件构造器，避免预览与提交漂移。

### D2：T-REORDER 按孩子可见的文本判定

- 多个槽位可能显示同一个字母，孩子无法区分两个 `d` 的 unitId。
- `wordCorrect` 与 `focusCorrect` 改为比较槽位文本序列；错误定位仍使用原 unit/position。
- 新增 `dad` 回归测试：`dda -> dad` 后立即判对，不要求再交换两个不可区分的 `d`。

### D3：触摸即时处理，不等待合成 click

- 答案按钮改为 root 事件委托；触摸/触控笔在 `pointerup` 立即处理，
  随后 800ms 内的合成 click 被忽略，键盘 `detail=0` click 仍走同一路径。
- T-SEQUENCE 的 tile/slot 仍由拖拽处理负责，避免拖拽与点选双触发。
- 非拖拽按钮增加 `touch-action: manipulation`；T-FILL 的 tile 不保留 `touch-action: none`。
- 这是对真实设备触摸兼容性的加固，不宣称当前 Chrome 已复现合成 click 丢失。

### D4：root 监听只归属当前 screen

- root 级点击、指针、键盘监听只安装一次，通过 `__swPracticeOwner` 转发给当前实例。
- 反复进入练习/考试时，旧 screen 不再接收答案事件。

### D5：操作按钮进入焦点环

- `Don't know` 增加 `data-focus-key="action:dont-know"`；
- `Clear` 增加 `data-focus-key="action:clear"`；
- 两者可被方向键/Tab 到达，并可用 Enter/Space 激活；
- 焦点恢复仍不会自动把焦点送到 Don't know，避免误放弃。

## 后果

- 正面：所有题型的自动确认都走 judge 预览，不再因交互路径不同漏确认；
- 正面：重复字母题与孩子看到的结果一致；
- 正面：触摸不依赖合成 click，旧 screen 不再残留处理，键盘可到达放弃按钮；
- 负面：root 事件委托比逐个按钮绑定稍复杂，但消除了重复监听和 DOM 重建后的绑定漂移；
- 负面：真实设备触摸偶发问题仍需上线后观察；本次已覆盖当前 Chrome 的触摸、拖拽、鼠标和键盘路径。

## 被否决的方案

- **只修 T-SEQUENCE 拖拽分支**：其他题型仍有重复启发式，下次新增交互还会漏；
- **继续使用 click 并仅增加延迟**：无法处理旧 screen 监听残留，也不能保证真实设备兼容；
- **T-REORDER 继续按 unitId 判定**：会要求孩子交换肉眼无法区分的重复字母，不符合可见交互。
