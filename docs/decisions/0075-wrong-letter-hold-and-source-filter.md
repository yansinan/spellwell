# ADR-0075：错误字母显示节流（只显示 Moonshine）与 600ms 保持

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-17
- 相关文件：`src/ui/voiceWrongGate.js`、`src/ui/PracticeScreen.js`、`src/input/VoiceAdapter.js`、`src/ui/VoiceController.js`

## 背景

双引擎 partial 事件很密，错误字母在输入框里不断跳动；用户要求第一个错误保留
一小段时间、期间不显示新错误，或只看 Moonshine 的错误。

## 决定

1. 新增 `createVoiceWrongGate()`：`markShown()` 后 600ms 内 `canShow()` 为 false，
   期间新的错误字母不更新显示；正确字母被接受时 `reset()`，下一次错误可立即显示。
2. ensemble 转发的事件带 `source` 字段；`VoiceAdapter` 把 source 透传给
   `onInterim/onFinal` 事件，`VoiceController` 原样传给 `onPartial/onTranscript`，
   `PracticeScreen` 记录当前事件来源。
3. 在 `backend === 'ensemble'` 时，`source === 'vosk'` 的错误字母**不显示**，
   只显示 Moonshine 的错误；Vosk 的正确字母仍正常接受（两个引擎结果都送入逐字母校验）。
   单独 `?voice=vosk` 时仍显示 Vosk 错误（没有 Moonshine）。
4. T-SEQUENCE/T-FILL 的错误字母显示在下一个空槽位（`is-voice-wrong`），
   T-SEGMENT 在字母行末尾临时追加一个警示槽位；正确字母到来清除/替换。

## 验证

- `tests/p14/voiceWrongGate.test.js`：600ms 保持、超时后可显示下一个、正确字母 reset；
- `tests/p14/voiceAdapter.test.js` 与 `voiceController.test.js`：source 从 ensemble 透传到回调；
- `tests/p14/voiceCoverage.test.js`：Vosk 错误抑制、gate、槽位错误显示检查；
- `--phase=p14` 通过。
