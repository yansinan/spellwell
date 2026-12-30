# 字母口述识别调研记录（2026-12-29）

## 结论

- **sherpa-onnx English GigaSpeech KWS 不适合本项目**：关键词检出不是通用
  ASR，孤立字母名是短音频、相近音（B/BE/BEE、C/SEE/SEA、I/EYE 等）多，
  英语模型表现差；真人录音只命中少量字母，调参和重打 token 后仍无改善。
- **默认保留 Vosk 受限 grammar**：当前对字母串更稳定，且已有整词/单字符流
  校验链路。
- **替代方案：Moonshine Voice**（已接入 `feat/p14-moonshine`，默认 small-streaming，见 ADR-0067；spelling-CNN 默认关闭以支持连续字母）。

## sherpa-onnx KWS 外部资料

- 官方文档：[Keyword spotting](https://k2-fsa.github.io/sherpa/onnx/kws/index.html)
  - KWS 是“只能解码给定关键词或空”的小型 ASR；关键词文件必须用
    `sherpa-onnx-cli text2token` 按模型 BPE 生成；`boost`/`threshold` 敏感。
- 相关 issue：[k2-fsa/sherpa-onnx#2678 low recognition rate on English gigaspeech KWS](https://github.com/k2-fsa/sherpa-onnx/issues/2678)
  - 报告中文模型 >90% 而 English GigaSpeech <10%；维护者建议正确 token 化、
    调高 boosting score/降低 threshold，或改用更大的 ASR 模型。
- 模型页：[Keyword spotting models](https://k2-fsa.org/models/kws/)：
  English GigaSpeech XL 3.3M 是基础模型，可微调但非开箱即用的字母识别器。

## 本项目实测

- 真人录音约 12.27 秒，内容按通用 Vosk 转写接近 `school bag` / 字母串；
- KWS 流式输出仅 `4.42s: l`、`8.23s: b`（停止前已产生，确认为流式）；
- Vosk 字母 grammar 同期可输出 `s c s o l / l / b a g ...`；
- 关键词词表 token 用模型自带 `bpe.model`（SentencePiece Unigram）核对过，
  阈值 sweep（`:0.5 #0.1`—`:2.0 #0.35`、无分数）无改善。

## Moonshine Voice

- 仓库：[moonshine-ai/moonshine](https://github.com/moonshine-ai/moonshine)
  （MIT，C++/Python/JavaScript WASM/iOS/Android，端侧低延迟流式）。
- 字母/数字口述支持：
  - [AlphanumericListener](https://github.com/moonshine-ai/moonshine/blob/main/language-bindings/python/src/moonshine_voice/alphanumeric_listener.py)
    支持字母名、NATO 字母表、数字、标点、`capital H`、`double u`、undo/clear/stop；
  - spelling-CNN 模型（`spelling_cnn.ort`）与
    `MOONSHINE_FLAG_SPELLING_MODE` / `spelling_model_path` 做拼写融合；
  - 可走 Python `moonshine-voice` 或浏览器 `@moonshine-ai/moonshine-wasm`；
  - 文档：[API Classes](https://moonshine-voice.readthedocs.io/en/latest/api/classes/)。

## 其他参考开源项目

- [SonicWords](https://github.com/jamshao/sonicwords)：Android + Vosk 离线逐字母拼写。
- [spelling-amniotas](https://github.com/johnbalatro064pro-design/spelling-amniotas)：Android + Vosk “Speak Next Letter”。
- [sBee](https://github.com/suryanm/sBee)：React Native 拼写游戏，调用系统语音识别解析字母名。
- [VoxAlpha](https://github.com/jhinrichsen/VoxAlpha)：PWA + whisper.cpp WASM 练 NATO/ICAO 字母表。
- [QUILL 拼写模式说明](https://quillforall.org/docs/quilllite-userguide.html)：Moonshine spelling mode 的实际产品用法。
