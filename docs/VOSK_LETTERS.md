# Vosk 受限词表字母识别实验（2026-12-28）

**状态**：已接入 Vosk 实验分支（SpellWell `feat/p14-voice-vosk`、FunASR 网关
`feat/vosk-letters`）；生产 Vosk 服务尚未部署，生产页面会回退旧 `/asr`。

参考：

- [alphacep/vosk-api](https://github.com/alphacep/vosk-api)：离线、流式、可重配词表（每个
  `KaldiRecognizer` 可传 JSON grammar）。
- `vosk-model-small-en-us-0.15`：约 40MB，Apache 2.0。
- 用户提出的方向：孩子直接读字母名时，用 26 个字母 + `[unk]` 的 grammar 限制解码空间。

## 本地实测

环境：临时安装 `vosk 0.3.45` 到 `/tmp/vosk-pkg`，模型
`vosk-model-small-en-us-0.15`（从 HuggingFace 镜像获取，未改项目依赖/未部署）。
输入：成人 `en-us-b/c/d` 真人录音（Wikimedia Commons，16k 单声道 WAV），
grammar = `["a"..."z","[unk]"]`（JSON 数组）。

| 样本 | 无 grammar | 26 字母 grammar |
|---|---|---|
| b | partial `be`，final `be` | partial `b`，final `b` |
| c | partial `see`，final `see` | partial `c`，final `c` |
| d | partial `the`，final `d` | partial `d`，final `d` |

结论与用户判断一致：

- grammar 把同音词（be/see/the）压回字母空间，三个样本都直接得到期望字母；
- `PartialResult` 有流式字母文本（可输出到控制台/调试面板），final 是稳定结果；
- 模型 40MB 级，CPU 上毫秒级，适合作为字母/拼写专用低延迟方案。

## 风险与待验证

- 只测了 3 个成人字母样本；儿童发音、噪声、口腔距离、不同麦克风仍需真机样本。
- 只测 26 字母 grammar；未验证全部 26 个字母和 `[unk]` 阈值，需收集覆盖 a—z 的样本。
- grammar 里只有单字母时，整词 "pencil"/"book" 如何解码、是否会把整词拆成字母，
  尚未测试；T-TYPE/T-CLOZE 等允许整词的题型建议按题构建 grammar（字母 + 当前目标词 +
  可能的干扰项），或保留 FunASR 负责整词。
- T-SEQUENCE/T-FILL 需要 `oo`/`ch`/`sh` 等 grapheme，这些不是单字母 grammar 的直接
  产物；需要先按单字母流识别，再由应用端按目标/选项做字母序列解析（现有
  `voiceTranscript.js` 已有类似逻辑），或把 grapheme 目标也纳入 grammar（需验证词典）。
- Vosk 的 `[unk]`、静音/噪声处理、断句 VAD 与超时需要在服务端加保护；仍需做会话/并发/
  音频大小限制。
- 需要决定运行位置：x1tablet 上的本地 Python 服务（推荐，40MB 模型一次加载，浏览器
  仍只连 SpellWell 同源代理）还是浏览器 WASM（会引入约 40MB 下载与前端资产依赖）。

## 建议的下一步（待确认）

1. 收集 a—z 的真人/儿童录音，做 grammar 全字母对照表（错误率、partial 延迟）。
2. 写 ADR：Vosk 本地字母服务（独立于 FunASR）与 SpellWell 的接入协议、fallback、
   同源代理和开关；保持 `wx.z-core.cn` 不暴露、先只在 tailnet 测试。
3. 如果方向确认，再实现新分支的 Vosk 适配器/后端；FunASR 保留用于整词或作为 fallback，
   不直接删除现有实现。

## 分支接入记录（2026-12-29）

- 网关：新增 `/vosk/asr`、`/vosk/health`；`VoskEngine` 延迟导入 vosk，模型缺失不会
  影响既有 FunASR 路由；`/vosk/asr` 支持 `start(grammar)`、`set_grammar`、
  `partial`、`final`、`stop/stopped`。
- 客户端：`VoiceAdapter` 增加 `vosk` 协议与 `setGrammar`；`VoiceController` 默认
  先尝试 Vosk，健康检查失败回退 `legacy`；`PracticeScreen` 按当前题目的目标词/选项
  构造 grammar；`tools/serve.mjs` 增加 `/vosk/asr`、`/vosk/health` 代理。
- 本地真实链路：成人 `en-us-b` 录音经 Vosk 服务返回 `interim b` → `final b`，
  浏览器 T-TYPE 写入 `b`；整词 `pencil` 在 T-SEQUENCE 通过
  `target-sequence` 判对。
