# ADR-0063：语音输入改为单字母流式校验

- 状态：Accepted
- 日期：2026-12-29
- 影响条款：DESIGN §2.1 语音输入、R-VOICE-01/03/04/09
- 相关文件：`src/input/voiceTranscript.js`、`src/ui/PracticeScreen.js`、`tools/vosk/vosk_service.py`、ADR-0062

## 背景

生产 Vosk 上线后，所有者反馈两点：

1. Vosk 经常识别出连着的字母/整词（如 `pencil`），而孩子应一次说一个字母；
2. 输入不是流式的，必须等 VAD final 才填入；希望「一个字母说对、位置也对，就立即填入」，
   识别错也没关系。

根因：此前为了兼容整词，grammar 加入了当前目标词/可见选项，Vosk 会直接解码出 `book`/`pencil`；
前端只在 `final` 时调用 `applyVoiceToText`/`matchVoiceTargetSequence`，没有消费 `partial`。

## 决定

1. **grammar 永远只有 26 个小写字母 + `[unk]`**；服务端忽略客户端附带的整词/选项词；
   `[unk]` 清洗后只产出单字母（客户端即使收到连着的字母/整词，也拆成单字母流）。
2. **逐字母流式校验**：消费 Vosk 的 `partial` 与 `final`，把同一 utterance 中已处理的
   字母前缀去重，逐个尝试填入：
   - 文本输入（T-TYPE/T-CLOZE/T-EDIT/T-JUDGE-FIX 的输入框）：只接受等于目标词当前
     期待位置的字母；错误字母忽略；T-EDIT/T-JUDGE-FIX 未修改预填在首个正确字母时清空。
   - T-SEQUENCE/T-FILL：只接受下一个目标单位当前期待字母；单字母单位立刻落块，
     多字母单位（如 `oo`）暂存已匹配字母，单位完整后落块；错误字母忽略。
   - 选项型（T-MATCH/T-REORDER/T-JUDGE-FIX 按钮）仍按完整选项的最终结果匹配。
3. 输入框每次接受字母后派发 `input`，沿用现有「只确认正确、错误不判错」的自动提交；
   T-SEQUENCE/T-FILL 每次落块后沿用现有自动提交与重绘。
4. `VoiceController` 增加 `onPartial` 回调，练习页收到 partial 即可流式填入；控制台继续
   输出 `interim`/`stream-letter` 过程日志。
5. **语音输入开启时静音字母/选项朗读**：`#speakGrapheme`（T-SEQUENCE/T-FILL 字母块、
   T-REORDER 块、选项文字）在 `voice.enabled` 时直接跳过，避免填一个字母就被 TTS 打断；
   关闭语音后的手动点击和原有自动朗读行为保持不变。

## 后果

- 孩子说错/识别错只会被忽略，不会把错字母写进答案；需要再说一次期待字母。
- 不再支持语音整词（如一次说 `pencil` 直接完成）；这是有意取舍。选项型仍可按字母拼出选项。
- partial 与 final 可能重复同一批字母；客户端按 utterance 前缀去重，并在 final 后重置。
- 语音开启时字母/选项 TTS 被抑制；单词提示朗读（自动/按钮）仍保留，且仍会暂停/恢复麦克风。
- 真实链路：生产成人 `b` 在 partial 阶段即写入 T-TYPE；模拟 Vosk partial 连续
  `p`→`p e`→…→`p e n c i l` 逐块填入 T-SEQUENCE 并通过；错误字母不写入。
