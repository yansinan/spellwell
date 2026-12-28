# SpellWell 语音输入方案（草案）

- **状态**：已确认（2026-12-28）。决定见 [ADR-0061](decisions/0061-voice-input.md)；
  本阶段编号 **P14**，排在原 P14「运行中自适应队列」之前（后者顺延为 P15）。
- **V0 后修订（2026-12-28，所有者已确认）**：真人成人样本显示 `/v2/asr` 对孤立英文字母的中文音译/错字
  较多；同一批样本用 SenseVoice 的 `language=en` 显著更好（见
  [`VOICE_V0.md`](VOICE_V0.md)）。因此字母模式改用同源
  `/asr?language=en`（旧 `/asr` + 可选语言参数，默认行为不变）；
  `/v2/asr?profile=letters` 保留为可选/实验路径。详见 ADR-0061 补充。
  热词已实测：SenseVoice 不支持，`/v2/asr` 当前 LM 关闭也无效；等旧 `/asr` 迁移到
  官方 C++ Runtime 后再评估。旧 `/asr` 的 WebSocket 协议替换安排在当前 SpellWell
  语音工作完成之后。
- **2026-12-29 引擎修订**：用户决定字母模式换成 Vosk 26 字母受限词表（ADR-0062），
  Vosk 的 partial/final 流式协议与题目 grammar 已接入实验分支；FunASR `/asr?language=en`
  保留为 Vosk 不可用回退。生产 Vosk 服务未部署。
- **日期**：2026-12-28
- **参考**：`http://funasr.z-core.cn/skills`（`funasr-ws-service` v3.2.0，2026-12-28 实测可用）
- **目标**：用 FunASR 的官方 `/v2/asr` 2pass 接口，让孩子可以用「念字母」完成拼写题和选项选择题。

## 0. 结论摘要

1. **链路**：浏览器采集 16kHz 单声道 PCM16LE → 同源 `wss://<本站>/asr?language=en`
   → FunASR `ws://100.66.66.249:8766/asr?language=en`（SenseVoice，英文模式）。
   `/v2/asr` 仍保留且可选字母白名单；浏览器不直连 8766；旧 `/asr` 不带
   `language` 时行为不变。
2. **识别结果只产出标准拼写字符**：`a-z`、`-`、`'`。ASR 端做字符白名单清洗，应用端再做
   同规则的解析与过滤；中文、标点、空格、填充词、未识别词一律不进入输入。
3. **题型分两批**：先接四个键盘输入题型（T-TYPE、T-EDIT、T-JUDGE-FIX 的改错输入、
   T-CLOZE），再接选择/字母块题型（T-SEQUENCE、T-FILL、T-MATCH、T-REORDER，
   T-JUDGE-FIX 的 Correct/Wrong 选项）。T-SEGMENT 没有字母选项，暂不接。
4. **复用现有唯一判定入口**：语音只负责把字母写进输入框，或激活可见选项按钮；
   自动确认仍然只走 `buildAnswerEvents` + `PracticeSession.preview`（ADR-0055/0057）。
5. **开关**：放在 Sound 左边，默认关闭；按钮同时显示 `Off / Connecting / Listening /
   Heard / Retry / Error` 等状态，点击可开/关。开始聆听与一次识别结束时各响一次提示音。
6. **先做可行性验证（V0）**：FunASR 是通用中英语音模型，孤立英文字母的识别率是本方案
   唯一需要先用真实音频验证的硬前提；验证结果决定字母表、协议参数和是否需要 ASR 端增强。
7. **已确认的交互规则**：整个单词或连续念出的完整字母拼写都算对；提示音只看语音是否
   开启、不跟随静音开关；语音开关状态跨题保持并写入本机缓存；不新增语音
   `clear` / `backspace` 指令。

## 1. 目标与非目标

### 目标

- 能用语音逐个念字母完成所有**文本输入**题型，能说出正确单词或连续念出完整字母拼写时
  直接判对（ASR 因连读返回整个单词/整段字母串也算）。
- 能在**选项/字母块**题型中念出某个选项的字母，选中该选项（例如选项为
  `ae / ie / ou / ch`，念出 `ch` 就选中第四项）。
- 识别 `-`（dash/hyphen）和 `'`（apostrophe）等词中可能出现的符号。
- 识别开始、识别结束时给出可感知的提示音。
- 开关旁边能看出当前状态，且开关默认关闭。
- ASR 端和应用端都过滤不需要的字符，不产生额外输入。
- 不新增 npm 依赖、不引入构建工具、不改题型判定逻辑、不写学习状态。

### 非目标（首版）

- 不做语音唤醒、TTS 对讲、语音指令（不增加 `clear` / `backspace` / `next` 等命令）。
- 不做浏览器原生 `SpeechRecognition` 回退；只走 FunASR，避免两套识别结果混用。
- 不录音、不落盘、不把音频写入日志；不上传除了当前语句以外的历史音频。
- 不改旧 `/asr` 的行为，不影响 `script-practicing` 等现有客户端。
- 不做听力题、不新增题型、不调整调度/记忆状态。
- 不支持 T-SEGMENT 的间隙选择（没有可念的字母选项）。

## 2. 现状与约束

### 2.1 学习端输入点

`src/ui/PracticeScreen.js` 中现有两类输入：

| 输入方式 | 题型 | 现有控件 |
|---|---|---|
| 文本输入框 | T-TYPE、T-CLOZE、T-EDIT、T-JUDGE-FIX（选 Wrong 后） | `[data-role="type-input"]`、`cloze-input`、`edit-input`、`judge-input` |
| 答案按钮/字母块 | T-SEQUENCE、T-FILL、T-REORDER、T-MATCH、T-JUDGE-FIX（Correct/Wrong） | `data-unit-id`、`data-reorder-index`、`data-match-id`、`data-judge` |

现有自动确认：输入/选择变化 → `buildAnswerEvents()` → `PracticeSession.preview()`
→ 只有 `wordCorrect` 才自动确认（ADR-0055/0057）。语音不得另写一套判定。

### 2.2 朗读与静音

- `src/ui/speech.js` 使用 `speechSynthesis` 自动朗读目标词/句子；语音输入开启时，
  必须避免把朗读声识别成答案（见 §5.4）。
- `src/ui/sound.js` 提供 Web Audio 合成音与静音开关；现有 Sound 按钮在
  `PracticeScreen.#headerTemplate()` 的 `sw-practice__actions` 中。

### 2.3 FunASR 服务事实

- 新接入使用 `/v2/asr`（官方 2pass 协议）；旧 `/asr` 保留给现有客户端，不改。
- 配置：`mode: "2pass"`、`wav_name`、`wav_format: "pcm"`、`is_speaking: true`、
  `audio_fs: 16000`、`chunk_size: [5,10,5]`（ITN 可按验证结果决定），随后发送
  PCM16LE 裸流；结束时发送 `is_speaking:false`（按 skill 可带 `is_end:true`）。
- `2pass-online` 是**增量片段**；`2pass-offline` 是句子修正文本；C++ Runtime 在
  输入结束后才给最终 `is_final:true`，**没有独立的 `is_end` 事件**。
- 最多 8 条并发 Runtime 会话；超限或后端未就绪会返回 error 并关闭（1011/1013）。
- 服务当前无 TLS/鉴权，部署在 Tailscale + 内网 nginx 后；不要直接暴露给浏览器。
- 现有 `script-practicing` 已验证「浏览器 PCM16 → 同源代理 → FunASR」链路可行，
  可作为采集/重连/收尾的实现参考，但语音输入的状态与解析要独立设计。

### 2.4 部署与同源

- 当前生产入口是 `https://wx.z-core.cn/en/`（dewfor nginx，静态文件）；
  本地/内网入口可能是 `spellwell.z-core.cn` → x1tablet:4173 → `tools/serve.mjs`。
- 页面为 HTTPS 时不能直连明文 `ws://`；同源 `wss://` 由 nginx 或 `tools/serve.mjs`
  转发到 FunASR，既不产生混合内容，也不暴露内网端口。
- FunASR 仓库（`/home/dr/workspace/funASR.docker`）由另一个仓库维护，ASR 端改动
  单独提交、单独测试。

## 3. 总体架构

```text
PracticeScreen（UI 流程）
  ├─ VoiceToggle / VoiceController（开关、状态、提示音、与 TTS 互斥）
  ├─ VoiceAdapter（getUserMedia → AudioContext → PCM16 16k → WebSocket）
  ├─ voiceTranscript.js（纯函数：ASR 文本 → 已确认的字母/符号）
  └─ 现有输入路径：输入框 value / 现有答案按钮激活
                    ↓
              buildAnswerEvents → PracticeSession.preview / submit

浏览器 ──同源 wss──► /v2/asr（dewfor nginx / tools/serve.mjs / spellwell nginx）
                         └─► ws://100.66.66.249:8766/v2/asr
                                 └─► 官方 C++ ONNX Runtime 2pass

健康检查：GET /v2/health（同源转发到 FunASR 的 /v2/health）
```

职责边界：

| 模块 | 只做什么 | 不做什么 |
|---|---|---|
| `VoiceAdapter`（input 层） | 麦克风权限、PCM 采集/重采样、WebSocket 协议、连接生命周期 | 不解析字母、不判定、不碰 DOM 渲染 |
| `voiceTranscript.js`（input 层，纯函数） | 白名单、字母名/符号归一化、目标词/选项匹配 | 不查库、不调用题型 judge、不写状态 |
| `VoiceController`（ui 层） | 开关状态机、提示音、重试、与 TTS/页面生命周期协调 | 不实现题型规则 |
| `PracticeScreen` | 把语音结果映射到现有输入框/按钮动作 | 不新增判定分支 |
| FunASR letter profile | 只清洗 ASR 文本字段 | 不改变协议字段、不影响默认 `/v2/asr` |

## 4. 识别数据规范（核心）

### 4.1 允许的输出字符

内部标准拼写字符集只有：

```text
a b c d e f g h i j k l m n o p q r s t u v w x y z - '
```

统一做 Unicode 规范化：全角转半角、大小写折叠、弯引号 `’‘` → `'`、各种横线
`–—−` → `-`。空格只作为 ASR 的分隔符，不进入输入框。除此之外的所有字符
（中文、逗号、句号、问号、数字、表情、控制字符等）都不进入答案。

### 4.2 ASR 文本 → 字母/符号（解析规则）

输入是一段 ASR 文本；解析器按以下顺序处理：

1. **整句目标匹配（仅文本输入题型）**：如果整句规范化后等于当前题目标词，
   直接作为整词接受。用于用户说完整单词，以及 ASR 把连续念出的字母合成
   一个词的情况。选择题型不因说出目标词而自动选择，只匹配可见选项（见 §4.4）。
2. **符号短语**：`dash` / `hyphen` / `minus` → `-`；`apostrophe` / `apostrophe s`
   → `'`（`apostrophe s` 对应 `'s` 时按目标词校验）。多词短语优先于单词。
3. **字母名 / 单字母 token**：单字母 `a`–`z`，以及常见字母名/同音词
   （`bee`→b、`see`→c、`dee`→d、`gee`→g、`pee`→p、`tee`→t、`vee`→v、
   `zed`/`zee`→z、`ex`→x、`why`→y、`cue`→q、`are`→r、`you`→u、
   `eye`→i、`oh`→o、`double u`/`double you`→w 等）逐个转成字母。
4. **多字母 token**：只有满足以下条件才展开成字母，否则整段丢弃：
   - token 等于目标词或目标词的前缀（结合当前输入已经输入的部分判断）；
   - 或 token 等于某个可见选项的文本/前缀（选择类题型）；
   - 或 token 本身就是上述字母名组合。
5. **其余全部丢弃**：无法映射的词、中文、数字、标点、填充词都不进入答案。

示例（目标词 `cat`）：

| ASR 文本 | 结果 |
|---|---|
| `C, A, T.` | 输入 `cat` |
| `see ay tee` | 输入 `cat` |
| `cat` | 整句等于目标词，接受并判对 |
| `c a t`（三次 VAD 片段） | 依次输入 `cat` |
| `嗯 c 啊 a t 的` | 只取 `cat`，其余丢弃 |
| `the`（目标不是 the） | 丢弃，不产生输入 |

> 说明：单字母 token 即使拼错也按原样进入输入（例如目标是 `cat` 时说 `b`），
> 由现有 Clear / 键盘退格 / Don't know 处理；多字母 token 的展开则要求目标/选项
> 匹配，避免 ASR 把普通英文词当成输入。

### 4.3 符号在解析中的位置

- 符号以**说出的单词**为主：`dash`、`hyphen`、`minus`、`apostrophe`；
  字母 `'s` 通过 `apostrophe s` 或目标/选项整句匹配识别。
- ASR 自动插入的标点（逗号、句号、引号等）默认只当分隔符丢弃；字面 `-` / `'`
  是否作为符号接受，以 V0 真实样本结果为准（避免把 `C-A-T` 误当 `c-at`）。
- 目标词/选项整句匹配先于标点丢弃，所以 `cat-dog`、`don't` 这类词即使被
  ASR 带符号返回也能直接命中。

### 4.4 两批题型的应用方式

#### 文本输入题型（第一批）

- 语音解析出的字母逐个追加到当前焦点输入框末尾；不覆盖用户已输入的内容。
- 追加后走现有 `input` 事件/自动确认路径；只有正确才自动提交（不变）。
- T-EDIT / T-JUDGE-FIX 的输入框有预填的错误文本：如果原始预填还没被键盘改过，
  第一段语音字母先清空预填、再从空串开始追加，保证「连续念出正确拼写」能够
  直接判对；如果用户已经手动改过输入，则按现有内容追加。
- 删除/清空仍用键盘退格或现有 Clear；不新增语音 `clear` / `backspace` 指令。
- 不显示 ASR 原始文本；输入框里只有白名单字符。

#### 选项/字母块题型（第二批）

- 维护一个很小的「选项候选缓冲」：把每个已确认片段解析成字母串后累积。
- 若当前缓冲**精确等于**一个可用选项文本 → 激活该选项按钮，然后清空缓冲。
  例：选项 `[ae, ie, ou, ch]`，说到 `c h` → 激活第四个 `ch`。
- 若当前缓冲是至少一个可用选项的**真前缀** → 暂时保留，等待下一片段；
  若同时存在更长的选项（如 `a` 和 `ae`），短暂等待后仍无后续才选短选项，
  防止说 `a` 就先选了 `a` 而不是 `ae`。
- 若缓冲既不是任何选项也不是任何选项的前缀 → 丢弃缓冲，不注入输入。
- 已被使用/禁用的选项不参与匹配；文本重复的选项按 DOM 顺序选择第一个可用项。
- 激活按钮仍走现有按钮激活函数（和点击/键盘共用），由现有 judge 决定对错。
- 候选缓冲在换题、关闭语音或超时（建议 1.2–2 s，待实测）时清空。

### 4.5 结果去重与提交时机

- `2pass-online` 只用于状态显示/调试，不写入输入；**只提交 `2pass-offline`
  片段和 `is_final:true` 的最终结果**，避免同一句被重复追加。
- 每个离线片段只提交一次；最终 `is_final:true` 若与最后已提交片段重复则跳过。
- 关闭语音时发送 `is_speaking:false`，等待最终结果（超时上限 10s），再释放音频。
- 收到旧 `wav_name`/旧连接事件一律忽略；换题时清空缓冲并丢弃旧片段。

### 4.6 ASR 端过滤

在 FunASR 网关增加**可选的字母模式**（例如 `/v2/asr?profile=letters`，最终路径
以 ADR 为准；不改默认 `/v2/asr` 的文本行为）：

- 只对出站消息的 `text` 做白名单清洗：保留 ASCII 字母、`'`、`-` 和 token 之间的
  空格，删除其余字符，折叠空白；保持 `mode`、`wav_name`、`is_final` 等字段不变。
- 不在 ASR 端改字母语义（如 `bee`→`b`）；语义映射只由应用端 `voiceTranscript.js`
  负责，便于单测和溯源。
- V0 同时验证 `mode=2pass` / `online` / `offline`、`itn`、`punc`、hotwords
  对孤立字母的影响；**不要直接改全局热词文件**，避免影响现有客户端。
- 若验证发现中文模型把字母转成中文词，再评估是否在字母模式增加受限的字母名
  别名表或热词；任何共享服务改动必须有独立测试和回归验收。

## 5. 交互与状态机

### 5.1 开关与状态

- 初始状态：首次使用默认 `off`。开关的启用意图写入本机缓存（如
  `localStorage['spellwell.voice.enabled']`），再次进入练习/刷新页面时按缓存恢复；
  同一练习内跨题目保持开启。
- 位置：Sound 按钮左侧（`sw-practice__actions` 内），图标 + 短英文标签；
  学习端不出现中文，详情用 `aria-label`。
- 点击逻辑：off → 开启（经过 Connecting → Listening）；on / connecting / listening /
  retrying / error → 关闭（写入缓存为 false，释放麦克风、断开连接、状态回 off）。
  Error 状态下再次点击也重新开始。按钮同一时刻可表示状态与开关，不额外做独立的重试按钮。
- 缓存的是启用意图，不是「正在录音」：页面隐藏/离开/练习结束时必须释放麦克风和
  WebSocket；重新可见或再次进入时若缓存为开启则尝试恢复，浏览器策略阻止自动恢复时
  显示可点击的 Error/Off 状态。

| 状态 | 显示（英文短标签） | 触发 |
|---|---|---|
| `off` | `Voice off` | 首次进入、主动关闭、错误终止、页面隐藏/离开后的暂停态 |
| `connecting` | `Connecting` | 请求麦克风、建立 WebSocket、等待连接 |
| `listening` | `Listening` | 已连接且音频在发送；等待/接收说话 |
| `heard` | `Heard`（短暂） | 一次离线/最终结果到达，随后回 `listening` |
| `retrying` | `Retry` | 瞬时连接错误后按退避重连 |
| `error` | `Voice error` | 权限拒绝、无麦克风、服务不可用、重试耗尽 |
| `unavailable` | `Voice off`（禁用） | 浏览器不支持麦克风/WebSocket/AudioContext 或非安全上下文 |

- 暂停条件：答题锁定、自动朗读/用户点击朗读期间、切到下一题时，停止发送音频并
  丢弃未完成片段；是否保持开关为 on 并在朗读结束后恢复监听，见 §5.4。
- 终态清理：`visibilitychange` 隐藏、`pagehide`、路由离开、练习/考试结束、销毁 screen
  时，停止麦克风轨道、断开 WebSocket、清空音频缓冲，开关回 off。

### 5.2 提示音

- 开始聆听（`connecting → listening`）时播放一次上行短音；
  一次识别片段结束/最终结果到达时播放一次下行短音。
- 使用 `src/ui/sound.js` 的 Web Audio 合成音，新增专用方法（如 `listenStart` /
  `listenEnd`），不引入音频文件；音量低、短促，不用刺耳音。
- **提示音不跟随静音开关，只跟随语音开关**：语音处于聆听/识别状态时即使整体静音
  仍在开始和识别结束时发声；语音关闭时不出提示音。
- 提示音在麦克风开始发送**之前**播放（开始音），结束音在提交结果后播放。

### 5.3 连接、错误与重试

- 开启前先查同源 `/v2/health`（缓存 30 s）；不可用时直接进入 `error`，不请求麦克风。
- 连接超时 10 s；服务端返回 `runtime backend unavailable`、`maximum runtime
  sessions reached`、1011/1013 等瞬时错误时按 1s/2s/4s/8s… 退避重试（上限 8 次或
  与 `script-practicing` 一致的窗口）；页面隐藏/用户关闭时立即取消重试。
- 权限拒绝/无设备 → `error`（可再次点击重试）；网络断开后在保留麦克风的前提下
  只重连 WebSocket，避免反复弹权限和设备切换。
- 关闭时最终结果最多等 10 s；超时也要释放资源，不把超时当成功输入。

### 5.4 与朗读/TTS 互斥

- 自动朗读目标词、听单词、听例句、字母块朗读期间，不向 ASR 发送音频；否则
  TTS 会被麦克风识别成答案。
- 建议实现：`PracticeScreen` 在调用 `speech.speak*` 前后通知 `VoiceController`
  `pauseForSpeech()` / `resumeAfterSpeech()`；`speech.js` 暴露播放开始/结束事件，
  以 utterance end/error 为恢复点。朗读结束后恢复发送音频，必要时重新发送当前
  config（或重置当前轮次，丢弃朗读期间的残留结果）。
- 提示音本身很短，且需配合回声消除；若仍有自激风险，开始在提示音结束后才发音频。

### 5.5 隐私与权限

- 首次开启才请求麦克风权限；不在页面加载时预请求。
- 浏览器只连接同源地址；不把内网 FunASR 地址写进前端。
- 音频只在内存中流转；不写入 IndexedDB/localStorage/日志。关闭/隐藏/离开立即释放。

## 6. 题型适配清单

| 题型 | 语音行为 | 批次 | 备注 |
|---|---|---|---|
| T-TYPE | 字母追加到 `type-input` | 第一批 | 整句等目标词可直接判对 |
| T-CLOZE | 字母追加到 `cloze-input` | 第一批 | 同上 |
| T-EDIT | 字母追加到 `edit-input` | 第一批 | 未改动的预填在首个语音字母时清空，再连续拼写 |
| T-JUDGE-FIX（改错输入） | 字母追加到 `judge-input` | 第一批 | 仅在选 Wrong 后出现 |
| T-JUDGE-FIX（Correct/Wrong） | 念 `correct`/`wrong` 选中 | 第二批 | 走选项候选缓冲 |
| T-SEQUENCE | 念字母块文本以选中该块 | 第二批 | 重复文本选第一个可用块 |
| T-FILL | 念字母块文本以选中该块 | 第二批 | 与 T-SEQUENCE 共用按钮激活 |
| T-REORDER | 念字母块文本以选中/交换 | 第二批 | 重复文本的处理待 UI 实测 |
| T-MATCH | 念单词/选项文本以选中 | 第二批 | 需要选全正确词；不改提示 |
| T-SEGMENT | 不接 | — | 没有可念的字母选项 |

实现约束：

- 语音模块不导入 `questionTypes/**`，不调用 judge，不写学习状态；只调用现有
  输入框/按钮激活路径。
- 所有自动确认仍由现有 `preview` 判断；语音不得引入「看起来正确」启发式。
- 选项目标的文本匹配以 `renderModel.units` 或按钮当前可见文本为准，
  不读隐藏答案。

## 7. 拟新增/改动的文件

### SpellWell

| 文件 | 类型 | 职责 |
|---|---|---|
| `src/input/voiceTranscript.js` | 新增 | 纯函数：白名单规范化、字母名/符号解析、目标词/选项匹配、候选缓冲 |
| `src/input/VoiceAdapter.js` | 新增 | 麦克风采集、重采样、PCM16、WebSocket、连接/重连/收尾 |
| `src/ui/VoiceController.js` | 新增（名称可调整） | 开关状态机、提示音调用、TTS 互斥、页面生命周期 |
| `src/ui/PracticeScreen.js` | 修改 | 渲染麦克风按钮；把语音结果接到输入框/按钮；协调朗读与换题 |
| `src/ui/speech.js` | 修改（小） | 暴露朗读开始/结束事件或回调，供语音暂停/恢复 |
| `src/ui/sound.js` | 修改 | 增加 `listenStart` / `listenEnd` 合成提示音 |
| `styles/practice.css`、`styles/tokens.css` | 修改 | 按钮状态/脉冲动效；新增语义 token（只用 token） |
| `tools/serve.mjs` | 修改 | 本地零依赖同源 `/v2/asr` WebSocket 隧道 + `/v2/health` 代理 |
| `docker-compose.yml` | 修改 | 增加 `ASR_WS_URL` / 健康检查上游环境变量（若走本容器） |
| `tests/p15/`（编号待定） | 新增 | 解析器、适配器、状态机、各题型 UI 与真实链路验收 |
| `docs/` | 修改 | ADR、DESIGN、FILE_SPEC、TRACEABILITY、ROADMAP、CHANGELOG、SPEECH/新语音文档 |

### FunASR（单独仓库）

- `app/runtime_proxy.py`（或相邻模块）：可选字母模式过滤，默认行为不变。
- `tests/`：字母模式白名单、默认 `/v2/asr` 回归、错误/关闭语义不变。
- `.dsh/skills/funasr-ws-service/SKILL.md`：记录新参数、协议边界与测试方式。
- 部署：重新构建/重启网关后验证 `/v2/asr`（默认）和字母模式；旧 `/asr` 必须保持通过。

### 外部 nginx（不入库）

- dewfor 的 `wx.z-core.cn`、必要时 serverhome 的 `spellwell.z-core.cn`：
  增加同源 `/v2/asr` WebSocket Upgrade 反代到 `ws://100.66.66.249:8766/v2/asr`；
  `/v2/health` 反代到健康接口。改动前备份，`nginx -t` 后 reload；
  验收必须以浏览器 HTTPS 页面实测为准。

## 8. 分期实施

### V0：真实字母识别验证（先做，不写业务代码）

> 合成音频的初步探测记录见 [`VOICE_V0.md`](VOICE_V0.md)；机器音结果不能代表
> 真人/儿童，需补真实样本后再判断 V0 是否通过。

1. 准备小样本集：单个字母（尤其易混的 b/d/g/p/t/v/z、m/n、a/e/i/u）、
   连读字母 `c a t`、整词 `cat`、选项 `ae/ie/ou/ch`、`dash`、`apostrophe`，
   覆盖不同口音/音量/距离。
2. 用同一条 16k PCM 链路对 `/v2/asr` 实测，记录原始文本、解析后结果、错误类型；
   对比 `2pass` / `online` / `offline`、`itn`、`punc`、hotwords 的影响。
3. 产出：是否满足可用标准、推荐协议参数、需要的别名/热词/清洗规则、已知限制。
4. **完成标准**：样本结果表 + 决策记录；若字母识别率不达标，先停在 V0 调整，
   不进入 UI 集成。

### V1：纯解析器（可完全离线）

- 实现 `voiceTranscript.js` 与单元测试：Unicode 规范化、白名单、字母名/符号、
  目标词/前缀、选项缓冲、去重、拒绝额外字符。
- 先落 ADR / DESIGN / TRACEABILITY；无 DOM、无网络、无存储。

### V2：音频与同源链路

- `VoiceAdapter`：getUserMedia、AudioContext 重采样、PCM16、2pass 配置、
  connecting/listening/retrying/error、最终结果与资源释放。
- `tools/serve.mjs` 同源代理；部署 nginx 配置；健康检查。
- 可选：FunASR 字母模式过滤 + 测试；保持旧接口回归。
- 用可控 mock 测状态机；用真实 FunASR 做无 UI 的回环脚本。

### V3：文本输入题型 + 开关/提示音

- `VoiceController` + 麦克风按钮 + 提示音 + TTS 互斥 + 页面隐藏清理。
- 接入 T-TYPE、T-CLOZE、T-EDIT、T-JUDGE-FIX 输入；验证自动确认/错误重试不变。
- 真机验收：默认关闭、权限拒绝、关闭释放、朗读不误识别、断线重试。

### V4：选择/字母块题型

- 接入 T-SEQUENCE、T-FILL、T-MATCH、T-REORDER、T-JUDGE-FIX Correct/Wrong。
- 验证选项缓冲、前缀歧义、重复选项、禁用选项、换题清理。

### V5：上线与文档

- 生产环境 HTTPS 真机验收（wx.z-core.cn / spellwell.z-core.cn）。
- 全阶段门禁、TRACEABILITY、ROADMAP、CHANGELOG、SPEECH/语音文档、已知限制。
- 观察服务并发（8 会话）与实际识别率；必要时回到 V0 调整参数。

## 9. 测试与验收

### 自动化

- 解析器表驱动单测：大小写、标点、中文、全角、弯引号、连字符、撇号、
  `double u`、整词、前缀、非法 token、选项缓冲、超时清空、重复片段。
- 适配器/控制器单测：注入 fake getUserMedia/AudioContext/WebSocket；
  off→connecting→listening→heard→off、重试、权限拒绝、health 不可用、
  关闭释放轨道/断开 socket、页面隐藏、TTS 暂停/恢复。
- UI 集成：每种题型用固定识别片段驱动，断言输入框/选项事件和现有 preview
  判对；错误字母不会被自动提交；不出现额外字符。
- FunASR 侧：默认 `/v2/asr`/`/asr` 行为不变；字母模式只过滤文本白名单。
- 架构守卫：语音解析/适配器不导入题型、不碰 DOM（解析器）、不写状态；
  不新增依赖、不出现 `Math.random`（ID 可用 crypto）。
- 全量门禁：本阶段编号 P14，跑 `--phase=p14`，低阶段无回退。

### 真实链路验收

1. 本地/生产浏览器：HTTPS 页面点开 Voice → 允许麦克风 → 状态与提示音正确。
2. 真实说出字母、整词、符号；对照输入框/选项结果。
3. 关闭开关、切页、锁屏/隐藏后确认麦克风轨道已释放、无残留连接。
4. 朗读目标词时确认不会把 TTS 写入答案。
5. 断网/重启 FunASR/占满 8 会话时确认 Retry/Error 与恢复行为。
6. 旧 `/asr` 客户端（script-practicing）回归通过。

## 10. 风险与未决点

| 风险/未决点 | 影响 | 处理 |
|---|---|---|
| 孤立英文字母识别率 | 首版可用性的硬前提 | V0 先测；必要时调整协议参数、别名/热词或模型；不通过不分期 |
| C++ 2pass 片段的 `is_final:false` 语义 | 可能重复/漏提交 | 只提交 offline/final，按片段去重；用真实日志测 |
| 中文 ASR 把字母转成中文词 | 白名单会全部过滤掉 | V0 观察；再决定是否加受限字母别名/ASR 侧增强 |
| ASR 自动标点与字面 `-`/`'` 混淆 | 符号输入错误 | 以显式符号词与目标/选项整句匹配为主，V0 定规则 |
| 选项前缀歧义 | 提前选中短选项 | 候选缓冲 + 短暂等待；超时/换题清空 |
| TTS 与麦克风互相干扰 | 识别到朗读内容 | 朗读期间暂停发送音频，结束后恢复；提示音先于音频 |
| 同源代理/HTTPS 配置 | 浏览器连不上 | 先改 nginx/serve 并实测 HTTPS；浏览器不直连内网 |
| 8 路 Runtime 会话上限 | 并发/泄漏导致报错 | 关闭必释放、超限显示 Retry；后续按需评估上限 |
| 服务无鉴权/TLS | 公网暴露风险 | 保持内网/Tailscale；只在同源 HTTPS 后代理 |
| 开关状态缓存后自动开启 | 下次进入/刷新时若缓存为开启会尝试恢复麦克风 | 缓存只存启用意图；页面隐藏/离开必须释放；恢复失败显示可点击状态 |
| 阶段顺序 | 阶段纪律 | 已确认：语音输入为 **P14**，原 P14 运行中自适应队列顺延为 **P15**，见 ADR-0061 |

## 11. 已确认决定与剩余默认项

所有者已确认（2026-12-28）：

1. **阶段顺序**：语音输入排在 P14 之前。为避免与旧 P14 混淆，语音输入编号为 **P14**，
   原 P14「运行中自适应队列」顺延为 **P15**；P12 仍在自适应队列之后。
2. **T-EDIT / T-JUDGE-FIX 的修改方式**：不增加语音 `clear` / `backspace` 指令；
   只要连续念出正确的逐个字母拼写就应判对，预填文本的替换规则见 §4.4。
3. **提示音与静音**：提示音不跟随静音开关，只跟随语音开关（语音开启时才发声）。
4. **开关状态**：跨题目保持，并写入本机缓存；首次默认关闭。
5. **整词识别**：接受直接说出完整目标单词判对，也接受整段正确字母拼写。

按原需求与建议默认值执行（如再调整请告知）：

- 选择题范围包含 T-JUDGE-FIX 的 Correct/Wrong 与 T-REORDER（重复字母块按现有可见文本规则）；
  T-SEGMENT 不接。
- 在 FunASR 仓库增加可选字母清洗模式，默认 `/v2/asr` 与旧 `/asr` 保持不变。
