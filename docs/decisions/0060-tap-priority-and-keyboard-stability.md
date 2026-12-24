# ADR-0060：点击优先、选择重绘不抖与键盘稳定

- **状态**：Accepted
- **日期**：2026-12-24
- **影响条款**：DESIGN §2.1、§6.2；修订 ADR-0043 补充、ADR-0057 的指针处理细节
- **相关文件**：`src/ui/pointerGesture.js`、`src/ui/focusNavigation.js`、`src/ui/PracticeScreen.js`、`styles/practice.css`

## 背景

家长反馈三类问题：

1. 使用键盘做选择题时再次“失控”：按住 Enter/Space 会连续触发，选择被反复切换；
   停在 Clear / Don't know 上时方向键只在两个操作按钮之间打转；T-FILL 初始焦点落在空槽，
   选完字母后焦点跳回第一个可用字母块而不是相邻控件；
2. 选择类题型每次点选整题都会抖动：`#afterSelectionChange` 重建整个 `.sw-practice`，
   其 `sw-rise` 入场动画（上移 10px + 淡入）每次选择都重播；
3. 孩子手抖/触控笔轻微漂移时，T-SEQUENCE 的 8px 拖拽阈值会被误判成拖拽：
   拖拽预览让字母侧滑让位，松手后按最近槽位插入，把原本的顺序和空位打乱。
   另外触摸下答案控件仍是 `touch-action: manipulation`、字母块 hover 上浮可能粘住，
   指针在控件外抬起则整次点击丢失或落到错误控件。

## 决定

### D1：点击优先的指针判定

- 新增 `pointerGesture.js` 的 `TAP_SLOP = 18`（px）与 `isTapMovement(dx, dy)`；
  按点到抬起位移不超过 18px 仍算点击，超过才视为滚动或拖拽。
- 非鼠标指针在 `pointerdown` 记录按下的答案控件与起点，`pointerup` 以**按下控件**为准：
  手指/触控笔轻微漂移、甚至漂到控件外抬起，仍激活原控件，不落到相邻控件。
- `pointerup` / `pointercancel` 挂窗口级监听，避免指针离开 `root` 后点击丢失；
  任何非鼠标抬起都记录时间以屏蔽随后的合成 click，位移超限的抬起也不会被 click 二次激活。
- T-SEQUENCE 的拖拽启动阈值从 8px 提高到同一 18px：只有明确移动才显示拖拽浮层与插入预览；
  阈值内抬起按点击追加/清空，不再让轻微抖动改变字母顺序。

### D2：答案控件不再被浏览器手势接管

- `.sw-tile`、`.sw-slot`、`.sw-gap`、`.sw-match__option`、`.sw-judge__choice` 统一
  `touch-action: none`，取消 T-FILL 的 `manipulation` 特例；点击由 `pointerup` 即时处理。
- 字母块 hover 上浮只在 `@media (hover: hover)` 下生效；触屏轻点后不再出现粘住的位移；
  控件增加 `-webkit-tap-highlight-color: transparent` 去掉点击高亮闪动。

### D3：同题选择重绘不重播入场动画

- `#questionTemplate()` 新增 `{ animate }`；`#afterSelectionChange()`、Clear、Try again、
  进度返回使用 `sw-practice--static`（`animation: none`）。
- 首次进入、进入下一题、重新开始仍播放 `sw-rise`，新题仍有进入感。

### D4：键盘操作稳定

- Enter/Space 统一处理时先 `preventDefault()` 再忽略 `event.repeat`，
  既阻止浏览器原生 button 的重复激活，也不调用自定义 `click()` 反复切换；
  兼容 `Spacebar` 与 `event.code === 'Space'`。
- T-FILL 空槽在未填时 `tabindex="-1"`，初始焦点优先落在字母块；填完后焦点落到刚填的空位，
  答错时按 Enter 即可清空重选；清空后焦点回到第一个可用字母块。
- 重绘后焦点由 `restoreFocusKey()` 恢复：原控件可用则保持；被禁用/移除时在同组内按 DOM 顺序
  取下一个可用控件并回绕；同组没有可用控件时落到第一个可用答案控件，不自动落到 Don't know。
  T-SEQUENCE/T-FILL 不再每次跳回第一个字母块。
- 方向键在 Clear / Don't know 上时 → 回到第一个答案控件、← 回到最后一个答案控件；
  单控件组退化为在**全部答案控件**间循环。操作按钮通过 Tab 到达，方向键不再进入操作按钮区
  （修订 ADR-0043 补充中“全控件循环”的表述）。

## 后果

- 正面：10px 级别的抖动/笔尖漂移仍会点击原控件，T-SEQUENCE 顺序不再被误拖打乱；
- 正面：选择更新不再让整题上移/淡入，视觉稳定；按住键盘不再反复切换选择；
- 正面：T-FILL 可完整用键盘完成、改答；所有题型焦点恢复可预期；
- 负面：18px 的点击容差比默认触摸 slop 大，刻意拖拽需移动更远才启动；
- 负面：答案控件区域内的单指滑动不会滚动页面（仍可从背景/页眉滚动）；
- 负面：整题仍是事件后的整块重绘，只是不再重播动画；后续如需进一步减少 DOM 替换可再做局部更新。

## 被否决的方案

- **保留 8px 阈值，只把拖拽改成松手时间判定**：时间阈值对慢速抖动不可靠；
- **点击延迟 200—300ms 等抬手确认**：违背“点击及时有效”，孩子会感到卡顿；
- **仅移除 `sw-rise` 动画**：会丢掉新题入场反馈，且不能解决 hover/手势导致的抖动；
- **键盘继续让浏览器原生激活 button**：Enter 的重复 keydown 会持续触发 click，无法在
  `click` 层区分第一次与重复；必须在 keydown 源头阻止；
- **焦点恢复继续固定跳第一个字母块**：在 T-FILL/T-SEQUENCE 中会造成连续 Enter 选错块。
