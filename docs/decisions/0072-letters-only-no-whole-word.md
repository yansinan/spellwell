# ADR-0072：语音只做逐字母拼写，取消整词热词

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-02、R-VOICE-09、R-VOICE-14
- 相关文件：`src/ui/PracticeScreen.js`、`src/input/voiceTranscript.js`、`tools/vosk/vosk_service.py`、`tools/moonshine/app/server.py`

## 背景

用户明确不需要把 `Desk` 这类整词作为语音识别对象或热词，要求孩子逐个字母拼出来。

## 决定

1. 前端 `PracticeScreen.#voiceGrammar()` 不再下发目标词/单位/选项，统一返回空数组；
2. Vosk `normalize_grammar()` 忽略任何客户端 extras，grammar 只保留 26 个小写字母 + `[unk]`；
3. Moonshine `LetterLineListener` 只接受 `AlphanumericMatcher.classify_sequence` 能识别出的
   单字母/字母名/NATO/符号词，不再把 `Desk` 等多字母普通词兜底拆成字母；
4. `extractVoiceLetters()` 只展开 `letters` token（单字母、字母名、NATO、符号词），
   多字母 `word` token 直接忽略；撇号/连字符需通过 `apostrophe` / `dash` 等字母级 token 说出。

## 验证

- 通过 X1 `/ensemble/asr`：TTS 整词 `desk` 不产生任何字母结果；
- TTS 拼读 `D E S K` 正常产生字母事件；
- `tests/p14/voiceTranscript.test.js` 更新整词 token 不展开；`voiceCoverage.test.js`
  检查前端 grammar 为空、Vosk 服务端不追加整词；`tools/vosk/test_vosk.py` 更新 grammar 断言；
- `--phase=p14` 通过。

## 后果

- 整词语音不再直接完成拼写，孩子必须逐字母拼读；Vosk 只保证字母识别，连续拼读仍由
  Vosk 处理，Moonshine 不把普通单词当字母串。
- 选项/字母块题型仍按字母流工作；撇号/连字符词需要按字母名或 `apostrophe`/`dash` 说出。
