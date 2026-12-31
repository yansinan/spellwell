# CHANGELOG

## [未发布] — 2026-12-31 · 答对拼读语速调整为正常语速 80%

- **答对拼读语速（ADR-0086）**：`TTS_SPELL_RATE` 先由 -50（半速）调到 -10（90%），再调到 -20（正常语速的 80%）；speechSynthesis 回退语速 `0.82`→`0.9`→`0.8`；`/tts/spell` URL 版本 `v=1`→`v=2`→`v=3` 避免旧音频长期缓存；`D E S K, desk` 单条拼读音频约 5.184s→2.904s→3.264s。
- **朗读后 ASR 守卫与不可用隐藏（ADR-0093）**：朗读期间不处理/不发送 PCM；朗读结束后 300ms 继续暂停并忽略在途 partial/final，避开扬声器尾音与音频管线延迟；ASR health 检查失败时隐藏语音按钮，恢复后重新显示。

## [未发布] — 2026-12-30 · 文档对齐项目现状与产品介绍

- **文档对齐与产品介绍**：新增 `docs/OVERVIEW.md`，给出对外简介、主要特点、核心设计理念与产品边界；README/DESIGN/STATUS/ROADMAP/AGENTS 对齐当前 P14 语音聚合、TTS、手机单屏、PWA、自动带单元门槛（ADR-0090）和部署现状（`spellwell.fa.z-core.cn`，`wx` 302）；DESIGN 升至 v3.5。
- **同步上游显式指向 `sync.z-core.cn/sync`**：

- **letter-KWS 实验结论与清理（ADR-0066）**：sherpa-onnx English GigaSpeech KWS
  模型不适合孤立字母识别；真人录音（约 12 秒“school bag”字母串）只命中
  `l`/`b`，Vosk 字母 grammar 可解出更多字母；boost/threshold sweep 无效，
  词表 token 已用模型 `bpe.model` 核对。已移除 `tools/kws`、`kws` Compose 服务、
  `/kws` 代理、`?voice=kws` 开关、相关测试与容器/镜像；Vosk 默认链路不变。
  调研记录见 `docs/LETTER_RECOGNITION_RESEARCH.md`；下一步在 `feat/p14-moonshine`
  分支测试 Moonshine Voice 的 spelling 模式。
- **新开 `feat/p14-moonshine` 分支跑 Moonshine（ADR-0067）**：新增
  `tools/moonshine/` sidecar，English tiny-streaming + spelling-CNN +
  AlphanumericListener；`docker-compose.yml` 增加 `moonshine`（8768，代码/模型只读挂载），
  `tools/serve.mjs` 代理 `/moonshine/asr`、`/moonshine/health`，
  `VoiceAdapter`/`VoiceController` 支持 `backend: 'moonshine'`，
  `PracticeScreen` 用 `?voice=moonshine` 切换（默认仍 Vosk）。新增
  `tests/p14/moonshineSidecar.test.js` 与 `VoiceAdapter` 后端测试；容器真人录音
  输出 `c,l,b,o,m`，浏览器假麦克风 `F` → `f`；后续改为按行解析连续字母
  （`A B C` → `abc`、`A B C D E` → `abcde`），spelling-CNN 默认关闭；
  默认消费 `LineTextChanged` + `LineCompleted` 按最长公共前缀增量发送，
  说完单字母即可显示（`MOONSHINE_LINE_COMPLETED_ONLY=1` 可退回整行）。
  延迟调参：`transcription_interval=0.2`、`return_audio_data=false`、
  浏览器音频块 1024 samples；模型可通过 `MOONSHINE_MODEL_ARCH` 切
  tiny/small/medium streaming，`download-model.sh` 支持三种模型。
  前端默认语音后端切换为 Moonshine small-streaming（`?voice=vosk` 可回退 Vosk）。
- **语音只做逐字母拼写（ADR-0072）**：取消目标词/单位/选项整词热词；Vosk grammar 固定 26 字母 + `[unk]`，Moonshine 不再把普通整词拆成字母，`extractVoiceLetters` 忽略多字母 word token。
- **错误识别字母可视化（ADR-0073）**：错误字母直接出现在答案输入框值中并以 `--sw-wrong` 警示色显示（不再单独放徽标），正确字母到来后替换；非输入题型保留 inline `!` 徽标。
- **iOS 动态视口（ADR-0088）**：触屏 kiosk 与 `.sw-practice` 改为 `100dvh`（保留 `100%` 回退），首界面在 Safari 底部工具栏上方仍能看到开始按钮和链接；增加底部 safe-area padding；
- **PWA 主屏幕（ADR-0091）**：补齐 iOS `apple-mobile-web-app-capable`、manifest `display=standalone`、apple-touch-icon 与 192/512 图标；主屏幕图标改为薄荷绿房子+铅笔；部署归档与静态 MIME 加入 manifest/icons；
- **自动带新单元新门槛（ADR-0090）**：有复习单元时改为“所有未掌握单元总词数 < 目标题量”才自动勾选下一新单元；未掌握词足够时不自动带，不再按到期词+新词名额判断；
- **单元进度/自动勾选/Unit 标签（ADR-0089）**：修复进度填充被文本 span 规则干扰导致的绿线；新单元默认勾选严格遵循自动选择门槛，删除无条件追加 nextNew；单元标签改为 Unit N；
- **拼读半速调整（ADR-0086）**：`TTS_SPELL_RATE` 从 0 调到 -50（半速），`D E S K, desk` 单条拼读音频时长约 5.184s；
- **年级学期块折叠收缩（ADR-0087）**：`.sw-setup__terms` 使用 `align-content:start`/`grid-auto-rows:max-content`，details 折叠立即按摘要高度收缩；所有学期块共用同一内部滚动容器，页面仍单屏不滚动；
- **整页拖动锁定、音标与拼读语速（ADR-0086）**：触屏 kiosk body fixed/100% 防止主面板拖动拉伸；音标移到中文翻译下一行；`/tts/spell` 改为 `D E S K, desk` 空格分隔并默认 rate 0，拼读音频 4.128s→2.616s；
- **手机单屏与翻译拼音（ADR-0085）**：首界面移除大标题，简单/挑战与开始按钮合并为「开始练习」「开始挑战」（两者均同步解锁共享 AudioContext）；单元按钮去掉年级前缀并改网格，单元区内部滚动，页面不纵向滚动；答题页移除题型/本轮标题，中文翻译逐字上方显示静态拼音；
- **单条 TTS 拼读音频（ADR-0084）**：新增 `/tts/spell?word=`，把 `D, E, S, K, desk` 合成一条 mp3；当前题预取、答对一次播放，失败回退单条 speechSynthesis；不再分两段音频；
- **答对复述与操作行复用（ADR-0083）**：答对后先按 `D, E, S, K` 逐字母再读单词，完成后再切下一题；反馈复用顶部 Hear word/语音/Hear sentence 同一操作行，输入区和反馈高度稳定不再上下跳动；
- **音量驱动波形（ADR-0082）**：语音 listening 用采集 PCM 的 RMS 驱动 4 柱波形（顶部/行内同步），朗读 speaking 用 AnalyserNode 驱动 5 柱波形；无新增依赖或资源；
- **裁剪 TTS 静音与 paused 语音状态（ADR-0081）**：单词音频播放裁掉首尾静音（阈值 0.006、40ms 余量），消除朗读结束后约 1s 的无声等待；语音按钮增加 paused 图标/中性色，与 listening 的声波/sky 色区分；
- **下一题音频预取与状态图标（ADR-0080）**：当前题渲染时后台预取下一题单词音频；Hear word 按播放状态切换耳朵/沙漏/耳朵声波图标与颜色；顶部与行内语音按钮共用图标+颜色状态（listening 为等待用户语音的 sky 色）。
- **只暂停 ASR 发送与新题输入区灰化（ADR-0079）**：`VoiceAdapter.pause()/resume()` 只切换发送门控，保留麦克风轨/AudioContext/WebSocket，不再重新请求麦克风；开始练习不再 primeMicrophone；新题首次朗读输入区灰化（保留高度）且选项块保持可见可点，成功反馈不隐藏任何输入。
- **TTS/ASR 状态机（ADR-0078）**：VoiceController 以 speechActive + inputPaused 统一门控，TTS 开始暂停 ASR、结束恢复朗读前状态；朗读期间忽略在途 partial/final；新题首次朗读以 `is-reading` + `visibility:hidden` 隐藏答题区且高度不变，成功复述朗读不隐藏输入区。
- **共享 AudioContext 与语音状态 UI（ADR-0077）**：单词 TTS 与麦克风采集复用同一 AudioContext（Web Audio decode + AudioBufferSourceNode，移除 HTMLAudioElement）；开始练习点击同步解锁上下文，上次开启语音时预取麦克风权限，保留自动朗读；Hear word 改耳朵图标并去掉文字；语音开启时同行增加人头说话状态图标按钮，与右上角语音按钮状态同步。
- **单词朗读缓存（ADR-0076）**：新增 `/tts/word` 代理 Easy TTS（Edge TTS，服务端内存 + 浏览器长缓存），单词优先用音频播放并支持预取/回退 speechSynthesis；iOS 不自动朗读但预取当前词，点击 Hear word 同步播放；speech 只在真实开始播放后暂停语音，自动播放被拦截不会丢开头字母。
- **错误字母去抖与来源过滤（ADR-0075）**：错误字母显示后 600ms 内不跳动；ensemble 只显示 Moonshine 错误（Vosk 正确字母仍接受）；T-SEQUENCE/T-FILL 错误字母进入下一个空槽位，T-SEGMENT 在字母行末尾显示警示槽位。
- **iOS TTS 后恢复与播放按钮（ADR-0074）**：iOS/WebKit TTS 会静音采集流；`VoiceAdapter.resume()` 重建 `getUserMedia` 采集并保留 WebSocket，必要时等待下一次手势恢复；播放按钮按 speech 状态切换 `.is-speaking`，触摸端移除粘滞 hover。
- **TTS 后语音恢复与 Vosk 先行（ADR-0071）**：`speech.js` 每 250ms 轮询 `synth.speaking/pending`，即使 `end` 丢失也约 0.5s 内恢复麦克风；`ensemble` 首个引擎 `started` 即放行音频，Vosk 先就绪时先开始识别，单边失败仍继续；TTS 暂停清空连接前 prebuffer，resume 时显式唤醒 suspended AudioContext；状态轮询须先观察到 speaking/pending 才复位，TTS 开始时清空语音 utterance 去重前缀。
- **Moonshine 起始首字优化（ADR-0070）**：`VoiceAdapter` 在连接 `started` 前缓存约 1.5s 开头 PCM 并在连接后补发；Moonshine VAD 调整 `threshold=0.45`、`window=0.3`、`lookbehind=12288`；X1 实测去静音 `A B C` 首个 Moonshine 事件为 `a`。
- **Vosk + Moonshine 聚合并行（ADR-0069，`feat/p14-voice-ensemble`）**：新增
  `tools/ensemble` 聚合 sidecar（`spellwell-ensemble`，127.0.0.1:8769，
  `/ensemble/asr`、`/ensemble/health`），同一份音频同时 fanout 到 Vosk/Moonshine
  并合并 partial/final；前端默认 `ensemble`，`?voice=vosk` / `?voice=moonshine`
  可单独对照；X1 Tablet 已部署验证。
- **整站迁回 X1 Tablet（ADR-0068）**：X1 Tablet `/home/dr/workspace/spellwell`
  运行 `spellwell` + `spellwell-vosk` + `spellwell-moonshine`（4173/8767/8768），
  当前 Moonshine medium-streaming；serverhome/fa nginx 反代指向 X1 Tablet，
  dewfor 的 `/en`、`/vosk` 只做 302 跳转到 `spellwell.fa.z-core.cn`（避开
  dewfor 流量，以后不再改 dewfor）；Helix 旧容器、Compose 网络和 `spellwell-vosk:local`/
  `spellwell-moonshine:local` 镜像已清理（保留源码与模型）。
- **语音输入支持整词并补齐 T-SEGMENT（ADR-0065）**：Vosk grammar 恢复受限整词
  （目标词、多字母单位、可见选项），客户端仍把 partial/final 拆成字符流逐字符校验；
  修复例句填空（T-CLOZE）说整词 `fish` 时只得到错误单字母、界面无反应的问题；
  文本输入框不依赖焦点即可写入；`extractVoiceLetters` 保留整词里的撇号/连字符；
  `T-SEGMENT` 接入语音，按目标单位流依次选中单位后间隙。新增
  `tests/p14/voiceCoverage.test.js` 与整词字符流测试；`--phase=p14` 通过（426）。
  DESIGN 升至 v1.4。Compose 的 `vosk` 服务改为只读挂载 `./tools/vosk:/app`，
  改 `server.py`/`vosk_service.py` 后重启容器即可，不再每次重建镜像；
  `.dsh/skills/spellwell-release` 补充本地预览/门禁/sidecar 挂载运维/日志排查。
- `tools/serve.mjs` 之前忽略 `SYNC_SERVER_URL` 的路径部分，只能写域名根再配合
  `SYNC_KEEP_PREFIX=1` 补 `/sync` 前缀；新增 `tools/sync-upstream.mjs` 统一解析上游
  （推荐 `https://sync.z-core.cn/sync`，旧域名根 + `SYNC_KEEP_PREFIX=1` 与直连 `IP:4010` 仍兼容），
  本地预览默认上游由已不存在的 `http://127.0.0.1:4010` 改为 `https://sync.z-core.cn/sync`。
- `docker-compose.yml` 改为 `SYNC_SERVER_URL=https://sync.z-core.cn/sync`（去掉
  `SYNC_KEEP_PREFIX`）；同步浏览器端仍是同源 `/sync` 代理，不改协议。
- `tests/p12/config.test.js` 增加上游解析测试；更新 `docs/SYNC.md`、ADR-0048、`docs/STATUS.md`、
  `AGENTS.md`、`docs/TRACEABILITY.md`（R-SYNC-08）。

## [0.22.9] — 2026-12-28 · 语音输入方案确认与 P14 阶段插入

- 新增 [`docs/VOICE_INPUT_PLAN.md`](docs/VOICE_INPUT_PLAN.md)：FunASR `/v2/asr` 同源链路、
  双层字符过滤、字母/整词/选项解析、开关状态与缓存、提示音、TTS 互斥与 V0—V5 分期。
- 新增 [`docs/VOICE_V0.md`](docs/VOICE_V0.md)：真实 `/v2/asr` 的合成音频初步探测；
  链路/协议可用，但孤立字母识别不可靠，待真人/儿童样本后再判断 V0。
- 新增 `src/input/voiceTranscript.js` 与 `tests/p14/voiceTranscript.test.js`：
  语音文本白名单/Unicode 规范化、字母名与符号词、整词/整段拼写、目标前缀约束、
  T-EDIT/T-JUDGE-FIX 预填重拼、选项候选缓冲与超时结算；`--phase=p14` 通过。
- 新增 `src/input/VoiceAdapter.js` 与 `tests/p14/voiceAdapter.test.js`：麦克风/16k PCM16
  采集、同源 `/v2/asr` 2pass、离线结果去重、暂停/恢复、停止等待 final、退避重连、
  资源释放与 `/v2/health` 检查。
- `tools/serve.mjs` 增加零依赖同源 `/v2/asr` WebSocket 代理与 `/v2/health` 转发；
  本地实测健康检查与真实 FunASR WebSocket 链路通过。`docker-compose.yml` 增加 `ASR_WS_URL`。
- FunASR 网关（`funASR.docker/app/runtime_proxy.py`）新增可选 `?profile=letters` 白名单模式，
  默认 `/v2/asr` 与旧 `/asr` 行为不变；网关测试 8 项通过。该服务改动尚待部署重启。
- V0 追加成人真人样本对比：旧 `/asr` 配 SenseVoice `language=en` 时字母/字母串识别显著
  优于默认 zh 与 `/v2/asr`；旧 `/asr` 增加可选 `language` 查询参数（默认不变，非法语言 1008），
  `VoiceAdapter` 同时支持 `legacy`（start/started/final/stop/stopped）与 `v2` 协议；
  `tools/serve.mjs` 增加 `/asr`、`/health` 同源转发。FunASR 测试 19 项通过，尚未部署。
- 解析器补充 `single quote`、`apostrophe yes`、`jy`、`in` 等别名。
- 所有者确认保留字母清洗模式与旧 `/asr?language=en` 可选语言参数；更新 FunASR skill、ADR-0061、VOICE 文档与项目入口文档；热词在旧 `/asr`（SenseVoice）和当前 `/v2/asr` 上实测均无效果，待旧 `/asr` 迁移到官方 C++ Runtime 后再评估。
- 新增 `src/ui/VoiceController.js` 与 `tests/p14/voiceController.test.js`：开关状态（off/connecting/listening/heard/retrying/error/unavailable）、启用意图缓存、健康检查、开始/结束提示音、朗读暂停/恢复、页面隐藏释放；`sound.js` 增加强制提示音，`speech.js` 增加 onChange。
- `PracticeScreen` 增加麦克风按钮（Sound 旁）、VoiceController 生命周期、文本输入题型（T-TYPE/T-CLOZE/T-EDIT/T-JUDGE-FIX）与选项/字母块题型语音接入；`main.js` 切屏时 destroy 释放语音；Chrome 无头实测通过：默认关闭→Listening→Heard→停止释放、T-SEQUENCE 语音选中字母块、T-TYPE 依次说 `B`/`OO`/`K` 得到 `b`→`boo`→`book` 并自动提交。
- 更新 FunASR skill、ADR-0061、VOICE_V0/PLAN、AGENTS、ROADMAP、README、FILE_SPEC、TRACEABILITY：明确字母模式当前使用旧 `/asr?language=en`，`/v2/asr` 与字母清洗保留可选；旧 `/asr` WebSocket 迁移官方 C++ Runtime 待本阶段完成后。
- DESIGN 升到 v1.3：把语音输入记为额外输入方式（默认关闭，不新增题型/InputEvent），并同步 FILE_SPEC/README/版本守卫测试。
- 本地真实音频浏览器 E2E 通过：Chrome 假麦克风播放成人 `B` 录音 → 同源 `/asr?language=en` → 本地 FunASR（更新版）→ T-TYPE 得到 `b`；Linux 本地网关/代理验证，生产未部署。
- 全部题型语音烟测通过（Chrome 无头 + 注入测试题）：T-CLOZE 整词、T-EDIT 预填 `boook`→`b`→`boo`→`book`、T-JUDGE-FIX `WRONG` 后改对、T-MATCH 选项、T-REORDER 槽位选中；T-SEGMENT 按设计不接。
- **生产部署**：已重启 x1tablet `funASR.docker` 网关；旧 `/asr?language=en` 经 `funasr.z-core.cn` 返回 `B.`，默认 `/asr` 仍为 zh（`B。`），`/v2/health` 正常。已重建 `spellwell` 后端容器，`docker-compose.yml` 的 ASR 上游统一为 `funasr.z-core.cn`；经 `http://spellwell.z-core.cn/health`、`/v2/health` 与 WebSocket `/asr?language=en` 验证通过。**`wx.z-core.cn` 未增加任何 ASR 反代**，共享 ASR 不暴露公网。
- 生产验收发现：`spellwell.z-core.cn` 只有 HTTP，非安全上下文下浏览器不提供麦克风 API，Voice 按钮为 disabled/unavailable；Chrome 仅加测试专用 `--unsafely-treat-insecure-origin-as-secure` 时真实音频链路（假麦克风 `B` → 后端 `/asr` → FunASR → T-TYPE `b`）通过。真实设备上线前需为 SpellWell 提供 HTTPS/安全上下文。
- **P14 完成（2026-12-28）**：serverhome 安装 `*.z-core.cn` wildcard HTTPS 证书（Let's Encrypt DNS-01，acme.sh + Aliyun CLI）；`spellwell` 临时 LAN A 记录已删除，**通配 A 保持 `100.66.66.203`（tailnet）**。关闭节点级 `tailscale serve --https=443 off`（Tailscale Services 仍在各自 VIP），nginx 重建并绑定 `100.66.66.203:443`；`https://spellwell.z-core.cn` 经真实通配 DNS 的 Chrome 假麦克风 `B` → T-TYPE `b` 验收通过。p14 gate 416 passed；wx.z-core.cn 未加 ASR 反代。
- 运维记录：serverhome 首次启用 443 时，旧明文 `listen 443;` 与新增 `listen 443 ssl;` 冲突导致 nginx 重启循环，修复方移除 `11-tailscale-site.conf` 的明文 443 行后恢复。`run.sh` 随后加入预检守卫：容器运行时直接 `docker exec nginx nginx -t`，失败则不触碰现有 nginx；之后用该守卫重建 nginx 成功。
- 生产语音反馈修复：`VoiceAdapter` 点击时先 `primeAudio()` 解锁 iOS/Safari AudioContext，`getUserMedia` 约束改 `ideal`；`speech.js` 加 TTS 看门狗与抛出复位；生产实测成人 `en-us-b` 录音经 `spellwell.z-core.cn` → `/asr?language=en` → T-TYPE 写入 `b`，整词 `book` 写入并自动提交。Flite 合成孤立 B 被旧 `/asr` 误识为 `He`/`E`，属识别质量；已被识别的结果应正常写入。p14 gate 418 passed。
- `wx.z-core.cn` 生产核对为 `r14-11`（2026-12-24，语音输入之前），无 `/asr`、`/health` 反代；新增 [`docs/WX_FUNASR_ACCESS.md`](docs/WX_FUNASR_ACCESS.md) 讨论双入口分层、设备鉴权中继与 tailnet 迁移方案（待所有者选择，尚未实施）。
- 修复 T-SEQUENCE/T-FILL 多次识别：一次 `final` 返回 `P, E, N C I L.` 这类完整拼写时，按目标词单位序列直接填充对应目标块，而不是当作单个选项；T-FILL 支持整词/连续字母串与 vowelSplit。新增 `matchVoiceTargetSequence` 单测与生产环境 Chrome 模拟 WS 的 `w.pencil` 回归，`p14` gate 420 passed。
- 控制台识别日志：`VoiceAdapter` 输出 recv/interim/final/started/error（`/v2/asr` 有 interim 文本，旧 `/asr` 当前只有 vad-start/vad-end/final）；`VoiceController` 输出状态与健康检查；`PracticeScreen` 输出文本/选项解析结果。另建 `feat/p14-voice-input` 分支（SpellWell）与 `feat/asr-letter-options` 分支（FunASR）保存当前实验。
- 新增 [`docs/VOSK_LETTERS.md`](docs/VOSK_LETTERS.md)：Vosk 0.3.45 + `vosk-model-small-en-us-0.15` 的 26 字母 grammar 本地实验。成人 `b/c/d` 真人样本在无 grammar 时得到 be/see/the，加 grammar 后得到 b/c/d，并有流式 partial；尚未接入 SpellWell。
- **Vosk 分支清理（2026-12-29）**：按所有者要求，`feat/p14-voice-vosk` 分支去掉 FunASR 实现与回退：`VoiceAdapter` 仅支持 Vosk `/vosk/asr`；`VoiceController` 仅 Vosk；`tools/serve.mjs`/`docker-compose.yml` 移除 `/asr`、`/v2/asr`、`/health`、`/v2/health` 与 FunASR 上游；项目内 Vosk sidecar 从 `tools/vosk/` 运行。FunASR 仓库保留原有 `feat/asr-letter-options` 分支，不再包含 Vosk。p14 gate 419 passed；本地 Vosk 真实链路（`b`、`pencil`）通过。生产 Vosk 未部署，因此本分支生产语音暂不可用。
- **公网 wx 发布与 Helix 迁移（2026-12-29）**：解除 `tools/release.mjs` 公网冻结守卫，发布 `r14-13` 到 `wx.z-core.cn`；dewfor nginx 新增 `/vosk/health`、`/vosk/asr` 反代到 Helix `100.66.66.102:4173`；serverhome nginx 的 tailnet `spellwell` 上游改指 Helix；Helix 启动 `spellwell` + `spellwell-vosk` 容器；x1 容器已停止，项目目录作为最后一步迁移。详见 ADR-0064。
- **合并 main 并推送（2026-12-29）**：`feat/p14-voice-vosk` 已 fast-forward 合并到 `main`（`6a6bf67`）并推送 `origin/main`；tailnet 生产 `spellwell.z-core.cn` 使用该提交，Vosk sidecar 为最新镜像；`wx.z-core.cn` 公网仍冻结在 `r14-11`，未运行旧发布脚本。
- **语音改为单字母流式校验并静音字母/选项朗读（2026-12-29）**：Vosk grammar 固定 26 字母 + `[unk]`（不再附带目标词/选项，避免识别成 `book`/`pencil` 整词）；`VoiceAdapter`/`VoiceController` 暴露 partial，`PracticeScreen` 消费 partial/final 单字母流并按当前期待位置立即填入，错误字母忽略；T-SEQUENCE/T-FILL 单字母单位即时落块、多字母单位完整后落块；语音开启时 `#speakGrapheme` 不朗读字母/选项（关闭语音后的手动输入保持原行为）。p14 gate 421 passed；真实 Vosk 成人 `b` partial 即填，模拟 Vosk 连续字母流 T-TYPE/T-SEQUENCE、错字忽略与 TTS 抑制通过；Vosk sidecar 已重建。
- **Vosk 部署到 tailnet（2026-12-29）**：`tools/vosk/models` 放入模型，构建 `spellwell-vosk:local`，启动 Compose `vosk` sidecar 并重建 `spellwell`；`https://spellwell.z-core.cn/vosk/health` HTTP 200；生产 Chrome 假麦克风成人 `b` → T-TYPE `b`；`pencil` 整词验收在 ADR-0063 后改为单字母流式。`wx.z-core.cn` 保持 `r14-11`，未暴露 ASR；FunASR 容器未改动。
- **Vosk 方案接入（实验分支，最终形态）**：`feat/p14-voice-vosk`（SpellWell）新增 ADR-0062；项目内 `tools/vosk/` sidecar 提供 `/vosk/asr`、`/vosk/health`（`vosk==0.3.45`，Compose `vosk` 服务）；`VoiceAdapter`/`VoiceController` 仅 Vosk，`PracticeScreen` 按题目生成目标词/选项词表（后由 ADR-0063 改为 grammar 仅 26 字母）；`tools/serve.mjs` 只代理 Vosk。FunASR 实现已从当前分支移除（旧分支 `feat/asr-letter-options` 保留历史）。本地真实链路：成人 `b` 录音 Vosk 输出 interim `b` → final `b`，T-TYPE 写入 `b`；`pencil` 整词在 T-SEQUENCE 通过 `target-sequence` 判对。p14 gate 419 passed；生产 Vosk 模型/镜像未部署。
- 新增 [`ADR-0061`](docs/decisions/0061-voice-input.md)：语音输入作为 **P14**，
  先于原 P14「运行中自适应队列」；后者顺延为 **P15**，P12 仍在 P15 之后。
- 更新 ROADMAP、AGENTS、README、STATUS、TRACEABILITY（新增 R-VOICE-01—08，R-SCHED-09 改 P15）、
  ADR-0047/0052 与阶段守卫测试。
- 已确认的交互规则：完整单词或连续正确字母拼写均判对；T-EDIT/T-JUDGE-FIX 的未修改预填由
  首个语音字母清空后重拼；提示音只跟随语音开关、不跟随静音；开关启用意图写入本机缓存并跨题保持；
  不增加语音 `clear` / `backspace` 指令。
- 尚未接入 UI；下一步继续 V0 真人样本/部署验证与 V3 文本题型/开关/提示音。

## [0.22.8] — 2026-12-24 · 发布技能与一键 release 脚本

- 新增 `tools/release.mjs`：`release`（门禁 p13 → 提交 → 推送 GitHub → 备份/部署生产 → 校验线上）、
  `commit`、`push`、`deploy` 四个动作，支持 `--dry-run`、`--release`、`--no-gate`、`--ssh-config`。
- 自动适配环境：GitHub HTTPS 无凭据时改用 SSH 并回退 `ssh -F /dev/null`；SSH 目标主机配置损坏时
  同样自动回退；部署前备份远端 `en/` 到 `~/workspace/amberHomework/en-backup-<旧版本>-<时间戳>.tgz`。
- `tools/deploy-en.mjs` 增加 `--ssh-config`（或 `SPELLWELL_SSH_CONFIG`），供发布脚本隔离 SSH 配置。
- 新增项目技能 `.dsh/skills/spellwell-release/SKILL.md`：在项目内随时调用，说明发布前检查、命令与回滚注意。
- 文档：`docs/STATUS.md` 部署命令改为 `node tools/release.mjs ...`，`docs/FILE_SPEC.md` 补 tools 清单。

## [0.22.7] — 2026-12-24 · 点击优先、选择重绘不抖与键盘稳定

- 新增 `src/ui/pointerGesture.js`：`TAP_SLOP = 18px`，按点到抬起位移 ≤18px 仍算点击；
  非鼠标指针以 `pointerdown` 的答案控件为点击目标（漂到控件外抬起也算），窗口级 `pointerup` 兜底；
  位移超限的抬起会记录时间屏蔽后续合成 click，不会被二次激活。
- T-SEQUENCE 拖拽启动阈值从 8px 改为同一 18px：10px 级别的抖动/笔尖漂移不再触发拖拽预览与
  最近槽位插入，点选按序追加，字母顺序与空位不会被误拖打乱；刻意拖拽（超过阈值）仍正常预览/吸附。
- 选择类题型点击不再抖动：同题选择重绘使用 `sw-practice--static`，不重播 `sw-rise` 入场动画；
  Clear / Try again / 进度返回也不重播，首次进入与新题保留入场动画。
- 答案控件（字母块/槽位/间隙/匹配项/判断项）统一 `touch-action: none`，移除 T-FILL 的
  `manipulation` 特例；字母块 hover 上浮只在 `@media (hover: hover)` 生效，去掉点击高亮闪动。
- 键盘修复：Enter/Space 先 `preventDefault()` 再忽略 `event.repeat`，按住不再反复切换选择；
  操作按钮上 →/← 回到第一/最后一个答案控件，单控件组只在答案控件间循环（不进入 Clear / Don't know）；
  T-FILL 空槽 `tabindex=-1`、初始焦点落字母块，填完聚焦刚填空位，答错 Enter 即可清空重选；
  重绘焦点由 `restoreFocusKey()` 按同组相邻可用控件恢复，不再跳回第一个字母块。
- 新增 `tests/p1/pointerGesture.test.js`、`tests/p1/practiceStability.test.js`，
  扩充 `tests/p12/focusNavigation.test.js`；见 ADR-0060（并修订 ADR-0043 补充）。
- Chrome CDP 实测（headless + 笔事件）：10px 笔尖漂移点 f/i/sh 得到 `f,i,sh` 且无拖拽浮层；
  在 T-MATCH 按钮右缘按下后漂移 12px 仍只选中按下项；T-FILL 初始焦点首个字母块、选错后焦点到
  填空位、Enter 清空回字母块；4 次 repeat Enter 只切换一次；Clear + → 落第一答案、Don't know + ← 落最后答案；
  同题选择后 `.sw-practice` 无 `sw-rise` 动画。
- 门禁：p13 392 passed。
- 已部署线上 `https://wx.z-core.cn/en/`（base `r14-12`，2026-12-24）；x1tablet 的 `spellwell`
  容器（bind mount 只读）同时生效。上线前备份：dewfor
  `~/workspace/amberHomework/en-backup-r14-11-20261224-132207.tgz`。

## [0.22.6] — 2026-12-20 · PC 滚动恢复、同步面板与配对后刷新

- 修复 PC 浏览器页面不能滚动：ADR-0058 的 `sw-kiosk` 样式（`touch-action: pan-y`、
  `overscroll-behavior: none`、`overflow-x: clip`、`user-select: none`）整体收进
  `@media (hover: none) and (pointer: coarse)`，只对触屏设备生效；PC 浏览器恢复默认滚动。
- 页眉右上角同步图标从 `span[role=img]` 改为 `<button type="button">`；点击弹出完整同步小面板
  （复用 `SyncAdmin`：配对/创建用户/导入 token/同步状态/配对码/立即同步/清除 token），
  支持关闭按钮、遮罩与 Esc 关闭，关闭时清理倒计时定时器；样式走 token。参考 easy-tts 的同步入口。
- 新增 `pairAndSync()`：新设备用配对码 enroll 后立即做一次 first-bind 同步（远端优先），
  成功后 `location.reload()` 整页刷新；同步失败不刷新，切到已注册面板可重试。
- 同步弹窗只让内容区滚动：卡片 `overflow: hidden` + `grid-template-rows: auto minmax(0, 1fr)`，
  标题/关闭按钮固定，滚动区域不再越出面板圆角。
- 新增 `tests/p12/syncPanel.test.js`（5 项）与 p10 粗指针媒体查询断言；见 ADR-0059。
- 门禁：p13 381 passed。

## [0.22.5] — 2026-12-14 · 儿童端锁住缩放与整页拖动

- 学习端 viewport 增加 `maximum-scale=1, user-scalable=no`；iOS Safari 忽略该值，另加手势守卫。
- 新增 `src/ui/viewportLock.js`：挡住双指捏合、双击缩放、Safari `gesture*`、触控板 Ctrl+滚轮；
  单指纵向滚动、点选、拖拽、输入照常；`/?zoom=1` 可解除，供家长/无障碍放大。
  双击守卫按真实 `touchstart`+`touchend` 序列记录上一击；触摸起点移动超过 28px 或双指捏合后
  不再把这一指当成双击候选。第二击落在按钮/输入等控件上时不吞掉 click，
  快速连点同一个按钮不会丢操作（控件上的缩放由祖先 `touch-action: pan-y` 兜住）。
- `styles/app.css` 增加 `sw-kiosk` 视口锁：`touch-action: pan-y`、`overscroll-behavior: none`、
  横向 `clip`、禁止选择/长按菜单（输入框例外）；只作用于学习端，后台/家长页不变。
- 新增 `tests/p10/viewportLock.test.js`（10 项）；见 ADR-0058。
- 门禁：p13 375 passed。Chrome 有头（Xvfb）+ CDP 触摸实测（768×1024 / 768×600 mobile 仿真）：
  解锁基线捏合 scale 1→5，锁定后保持 1；锁定背景双击第一次 `touchend` 不挡、第二次挡，
  锁定 Sound 按钮双击两次 click 都生效（两次 `touchend` 均不挡）；
  横向拖动 `scrollX` 恒 0；短视口单指上滑仍滚动（0→135）；
  触摸 Start 与字母块点选正常，题块 `touch-action` 仍为 `none`。
- 已部署 `https://wx.z-core.cn/en/`（base `r14-10`，2026-12-14）；线上触摸实测：
  `?zoom=1` 捏合 scale 1→5，默认页捏合保持 1，双击背景只合成 1 次 click、双击按钮两次 click
  都生效，均未触发缩放。

## [0.22.4] — 2026-12-08 · 自动确认同源、触摸与焦点修复

- 新增 `src/ui/answerEvents.js`：所有题型的预览与提交共用同一份 InputEvent；
  每次点选、拖拽、交换、切分、分类、判断、输入都安排 preview，不再依赖各题型 UI 启发式。
- 修复 T-SEQUENCE“最后一块用拖拽、答案正确却不自动确认”。
- 修复 T-REORDER 重复字母题：`dad` 等词按孩子可见的文本序列判定，不要求交换无法区分的同字母 unitId。
- 答案按钮改为 root 事件委托，触摸/触控笔在 `pointerup` 即时处理，忽略随后 800ms 的合成 click；
  非拖拽按钮增加 `touch-action: manipulation`。
- root 点击/指针/键盘监听只安装一次并归属当前 PracticeScreen，修复反复进入练习/考试后旧 screen 残留处理。
- `Don't know` 与 `Clear` 加入 `data-focus-key` 焦点环，可方向键/Tab 到达并用 Enter/Space 激活。
- 新增 `tests/p1/answerEvents.test.js`、T-REORDER 重复字母回归与事件委托/焦点守卫；见 ADR-0057。
- 验证：Chrome 真实触摸/拖拽覆盖 9 题型，鼠标与键盘回归通过；p13 门禁 365 passed。

## [0.22.3] — 2026-12-07 · 用提示色 “Don't know” 取代 Check

- 所有题型移除 Check，操作区只保留提示色 `Don't know`（可清空题型仍有 Clear）。
  正确回答仍自动确认；错误/不会做由 Don't know 显式提交为错误。
- 新增 `src/ui/giveUp.js` 的 `buildGiveUpEvents()`：按题型构造必定被 judge 判错的语义事件；
  不伪造 AttemptResult，最终仍由题型层判定。
- 样式走 `styles/practice.css`：`--sw-sky-soft` 背景、`--sw-sky` 描边，学习端英文文案。
- 输入框 Enter 只确认已经正确的输入；错误答案不因回车判错；IME composition 期间仍不提交。
- T-JUDGE-FIX 未选择 Correct/Wrong 时也可直接 Don't know；T-TYPE 即使输入框里已是正确词，
  点 Don't know 仍按错误记录。
- T-MATCH 提示与键盘说明不再指向 Check；焦点不会自动送到 Don't know，避免误放弃。
- 新增 `tests/p1/giveUp.test.js` 覆盖 9 个题型、`tests/p1/architecture.test.js` 守卫“不再渲染 Check”；见 ADR-0056。
- 门禁：p13 360 passed。

## [0.22.2] — 2026-12-07 · 自动确认只判对，错误留给孩子修改

- 修复 T-SEQUENCE / T-FILL 填满后无条件自动提交的问题：答案不对时不再立刻判错，
  孩子可以继续修改；只有题型判定为正确时才自动确认。
- 新增 `PracticeSession.preview()` 与 `src/ui/autoSubmit.js` 的 `shouldAutoConfirm()`：
  自动提交前先跑一次纯判定预览，只确认 `wordCorrect === true`；预览不写 results、不占提交机会，
  异常时按“不自动提交”处理。
- T-FILL 允许点击已填空位清空重选；T-SEQUENCE 的既有改答行为保留。
- T-JUDGE-FIX 的 Correct / 改正输入只在结果会正确时自动提交；判断与 claim 矛盾时不再自动判错。
- T-TYPE/T-CLOZE 不再依赖模板里的固定 disabled Check；Enter 只确认正确输入。
- T-REORDER/T-SEGMENT/T-MATCH 的自动提交统一经过 preview 守卫，避免边界情况下自动判错。
- 新增 `tests/p1/autoSubmit.test.js` 与 `preview` 回归测试；见 ADR-0055。
- 门禁：p13 348 passed。

## [0.22.1] — 2026-12-03 · 部署主机迁到 x1tablet，容器随主机自启

- `docker-compose.yml`：`restart: on-failure:10` → `restart: unless-stopped`。SpellWell 现在经
  serverhome 的 nginx 泛域名（`spellwell.z-core.cn`）对外提供，主机重启后必须自动拉起；
  `on-failure` 在正常重启时不会启动容器。
- `docs/STATUS.md` §5：部署说明由「本机预览（helix 容器）」改为 x1tablet，并记录
  `spellwell` / `math`(psm) / `easy-tts` 三个泛域名路由的落点。
- helix 上的旧 `spellwell` 容器与其 compose 网络已停止并删除；源码副本按迁移计划保留 7 天。
- 门禁：p13 343 passed（本次只有配置与文档改动，无代码变更）。

## [0.22.0] — 2026-12-03 · 迁移准备：文档与脚本对齐

为迁到新主机开发做准备，修正仓库内所有与真实状态脱节的地方：

- `README.md`：当前阶段改为 P13 完成 / P14 下一步；快速开始门禁 `--phase=p9` → `--phase=p13`；「下一步」章节由 P10 任务书改为 P14（方案 B）说明。
- `package.json`：`version` 0.10.0 → 0.22.0；`scripts` 补齐 `test:p10`—`test:p13`，新增 `deploy` 入口（`tools/deploy-en.mjs`）。
- 文档去机器绑定：`AGENTS.md`、`docs/ROADMAP.md`、`README.md` 里的 macOS 专用 Node 路径改为通用写法，不再写死绝对路径。
- 追溯守卫同步：`package.json` 版本改为跟随 `CHANGELOG` 最新条目（不再写死），README 门禁命令断言改为 `--phase=p13`。
- `feat/p13-exam-module` 分支推送到远端，换主机 clone 后仍可检出。

门禁：p13 343 passed。

## [0.21.10] — 2026-12-03 · 更正考试模块上线状态

- 更正 STATUS.md：P13 考试模块**已上线**（此前误记为「未部署」）。
  核实方式：dewfor 上 `/en/` 目录含 `ExamSetupScreen.js` / `ExamDueScreen.js` / `ExamPlanBuilder.js`，
  与本地 HEAD 的 sha256 完全一致；公网 `https://wx.z-core.cn/en/` 浏览器实测可打开「考试 · 错题回顾」并进入范围选择。
- 补充说明：`index.html` 的 `base href` 里的 release id 只是 URL 版本标记（nginx 会把 `/en/rNN/*` 重写回 `/en/*`），
  判断线上功能要看文件内容，不能只看 base 里的版本号。

## [0.21.9] — 2026-12-03 · 进度同步与死代码清理

- `docs/STATUS.md` 对齐实际：门禁数字改为 P10 251 / P11 255，线上版本 r14-6，ADR 上限 0054，部署示例 r14-7。
- `docs/STATUS.md` 补记两条已知限制：P13 考试模块代码已合入但线上仍是 r14-6（考试前），考试结果与日常练习进度分开记录。
- `docs/TRACEABILITY.md`：R-SCHED-09 的阶段由 P13 修正为 P14（考试模块插入导致的编号顺延）。
- `AGENTS.md`：门禁命令改为 `--phase=p13`，P14 启动提示词改为先建 `tests/p14/`。
- `docs/decisions/0047-adaptive-queue.md`：标题与验收标准里的阶段号由 P13 修正为 P14。
- 删除死代码：`createStubType`（P0 骨架，9 个题型全部实现后已无引用）、`errorsForType`，及随之无用的 `NotImplementedError` 导入。
- 门禁：p13 343 passed。

## [0.21.8] — 2026-12-02 · 设置页「本次练习」与真实队列同源

- 预览数字改由 `previewPractice` 计算，与开练共用 `buildQueueFor`，不再估算（ADR-0054）。
- 切换简单/挑战会重算自动选择的单元并刷新计划数字；勾掉单元也即时重算。
- 有新词预算时始终带上下一个新单元，避免挑战模式反而没有新单元。
- 模式按钮补上新词上限文案（最多 4 / 8 个）。
- 门禁：p13 343 passed（新增 `tests/p13/setupPreview.test.js`）。

## [0.21.7] — 2026-12-02 · 做题分析页返回入口去重

- 学习端进入做题分析时不再渲染后台导航：只留一个「← 返回练习」，也不再暴露后台四个页签。
- 后台进入（`?from=admin`）仍显示导航，同时移除 hero 的返回链接，全局只有一个返回入口。
- 门禁：p13 341 passed；实测 学习进度 → 做题分析 → 返回练习 闭环正常。

## [0.21.6] — 2026-12-02 · 后台窄屏布局

- 顶栏拆成两层：页签可横向滚动、返回按钮固定右端，手机（320—430px）不再换行错位。
- ≤560px 设置字段改为上下两行，说明文字不被控件列挤压。
- 桌面端字段标题列改为弹性宽度，说明文案单行显示。
- 门禁：p13 341 passed；360px 五页 DOM 审计 0 issues。

## [0.21.5] — 2026-12-02 · 学习设置改为自动保存

- 去掉「保存设置」按钮：题量 / 默认模式 / 考试开关在 change 时直接保存并请求同步。
- 底部状态行显示「改动会自动保存 / 已保存 / 保存失败」；题量越界时中文提示并还原输入。
- 门禁：p13 341 passed。

## [0.21.4] — 2026-12-02 · 后台默认页与设置页视觉

- 后台默认进「做题分析」：`/admin` 跳转到 analytics；内容库移到 `src/admin/library.html`。
- 顶栏顺序改为：做题分析 / 学习设置 / 内容库 / 同步。
- 学习设置页重做：练习 / 考试两个分组，行式字段，右侧控件列固定 160px 对齐；
  考试开关改为滑块 + 状态文字，随勾选即时更新。
- 见 ADR-0053 D3/D4；门禁 p13 341 passed。

## [0.21.3] — 2026-12-02 · 后台四页拆分

- 做题分析从内容库首页拆出，独立为 `analytics.html`；后台与学习端共用同一页
  （后台链接带 `?from=admin`，返回链接指回后台）。
- 同步从首页内嵌拆成 `src/admin/sync.html`。
- 顶栏统一：内容库 / 学习设置 / 做题分析 / 同步（`src/admin/nav.js`）。
- 见 ADR-0053；门禁 p13 341 passed。

## [0.21.2] — 2026-12-02 · 学习进度页 + 设置页修复

- 学习端设计页新增「学习进度」入口 → `analytics.html`：只读分析（复用后台同一份渲染与统计）。
- 修复：后台「学习设置」经 `/admin/settings.html` 打开时一直停在加载中
  （缺 `<base>`，相对导入 404）；后台入口改为相对链接。
- 见 ADR-0053；门禁 p13 339 passed。

## [0.21.1] — 2026-12-02 · 考试范围选择与自动开考

- 考试范围合并为两项：**错题回顾 / 指定单元·学期**；整学期不再单列，
  改为每个学期标题前的复选框（勾选 = 整学期），单元列表在学期折叠内局部滚动。
- 50 词上限改为**多选累计上限**：第一个学期或单元不限词数，叠加时超限的选项置灰。
- 新增**考试日入口页**：练满 3 个练习日，进主界面只给「好的，现在测试 / 明天再考」；
  跳过最多 3 次，之后只剩「好的，现在测试」，点击直接进错题考试。
- 跳过计数存 `meta.examCadence`，开考即归零；计算为纯函数 `core/examCadence.js`。
- 门禁：p13 338 passed。

## [0.21.0] — 2026-12-02 · 考试模块（P13）

- 新增考试入口：设计页「考试 · 错题回顾」+ `/?exam=1` 直达；范围可选错题/单元/学期，单场 ≤ 50 词。
- 考试复用练习的题型与判定（`#buildSpecForWord`），但不补题、不推新词、不插修复题、答错不重试。
- **不写学习状态**：`recordAttempt(result, {updateState:false})` 只写 attempts，dueDate/status 不动；
  考试答错仍计入错次，供排序与统计使用；见 ADR-0052。
- 错题排序：三档（考试答错 > 从没考过 > 冷却结束）+ `wordProgress` 升序 + 14 天冷却；
  `wordProgress` 从 ui 下沉到 `src/core/mastery.js`，与单元进度条共用一份实现。
- 后台：场次按 sessionId 归组（旧数据回退 30 分钟），考试场次带标签与竖条；
  “需要关注”列表改为按 `wordProgress` 排序。
- 成绩页：整数百分数、错词含“你写的 X”、“只考这 N 个”重考。
- 门禁：p13 332 passed；p12 303、p9 249 不回归。

## [0.20.2] — 2026-12-02 · 练习设计页统一中文，模式改名「简单 / 挑战」

- 设计页文案全部中文：准备好拼写了吗？/ 本次练习 · N 题 / 复习·新词·巩固 / 模式 / 开始练习。
- 模式 `Review / Effort` 改名 `简单 / 挑战`，副标题说明「少推新词 / 多推新词」，
  数值上限放进 title（首次练新单元按题量出题，避免与页面数字冲突）；见 ADR-0051。
- 做题页保持英文（AGENTS §4 第 7 条不变）。
- 门禁：p12 303 passed。

## [0.20.1] — 2026-12-02 · 页眉同步状态改图标，修正手机端页眉排版

- 同步状态从文字胶囊改成图标（云+勾 / 循环箭头 / 云+斜线 / 手机），文案移到 title 与 aria-label；
  空闲但有历史同步时间时按「已同步」显示，避免空云与云+勾混淆。
- 页眉在 <=620px 下操作按钮（Units/Stats/Sound）独立成一行并等分铺满，
  修掉 360px 下 Sound 被挤出屏幕、点不到的问题；两行右边缘对齐。
- 设计页进度文案变长时页眉自动换行，不再溢出。
- 门禁：p12 303 passed。

## [0.20.0] — 2026-12-02 · 同步时机修正、页眉状态与部署版本指纹

- 首屏不再等同步：`createPracticeWorkspace` 先渲染，再后台 `syncOnce()`。
- cookie 会话探测失败不再让整个页面会话失去同步：`start()` 未配置时每 8 秒重试（最多 4 次），
  `requestSync()` 也照常记 pending。
- 同步不再每 30 秒整库导出/导入/推送：远端 revision 未变且无待推改动时直接跳过；
  同步期间又答题则立刻补一轮，避免被 `importAll` 覆盖。
- `mergeMeta` 的 `contentVersion`/`contentRevision` 改为跟随内容来源，修掉
  「meta=13 但库里旧切分、启动还跳过重导入」。
- 页眉新增同步状态徽标（Syncing / Synced HH:MM / Offline / Local），状态变化就地更新。
- 同步带回远端改动时，若停留在设计页且无输入焦点，自动重绘。
- 新增 `tools/deploy-en.mjs`：从 HEAD 打包并注入 `<base href="/en/<release>/">`，
  配合 nginx `/en/rNN/*` 前缀重写，让发版后客户端立即换到新模块 URL。
- 新增 `tests/p12/syncStatus.test.js`（3 条）与两条同步回归测试；门禁 p12 301 passed。

## [0.19.1] — 2026-12-02 · 接入 HttpOnly cookie 会话并部署到 dewfor

- 同步服务端已迁移到 dewfor（`100.66.66.210:4010`，经 `sync.z-core.cn` 反代），SpellWell 侧跟随其新协议。
- vendored `client.js` 同步服务端的 `credentials` 选项（默认 `same-origin`），浏览器请求会带上 HttpOnly cookie。
- `SyncManager` 新增 cookie 会话模式：无 device token 时试一次 `GET /v1/me`，成功后切到 cookie 会话并记住，不再依赖本机保存 token。
- 启动流程改为 `sync.configured || await sync.detectSession()`，避免「只有 cookie 没有 token」时跳过同步。
- 端到端实测（真实 dewfor 服务）：enroll 201 并下发 `ss_device`；清空 localStorage 后仍能 GET/PUT 成功，dewfor 落盘 1.5 MB 完整词库。
- 新增 `tests/p12/syncCookieSession.test.js`（3 条）。

## [0.19.0] — 2026-12-01 · 同步时点收敛

- 配置与现实对齐：`docker-compose.yml` 改为 `SYNC_SERVER_URL=https://sync.z-core.cn` + `SYNC_KEEP_PREFIX=1`；`docs/SYNC.md` 更新实际部署与「同步时点」清单（ADR-0048）。
- 启动只同步一次：`SyncManager.start()` 不再重复触发一次同步。
- 新增 `SyncManager.flush()`：页面隐藏（visibilitychange）或关闭（pagehide）时立刻上传待同步改动，不再等 30 秒轮询。
- 后台写入后主动同步：内容保存、单元/单词学习状态、教材切换、练习设置保存后立即请求同步。
- 修复后台与同步设置页的 `base href`：改回 `/src/admin/`、`/src/sync/`，避免 `AdminApp.js` 404 导致后台白屏。
- 新增 `tests/p12/syncFlush.test.js` 回归测试（4 条）。

## [0.18.2] — 2026-11-19 · 运行中自适应队列定为下一阶段（P13，方案 B）

- 所有者决定：P13「运行中自适应队列」提前到 P12 之前，采用**方案 B**（丢弃后续新词后补等量复习题，题量不变）；当前不实施。
- ADR-0047 升为 Accepted，补全实现设计：`Scheduler.buildReplacementSpecs`、`PracticeSession.removeUpcoming/replaceUpcoming`、`PracticeScreen` 触发与构成刷新、触发阈值与验收标准。
- ROADMAP 增加顺序例外说明、P12 顺延、P13 任务书；AGENTS 阶段表与启动提示词同步；TRACEABILITY 登记 R-SCHED-09（⏳）。
- 当前行为不变：正确率只影响下一轮新词预算。

## [0.18.1] — 2026-11-19 · 新词按复习缺口与正确率增补

- 新词数量改按复习缺口分支：缺口 ≥ 8 按挑战上限补（最多 8）；缺口 < 8 按最近 20 题正确率给 0..上限（简单 4 / 挑战 8，≤60% 为 0）。
- 练习页在题型标题下方显示本轮构成，例如 `5 review · 4 new · 11 practice`；开始时计算一次，不随后续强化题跳动。
- 设计页题量与练习页构成口径一致。

## [0.18.0] — 2026-11-19 · 滚动教学与题量上限

- 新词上限按模式：简单 4 个、挑战 8 个（`src/core/practiceLimits.js`，设置可覆盖）；完全没有复习题的轮次按目标题量出题。
- 单元选择改为按「今日到期词 + 新词名额」估算题量，不足目标题量时**练习开始前自动加入下一个新单元**，不加开关、不需要孩子操作（ADR-0046）。
- 题量补足可以跨单元：所选单元不够时，从其它已学未掌握单元按最久未练优先借词，仍排除今天练过的词。
- 设计页题量构成改为真实口径：`20 q · 5 review · 4 new · 11 practice`。
- 补齐 `newWordLimit` 参数与 `tests/p12/queueComposition.test.js` 回归测试。

## [0.17.0] — 2026-11-19 · 方向键、题量补足与错题回放

- 方向键在没有焦点控件、焦点停在 body 或操作按钮上时仍然可用：→ 落到第一个答案控件，← 落到最后一个；组内只剩一个可用控件时退化为全控件循环（ADR-0043 补充）。
- 题量补足：到期词和新词不足目标题量时，用「最久没练过、今天也没练过」的词补到目标题量，不会再出现只练 8 题就结束；补足题目 `plan.reason` 记为 `padding`（ADR-0044）。
- 错题强化回放真实错误：`photo` 写成 `phowto` 后，T-EDIT 预填和 T-JUDGE-FIX claim 都是 `phowto`，不再随机拼出词表外的乱码（ADR-0045）。
- `analyzeTyped` 区分插入/漏写/替换：多打一个字母记为 EXTRA，少打记为 OMISSION。
- `ErrorHistory` 保留错误类型与位置，允许 EXTRA 带空 expected。
- 新增 `src/scheduler/ErrorReplay.js`、`src/ui/focusNavigation.js` 及 `tests/p12` 回归测试。

## [0.16.0] — 2026-11-18 · T-MATCH 提示与全键盘操作

- T-MATCH 恢复“必须选全正确集合”，并明确提示 Select every word / 已选数量。
- 答错提示明确说明要选全部，不再显示无关的单词答案。
- 所有题型支持方向键移动、Enter/Space 激活、Tab 导航和焦点恢复。
- 补 T-MATCH/T-JUDGE/T-SEGMENT 焦点环。

## [0.15.1] — 2026-11-17 · 练习场次错误详情

- 历次练习改为可展开场次。
- 展开后显示错词、错误类型、期望/实际、位置和发生时间。

## [0.15.0] — 2026-11-17 · 家长做题分析

- 后台增加做题分析：场次、近 14 天题量、正确率变化、薄弱词、错误类型、到期复习量。
- 场次按 30 分钟间隔估算，纯只读统计，不写学习状态。

## [0.13.7] — 2026-11-17 · 后台同步版本与时间

- 后台显示服务器 revision 与本机上次同步 revision。
- 显示本地待同步状态、远端新版本提示和最后同步日期时间。

## [0.14.4] — 2026-11-17 · 首轮语音等待 voice 就绪

- 自动朗读等待 voiceschanged / 800ms 兜底，避免第一声使用错误音色。
- 保留手动按钮立即触发。

## [0.14.3] — 2026-11-17 · 全题型自动朗读

- 取消 T-TYPE/T-EDIT/T-JUDGE/T-CLOZE 的自动朗读限制。
- 朗读定位为拼写提示，不承担中英文对照考察。

## [0.14.2] — 2026-11-17 · 修复播放入口不可见

- 所有题型都显示 Hear word 按钮；答案隐藏题型不再隐藏入口，仅关闭自动朗读。
- 不支持语音时显示禁用的 Voice unavailable 按钮。
- 自动朗读不再受音效静音影响；优先本地 voice，在线 voice 失败自动回退。

## [0.14.1] — 2026-11-17 · 自动朗读与字母块发音

- 题面出现时自动尝试朗读单词（不适用于答案隐藏题型）。
- 点击字母块/重排块朗读对应字母组合。
- 朗读按钮改为高对比 pill + 喇叭图标。

## [0.14.0] — 2026-11-17 · 原生单词/例句朗读

- 使用 speechSynthesis，单词与例句分语速朗读。
- 答题后自动朗读正确单词，反馈区提供单词/例句按钮。
- T-TYPE/T-EDIT/T-JUDGE/T-CLOZE 答前不朗读目标词。

## [0.13.6] — 2026-11-17 · 统一同步账户面板

- 未注册提供配对已有用户、创建新用户两个入口。
- 已注册显示身份、同步状态、配对码倒计时/复制/过期禁用。
- 编辑资料在服务端 API 缺失前明确禁用。

## [0.13.5] — 2026-11-17 · 跨学期激活下一学期

- 当前学期最后一个单元练完后，自动激活下一学期第一单元。
- 上一学期末尾的复习状态可作为跨学期基准。

## [0.13.4] — 2026-11-17 · 隐藏未启动序列

- 只有已练过或已手动设为复习的年级/学期才显示下一个新单元。
- 全新用户仍只显示第一个序列的首单元。

## [0.13.3] — 2026-11-17 · 按年级/学期推导后续单元

- 每个年级/学期独立以最后一个已练单元为基准，显示下一个新单元。
- 手动设置后续单元为复习中后，不再只显示全局第一个新单元。

## [0.13.2] — 2026-11-17 · 首次绑定远端优先

- 新设备 Pairing 后第一次同步以原用户远端数据为准。
- 首次绑定成功后清除标记，之后所有设备平等合并。

## [0.13.1] — 2026-11-17 · 固定项目与后台配对

- 内置固定 projectId；客户端拒绝其他项目。
- 后台增加同步面板：未注册配对、已注册身份/同步状态/配对码。

## [0.13.0] — 2026-11-17 · 自建快照同步

- 接入 `indexDB-snapshot-sync`，浏览器继续使用 IndexedDB 和本地调度。
- 增加同源 `/sync` 代理、快照合并、enrollment/pairing、离线容错。
- 增加 `/sync-setup`。
- 已完成 Bootstrap Code 消费与真实 pull/push 验证；Bootstrap Code 已轮换。

## [0.12.2] — 2026-11-13 · 当次错题强化

- 首次错题插入同词不同题型到当次练习后半段。
- 不改变原题重试和首答记录；不额外写学习状态。

## [0.12.1] — 2026-11-12 · 复习间隔与进度修正

- 未到期旧词不再作为 filler 补题；优先到期/新词。
- 未 mastered 的单元进度封顶 88/92/96%，不再提前显示 100%。
- 新增复习间隔回归测试。

## [0.12.0] — 2026-11-12 · P10/P11 输入适配与挑战

- 新增 PointerAdapter / KeyboardAdapter 双端语义事件适配与测试。
- 新增 RapidTapChallenge 挑战内存状态机，`morphedMode=false` 默认，结果不写主状态。
- P10/P11 门禁：242/246 passed。
- P11 增加不限时计时器、每次练习每题速度记录与历史最佳速度。

## [0.10.0] — 2026-11-11 · P9 内容驱动题目生成与练习设计

### Added

- 单元模型 `grade/term/unit` + `unitId/unitLabel`；接入两套教材：人教新起点 583 词、外研版新交际（北京专版）891 词。
- 后台新增“教材版本”切换；学习端按当前教材取词。
- 练习设计按“一年级上/下、二年级上/下”折叠，学期下多选 unit。
- 练习设计页：只显示已完成单元 + 下一个新单元，按学期/单元顺序解锁；Review/Effort；前台不选题量。
- 答错显示正确答案并可重试，答对才进入下一题；只记录第一次作答。
- 结束页先突出正确率，再列出本次错词。
- 单元完成定义：该单元全部词至少练习过一次；完成单元可复选复习。
- 题量设置 `meta.practiceSettings`，默认 20，范围 5—30。
- 后台练习设置页 `/src/admin/settings.html`，面包屑“内容库 / 练习设置”。
- Scheduler 支持 unit 过滤、retired 过滤、Review/Effort 侧重。
- 用真实 attempts 校准权重：按词/题型错误率、小样本平滑、约束优先。
- 修复旧 DB 无 unitId 时 Start practice 空队列的问题；内容版本升到 3。
- v2→v3 迁移保留后台已编辑词，补齐 grade/term/unit。
- 内容版本升到 10，导入两套教材词库；新增外研词库报告。
- 组合库 96 → 152；切分审计：全字母保底 433 → 316。
- 魔法 e 标注 108 个 CVCe 词；例句 241 条、7 组混淆项、7 组词族。
- 填空焦点支持 _ish / f_sh / fi_h 变化，元音焦点占 50%。
- 练习阶段改为 Warm-up → Review → New → Practice；新词先搭、复习再默写；界面显示阶段标签。
- 设计页保留；默认勾选记忆周期内未掌握单元，mastered 排除；旧内容完成后有余地才自动加新单元。
- 单元掌握总进度：真实 attempts 校准记忆曲线；整行背景条+百分比。
- 提示改为中文为主、IPA 同屏辅助；低年级不单独用 IPA。
- T-FILL 约 1/3 把纯元音组合拆成字母双空（如 r _ _ n）。
- 干扰项优先相似音/相似拼写组合（ir/er/ur、ea/ee/e/a），T-MATCH 同步。
- T-FILL 候选池去掉固定骨架字母，只保留空位答案 + 相关干扰项。
- 干扰项优先读取真实 attempts 历史错误，其次人工相似组。
- T-JUDGE-FIX 只在该词有历史错误时出现，并回放该词自己的错误；无历史改用 T-TYPE。
- 新增出题逻辑审查记录 `docs/QUESTION_AUDIT.md`。
- T-JUDGE-FIX 改为只在有该词历史错误时出现，claim 回放自己的错误；无历史用 T-TYPE。
- 修复 `hat` 的 IPA 和 T-JUDGE 空白历史错误生成 `h t` 的问题；内容版本升到 11。
- 241 条例句补中文翻译；T-CLOZE 显示中文，消除答案歧义；内容版本升到 12。
- 设置页旧单元改为只读自动复习，只有下一个新单元可复选。
- 强复习题型在 T-TYPE/T-FILL 间轮转；会话种子随 attempts 变化。
- 后台可维护单元/单词学习状态（未开始/复习中/已掌握），用于跳过已学内容。
- 视觉收口：提示去 Meaning/Sounds 标签、减少重复 hint、圆角绿色主按钮；后台入口改 `/admin`。
- `contentRevision`：后台保存递增；下一轮重新读内容。
- 当前会话不被内容更新打断；BroadcastChannel 提示 `New practice`。
- 计划项带 `params.plan.reason/mode/policyVersion`。
- `PlanPolicy.revise()` 兼容接口，P9 不实时改题。
- `tests/p9/`：题量、单元、mode、retired、权重、提示词、词库、教材、顺序解锁、重试与结束摘要。
- 提示词按句子 → 音标 → 中文 → 单词保底；CLOZE 不重复句子。
- 批量录入支持单元标题行（如 `一年级上unit2`），后续词继承单元直到下一个标题。
- 词库支持单独 JSON 导入/导出（按当前教材）；重复词按合并/替换/不动处理。

### Changed

- `package.json` 版本 `0.9.0` → `0.10.0`；新增 `test:p9`。
- 阶段重排：P9 内容驱动、P10 输入、P11 挑战、P12 平移。
- 内容从 10 词扩到 20 词；组合库 96 项。
- 后台单词列表按 unit 折叠，显示错/对次数。

### Verification

```bash
node tests/runTests.js --phase=p9
# PASS  p9 gate · 245 passed · 0 failed · 52 files
# PASS  p10 gate · 247 passed · 0 failed · 54 files
# PASS  p11 gate · 251 passed · 0 failed · 56 files
```

- 练习设计：3 单元全选、Review、20 questions；开始后 `1 / 20`。
- 单 unit 选择只生成该 unit 的题；retired 不进入。
- Review 新词首题 T-FILL；Effort 新词首题 T-TYPE。
- 后台设置页保存后下一轮练习生效。
- 当前会话不因后台保存中断。

### Known limitations

- 选择目前是规则优先级 + mode 侧重，未做权重校准。
- 实时改题只预留 `revise()`，未实现。
- 内容不足 20 时实际题数少于 20。
## [0.9.0] — 2026-11-11 · P8 前台学习分析 + 后台单词编辑

### Added

- **新增 P8 学习分析阶段**（输入适配顺延 P9）：
  - `src/ui/analytics.js`：session/attempts/按日/按词/状态/probe 纯统计；
  - Header `Stats` 报告页：本次练习、历史总览、最近 5 天、Word states、最近 10 次答案；
  - Done 页显示本次 `correct / total` 与正确率；
  - 只读报告，无积分/排行榜，不参与调度。
- 组合库扩充到 96 项（单字母 + 常见 digraph/vowel-team/r-controlled/trigraph/suffix）。
- 后台批量录入：每行一词，逗号显式切分，无逗号最长匹配自动建议；支持中文/音标。
- 后台单词列表按 level 折叠（1 单元/一年级下学期、2 单元/二年级上学期），显示只读错/对次数，隐藏内部 ID。
- 后台单词库/unit 编辑器（交互重做）：
  - 左侧搜索/单词列表，右侧编辑器；内联新增，不再 prompt；
  - 增删改 unit、人工选择 grapheme、拼接一致性提示；
  - 从共享 IndexedDB 读取内容，保存后再读仍是编辑后的内容；
  - 保存到与学习端共享的 IndexedDB，BroadcastChannel 提示学习端刷新；
  - 未保存/已同步状态、撤销、删除、全局校验；
  - 逗号切分输入 + 实时 chip 预览 + 自动切分/按字母；
  - 移除内容“下载/导入”假流程，避免与迁移混淆。
- 本机数据迁移独立页面 `/migration/index.html`：全量 8 store 导出/导入，仅用于换主机；不在 AdminApp 中导出内容。
- `tests/p7/editor.test.js`、`tests/p8/analytics.test.js`。
- ADR-0014：前台学习分析与历史统计。
- ADR-0015：后台/前台共享 IndexedDB；本机迁移独立。

### Changed

- `package.json` 版本 `0.8.0` → `0.9.0`；新增 `test:p8`。
- 阶段重排：P8 学习分析、P9 输入适配、P10 挑战、P11 平移。
- 后台从只读统计升级为单词/unit 编辑 + 共享 IndexedDB；内容导出入口移除。
- `README` / `ROADMAP` / `TRACEABILITY` / `AGENTS` / `FILE_SPEC` 状态推进到 P9。

### Verification

```bash
node tests/runTests.js --phase=p7
# PASS  p7 gate · 191 passed · 0 failed · 34 files

node tests/runTests.js --phase=p8
# PASS  p8 gate · 194 passed · 0 failed · 35 files
```

- Stats：4 answers / 50%，按日正确率、词状态、最近 4 条答案均显示。
- 后台：批量/单条 word + units，自动切分建议，中文/音标；保存到 IndexedDB；当前种子仍 112 条 unreviewed，发布校验阻断。
- 390px Stats 无横向滚动。

### Known limitations

- Stats 固定最近 10 条/5 天，无筛选/导出。
- 后台句子库/混淆项仍只读；完整可视化标注编辑器待后续。
- 不做积分/排行榜/家长端完整报表。

---

## [0.8.0] — 2026-11-11 · P7 内容后台与导出校验

### Added

- `ContentValidator`：V1—V9 校验 + V10 reviewed-only 导出。
- `buildExport`：未审核/无效内容阻断，返回可定位 `unreviewed[]`。
- `AdminApp` + `/src/admin/index.html`：同源加载 4 库、显示计数/错误、导出按钮。
- 后台不 import 状态仓库，不触碰 wordStates/graphemeStates/attempts。
- `tests/p7/content.test.js`、`tests/p7/adminArchitecture.test.js`。
- ADR-0013：ContentValidator、后台与导出阻断。

### Changed

- `package.json` 版本 `0.7.0` → `0.8.0`；新增 `test:p7`。
- `README` / `ROADMAP` / `TRACEABILITY` / `AGENTS` / `FILE_SPEC` 状态推进到 P8。

### Verification

```bash
node tests/runTests.js --phase=p7
# PASS  p7 gate · 168 passed · 0 failed · 29 files
```

- 当前种子：V1—V9 通过；V10 阻断 38 条 unreviewed；导出按钮 disabled。
- reviewed 副本：导出 10/22/4/2，只含 reviewed。
- 切分不闭合、缺组合、重复 ID、句子答案错、混淆项重复均可定位。
- 后台浏览器：words 10 / graphemes 22 / sentences 4 / confusables 2；显示 `CONTENT_EXPORT_UNREVIEWED`。
- 后台无学习状态访问；无控制台异常。

### Known limitations

- 后台目前是只读校验+导出，不是完整可视化标注编辑器。
- V6 语义唯一仍靠人工评审；自动只校验答案出现一次。
- P8 输入适配/P9 挑战未实现。

---

## [0.7.0] — 2026-11-11 · P6 判断纠错与语境抽查

### Added

- `T-JUDGE-FIX`：claim + Correct/Wrong；判错时预填输入框改对；区分假接受/假拒绝。
- `T-CLOZE`：句子挖空 + 拼写输入，不做选项。
- probe：30 天满档连续 3 次正确 → `status=probe`，`dueDate=today+60`。
- probe 答错退回 `learning`/次日；答对 → `mastered`/`dueDate=null`。
- Scheduler probe 优先 T-CLOZE（有句子）或 T-JUDGE-FIX。
- `PracticeScreen` P6 判断/改错、句子填空 UI。
- `tests/p6/types.test.js`、`tests/p6/probe.test.js`。
- ADR-0012：判断纠错、语境抽查与 probe 迁移。

### Changed

- `package.json` 版本 `0.6.0` → `0.7.0`；新增 `test:p6`。
- P0 注册表守卫不再要求任何题型抛未实现。
- `README` / `ROADMAP` / `TRACEABILITY` / `AGENTS` / `FILE_SPEC` 状态推进到 P7。

### Verification

```bash
node tests/runTests.js --phase=p6
# PASS  p6 gate · 162 passed · 0 failed · 27 files
```

- 浏览器 T-CLOZE：`A ____ can swim.` → 输入 fish → mastered、dueDate null。
- 浏览器 T-JUDGE-FIX：claim cat → Correct → mastered。
- probe 答错 → learning/dueDate 2026-11-12；答对 → mastered。
- 满档 3 连对 → probe，dueDate 2027-01-10（60 天）。
- 390px 无横向滚动。

### Known limitations

- T-JUDGE-FIX 的 claim 由 Scheduler 生成，未直接回放真实错误历史。
- 只有 4 条 sentences；P7 后台补内容。
- probe 只作用于词状态，组合 probe 仍作候选。

---

## [0.6.0] — 2026-11-11 · P5 组合强化与 T-MATCH

### Added

- `T-MATCH` 多选分类：focus 组合 + 2—3 个包含词 + 1—2 个不包含词；非四选一。
- 组合状态独立阶梯：`intervalIndex`、`consecutiveCorrect`、`wordsPassed`、`dueDate`、`status`。
- 答对整词更新全部 unit 组合；答错只更新错误画像指向的组合。
- 跨 2 个不同词、连续 3 次正确 → `probe`。
- Scheduler 每日最多追加 1 道 T-MATCH 强化包，队列不超过 8。
- `PracticeScreen` T-MATCH 多选、Check、Clear。
- `tests/p5/match.test.js`。
- ADR-0011：组合强化包与 T-MATCH。

### Changed

- `package.json` 版本 `0.5.0` → `0.6.0`；新增 `test:p5`。
- P0 注册表守卫只要求 P6 题型继续抛未实现。
- `README` / `ROADMAP` / `TRACEABILITY` / `AGENTS` / `FILE_SPEC` 状态推进到 P6。

### Verification

```bash
node tests/runTests.js --phase=p5
# PASS  p5 gate · 157 passed · 0 failed · 25 files
```

- fish 正确后 `g.sh`：`wordsPassed=['w.fish']`、`intervalIndex=1`、`dueDate=2026-11-14`。
- fish/ship/fish：`wordsPassed` 跨 2 词、`consecutiveCorrect=3`、`status=probe`。
- 到期组合追加 1 道 T-MATCH；选项顺序可复现。
- 浏览器 T-MATCH：focus `sh`，选中 `ship` + `fish` 后 Check 完成。
- 390px 无横向滚动。

### Known limitations

- T-MATCH 是词形分类，不直接要求拼写；作为组合强化包。
- 初始没有 graphemeState 时不会生成 T-MATCH；需先做过整词。
- T-JUDGE-FIX/T-CLOZE 仍为 P6 骨架。

---

## [0.5.0] — 2026-11-11 · P4 顺序/边界错闭环

### Added

- `T-REORDER`：单位初始打乱，点两块交换；`reorder(fromIndex,toIndex)` 事件重建顺序，定位 TRANSPOSITION。
- `T-EDIT`：预填错误词，输入修错；按 OMISSION/EXTRA/TRANSPOSITION/SUBSTITUTION 生成初始文本。
- `T-SEGMENT`：逐字母 + 间隙按钮；区分 BOUNDARY_OVER/UNDER/MISPLACED。
- `PracticeScreen` P4 交互：
  - T-REORDER 点击选中/交换、Clear；
  - T-EDIT 预填输入框、Check；
  - T-SEGMENT 间隙点选/取消、Check。
- Scheduler 错误映射：TRANSPOSITION→T-REORDER、SUBSTITUTION→T-EDIT、BOUNDARY_*→T-SEGMENT；OMISSION 仍优先 T-FILL。
- `QuestionSpecBuilder` 支持 P4 题型与 T-EDIT `initialText`。
- `tests/p4/types.test.js`、`tests/p4/schedulerTypes.test.js`。
- ADR-0010：P4 题型交互与映射。

### Changed

- `package.json` 版本 `0.4.0` → `0.5.0`；新增 `test:p4`。
- `TypeSelector.SUBSTITUTION` 首选从 T-SEQUENCE 改为 T-EDIT，T-REORDER/T-SEGMENT 进入 P4 候选。
- P0 注册表守卫只要求 P5/P6 题型继续抛未实现。
- `README` / `ROADMAP` / `TRACEABILITY` / `AGENTS` / `FILE_SPEC` 状态推进到 P5。

### Verification

```bash
node tests/runTests.js --phase=p4
# PASS  p4 gate · 153 passed · 0 failed · 24 files
```

浏览器实测：

- TRANSPOSITION 错 → `T-REORDER`，fish 初始 `i / sh / f`，交换后 correct。
- SUBSTITUTION 错 → `T-EDIT`，预填 `fia`，改为 `fish` 后 correct。
- BOUNDARY_OVER_SEGMENT 错 → `T-SEGMENT`，字母 `f i s h`，点 2 个正确间隙后 correct。
- 三次正确均写 wordStates、清空错误画像、attempts 增加；无控制台异常。
- 390px 移动端无横向滚动。

### Known limitations

- T-REORDER 目前是点击交换；拖拽版留 P8。
- T-EDIT 的错词由错误类型生成，不直接回放真实输入文本。
- T-MATCH/T-CLOZE 仍为 P5/P6 骨架。

---

## [0.4.0] — 2026-11-11 · P3 记忆曲线与错词调度

### Added

- `Scheduler.buildDailyQueue()`：5—8 个唯一词，默认 6；
  - 优先错词/错误画像，其次到期复习，再补新词与未到期填充；
  - 队列大小非法值明确报错。
- `Scheduler.recordAttempt()`：attempts + wordStates 落 IndexedDB；
  - 答错降 2 档、连续错归零，`dueDate = 明天`；
  - 答对升档、清空错误画像；状态 `learning/reviewing`。
- `QuestionSpecBuilder`：单题 spec 装配，写入 P3 难度向量（grapheme、slot/letter、tier、distractor、inputMode）。
- `TypeSelector` 按错误类型选 P1 可用修复题型；P4 题型通过 `available` 过滤。
- `PracticeSession` 支持注入 Scheduler specs；`PracticeScreen` `onResult` 回调落库。
- 学习端每日队列 `1 / 6`；刷新后状态/attempts 仍在。
- `tests/p3/scheduler.test.js`：队列 5—8、次日必现、答对升级、OMISSION→T-FILL、难度向量。
- ADR-0009：每日队列、错词优先级与状态写入。

### Changed

- `package.json` 版本 `0.3.0` → `0.4.0`；新增 `test:p3`。
- `main.js` 向 `PracticeScreen` 注入 `scheduler.recordAttempt`。
- P0/P1 的历史“Scheduler 必须未实现 / bootstrap 不得碰状态仓库”守卫随阶段推进更新。
- `README` / `ROADMAP` / `TRACEABILITY` / `AGENTS` / `FILE_SPEC` 状态推进到 P4。

### Verification

```bash
node tests/runTests.js --phase=p3
# PASS  p3 gate · 148 passed · 0 failed · 22 files
```

浏览器验收：

- 队列 `1 / 6`，首题 T-SEQUENCE `book`；正确后进入 `2 / 6`。
- IndexedDB：`wordStates=1`、`attempts=1`；book `intervalIndex=1`、`dueDate=2026-11-14`、错误画像空。
- 刷新：`contentSeeded=false`、`wordStates=1`、`attempts=1`、content 请求 0；队列仍 6。
- 390px 移动端无横向滚动。
- 固定时钟单测覆盖：答错 dueDate 明天、次日队列首词、OMISSION→T-FILL、答对清错/升级。

### Known limitations

- 同一天再次打开会重新组队，可能和刚完成的队列顺序不同；P3 不缓存“今日队列快照”。
- `mastered` 与 60 天假掌握抽查仍留 P6；P3 最高状态为 `reviewing`。
- P3 不实现 P4 题型，顺序/边界错误暂时回退到 P1 题型。

---

## [0.3.0] — 2026-11-11 · P2 IndexedDB 持久化与内容导入

### Added

- `src/storage/IndexedDBAdapter.js`：实现 `init/get/put/query/transaction/exportAll/importAll`；
  - 使用 `schema.js` 的 8 个 store 与索引；
  - `query` 保持等值过滤 + 主键字典序 + offset/limit；
  - `importAll` 单事务 clear + put，失败整体回滚；
  - IndexedDB 不可用明确抛 `STORAGE_UNAVAILABLE`。
- `src/storage/contentImport.js`：4 个内容库 + `meta.contentVersion`，同版本幂等，版本变化覆盖写入。
- `src/ui/bootstrap.js`：IndexedDB 优先；首次加载 fetch + import，刷新按版本跳过网络；失败回退 MemoryAdapter。
- `?debug=1` 暴露 `window.__SPELLWELL_DEBUG__ = { session, adapter, storage, contentSeeded }`。
- `tests/p2/`：内容导入/幂等/版本/非法内容、7 方法契约、无 IndexedDB 降级、未 init 报错。
- ADR-0008：IndexedDB 内容导入、持久化与降级。

### Changed

- `package.json` 版本 `0.2.0` → `0.3.0`；新增 `test:p2`。
- P0 存储测试从“IndexedDB 必须抛未实现”改为“无 IndexedDB 时明确报 `STORAGE_UNAVAILABLE`”。
- `README` / `ROADMAP` / `TRACEABILITY` / `AGENTS` / `FILE_SPEC` 状态推进到 P3。

### Verification

```bash
node tests/runTests.js --phase=p2
# PASS  p2 gate · 142 passed · 0 failed · 21 files
```

浏览器验收：

- 首次加载 `storage=indexeddb`、`contentSeeded=true`，内容计数 `10 / 22 / 4 / 2`；
- 刷新后 `contentSeeded=false`，`/src/content/` 请求 0 个，9 题仍可开始；
- `exportAll` → `importAll` 往返 39 条记录，内容计数一致；
- 事务内临时 meta 写入可见，`importAll` 回滚快照后消失；
- 无控制台异常；P0/P1 测试无回退。

### Known limitations

- 内容版本升级只覆盖写入，不删除旧记录；完整迁移/校验留 P7。
- `query` 仍为全表扫描；词库规模小，索引优化留到需要时。
- 学习状态（wordStates/graphemeStates/attempts）仍未写入，P3 才接调度。

---

## [0.2.0] — 2026-11-11 · P1 最小拼写闭环

### Added

- `T-SEQUENCE` / `T-FILL` / `T-TYPE` 的 `build` 与 `judge`：
  - 错误定位到 grapheme unit / position；
  - 覆盖 OMISSION、SUBSTITUTION、EXTRA、TRANSPOSITION；
  - judge 接收只读 `bundle` 与可注入 `now`，不查库、不写状态。
- `src/questionTypes/shared.js`：资源校验、错误画像构造、整词输入分析。
- `src/ui/PracticeSession.js`：3 词 × 3 题型共 9 条 spec；同 seed 可复现；结果只存内存。
- `src/ui/bootstrap.js`：同源 JSON → MemoryAdapter → repositories → ResourceBundle。
- `src/ui/PracticeScreen.js`：纯英文学习端，点选/拖拽/键盘输入、显式 Check、温和反馈、`Done.` 结束页。
- `src/ui/dragGeometry.js`：64px 吸附半径与最近槽位计算。
- `src/ui/sequenceOrder.js`：已到位块重排，左右半边决定插前/插后，移源后修正边界。
- `src/ui/sound.js`：Web Audio 合成轻音效，Sound/Muted 开关，无外部音频资源。
- 拖拽未命中槽位时，浮层 240ms 缓动弹回来源块；原块保留，不产生错误画像。
- 已到位块可拖拽重排；满槽时新候选块弹回，不覆盖原顺序。
- 拖拽中实时侧滑：源块隐藏、其他块平移让位、插入点显示缺口；释放才提交，离开则还原。
- 已使用的灰色待选块设为 disabled，不再响应点击/拖拽；取消/修改只通过已填槽位。
- `styles/practice.css`：学习端样式，颜色/圆角/动效全部来自 token。
- `?dev=1` 保留 P0 状态页；`?debug=1` 显示 AttemptResult 调试面板；`/` 默认进入学习端。
- `tests/p1/`：T-SEQUENCE/T-FILL/T-TYPE、PracticeSession、UI 边界、拖拽几何、有序重排、音效静音、难度梯度文档、学习端英文检查。
- ADR-0003：P1 运行边界与 judge 上下文。
- ADR-0004：选择粒度（grapheme/letter/mixed）的后续方案。
- ADR-0005：拖拽吸附/弹回与互动音效。
- ADR-0006：grapheme < mixed < letter 的难度梯度与 P3 难度向量。
- ADR-0007：已到位块的插入式重排、左右半边判定与满槽拒绝。

### Changed

- `package.json` 版本 `0.1.0` → `0.2.0`。
- `index.html` 默认页面从 P0 状态页改为 P1 学习端；P0 页移到 `?dev=1`。
- P0 注册表测试改为只断言未实现题型（P4/P5/P6）继续抛 `PHASE_NOT_IMPLEMENTED`。
- `README` / `ROADMAP` / `TRACEABILITY` / `AGENTS` 状态推进到 P2。

### Verification

```bash
node tests/runTests.js --phase=p1
# PASS  p1 gate · 135 passed · 0 failed · 19 files
```

浏览器验收：3 词 × 3 题型完整 9/9；T-SEQUENCE 鼠标拖拽三块入槽、触摸拖拽 `f → slot 0`、
点击已填槽位取消后不误提交；灰色待选块禁用；拖到槽位附近可吸附、拖到远处弹回；
Sound/Muted 可切换；拖拽悬停时其他块实时侧滑、缺口随左右半边移动；错误路径 `fish → f i oo` 的 debug 面板显示
`SUBSTITUTION`、位置 2、expected `sh`、actual `oo`；390px 移动端无横向滚动。

### Known limitations

- 刷新仍会重置：P1 不持久化（P2）。
- 9 题是固定演示队列，不是每日队列（P3）。
- `T-TYPE` 使用原生输入框，完整 QWERTY 解锁与移动端体验在 P8。
- 内容仍为 `unreviewed`，不用于生产。
- `?debug=1` 仅供验收，不属于孩子端功能。

---

## [0.1.0] — 2026-11-11 · P0 契约与骨架

### Added

- 目录骨架与文件规范：`@layer/@phase/@doc` 头、分层依赖、命名与测试规则。
- `src/core/contracts.js`：QuestionSpec / RenderModel / InputEvent / AttemptResult /
  WordState / GraphemeState 的 JSDoc 类型与运行时校验；9 种错误枚举。
- `src/core/seedRandom.js`：mulberry32、FNV-1a seed 哈希、确定性 shuffle；全仓库无环境随机数。
- `src/core/time.js`：本地日历日 `YYYY-MM-DD`、addDays、isDue，避免 UTC 跨日。
- `src/core/eventBus.js`、`src/core/errors.js`。
- `src/storage/`：7 方法 `StorageAdapter` 契约、`MemoryAdapter`（事务回滚、导出导入）、
  8 个 store 的 `schema.js`、`IndexedDBAdapter` P2 骨架。
- `src/repositories/`：词条、组合、句子、混淆项、状态、尝试 6 个仓库。
- `src/scheduler/`：1/3/7/14/30 间隔策略、降档/归零、错误画像、题型选择、Scheduler P3 骨架。
- `src/questionTypes/`：9 个题型注册表；build/judge 在各自阶段前抛 `NotImplementedError`。
- 内容种子：10 词、22 组合、4 句、2 组混淆项；全部 `unreviewed`，仅用于结构验证。
- P0 开发状态页（`index.html` + `src/ui/App.js`）与零依赖静态服务器 `tools/serve.mjs`。
- 测试：`tests/p0/` 10 个文件 + 零框架 runner，支持 `--phase=p0` 与累计阶段门。
- 文档：`docs/DESIGN.md`、`FILE_SPEC.md`、`TRACEABILITY.md`、`ROADMAP.md`、
  `CONTENT_SPEC.md`、ADR-0001/0002、`AGENTS.md`。

### Decisions

- 存储方法以 DESIGN 列出的 **7 个**为准（原文“6 个”为笔误）——ADR-0001。
- `errorProfile` 改为有界数组（最多 8 条），`firstError` 仍为单条主错误——ADR-0001。
- `query` P0 仅支持等值过滤 + limit/offset；P2 再走索引——ADR-0001。
- 混淆项 ID 按字母序规范化（`c.ch-sh`），同一无序对唯一——CONTENT_SPEC。

### Known limitations

- `IndexedDBAdapter` 未实现，刷新丢数据是 P0 预期行为（P2）。
- 9 个题型的 build/judge 未实现；调用会明确抛 `PHASE_NOT_IMPLEMENTED`。
- `Scheduler` 未实现每日队列与错词调度（P3）。
- 内容尚未经过教学人工复核，不得作为生产内容导出（P7）。
- 家长端、后台、挑战模式、变换题均未开始。

### Verification

```bash
node tests/runTests.js --phase=p0
# PASS  p0 gate
```
