# 语音输入 V0 验证记录

- **日期**：2026-12-28
- **阶段**：P14 / V0（真实字母识别验证）
- **状态**：**阶段性通过**（合成音 + 成人真人样本 + 本地完整链路；儿童样本待补测）
- **服务**：`ws://funasr.z-core.cn/v2/asr`，`mode=2pass`，`chunk_size=[5,10,5]`，`itn=false`
- **结论**：链路与协议可用；`/v2/asr` 对孤立字母不稳定，旧 `/asr` 配
  `language=en` 后成人真人样本 9/10 正确（唯一 `c` 异常待复测）；可在保留儿童样本
  复测的前提下进入 UI 实现。

## 方法

1. 用本机 `flite` 合成英语样本（机器音，仅用于打通链路与观察输出形态）；
2. `ffmpeg` 转 16kHz 单声道 PCM16LE；
3. 按 60ms 分片实时发送到真实 `/v2/asr`，输入结束后发送
   `{"is_speaking":false,"is_end":true}`；
4. 记录 `2pass-online` 增量与 `2pass-offline` 最终文本（C++ Runtime 不发送 `is_end`）。

## 结果（原始离线文本）

| 合成文本 | 期望 | `/v2/asr` 离线输出 | 说明 |
|---|---|---|---|
| `C, A, T` | 字母序列 `cat` | `c xt。` | 丢字母、混入多余字母 |
| `cat` | 整词 `cat` | `catter。` | 整词识别错误 |
| `ch` | 选项 `ch` | `ch。` | 可直接匹配 |
| `see ay tee` | 字母拼写 `cat` | `c at。` | 分词受空格影响，可解析为 `cat` |
| `double u` | 字母 `w` | `log, what areyou。` | 未识别字母名 |
| `dash` | `-` | `flash。` | 未识别符号词 |
| `apostrophe` | `'` | `oppassstrophy。` | 未识别符号词 |

补充（Flite `slt` 女声，带停顿的字母名）：

| 合成文本 | 期望 | `/v2/asr` 离线输出 | 说明 |
|---|---|---|---|
| `see. ay. tee.` | 字母拼写 `cat` | `cat。` | 加停顿后整词命中 |
| `see aitch` | 选项 `ch` | `zh。` | 未识别 |
| `dash` | `-` | `cash。` | 未识别 |
| `apostrophe` | `'` | `apostropy。` | 接近但仍错误 |
| `double you` | `w` | `doubleyou。` | 解析器已有 `doubleyou`→`w` 映射 |

另测 `mode=online` / `mode=offline` 在合成样本上与 2pass 同样不稳定；
加停顿的 `see. ay. tee.` 是唯一干净命中的例子，说明语速/停顿对识别影响很大。

原始事件形态（节选）：

```text
cat-letters: 2pass-online 随 / 也 → 2pass-offline "c xt。" is_final=true
cat-word:    2pass-online kat → 2pass-offline "catter。" is_final=true
ch:          2pass-online 谁也 → 2pass-offline "ch。" is_final=true
```

## 观察

- `/v2/asr` 2pass 的在线增量可能夹带中文，离线结果也可能带中文标点/空格；
  应用端与 ASR 端的白名单过滤仍有必要。
- 离线最终结果需要以 `mode=2pass-offline` 且 `is_final:true` 为准；没有 `is_end`。
- 合成机器音下，单个字母名、`double u`、`dash`、`apostrophe` 的识别率不足；
  这可能是机器音导致的，也可能是通用中英模型对孤立字母的固有限制。
- `ch` 与 `see ay tee → c at` 表明「整段字母串」可以作为单次结果出现，
  解析器需要同时支持目标词/前缀匹配与选项匹配。

## 真人录音初步（2026-12-28，成人英语，Wikimedia Commons）

为排除机器音影响，临时下载了 Wikimedia Commons 的 `En-us-*.ogg` 真人发音
（仅作本地验证，不入库、不提交）：字母 a—i、单词 `cat`，以及用字母录音拼接的
`ab`、`ch`、`ci`。发送时在末尾补 1.5—3 s 静音；**尾部静音不足时 VAD 可能来不及
产出 offline 结果**（例如 b/c 在 300ms 尾部时只有空最终事件，补到 1.5s 后才出现
`b` 等结果），真实客户端必须保持连续音频流并正确等待 offline。

| 样本 | 期望 | offline 结果 | 说明 |
|---|---|---|---|
| 字母 a | a | `哎` | online 曾有 `a`；offline 变中文 |
| 字母 b | b | `b` | 正确 |
| 字母 c | c | `x，i` | 错 |
| 字母 d | d | `d` | 正确 |
| 字母 e | e | `e` | 正确 |
| 字母 f | f | `f` | 正确 |
| 字母 g | g | `j。i` | 错（online 曾有 `g`） |
| 字母 h | h | `h` | 正确 |
| 字母 i | i | `i` | 正确 |
| 单词 `cat` | cat | `cat` | 正确 |
| 拼接 `a`+`b` | a b | `ab` | offline 合成 `ab`；解析器按目标前缀处理 |
| 拼接 `c`+`h` | c h | 第一段 offline `see`，第二段只有 online `h` | 短尾段未产出 offline；需要更长连续音频/收尾验证 |
| 拼接 `c`+`i` | c i | 第一段 `see`，第二段 `，爱` | 错 |

**初步结论**：成人真人单字母 offline 离线命中约 6/9（a/g/c 有错，a 只在 online 命中），
整词 `cat` 命中；但字母被转成中文、错字母和尾段未出 offline 都是需要解决的问题。
这不是儿童样本，样本量也小，**不能据此判定 V0 通过**；它说明链接与整词路径可行，
下一步需要更多真人/儿童样本，并验证热词/参数/别名或 ASR 端增强能否把字母命中率提高。

## 对比：旧 `/asr`（SenseVoiceSmall）在同一真人样本上的表现

同一批成人真人录音（a—i、`cat`、拼接的 `ab`/`ch`/`ci`）也走旧 `/asr`
（只读探测，未改旧服务），offline 最终文本：

| 样本 | 旧 `/asr` 结果 | 新 `/v2/asr` 结果 |
|---|---|---|
| a | `哎` | `哎`（online 曾为 `a`） |
| b | `B` | `b` |
| c | `C` | `x，i` |
| d | `第` | `d` |
| e | `异议` | `e` |
| f | `F` | `f` |
| g | `G` | `j。i` |
| h | `H` | `h` |
| i | `爱` | `i` |
| 单词 `cat` | `cat` | `cat` |
| 拼接 a+b | `哎，B` | `ab` |
| 拼接 c+h | `CH` | 第一段 `see`，第二段只有 online `h` |
| 拼接 c+i | `CI` | 第一段 `see`，第二段 `，爱` |

**观察**：同一小样本上，旧 `/asr` 对英文大写字母/连续字母串（`B`、`C`、`G`、`CH`、
`CI`）更稳定；新 `/v2/asr` 在 d/e/i 上更好。两者都会把部分字母转成中文音译
（`哎`、`第`、`异议`、`爱`）。最终选择哪个后端（或是否为字母增加受限中文别名表）
必须以更大真人/儿童样本和实际错误成本判定；**当前不据此切换默认链路**，也不改旧 `/asr`。

## 进一步实验：SenseVoice 语言模式（本地直接调用，不改线上服务）

旧 `/asr` 的引擎本地加载同一模型，用同一批成人真人字母录音直接测试
`language=zh` / `en` / `auto`（尚未修改线上 `/asr`）：

| 样本 | zh | en | auto |
|---|---|---|---|
| a | 哎 | A | A |
| b | B | B | B |
| c | See | See | See |
| d | 第 | Dee | D |
| e | E | E | いい？ |
| f | F | F | F |
| g | G | G | G |
| h | H | H | H |
| i | 爱 | I | i |
| j | J | Jy | jy |
| k | K | K | K |
| m | M | M | M |
| n | 嗯 | In | In |
| o | 哦 | Oh | Oh |
| p | P | P | P |
| q | Q | Q | Q |
| r | 2 | A | A |
| s | S | S | S |
| t | 7 | Tea | Tea |

`language=en` 把几乎全部中文音译变成英文大写字母/字母名（`See`/`Dee`/`Oh`/`Tea`
已在解析器的字母名表内；`Jy`/`In` 可加别名）；`r` 仍被错听为 `A`。同一批样本里的
人类拼接序列在 `en` 下得到 `C, H`、`C, I`、`A, B`，`cat` 得到 `Cat`；
Flite 合成词 `hyphen→Hyhen`、`minus→Minus`、`apostrophe→Apostrophe`、
`double you→W`、`single quote→Single quote`、`dash→Tash`。说明**限制词/语言**
比换模型更有希望，最可行路线是：为 SpellWell 提供受限的英文语言模式，
并继续用应用端白名单/别名过滤。

**已确认（2026-12-28）**：所有者同意保留 `?profile=letters` 字母清洗与旧
`/asr?language=en` 可选语言参数（默认行为不变），更新并对齐文档/技能；热词可在旧
`/asr` 可用时试验。另定：旧 `/asr` 的 WebSocket 协议之后要迁移到官方 C++ Runtime，
该替换在当前 SpellWell 语音工作完成后再做。

**2026-12-29 更新**：字母模式主引擎已改到 Vosk 受限词表（ADR-0062 / `docs/VOSK_LETTERS.md`），
本文件的 FunASR V0 结论保留为回退与对照依据；Vosk 实验分支、Vosk 服务本地验收已通过，
生产 Vosk 服务尚未部署。

## 本地完整链路验证（2026-12-28，代码已改、服务未部署）

在本地按新代码启动 FunASR 网关（默认 `ASR_LANGUAGE=zh`，仅请求带
`/asr?language=en`），再经 `tools/serve.mjs` 的 `/asr` 同源代理发送同一批成人
真人录音（带 VAD、1.5s 尾部），最终文本：

| 样本 | 最终文本 |
|---|---|
| a | `A.` |
| b | `B.` |
| c | `s.`（先前直接推理为 `See`，VAD 后为 `s`，仍需复测） |
| d | `D.` |
| e | `E.` |
| r | `R.`（直接推理时为 `A`，完整链路为 `R`） |
| t | `Tea.` |
| 单词 `cat` | `Cat.` |
| 拼接 `c`+`h` | `C, H.` |
| 拼接 `c`+`i` | `C I.` |

说明：`A`/`B`/`D`/`E`/`R` 是规范字母；`Tea` 映射 `t`；`Cat` 作为整词命中；
`C, H` / `C I` 可拼成选项或目标前缀。`c` 的 `See`→`s` 差异说明 VAD 切片会影响
单字母结果，需要真人/儿童重复样本确认。`/health` 与 `/asr` 同源代理均已实际连通。
**线上 `/asr` 与 `/v2/asr` 尚未部署此次改动。**

## V0 阶段性判定

- 选用 **旧 `/asr` + 可选 `language=en`** 作为 SpellWell 字母模式主链路；
  `/v2/asr` 2pass 与 `?profile=letters` 保留为可选/实验。
- 成人真人样本（10 项）在本地完整 VAD/代理链路下 9 项符合预期；`c` 在 VAD 后
  得到 `s`，列入上线前复测与调参清单。
- 儿童真人样本尚未收集；该风险带入 V5 真机验收，不阻塞 V3/V4 的实现（默认关闭开关，
  不改变现有键盘/点选路径）。

## 本地浏览器真实音频 E2E（2026-12-28）

启动本地更新版 FunASR 网关（8799，默认 zh，仅请求带 `language=en`）和 `tools/serve.mjs`
同源代理（4199，`ASR_LEGACY_URL=ws://127.0.0.1:8799/asr?language=en`），用 Chrome
`--use-file-for-fake-audio-capture` 播放成人真人 `B` 录音循环，走完整
麦克风→PCM16→同源 `/asr`→FunASR→`VoiceAdapter`（legacy）→`VoiceController`→
`PracticeScreen` T-TYPE：

- 开关初始 `Voice off`；点击后进入 `Listening`（健康检查、WebSocket start/started 完成）。
- 识别结果到达后 T-TYPE 输入框得到 `b`，状态短暂 `Heard`；关闭后回到 `Voice off`。
- 无页面异常；只有预期的 headless `speechSynthesis` 失败警告和
  `ScriptProcessorNode` 弃用警告。

同一链路此前已用 Python 客户端验证 `a`/`b`/`d`/`e`/`r`/`t`/`cat`/`C,H`/`C I`
等样本。该证据为本地真实链路；**生产 FunASR 与 SpellWell 部署未执行**。

## 全部题型语音浏览器验证（2026-12-28，Node 注入补齐题）

在 Chrome 无头 + 同源 mock `/asr`（headless `speechSynthesis` 不可用，仅影响朗读）下，
用调试会话把目标词 `book` 的指定题型插入下一题，逐类验证：

- `T-CLOZE`：说整词 `BOOK`，输入 `book` 并正确提交。
- `T-EDIT`：预填 `boook`，依次说 `B`/`OO`/`K`，输入从 `boook`→`b`→`boo`→`book` 后提交。
- `T-JUDGE-FIX`：claim `boook`，说 `WRONG` 激活 Wrong 选项并出现预填输入框；再说
  `B`/`OO`/`K`，预填被首字母清空并拼成 `book` 后提交。
- `T-MATCH`：在多选项中说 `BOOK`，语音激活对应选项并提交。
- `T-REORDER`：说首个槽位字母，槽位进入选中态（`aria-pressed=true`）。

`T-SEQUENCE` 已在另一组测试中通过语音选中字母块。上述测试只用 `session.insertRepair`
注入测试题；生产代码、judge 与学习状态写入没有改动。

## 生产部署与安全上下文（2026-12-28）

- 已按所有者批准重启 x1tablet 的 `funASR.docker` 网关；旧 `/asr?language=en` 经
  `funasr.z-core.cn` 返回 `B.`，默认 `/asr` 仍返回 `B。`，`/v2/health` 正常。
- 已重建 `spellwell` 容器（`docker compose up -d`），后端 `tools/serve.mjs` 统一走
  `funasr.z-core.cn`；经 `http://spellwell.z-core.cn` 的 `/health`、`/v2/health` 和
  Python WebSocket `/asr?language=en` 验证通过。
- `wx.z-core.cn` **未改动**，未增加 `/asr` 或 `/health` 反代；共享 ASR 不暴露公网。
- 后续已在 serverhome 安装 `*.z-core.cn` wildcard HTTPS 证书；通配 A 记录保持
  `100.66.66.203`，`spellwell` 的临时 A 记录已删除。已关闭节点级 Tailscale Serve
  的 443 映射，nginx 重建后绑定 `100.66.66.203:443`；Chrome 经真实 DNS 访问
  `https://spellwell.z-core.cn` 的假麦克风 `B` → T-TYPE `b` 生产链路通过。
  Tailscale Services（`svc:*`）仍在独立 VIP 上运行。详见 [`VOICE_DEPLOY.md`](VOICE_DEPLOY.md)。

## 热词实验记录

- 旧 `/asr`（SenseVoiceSmall，Python `AutoModel`）：本地分别传入 `hotword` 字符串、
  `hotwords` 列表和 JSON 字符串，输出与不传时完全相同（`See.`），没有报错但也没有
  效果；该模型不支持热词。
- `/v2/asr`：向真实 Runtime 传英文热词 JSON 后输出不变；当前 Runtime 的 LM 已关闭，
  且加载中文 Paraformer，不能期待热词在当前部署中生效。
- 结论：热词实验放到旧 `/asr` 迁移到官方 C++ Runtime / 启用合适模型与 FST LM 之后再做；
  当前不做生产热词配置。

## 后续（V0 未完成项）

1. 用真人/儿童录音重跑同一组样本（单字母、易混字母组、整词、`dash`、`apostrophe`、
   `double u`、连续拼写），并把录音保存为固定回归样本（不提交隐私音频）。
2. 对比 `2pass` / `online` / `offline`、`itn`、`punc` 以及可用 hotwords 的影响；
   不在未验证前修改共享热词文件或切换模型。
3. 根据结果决定是否需要受限的字母名别名/热词，或调整语音输入方案。

**V0 通过标准**：在明确的真人样本集上，原始 ASR 文本经解析器后能达到可接受的
字母拼写/整词/选项识别率；未达成前不进入 V3/V4 UI 集成。
