# ADR-0066：letter-KWS 实验评估与放弃

- 状态：Rejected（实验已撤下）
- 日期：2026-12-29
- 影响条款：DESIGN §2.1 语音输入、R-VOICE-10
- 相关文件：`docs/LETTER_RECOGNITION_RESEARCH.md`、`src/input/VoiceAdapter.js`

## 背景

在 `feat/p14-letter-kws` 分支尝试了 `sherpa-onnx-node` +
`sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01` 作为英文孤立字母识别
后端，并把代码/词表挂载到最瘦容器、兼容现有 Vosk 协议。真实录音测试效果很差。

## 调查结果

1. 模型是**关键词检出（KWS）**，不是通用 ASR；只输出固定词表命中，无 partial。
2. 真人约 12 秒“school bag”字母串录音：KWS 只命中 `l`、`b`；Vosk 字母 grammar
   能解出更多字母，通用 Vosk 转写可猜出 `school bag`。
3. 词表已按模型 `bpe.model` 的 SentencePiece token 重新生成并核对；把
   boost/threshold 从 `:0.5 #0.1` 扫到 `:2.0 #0.35` 以及去掉分数，均无法
   恢复更多字母（只会误触发 `o`）。不是词表 token 拼写或阈值单点问题。
4. 外部佐证：sherpa-onnx issue #2678 报告 English GigaSpeech KWS 识别率
   <10%，官方文档也说明 KWS 只适合固定关键词/短语；英文 KWS 对孤立短字母
   名域外且声学区分弱。
5. 调研到更适合逐字符口述的成熟方案：Moonshine Voice（MIT，Python/JS WASM/
   C++），提供 `AlphanumericListener`、spelling-CNN 与 `MOONSHINE_FLAG_SPELLING_MODE`；
   其他参考项目：SonicWords、spelling-amniotas、sBee、VoxAlpha。

## 决定

- 放弃 KWS 实验：删除 `tools/kws/`、`kws` Compose 服务、`/kws/asr` 与
  `/kws/health` 代理、`?voice=kws` 开关、相关测试、容器与镜像。
- 默认语音仍使用 Vosk 受限 grammar；后续在 `feat/p14-moonshine` 分支测试
  Moonshine 的 spelling 模式。调研细节沉淀在
  [`docs/LETTER_RECOGNITION_RESEARCH.md`](../LETTER_RECOGNITION_RESEARCH.md)。

## 后果

- 不再维护一个对本项目目标无效的 KWS sidecar；镜像/容器垃圾已清理。
- 若未来需要关键词唤醒/固定短语检测，可重新评估 KWS，但不用于单个字母识别。
