# AGENTS.md · 项目执行契约

> 任何 agent、贡献者进入本仓库，先读本文件。它规定“怎么做事”，`docs/DESIGN.md` 规定“做什么”。
> 当前阶段：**P14（语音输入）已完成；下一步是 P15（运行中自适应队列，方案 B）**；
> P12（Node 平移准备）仍顺延在 P15 之后。
> 顺序例外见 `docs/ROADMAP.md` 文首、ADR-0047 与 ADR-0061。

---

## 0. 必读顺序（5 分钟）

1. `docs/DESIGN.md` —— 唯一需求源。至少读 §1、§2、§3.2、§3.3、§3.4、§四、§5.2、§6.2。
2. `docs/TRACEABILITY.md` —— 找到你要动的条款 ID（R-*），确认状态与验证方式。
3. `docs/ROADMAP.md` —— 只做当前阶段任务书里的事。
4. `docs/FILE_SPEC.md` —— 文件放哪、依赖方向、命名、测试规则。
5. 本文件 §4 的铁律与 §6 的完成定义。

**不要**在没读 DESIGN 的情况下直接改代码；不要用“先跑起来”绕过阶段门禁。

---

## 1. 当前阶段与边界

| 阶段 | 状态 | 可以做 | 不可以做 |
|---|---|---|---|
| P0 | ✅ 完成 | 修 P0 测试、文档错字、架构守卫误报 | 改契约语义、加新题型 |
| P1 | ✅ 完成 | 修 P1 测试、文档、P1 UI/判定缺陷 | 接 IndexedDB、写调度状态、做 P4 题型 |
| P2 | ✅ 完成 | 修 P2 测试、IndexedDB 适配器/导入缺陷 | 写学习状态、做调度队列、做 P4 题型 |
| P3 | ✅ 完成 | 修 P3 测试、队列/状态/题型映射缺陷 | 做 P4 题型、后台、家长端完整报表 |
| P4 | ✅ 完成 | 修 P4 题型/映射缺陷 | 做 T-MATCH/T-CLOZE、后台、P5 组合阶梯 |
| P5 | ✅ 完成 | 修 T-MATCH/组合状态缺陷 | 做 T-JUDGE-FIX/T-CLOZE、后台 |
| P6 | ✅ 完成 | 修 P6 题型/probe 缺陷 | 做 P7 后台、导出阻断 |
| P7 | ✅ 完成 | 修 ContentValidator/后台/导出缺陷 | 做 P10 输入适配、P11 挑战 |
| P8 | ✅ 完成 | 修 Stats/统计口径缺陷 | 做 P10 输入适配、P11 挑战 |
| P9 | ✅ 完成 | 修内容计划/练习设计/设置缺陷 | 做 P10 输入适配、P11 挑战 |
| P10 | ✅ 完成 | Pointer/Keyboard 双适配、移动端 | 做 P11 挑战、P12 Node adapter |
| P11 | ✅ 完成 | 挑战旁路、morphMode | 做 P12 Node adapter |
| P12 | ⏸ 顺延 | Node adapter、调度层 Node 运行 | 改仓库层接口、提前做 P14/P15 |
| P13 | ✅ 完成 | 考试模块：错题/单元/学期，不写学习状态，单场 ≤ 50 词 | 不做自选题量、不自动开考 |
| P14 | ✅ 完成 | 语音输入（Vosk + Moonshine 聚合，逐字母 grammar）、TTS 朗读/拼读、手机单屏与 PWA | 不做语音指令/新题型/改判定/写学习状态/提前做 P15、P12 |
| P15 | ⏳ 下一步 | 运行中自适应队列（方案 B）：答错达标即停新词、换复习题 | 不做增量同步/新题型/提前做 P12 Node adapter |

**判断标准**：如果你写的代码在 `docs/ROADMAP.md` 的“P9 明确不做”或“后续阶段要点”里，停手。

---

## 2. 命令

```bash
# 阶段门禁（唯一验收标准；P15 建好后改成 --phase=p15）
node tests/runTests.js --phase=p14

# 本地预览（必须 HTTP）
node tools/serve.mjs
# → http://127.0.0.1:4173

# 发布（门禁→提交→推送→生产部署→校验；详见 .dsh/skills/spellwell-release/SKILL.md）
node tools/release.mjs release -m "提交说明"
```

若系统 PATH 中没有 `node`，把上文的 `node` 换成实际的 Node 可执行文件路径即可
（需 Node 18+）；项目本身不绑定任何绝对路径。

输出最后一行必须是 `PASS  pN gate · N passed · 0 failed`；退出码 0 才算过。

---

## 3. 工作流（每一小步都适用）

1. **定位条款**：在 TRACEABILITY 找到 R-*；没有就新增一行（条款 → 代码 → 测试 → 阶段）。
2. **先契约后实现**：跨层结构先改 `src/core/contracts.js`（JSDoc + 校验 + 测试）。
3. **写测试**：新行为先写失败测试，放 `tests/pN/`，再实现。
4. **实现**：只改当前层；不顺手重构无关文件。
5. **跑门禁**：`--phase=pN`，必须 PASS；低阶段不得回退。
6. **更新文档**：TRACEABILITY 状态、CHANGELOG、必要时 ROADMAP/ADR。
7. **提交说明**：写清“对应哪条 R-*、跑了哪个门禁、有什么已知限制”。

---

## 4. 铁律（违反即门禁失败或评审拒绝）

1. **只做拼写输出。** 不做听力题/听音选词、不做四选一（T-JUDGE-FIX 的判断+改错、T-MATCH 组合分类除外）、不做图片配对、积分、排行榜、连胜、生命值。
2. **题型层只做 build/judge。** 禁止查库、碰 DOM、生成干扰项、更新记忆状态、读取全局。
3. **调度层不渲染、不判定、不依赖 DOM。** 必须能在 Node 跑。
4. **仓库层只调用 StorageAdapter 的 7 个方法**：`init/get/put/query/transaction/exportAll/importAll`；禁止 `indexedDB`/`fetch`/`localStorage`。
5. **所有随机只用 `spec.seed` + `mulberry32`。** 全仓库禁止 `Math.random`。
6. **切分以人工确认为准。** 学习端/题型层禁止自动推断 grapheme；后台可基于组合库生成建议切分，但保存前必须人工确认，`units[]` 仍是唯一真相。
7. **学习端题目/操作保持英文。** 中文可用于题目翻译提示、逐字拼音、T-CLOZE 例句翻译和练习设计的年级/单元导航；家长端/后台可以中文；按钮用图标+短词。
8. **颜色/圆角/动效只来自 `styles/tokens.css`。** 不使用刺眼红色，不做强阴影。
9. **不新增依赖、不引入构建工具、不引入框架。** 纯 ESM + Node 脚本。
10. **偏离 DESIGN 必须先写 ADR。** 先改文档再改代码；禁止“代码即文档”。
11. **后台不直接写学习状态。** `src/admin/**` 不得直接写 `wordStates/graphemeStates/attempts`；只允许通过 `LearningStateService` 写 `wordStates`，不删除 attempts；单词列表可只读 `attempts` 聚合错/对次数。
12. **挑战模式不写主状态。** `RapidTapChallenge` 的结果不得进入调度/错误画像。
13. **阶段顺序不可跳。** P14（语音输入）已 PASS，下一步是 P15（运行中自适应队列）；P15 未 PASS 不进入 P12（Node adapter），也不提前写 P12 的代码。

这些规则中 2/3/4/5/6/10 有自动检查（`architecture.test.js`、`traceability.test.js`、`content.test.js`）；其余靠评审。

---

## 5. 代码约定速查

- 文件头必须有：
  ```js
  /**
   * @layer repositories
   * @phase P0
   * @doc §3.2 三层解耦架构
   */
  ```
- 只用 named export；不写 `export default`。
- 未实现的功能抛 `NotImplementedError('P3', 'Scheduler.buildDailyQueue')`，不要返回空数组假装成功。
- 跨层数据先校验：`validateQuestionSpec` / `validateRenderModel` / `validateInputEvent` / `validateAttemptResult`。
- 时间用 `core/time.js` 的本地日历日；不要用 `new Date().toISOString().slice(0,10)`（UTC 会错一天）。
- 测试用 `tests/harness.js`，不引第三方框架。
- 内容 ID 永久稳定；改文本不改 ID；废弃用 `retired`。

---

## 6. 完成定义（Definition of Done）

一个任务只有同时满足以下条件才算完成：

- [ ] 对应 R-* 已在 TRACEABILITY 登记，状态更新。
- [ ] 新行为有测试；`node tests/runTests.js --phase=pN` PASS。
- [ ] 低阶段测试无回退。
- [ ] 文件头、命名、分层符合 FILE_SPEC。
- [ ] 没有新增依赖、`Math.random`、越层 import。
- [ ] 内容改动通过 `content.test.js`，且为人工切分。
- [ ] 学习端操作无中文（翻译/拼音提示例外）；样式走 token。
- [ ] CHANGELOG 已更新；偏离项有 ADR。
- [ ] 没有提前实现下一阶段功能。

---

## 7. 文档怎么贯穿（给 agent 的具体动作）

| 文档 | 什么时候看 | 什么时候改 |
|---|---|---|
| `docs/DESIGN.md` | 开工前；有歧义时 | 产品决策变化；版本 +0.1；先写 ADR |
| `docs/TRACEABILITY.md` | 每条任务开始/结束 | 新增规则、改测试、阶段状态变化 |
| `docs/ROADMAP.md` | 确认当前阶段 | 阶段完成/开始 |
| `docs/FILE_SPEC.md` | 新建文件、跨层引用 | 工程规范变化 |
| `docs/CONTENT_SPEC.md` | 改内容 JSON、做后台 | 内容格式/标注流程变化 |
| `docs/decisions/*.md` | 遇到未定义点 | 每次裁决新增一篇 |
| `CHANGELOG.md` | 交接/验收 | 每次合并/阶段完成 |

**反模式**：改了行为但不改 TRACEABILITY；测试挂了先删测试；把“暂时这样”写进代码不写 ADR；在当前阶段提前写下一阶段。

---

## 8. 下一阶段启动提示词（复制给 agent）

> 只做 P15（运行中自适应队列，方案 B），不提前做 P12 Node adapter，也不回改 P14 已完成的语音边界。
> 先读 `AGENTS.md`、`docs/ROADMAP.md` 文首与 P15 任务书、ADR-0047，确认 P14 已 PASS 且语音/考试回归不丢。
> 不改题型 judge、不写学习状态、不新增依赖；每步运行 `node tests/runTests.js --phase=p15`（建 `tests/p15/` 后），
> 最后更新 TRACEABILITY、ROADMAP、CHANGELOG。

---

## 9. 已知裁决（不要重新发明）

- 存储方法是 **7 个**，不是 6 个（DESIGN 原文数字笔误）：见 ADR-0001。
- `wordState.errorProfile` 是**有界数组**，`AttemptResult.firstError` 是单条主错误：见 ADR-0001。
- `query` 只做等值过滤 + `limit/offset`，复杂查询在仓库内存过滤：见 ADR-0001。
- P0 种子内容全部 `unreviewed`，生产导出必须 `reviewed`：见 CONTENT_SPEC。
- P1 的内容装配是“同源 JSON → MemoryAdapter”；P2 已切到 IndexedDBAdapter，P3 才接 Scheduler：见 ADR-0003、ADR-0008。
- P1 的 judge 上下文为 `{ spec, renderModel, events, bundle, now }`；`bundle` 只读，`now` 可注入：见 ADR-0003。
- P2 持久化内容与 8 个 store；P3 才写学习状态。不要提前写调度状态。
- T-SEQUENCE 的点选/拖拽/取消是 P1 UI 行为；P10 再扩到 PointerAdapter 与全部题型。
- 组合拆分粒度用 spec 参数，不由题型层猜；当前只 grapheme，P3/P4 支持 letter/mixed：见 ADR-0004。
- 拖拽 64px 吸附、未命中 240ms 弹回；音效是低音量 Web Audio 合成音，不引入音频资源：见 ADR-0005。
- 同词同脚手架：grapheme 块选 < mixed < letter；难度是多维向量，P3 才校准权重：见 DESIGN §3.5 与 ADR-0006。
- 已到位块可重排；目标槽位左半边插前、右半边插后；拖拽中其他块实时侧滑、显示插入缺口；满槽候选弹回；已使用待选块置灰禁用：见 ADR-0007。
- P2 内容导入按 meta.contentVersion 幂等；IndexedDB 不可用回退 MemoryAdapter：见 ADR-0008。
- P3 队列 5—8：错词/错误画像 → 到期 → 新词 → 填充；答错次日、答对清错：见 ADR-0009。
- P4 修复题：T-REORDER 点击交换、T-EDIT 预填修错、T-SEGMENT 字母间隙；错误映射见 ADR-0010。
- P5 组合独立阶梯 + T-MATCH 多选分类；跨 2 词 3 次正确进 probe；每日最多 1 组：见 ADR-0011。
- P6 T-JUDGE-FIX 判断+改错、T-CLOZE 句子填空；probe 60 天，答错退回、答对 mastered：见 ADR-0012。
- P7 ContentValidator V1—V10；单词/unit 编辑器；导出只放行 reviewed，未审核阻断：见 ADR-0013。
- P8 前台 Stats：本次/历史/按日/状态报告；纯统计只读，不参与调度：见 ADR-0014。
- 后台自动切分只生成草稿建议；组合库 152 项；批量格式 `w,ea,th,er | 中文 | 音标`；见 ADR-0016、ADR-0025。
- 后台列表按 unit 折叠，展示错/对次数；只读 attempts，不写学习状态。
- P9 练习设计：年级学期折叠 + unit 多选 + Review/Effort；题量后台设置（默认20，5—30）；计划项带 reason；`revise()` 预留但不实时改题。
- P9 权重：按真实 attempts 的词/题型错误率 + 小样本平滑；同层排序，约束优先；见 ADR-0019。
- P9 提示词：中文为主，IPA 同屏辅助；低年级不单独用 IPA；CLOZE 句子即题面；见 ADR-0020。
- 词库可单独导入/导出（只含 words）；重复词合并/替换/不动；全量迁移仍走 migration；见 ADR-0021。
- 两套教材词库：`pep-2026` 583 词、`fltrp-2026` 891 词；后台 `meta.activeTextbook` 切换；全部 unreviewed；见 ADR-0022。
- 练习单元顺序解锁：完成=全部词练过；只显示已完成+下一个；不足20不跨单元凑数；见 ADR-0023。
- 答错显示正确答案并重试到正确；session 只记录第一次；结束页正确率+错词；见 ADR-0024。
- 基础词库切分：组合库 152；后缀仅词尾；人工例外表；魔法 e 双空 T-FILL；静态词库随工程发布；见 ADR-0025。
- 练习阶段：修复→复习→新词→巩固；新词先 T-SEQUENCE，复习逐步转 T-TYPE；见 ADR-0026。
- T-FILL 对纯元音组合约 1/3 可拆成字母双空；不修改 units 契约；见 ADR-0031。
- 干扰项优先历史错误，其次人工相似组合（ir/er/ur、ea/ee/e/a 等）；见 ADR-0032/0033。
- T-JUDGE-FIX 只在该词有历史错误时出现，claim 回放自己的错误；没有历史用 T-TYPE；见 ADR-0034。
- 输入：T-TYPE 只用语义/音标回忆，不显示目标词；句子提示留给 T-CLOZE；IME composition 回车不提交；自动提交只在答案正确时确认，填满/输入错误不自动判错、可继续修改；不会做点提示色 `Don't know`（已取代 Check）；输入框自动聚焦；见 ADR-0028、ADR-0055、ADR-0056。
- `Don't know` 是唯一的主动放弃入口：不要求当前答案完整/正确，一律按错误记录并复用既有反馈、重试与考试流程；输入框 Enter 只确认正确输入；见 ADR-0056。
- 所有题型的自动确认与提交共用 `buildAnswerEvents` + `PracticeSession.preview`；T-REORDER 重复字母按可见文本判定；触摸在 `pointerup` 即时处理，root 监听只归属当前 screen；`Don't know` / `Clear` 必须进入焦点环；见 ADR-0057。
- 视觉：提示只显示内容（中文 + IPA），不显示 Meaning/Sounds 标签；主按钮绿色圆角；后台入口 `/admin`；见 ADR-0035。
- 记忆周期旧单元在设置页只读自动复习；只有下一个新单元可复选；见 ADR-0036。
- 强复习题型 T-TYPE/T-FILL 轮转；会话种子随 attempts 变化；见 ADR-0037。
- 后台可经 `LearningStateService` 设置 unstarted/reviewing/mastered；单元状态派生；见 ADR-0038。
- 所有例句必须有中文 `translation`；T-CLOZE 显示中文翻译；见 CONTENT_SPEC。
- 同步服务为 P12 接入：浏览器 IndexedDB + `/sync` 代理 + 快照 merge；固定 projectId 见 `src/sync/config.js`；首次 Pairing 远端优先，之后设备平等；配对面板/版本状态见 `SyncAdmin`；见 ADR-0041。
- 同步时点：启动同步一次、答题后防抖、30 秒轮询、online 事件、页面隐藏/关闭 flush、后台写入后主动同步；见 ADR-0048。
- 同步上游：直接写全 `SYNC_SERVER_URL=https://sync.z-core.cn/sync`（同步服务在 nginx 的 `/sync` 下；`SYNC_KEEP_PREFIX=1` 仅为旧域名根写法兼容）；直连 IP:端口要去掉 /sync 前缀；见 ADR-0048。
- 同步认证：服务端 enroll 会下发 HttpOnly cookie（`ss_device`），本机可只存 `spellwell.sync.session=cookie` 而不存 token；启动用 `sync.configured || await sync.detectSession()`；见 ADR-0049。
- 未到期词不 filler 补题；未 mastered 进度封顶（learning 88/reviewing 92/probe 96）；见 ADR-0039。
- 单元选择按年级/学期分组，每个序列以最后一个已练单元推导下一个新单元；未启动序列不显示；序列练到末尾时激活下一学期；见 ADR-0039。
- 首次错词在本轮后半段换题型强化一次；不额外写状态；见 ADR-0040。
- 朗读使用 `src/ui/speech.js` + `src/input/audioSession.js`：整场共享一个 AudioContext，单词通过 Web Audio `decodeAudioData` + `AudioBufferSourceNode` 播放 `/tts/word` 缓存音频（Easy TTS，服务端/浏览器缓存），失败回退 speechSynthesis；不用 HTMLAudioElement；开始练习按钮（及开启语音按钮）在手势内解锁共享上下文，上次开启语音时预取麦克风权限（ADR-0077）；自动朗读保留；统一 TTS/ASR 状态机（speechActive + inputPaused：朗读开始暂停、结束恢复朗读前状态）；朗读期间忽略在途 partial/final；新题首次朗读只灰化输入区并保留选项块（高度不变），不隐藏答题区；成功反馈保持原样；pause/resume 只暂停 ASR 发送、不重建/重新请求麦克风（ADR-0079）；Hear word 按状态显示耳朵/idle、沙漏/loading、耳朵声波/speaking 图标并按状态配色，当前题预取下一题单词音频；顶部与行内语音按钮共用图标+颜色状态（ADR-0080）；单词播放裁剪 TTS 首尾静音（40ms 余量），paused 状态用暂停双竖条+中性色与 listening 区分，listening 用麦克风 RMS 驱动 4 柱波形、speaking 用 AnalyserNode 驱动 5 柱波形（ADR-0081/0082）；答对复述使用 `/tts/spell` 单条 TTS（`D, E, S, K, desk`），当前题预取，失败回退单条 speechSynthesis；复述完成再切题（ADR-0084）；反馈复用顶部同一 Hear word/语音状态/Hear sentence 操作行（ADR-0083）；首界面两开始按钮均解锁共享 AudioContext，单元短标签网格+内部滚动保持手机单屏，答题页无多余标题且中文翻译逐字拼音（ADR-0085）；触屏 kiosk 整页固定不可拖动，音标位于中文下一行，`/tts/spell` 空格分隔字母并默认 `TTS_SPELL_RATE=-20`（正常语速 80%）拼读（ADR-0086）；朗读结束保留 300ms ASR 守卫并忽略在途 partial/final，ASR health 不可用时隐藏语音按钮（ADR-0093）；年级学期块按内容高度收缩，折叠立即变小，所有学期块共用一个内部滚动容器（ADR-0087）；触屏 kiosk 使用 `100dvh` 和底部 safe-area，避免 iOS Safari 工具栏遮挡开始按钮（ADR-0088）；单元进度条使用独立 fill 层，默认勾选严格遵循 selectAutoUnits 门槛（有复习单元时未掌握单元总词数 < 目标题量才带下一新单元，ADR-0090），Unit N 标签（ADR-0089）；PWA 主屏幕独立模式/图标见 ADR-0091（部署必须归档 icons 与 manifest.webmanifest）；首轮等待 voice 就绪；字母块点击朗读；见 docs/SPEECH.md。
- 后台做题分析只读 attempts/wordStates，不改状态；场次按 30 分钟间隔估算；练习场次可展开错误详情；见 `src/admin/HistoryAnalytics.js`。
- T-MATCH 必须选全正确词，界面明确提示；全键盘使用方向键 + Enter/Space + 焦点恢复；见 ADR-0042/0043。
- 方向键在焦点丢失/停在操作按钮上时仍可用：→ 落第一个答案控件，← 落最后一个；组内剩一个控件时退化为全部答案控件循环（不进入 Clear / Don't know）；见 ADR-0043 补充与 ADR-0060。
- 到期词不足目标题量时补足，但排除今天已练过的词；`plan.reason = padding`；补足可跨已学单元；见 ADR-0044/0046。
- 新词上限：复习缺口 ≥ 8 时按挑战上限 8 补足；缺口 < 8 时按最近 20 题正确率给 0..上限（简单 4 / 挑战 8，≤60% 为 0）；第一次练习按目标题量出题；见 ADR-0046。
- 自动带下一个新单元（ADR-0090，取代 ADR-0046 的自动判断部分）：有复习单元时只有“所有未掌握单元总词数 < 目标题量”才自动勾选；否则不自动勾，孩子可手动选择；设计页与练习页只读显示本轮构成（`5 review · 4 new · 11 practice`）；新词名额/补足规则仍见 ADR-0046。
- 错题强化（T-EDIT/T-JUDGE-FIX）只能回放孩子真实错误，禁止用词表首项随机拼错词；插入/漏写/替换分开记；见 ADR-0045。
- 儿童学习端锁视口：viewport `user-scalable=no` + `html/body.sw-kiosk` 的 `touch-action: pan-y`/`overscroll-behavior: none` + `viewportLock.js` 手势守卫；纵向滚动与拖拽题保留；后台/家长页不受影响，`?zoom=1` 是放大逃生口；见 ADR-0058。
- 视口锁只在触屏粗指针设备生效（`@media (hover: none) and (pointer: coarse)`），PC 滚动不受影响；页眉同步图标是按钮，点击弹出完整同步面板；配对码配对后首次同步成功即整页刷新；见 ADR-0059。
- 点击优先（ADR-0060）：按点到抬起位移 ≤18px 仍算点击，按按下时控件生效；T-SEQUENCE 超过 18px 才启动拖拽与预览；答案控件 `touch-action: none`；同题选择重绘用 `sw-practice--static` 不重播入场动画；键盘激活忽略 repeat，T-FILL 空槽不进焦点环、填完聚焦刚填空位，重绘焦点按同组相邻控件恢复；操作按钮上 →/← 回到第一/最后一个答案控件。
- 语音输入（P14，ADR-0061 / ADR-0062 / ADR-0065）：**P14 Vosk 已合并到 `main`（原分支 `feat/p14-voice-vosk`），已去掉 FunASR 实现，只保留 Vosk**：字母模式走同源 `/vosk/asr`（Vosk 受限词表，partial/final），**Vosk 服务放在本项目 `tools/vosk/`**（Compose 的 `vosk` sidecar，默认端口 8767），不再放进 funASR 仓库，也不再回退旧 `/asr`；FunASR 旧实现保留在其他分支供历史参考；只产出 `a-z`、`-`、`'`，服务端 grammar 固定为 26 字母 + `[unk]`，忽略客户端整词/单位/选项热词（ADR-0072）；客户端把 partial/final 拆成**单字符流**，只展开字母/字母名 token，普通整词 token 忽略，仅当字符等于当前期待位置时立即填入；错误识别字母直接显示在文本输入框值内，输入框使用 `--sw-wrong` 警示色区分，正确字母到来后替换；T-SEQUENCE/T-FILL 进入下一个空槽位，T-SEGMENT 在字母行末尾显示警示槽位（ADR-0073）；错误字母显示有 600ms hold，ensemble 下只显示 Moonshine 错误、Vosk 正确字母仍接受（ADR-0075）；iOS TTS 后 `VoiceAdapter` 重建麦克风采集并保留 WebSocket（ADR-0074）；文本题型逐字符流式填且**不依赖输入框焦点**，T-EDIT/T-JUDGE-FIX 未手动修改的预填由首个正确字符清空后重拼；T-SEQUENCE/T-FILL 按目标单位即时落块（多字母单位完整后落块）；T-SEGMENT 按目标单位流依次选中单位后间隙；选项题型仍按完整选项/最终结果匹配；开关在 Sound 旁、默认关、缓存启用意图并跨题保持；提示音不跟随静音、只跟随语音；**语音输入开启时不朗读字母/选项**（关闭语音后的手动输入保持原朗读行为）；不增加语音清空/退格指令。语音只经同源 `/vosk/asr` 到项目内 `vosk` sidecar，不再反代 `funasr.z-core.cn`，也不回退旧 `/asr`；Compose 将 `./tools/vosk` 只读挂载到 `/app`（改 Python 只需重启 `vosk` 容器，不重建镜像；只有 Dockerfile/requirements 变化才 build）；**公网 `wx.z-core.cn` 已按所有者要求发布 P14 语音（dewfor nginx 精确反代 `/vosk/health` 与 `/vosk/asr` 到 Helix 的 SpellWell 后端；不暴露 FunASR）**；**`*.z-core.cn` 通配 A 记录保持 `100.66.66.203`（tailnet），不得改为 LAN IP 或加单域 A 记录**。节点级 Tailscale Serve 443 已关闭，nginx 绑定 `100.66.66.203:443`；`https://spellwell.z-core.cn` 生产真实验收通过；Tailscale Services 仍在独立 VIP 上运行。**2026-12-28 晚生产反馈修复**：点击时先 `primeAudio()` 解锁 AudioContext、麦克风约束改 `ideal`、TTS 加看门狗并在 `speak` 抛错时复位；控制台输出识别过程（Vosk partial 有 interim）。**Vosk sidecar 已部署到 `spellwell.z-core.cn`（Compose 的 `vosk` 容器 + 重建后的 `spellwell` 后端，健康检查、真实 `b` 单字母流式验收通过）**。**`wx.z-core.cn` 已解除冻结并发布 P14（r14-13）；公网语音经 dewfor nginx 的 `/vosk` 路由到 Helix**；详见 ADR-0064 与 `docs/WX_FUNASR_ACCESS.md`。**2026-12-30 整站迁回 X1 Tablet（ADR-0068）**：X1 Tablet `100.66.66.249:4173` 运行 `spellwell`/`spellwell-vosk`/`spellwell-moonshine`，当前聚合运行（Moonshine medium-streaming）；serverhome `spellwell`/`spellwell.local`→`100.66.66.249:4173`，fa `spellwell.fa.z-core.cn`→`192.168.1.104:4173`，dewfor `/en`、`/vosk` 只做 302 跳转到 `spellwell.fa.z-core.cn`（以后不再改 dewfor，避开其流量）；Helix 旧三个容器和两个自定义镜像已清理，源码/模型保留。
- letter-KWS 实验已放弃并清理（ADR-0066）；`feat/p14-moonshine` 分支（ADR-0067）：新增 `tools/moonshine`（Moonshine streaming 模型，默认 small-streaming，端口 8768，代码/模型只读挂载，改代码只 `docker compose restart moonshine`）；前端默认使用 Vosk + Moonshine 聚合（`?voice=vosk` / `?voice=moonshine` 单独回退）；模型可用 `MOONSHINE_MODEL_ARCH` 切换 small/medium/tiny。
