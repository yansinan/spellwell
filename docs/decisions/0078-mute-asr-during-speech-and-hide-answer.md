# ADR-0078：TTS/ASR 状态机、朗读屏蔽与新题首次朗读隐藏答题区

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-20
- 相关文件：`src/ui/VoiceController.js`、`src/ui/speech.js`、`src/ui/PracticeScreen.js`、`styles/practice.css`

## 背景

用户反馈偶尔朗读单词后直接判对（例如 `my`）。可能原因：
- TTS 播放前虽已 `VoiceAdapter.pause()`，但服务器/浏览器中已有在途 partial/final；
- WebAudio 播放失败回退 `speechSynthesis` 时，某些浏览器不触发 `start`，此前只在
  `start` 后暂停语音，可能让 TTS 被采集；
- 新题首次朗读时答题区可见；答完后的复述朗读不需要隐藏答题区（已 disabled），
  但新题首次朗读时需要让用户明白现在不能输入，且隐藏不能造成布局高度跳动。

## 决定

1. **统一 TTS/ASR 状态机**：`VoiceController` 维护 `speechActive`（真实朗读中）与
   `inputPaused`（非朗读时希望 ASR 暂停）；实际发送门控 = `speechActive || inputPaused`。
   TTS 开始即暂停 ASR；TTS 结束时恢复到朗读前/期间记录的 `inputPaused` 状态（可能打开，
   也可能关闭），不再由各处零散决定 resume。
2. 流程状态：
   - 新题 `#renderCurrent` 设 `inputPaused=true`、`questionReading=true`；自动朗读
     真实开始时把 `inputPaused` 设为 false（朗读期间仍由 `speechActive` 暂停），
     朗读结束恢复为打开，ASR 开始识别；
   - 答题提交设 `inputPaused=true`；复述朗读期间暂停，朗读结束保持关闭直到下一题；
   - 下一题进入仍保持 `inputPaused=true`，自动朗读开始时设 false，结束时恢复打开；
   - 答错反馈结束（未锁定）设 `inputPaused=false`；若复述仍在播放，由 `speechActive`
     维持暂停到播放结束。
3. `VoiceController` 在 `speechActive` 为 true 时忽略 `onInterim`/`onFinal`，避免在途
   partial/final 或 TTS 回退被当成答案；单词 WebAudio 失败时 suspended/NotAllowed 不
   回退 speechSynthesis，解码/网络失败回退前同步暂停语音（`prepause`）。
4. **新题首次朗读隐藏答题区**：`#questionReading` 给 `.sw-practice__stage` 加
   `is-reading`，CSS 对 `.sw-type-row`/`.sw-slots`/`.sw-tiles`/`.sw-segments`/`.sw-match`/
   `.sw-judge` 使用 `visibility: hidden`（保留布局高度，不使用 `display:none`）；
   朗读开始/结束控制显隐。成功确认反馈不再隐藏输入区，保留 disabled 状态。
5. 点击 Hear word / Hear sentence 时在手势内解锁共享 AudioContext；`onPlaybackIdle`
   处理播放失败/取消，恢复状态机，避免 ASR 永久暂停。

## 验证

- `tests/p14/voiceController.test.js`：`inputPaused` 的 TTS 前关闭/打开状态在朗读结束
  后分别保持/恢复；speechActive 期间 partial/final 被忽略；
- `tests/p14/voiceWordAudio.test.js`：suspended 上下文不回退 SpeechSynthesis；
- `tests/p14/voiceCoverage.test.js`：`is-reading` 使用 `visibility:hidden`、
  成功态不隐藏；
- X1 真实 Chrome：新题 `my` 朗读时 `.sw-type-row` `visibility:hidden`、高度 66px；
  朗读结束 `visibility:visible`、高度仍 66px；输入 `my` 正确后反馈 `Yes! my.` 且
  `.sw-type-row` 仍可见（未隐藏）；
- `--phase=p14` 通过。

## 后果

- ASR 暂停/恢复统一由 TTS 状态机控制，不会因复述朗读或切题瞬间被误采集；
- 新题首次朗读时答题区隐藏但布局不跳动，反馈阶段输入区保留展示；
- 在途 TTS/ASR 结果在朗读期间被屏蔽，仍接受真实字母判断。
