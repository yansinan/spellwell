# Vosk 受限词表字母识别实验（2026-12-28）

**状态**：已合并 SpellWell `main` 的项目内 Vosk sidecar
（`tools/vosk/`）；**Vosk 不在 FunASR 仓库**。Vosk sidecar 已部署到 tailnet `spellwell.z-core.cn`；当前分支已移除 FunASR 回退，Vosk 不可用时语音直接报错。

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
2. 写 ADR：Vosk 本地字母服务（独立于 FunASR）与 SpellWell 的接入协议、同源代理和开关；
   保持 `wx.z-core.cn` 不暴露、先只在 tailnet 测试。
3. 如果方向确认，再实现新分支的 Vosk 适配器/后端；**2026-12-29 所有者进一步决定：
   去掉当前分支的 FunASR 实现，只保留 Vosk；FunASR 仅在旧分支保留历史实现。**

## 分支接入记录（2026-12-29）

- 项目内 sidecar：`tools/vosk/server.py` + `vosk_service.py` 提供 `/vosk/asr`、
  `/vosk/health`；`vosk==0.3.45` 延迟导入，模型缺失只报告 unavailable；
  `/vosk/asr` 支持 `start(grammar)`、`set_grammar`、`partial`、`final`、`stop/stopped`。
  FunASR 仓库的临时 Vosk 分支已删除，FunASR 只保留 `/asr`、`/v2/asr`。
- 客户端：`VoiceAdapter` 只支持 `vosk` 协议；`VoiceController` 只调用 Vosk
  （健康检查失败进入 error，不再回退 FunASR）；`tools/serve.mjs` 只代理
  `/vosk/asr`、`/vosk/health`。**grammar 固定为 26 字母 + `[unk]`**，目标词/选项
  不再进入 grammar；`PracticeScreen` 消费 partial/final 的单字母流并按当前期待位置
  立即填入（错误字母忽略）；语音开启时不朗读字母/选项。
- Compose：根 `docker-compose.yml` 增加 `vosk` sidecar（构建 `tools/vosk`，模型
  `tools/vosk/models` 只读挂载）；`spellwell` 通过 `ws://vosk:8767/vosk/asr` 访问。
- 2026-12-29 追加：grammar 去掉目标词/选项（26 字母 + `[unk]`），侧车镜像重建；
  `PracticeScreen` 改为单字母流式填入；语音开启时不朗读字母/选项。
- 2026-12-29 再追加（ADR-0065）：实测字母 grammar 下说整词 `fish` 只得到 partial `v`，
  因此 grammar 恢复受限整词（目标词/单位/选项，白名单 `a-z'-`、上限 96），客户端继续
  拆成单字符流校验；真实 Vosk 中 grammar=`[fish]` 时整词 `fish` 得到 `fish`，单字母
  `f`/`i` 仍是 `f`/`i`；T-CLOZE 不依赖焦点，T-SEGMENT 按单位流选中间隙。
- 本地真实链路：成人 `en-us-b` 录音经 Vosk 服务返回 `interim b` → T-TYPE 立即写入
  `b`；T-SEQUENCE 的连续字母由模拟 Vosk 流验证逐块填入（整词直接完成已被 ADR-0063 取代）。
- 生产部署（2026-12-29，tailnet）：x1tablet `docker compose up -d vosk` 并重建
  `spellwell`；`https://spellwell.z-core.cn/vosk/health` HTTP 200；生产 Chrome 假麦克风
  成人 `b` → T-TYPE `b`（partial 即填）；`wx.z-core.cn` 未改。

- 2026-12-30 再变更（ADR-0072）：取消整词热词；Vosk grammar 再次固定为 26 字母 + `[unk]`，忽略客户端 extras；Moonshine 也不再拆分普通整词。
