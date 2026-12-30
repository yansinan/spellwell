# ADR-0073：识别到的错误字母在答案输入框内可视化

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-15
- 相关文件：`src/ui/PracticeScreen.js`、`styles/tokens.css`、`styles/practice.css`

## 背景

语音识别只接受正确字母时，错误识别字母被静默忽略，孩子不知道自己刚说了一个错误字母。
用户要求在答案输入框内用颜色/图标显示错误字母；之后说对时用正确字母替换。

## 决定

1. 文本输入题型（T-TYPE/T-CLOZE/T-EDIT/T-JUDGE-FIX）在 `.sw-type-row` 内放置
   `data-role="voice-wrong"` 徽标；其他题型在语音按钮下方放置同结构的 inline 徽标。
2. 当识别字母不等于当前期待位置字母时，显示最近一个错误字母：
   - 圆角徽标内显示 `!` 图标 + 小写字母；
   - 输入框边框变为 `--sw-wrong`，并带 `--sw-wrong-soft` 光晕；
   - 新增颜色 token：`--sw-wrong: #c4573f`、`--sw-wrong-deep: #9e3d2c`、
     `--sw-wrong-soft: rgba(196, 87, 63, 0.14)`（与正确绿色、普通天蓝区分）。
3. 后续收到当前期待的正确字母时清空并隐藏徽标，输入框正常写入正确字母；
   换题、语音关闭/错误、提交时也清除徽标状态。

## 验证

- 浏览器 E2E（X1/Chromium 假麦克风，目标 `cat`）：先说 `F` → 输入框内显示
  红色 `! f` 徽标且输入为空；随后说 `C` → 输入框变为 `c`，徽标隐藏并清除；
- `tests/p14/voiceCoverage.test.js` 检查徽标 HTML、错误/清除调用与独立颜色 token；
- `--phase=p14` 通过。

## 后果

- 错误字母只作视觉提示，不写入输入框、不进入判定/学习状态，也不改变“只判对不判错”的规则；
- 颜色只来自 `styles/tokens.css`，没有新增刺眼红色或阴影。
