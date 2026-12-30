# ADR-0065：语音输入支持整词，并补齐 T-SEGMENT

- 状态：Superseded（整词部分由 ADR-0072 取消；T-SEGMENT 单位流仍有效）
- 日期：2026-12-29
- 影响条款：DESIGN §2.1 语音输入、R-VOICE-02/03/04/09
- 相关文件：`src/input/voiceTranscript.js`、`src/ui/PracticeScreen.js`、`tools/vosk/vosk_service.py`、`tests/p14/voiceCoverage.test.js`、ADR-0063

## 背景

生产反馈例句填空（T-CLOZE）语音输入「没反应」：ADR-0063 把 Vosk grammar
固定为 26 字母后，孩子读出整个目标词（如 `fish`）时 Vosk 只给出错误单字母
（实测 `fish` 的音频在字母 grammar 下得到 partial `v`），客户端按「只接受
当前期待位置字母」忽略，于是没有任何可见变化。孩子逐字母读时仍能识别，
但期望同时支持「说出下一个正确字母」与「完整说出单词」，并且文本输入框
失去焦点时也要即时显示识别结果。

同时，`T-SEGMENT` 自 P14 起没有语音入口（没有可念的选项按钮），是唯一
未接入语音的题型。

## 决定

1. **grammar 恢复受限整词**：服务端 `normalize_grammar` 在 26 个字母与
   `[unk]` 之外接受客户端下发的目标词、多字母单位与可见选项（小写
   `a-z'-`、长度 2—32、去重、最多 96 项）；客户端在每题渲染时通过
   `#voiceGrammar()` 上报。单字母识别不受影响（真实 Vosk 验证 `f`/`i`
   仍返回 `f`/`i`）。
2. **整词仍走逐字符校验**：`extractVoiceLetters` 把 partial/final 中的
   整词拆成字符流（保留撇号/连字符），`advanceVoiceLetter` 只接受目标词
   当前期待位置；T-EDIT/T-JUDGE-FIX 未修改预填由首个正确字符清空。
3. **文本输入与焦点无关**：`#acceptVoiceTextLetter` 直接写当前题型输入框
   并派发 `input`，不以 `document.activeElement` 作为门控；T-CLOZE、
   T-TYPE、T-EDIT、T-JUDGE-FIX 共享同一路径。
4. **T-SEGMENT 接入语音**：消费同一字符流，按目标单位顺序匹配；每个
   非末尾单位完整后选中其后的目标间隙（多字母单位完整后触发），整词
   识别会自然完成全部切分。

## 后果

- 孩子可以逐字母说，也可以直接说完整单词；识别错误的字符仍被忽略，
  不会写入错字。
- 服务端 grammar 不再「只有 26 字母」，但额外词条经过白名单/长度/数量
  限制，仍不改变 `a-z - '` 的输入边界。
- ADR-0063 中「不再支持语音整词」的取舍被本 ADR 取代；其余单字符流、
  utterance 去重与语音静音规则保留。
- 全部 9 个题型都有语音入口；T-SEGMENT 的语音语义是「说出目标单位，
  自动标记单位后的间隙」。
