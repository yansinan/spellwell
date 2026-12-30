# ADR-0073：识别到的错误字母在答案输入框内可视化

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-15
- 相关文件：`src/ui/PracticeScreen.js`、`styles/tokens.css`、`styles/practice.css`

## 背景

语音识别只接受正确字母时，错误识别字母被静默忽略，孩子不知道自己刚说了一个错误字母。
用户要求在答案输入框内用颜色/图标显示错误字母；之后说对时用正确字母替换。

## 决定

1. 文本输入题型（T-TYPE/T-CLOZE/T-EDIT/T-JUDGE-FIX）不再使用独立徽标：错误字母
   直接作为输入框的值显示（`base + wrong`），看起来像普通输入；输入框整体使用
   `--sw-wrong` 文字/边框/浅色背景提示错误，设置 `aria-invalid=true`。正确字母到来时
   用 `base + correct` 替换错误字母并恢复正常样式。
2. 其他有字母流的题型不再使用语音按钮下方的独立徽标：T-SEQUENCE/T-FILL 把错误字母
   直接显示在下一个空槽位；T-SEGMENT 在字母行末尾临时追加一个警示槽位；正确字母到来
   时清除/替换。
3. 颜色 token：`--sw-wrong: #c4573f`、`--sw-wrong-deep: #9e3d2c`、
   `--sw-wrong-soft: rgba(196, 87, 63, 0.14)`；与正确绿色、普通天蓝区分。
4. 手动编辑、换题、语音关闭/错误、提交时清除错误字母状态（换题/关闭恢复 base，
   手动编辑以用户输入为准）。

## 验证

- 浏览器 E2E（X1/Chromium 假麦克风，目标 `cat`）：输入框内直接出现错误字母
  `f` 并带 `is-voice-wrong` 警示色，无独立徽标；正确字母到来后替换/清除；
- `tests/p14/voiceCoverage.test.js` 检查输入框内错误值写入、错误/清除调用与独立颜色 token；
- `--phase=p14` 通过。

## 后果

- 错误字母只作视觉提示，不写入输入框、不进入判定/学习状态，也不改变“只判对不判错”的规则；
- 颜色只来自 `styles/tokens.css`，没有新增刺眼红色或阴影。
