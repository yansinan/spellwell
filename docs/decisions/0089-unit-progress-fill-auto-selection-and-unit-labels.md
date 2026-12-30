# ADR-0089：单元进度条、自动勾选门槛与 Unit N 标签

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-P9-16、R-P9-34
- 相关文件：`styles/practice.css`、`src/ui/PracticeSetupScreen.js`、`tests/p9/setupPinyinUi.test.js`

## 背景

1. 单元卡片进度条异常：只显示一条宽窄不一的绿色竖线。根因是通用规则
   `.sw-setup__unit span` 把文本行的 `grid-column:2`、`overflow:hidden`、
   `text-overflow:ellipsis` 等样式套到了 `.sw-setup__unit-fill` 这个绝对定位
   span 上，干扰了进度填充的几何/裁剪。
2. 新单元“每次都被自动勾选”。根因是 `PracticeSetupScreen` 构造函数在
   `auto.selected` 之外又无条件执行：
   ```js
   if (auto.nextNew) this.selectedUnits.add(auto.nextNew.id);
   ```
   `#applyAutoSelection` 也按 `newSlots > 0` 追加 `nextNew`，绕过了
   `selectAutoUnits` 的门槛规则（ADR-0029/ADR-0046）。
3. 单元按钮仍显示中文“第5单元/第6单元”，用户希望统一为 `Unit 5` / `Unit 6`。

## 决定

1. **进度条**：
   - 文本规则改为 `.sw-setup__unit span:not(.sw-setup__unit-fill)` 与
     `.sw-setup__unit > span:not(.sw-setup__unit-fill)`；
   - `.sw-setup__unit-fill` 显式保留 `position:absolute; inset:0 auto 0 0;
     width:var(--unit-progress); height:100%; z-index:0; pointer-events:none;`；
     文本/输入 `z-index:1`。
2. **默认勾选严格遵循门槛**（不改变 ADR-0029/0046 的规则）：
   - 复习单元（`practiced>0 && !mastered`）始终选中，只读显示；
   - 下一个新单元只在 `selectAutoUnits` 返回的 `selected` 中才默认勾选：
     - 无复习单元：已有学习历史 → 带入下一个新单元；首次使用 → 带入第一个新单元；
     - 有复习单元且 dueCount 可知：`dueWords + newSlots < target` 时才带入下一个新单元
       （如 3 个到期词 + 最多 8 新词 = 11 < 20 → 带入；18 个到期词已够 → 不带入）；
     - 旧调用方无 dueCount：所有复习单元 `completed` 且复习总词数 `< target` 才带入；
   - 删除构造函数中无条件 `auto.nextNew` 追加，`#applyAutoSelection()` 只复制
     `auto.selected`；不再按 `newSlots>0` 强制追加。
   - 新单元仍可手动勾选/取消（写回 `selectedUnits`）；不改变手动选择能力。
3. **Unit N 标签**：
   - `shortUnitLabel()` 去掉年级前缀后，优先把 `第N单元` 转换为 `Unit N`；
     否则用 `unit.unit` 生成 `Unit N`；找不到编号才回退剩余标签。

## 验证

- 浏览器（390×844）模拟 review（第5单元，dueCount=18，进度33%）+ new（第6单元）：
  - 标签为 `Unit 5` / `Unit 6`；
  - `selectedUnits` 仅含 `review`，新单元 checkbox `checked=false`（不再强制勾选）；
  - 进度填充 `w=34 / 卡片 w=104 = 0.32`、`h=44 / 卡片 h=46`、`position=absolute`，
    为按 33% 宽度的整行背景块而非细竖线；
- `tests/p12/queueComposition.test.js` 既有门槛测试：3 到期 + 8 新词=11<20 自动带下一单元；
  18 到期词已够 20 题时不带；
- `tests/p9/setupPinyinUi.test.js`：UI 默认勾选门槛、Unit 标签、进度填充 CSS 守卫；
- `--phase=p14` 通过。

## 后果

- 进度条按实际掌握百分比填充整块背景，不再出现异常绿线；
- 只有满足原定门槛时才自动勾选下一个新单元，孩子仍可手动选择；
- 单元标签英文统一为 `Unit 1`、`Unit 2` 风格。
