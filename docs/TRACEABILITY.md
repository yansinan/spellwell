# 需求追溯矩阵 · TRACEABILITY

**用途**：把 `docs/DESIGN.md` 的条款、仓库代码、验证方式、阶段绑在一起。任何新增规则都必须在此登记；任何删除测试都必须先改这里并说明原因。

**状态图例**：`✅ 已落实` / `🧪 已冻结（测试存在，功能未实现）` / `⏳ 计划中` / `👁 人工评审`

**门禁**：`node tests/runTests.js --phase=p0`（P0 回归）；`node tests/runTests.js --phase=p1`（当前 P1，累计运行）。

---

## 1. 产品哲学与边界

| ID | 设计条款 | 实现位置 | 验证方式 | 阶段 | 状态 |
|---|---|---|---|---|---|
| R-PHIL-01 | §1.1 只保留看词→拼写→判定→调度闭环 | `src/questionTypes/registry.js` 仅 9 个拼写题型；无听力/选择/图片题型 | `tests/p0/registry.test.js` 断言题型集合精确等于 9 个；👁 评审 UI | P0 | ✅ |
| R-PHIL-02 | §1.1 / §6.2 不做积分、排行榜、连胜、生命值 | 无相关模块；`ROADMAP` 明确排除 | 👁 评审 + 代码搜索 | P0 | ✅ |
| R-PHIL-03 | §1.1 题型轮转制造新鲜感，不靠外部奖励 | `TypeSelector.js` 按错误类型给候选池；`QuestionSpec.seed` 决定选择 | `tests/p0/scheduler.test.js` | P0/P3 | 🧪 |
| R-PHIL-04 | §1.2 错误结构化，不向孩子展示“错题本” | `ErrorProfile.js`；UI 只做温和反馈 | `tests/p0/scheduler.test.js`；P1 UI 测试 | P0/P3 | 🧪 |
| R-PHIL-05 | §1.3 间隔阶梯 1/3/7/14/30 | `src/scheduler/IntervalPolicy.js` | `tests/p0/scheduler.test.js` | P0 | ✅ |
| R-PHIL-06 | §1.3 答错降 2 档、连续再错归零 | `IntervalPolicy.nextReview()` | `tests/p0/scheduler.test.js` | P0 | ✅ |
| R-PHIL-07 | §1.3 连续 3 次 + 跨 2 词进抽查，60 天验证 | 常量已定义；逻辑在 P5 | `tests/p5/*` 待建 | P5 | ⏳ |
| R-PHIL-08 | §1.4 切分禁止自动推断 | 内容 JSON 显式 `units[]`；运行时无切分函数 | `tests/p0/content.test.js` + 👁 标注评审 | P0 | ✅ |

## 2. 架构铁律

| ID | 设计条款 | 实现位置 | 验证方式 | 阶段 | 状态 |
|---|---|---|---|---|---|
| R-ARCH-01 | §3.2 题型层不查库、不碰 DOM、不写状态、不造干扰项 | `src/questionTypes/*` 只依赖 `core` | `tests/p0/architecture.test.js` | P0 | ✅ |
| R-ARCH-02 | §3.2 调度层不渲染、不判定、不依赖 DOM | `src/scheduler/*` 只依赖 `core`/`repositories`/registry | `tests/p0/architecture.test.js` | P0 | ✅ |
| R-ARCH-03 | §3.2 仓库层只调用 StorageAdapter 的 7 个方法 | `src/repositories/BaseRepository.js` + 各仓库 | `tests/p0/architecture.test.js`（方法白名单扫描） | P0 | ✅ |
| R-ARCH-04 | §3.2 所有随机使用 `spec.seed` | `src/core/seedRandom.js`；全仓库无 `Math.random` | `tests/p0/architecture.test.js` + `seed.test.js` | P0 | ✅ |
| R-ARCH-05 | §3.2 UI 层只渲染/编排，不实现判定 | `src/ui/PracticeScreen.js` | `tests/p1/architecture.test.js`：屏幕不 import 题型、不调用 judge | P0/P1 | ✅ |
| R-ARCH-06 | §3.2 层间依赖单向，无循环 | 见 `FILE_SPEC §3` | `tests/p0/architecture.test.js` 循环检测 | P0 | ✅ |
| R-ARCH-07 | §5.3 换 adapter 仓库零改动 | `StorageAdapter` 抽象 + 仓库仅用接口 | `tests/p0/storage.test.js` 适配器契约套件；P10 换 Node adapter | P0/P10 | 🧪 |
| R-ARCH-08 | §3.2 组合根唯一 | `main.js` | 👁 评审 | P0 | ✅ |

## 3. 核心契约

| ID | 设计条款 | 实现位置 | 验证方式 | 阶段 | 状态 |
|---|---|---|---|---|---|
| R-CONTRACT-01 | §5.2 `QuestionSpec` 字段与类型 | `src/core/contracts.js` `validateQuestionSpec` | `tests/p0/contracts.test.js` | P0 | ✅ |
| R-CONTRACT-02 | §5.2 `RenderModel` 与设备无关 | `validateRenderModel` | `tests/p0/contracts.test.js` | P0 | ✅ |
| R-CONTRACT-03 | §5.2 `InputEvent` 六种语义事件 | `validateInputEvent` | `tests/p0/contracts.test.js` | P0 | ✅ |
| R-CONTRACT-04 | §5.2 `AttemptResult` 判定结果 | `validateAttemptResult` | `tests/p0/contracts.test.js` | P0 | ✅ |
| R-CONTRACT-05 | §3.3 `wordState` / `graphemeState` 字段 | `validateWordState` / `validateGraphemeState` | `tests/p0/contracts.test.js` | P0 | ✅ |
| R-CONTRACT-06 | §3.3 九种错误类型完整 | `ERROR_TYPES` | `tests/p0/contracts.test.js` 精确断言 | P0 | ✅ |
| R-CONTRACT-07 | 跨层契约版本化 | `CONTRACT_VERSION = 1` | `tests/p0/traceability.test.js` | P0 | ✅ |

## 4. 存储与仓库

| ID | 设计条款 | 实现位置 | 验证方式 | 阶段 | 状态 |
|---|---|---|---|---|---|
| R-STORE-01 | §3.2 适配器 7 方法：`init/get/put/query/transaction/exportAll/importAll` | `src/storage/StorageAdapter.js` | `tests/p0/storage.test.js` 精确断言 | P0 | ✅ |
| R-STORE-02 | §5.1 8 个 store：words/graphemes/sentences/confusables/wordStates/graphemeStates/attempts/meta | `src/storage/schema.js` | `tests/p0/storage.test.js` | P0 | ✅ |
| R-STORE-03 | §3.2 查询不暴露底层细节 | `query(store,{where,limit,offset})` | `tests/p0/storage.test.js` | P0 | ✅ |
| R-STORE-04 | 事务失败回滚 | `MemoryAdapter.transaction` | `tests/p0/storage.test.js` | P0 | ✅ |
| R-STORE-05 | 导出/导入一致 | `exportAll/importAll` | `tests/p0/storage.test.js` 往返断言 | P0 | ✅ |
| R-STORE-06 | IndexedDB 持久化 | `src/storage/IndexedDBAdapter.js` | `tests/p2/indexeddbAdapter.test.js` + 浏览器刷新不丢 | P2 | ✅ |
| R-STORE-07 | 内容仓库查询 | `WordRepository` 等 | `tests/p0/repositories.test.js` | P0 | ✅ |
| R-STORE-08 | 状态默认值与到期查询 | `StateRepository` | `tests/p0/repositories.test.js` | P0 | ✅ |
| R-STORE-09 | 尝试记录只追加 | `AttemptRepository` | `tests/p0/repositories.test.js` | P0 | ✅ |
| R-P2-01 | 内容导入 4 库 + meta 版本，幂等 | `contentImport.js` | `tests/p2/contentImport.test.js` | P2 | ✅ |
| R-P2-02 | 刷新后内容仍在，不重复 fetch | `bootstrap.js` + IndexedDB | 浏览器 reload：0 个 content 请求 | P2 | ✅ |
| R-P2-03 | exportAll/importAll 往返一致 | `IndexedDBAdapter` | 浏览器 39 条记录往返 + `tests/p0/storage.test.js` | P2 | ✅ |
| R-P2-04 | IndexedDB 不可用回退 MemoryAdapter | `bootstrap.js` | 无 IndexedDB 时 `STORAGE_UNAVAILABLE` / 浏览器 fallback | P2 | ✅ |

## 5. 调度与题型

| ID | 设计条款 | 实现位置 | 验证方式 | 阶段 | 状态 |
|---|---|---|---|---|---|
| R-TYPE-01 | §3.4 9 个题型精确注册 | `src/questionTypes/registry.js` | `tests/p0/registry.test.js` | P0 | ✅ |
| R-TYPE-02 | §3.4 每个题型只做 build/judge | `defineQuestionType` 契约 | `tests/p0/registry.test.js` + `architecture.test.js` | P0 | ✅ |
| R-TYPE-03 | §3.4 题型 ID 与修复信号对应 | `REPAIR_PREFERENCE` / 各 meta | `tests/p0/scheduler.test.js` | P0 | ✅ |
| R-TYPE-04 | P1 三题型可出题判定 | `TSequence/TFill/TType` | `tests/p1/*.test.js` + 浏览器 3×3 | P1 | ✅ |
| R-TYPE-05 | `ai→ia` 顺序修复 | `TReorder` | `tests/p4/types.test.js` + 浏览器 | P4 | ✅ |
| R-TYPE-06 | `sh→ch`、`ck/k` 边界修复 | `TSegment/TEdit/TMatch` | `tests/p4/types.test.js` + `tests/p5/match.test.js` | P4/P5 | ✅ |
| R-SCHED-01 | §2.1 每日 5—8 词队列 | `Scheduler.buildDailyQueue` | `tests/p3/scheduler.test.js` | P3 | ✅ |
| R-SCHED-02 | 错词次日强制再现 | `Scheduler.recordAttempt` | `tests/p3/scheduler.test.js` 固定时钟 | P3 | ✅ |
| R-SCHED-03 | 按错误类型选修复题型 | `TypeSelector` + Scheduler | `tests/p3/scheduler.test.js` + `tests/p4/schedulerTypes.test.js` | P0/P4 | ✅ |
| R-SCHED-04 | 组合独立阶梯、跨 2 词 | `GraphemeRepository` / `Scheduler` | `tests/p5/match.test.js` | P5 | ✅ |
| R-SCHED-05 | 假掌握抽查 60 天 | `Scheduler` + `PROBE_INTERVAL_DAYS` | `tests/p6/probe.test.js` | P6 | ✅ |
| R-P3-01 | 尝试落库、wordState 升降档与错误画像 | `Scheduler.recordAttempt` | `tests/p3/scheduler.test.js` | P3 | ✅ |
| R-P3-02 | 每日队列优先错词/到期/新词 | `Scheduler.buildDailyQueue` | `tests/p3/scheduler.test.js` | P3 | ✅ |
| R-P3-03 | 每个 spec 记录 P3 难度向量 | `QuestionSpecBuilder` | `tests/p3/scheduler.test.js` | P3 | ✅ |
| R-P3-04 | 刷新后学习状态仍在 | P2 IndexedDB + StateRepository | 浏览器刷新：wordStates/attempts 保留 | P3 | ✅ |
| R-P4-01 | T-REORDER 打乱单位、交换重排、TRANSPOSITION | `TReorder` + PracticeScreen | `tests/p4/types.test.js` + 浏览器 | P4 | ✅ |
| R-P4-02 | T-EDIT 预填错词、编辑修错、错误定位 | `TEdit` + PracticeScreen | `tests/p4/types.test.js` + 浏览器 | P4 | ✅ |
| R-P4-03 | T-SEGMENT 字母间隙、过度/不足/错位 | `TSegment` + PracticeScreen | `tests/p4/types.test.js` + 浏览器 | P4 | ✅ |
| R-P4-04 | P4 错误类型映射到 P4 题型 | `Scheduler` + `TypeSelector` | `tests/p4/schedulerTypes.test.js` | P4 | ✅ |
| R-P5-01 | T-MATCH 多选分类 build/judge | `TMatch` | `tests/p5/match.test.js` | P5 | ✅ |
| R-P5-02 | 组合独立间隔与 wordsPassed | `Scheduler.recordAttempt` + StateRepository | `tests/p5/match.test.js` | P5 | ✅ |
| R-P5-03 | 跨 2 词连续 3 次进入 probe | `isProbeEligible` | `tests/p5/match.test.js` | P5 | ✅ |
| R-P5-04 | 每日最多 1 个 T-MATCH 强化包 | `Scheduler.buildGraphemeDrill` | `tests/p5/match.test.js` | P5 | ✅ |
| R-P6-01 | T-JUDGE-FIX 判断对错并改对 | `TJudgeFix` + PracticeScreen | `tests/p6/types.test.js` + 浏览器 | P6 | ✅ |
| R-P6-02 | T-CLOZE 句子挖空拼写 | `TCloze` + PracticeScreen | `tests/p6/types.test.js` + 浏览器 | P6 | ✅ |
| R-P6-03 | probe 到期、答错退回、答对 mastered | `Scheduler.recordAttempt` | `tests/p6/probe.test.js` | P6 | ✅ |
| R-P6-04 | probe 队列优先 T-CLOZE/T-JUDGE-FIX | `Scheduler.buildDailyQueue` | `tests/p6/probe.test.js` | P6 | ✅ |
| R-P7-01 | ContentValidator V1—V9 | `src/admin/ContentValidator.js` | `tests/p7/content.test.js` | P7 | ✅ |
| R-P7-02 | V10 只导出 reviewed，未审核阻断 | `buildExport` | `tests/p7/content.test.js` | P7 | ✅ |
| R-P7-03 | 后台不写学习状态 | `src/admin/**` | `tests/p7/adminArchitecture.test.js` | P7 | ✅ |
| R-P7-04 | 后台可访问并显示校验/阻断 | `/src/admin/index.html` | 浏览器 admin 验收 | P7 | ✅ |
| R-P7-05 | 后台维护单词与 unit 切分 | `ContentEditor` + AdminApp | `tests/p7/editor.test.js` + 浏览器 | P7 | ✅ |
| R-P7-06 | 后台保存到共享 IndexedDB，学习端可见 | `AdminApp` + BroadcastChannel | 浏览器双页验收 | P7/P8 | ✅ |
| R-P7-07 | 批量录入 + 自动切分建议 + 翻译/音标 | `WordImporter` + AdminApp | `tests/p7/import.test.js` + 浏览器 | P7 | ✅ |
| R-P7-08 | 后台列表按 unit 折叠，显示错/对次数 | `AttemptStats` + AdminApp | `tests/p7/attemptStats.test.js` | P7 | ✅ |
| R-P9-01 | 内容 revision 与下一轮重新读取 | `bootstrap` / AdminApp | `tests/p9/practiceSettings.test.js` + 浏览器 | P9 | ✅ |
| R-P9-02 | 单元多选、Review/Effort、前台不选题量；开始练习/开始挑战两按钮直接选模式并解锁 AudioContext | `PracticeSetupScreen` | 浏览器 setup（两按钮 AudioContext running）+ `tests/p9/unitSelection.test.js` + `setupPinyinUi.test.js` | P9 | ✅ |
| R-P9-03 | 后台题量默认20、范围5—30 | `practiceSettings.js` + settings 页 | `tests/p9/practiceSettings.test.js` | P9 | ✅ |
| R-P9-04 | 计划项 reason/mode/policyVersion | `Scheduler` + `PlanPolicy` | `tests/p9/unitSelection.test.js` + `planPolicy.test.js` | P9 | ✅ |
| R-P9-05 | 真实 attempts 校准选词权重 | `SelectionWeights` + Scheduler | `tests/p9/selectionWeights.test.js` + `unitSelection.test.js` | P9 | ✅ |
| R-P9-06 | 年级/学期/单元多选与出题范围 | `bootstrap` + PracticeSetupScreen + Scheduler | `tests/p9/unitSelection.test.js` + 浏览器 | P9 | ✅ |
| R-P9-07 | 提示词句子/音标/中文/单词优先级 | `promptSelector` + PracticeScreen | `tests/p9/promptSelector.test.js` | P9 | ✅ |
| R-P9-08 | 2026 人教新起点 1—6 年级基础词库 | `src/content/words.json` + report | content tests + data audit | P9 | ✅ |
| R-P9-09 | 外研版新交际（北京专版）基础词库 | `src/content/words.json` + report | content tests + data audit | P9 | ✅ |
| R-P9-10 | 后台切换教材版本，学习端按版本取词 | `textbooks.js` + bootstrap/AdminApp | `tests/p9/textbooks.test.js` + 浏览器 | P9 | ✅ |
| R-P9-11 | 单元顺序解锁：已完成 + 下一个 | `unitProgress` + PracticeSetupScreen | `tests/p9/unitProgress.test.js` + 浏览器 | P9 | ✅ |
| R-P9-12 | 答错显示答案、重试到正确、结束页正确率+错词 | `PracticeSession` + `PracticeScreen` + `completionSummary` | P1/P9 retry tests + 浏览器 | P9 | ✅ |
| R-P7-11 | 基础词库切分审计与组合库扩充 | `WordImporter` + graphemes/words | `tests/p7/segmentation.test.js` | P7 | ✅ |
| R-P9-13 | 练习阶段顺序与题型策略 | `Scheduler` phase/typeReason + UI | `tests/p9/unitSelection.test.js` | P9 | ✅ |
| R-P9-14 | 后台单元分页/搜索 | `AdminApp` unitPage + searchQuery | 浏览器 + ADR-0027 | P9 | ✅ |
| R-P9-15 | T-TYPE 语义/音标回忆、IME 防误提交、自动判定/焦点 | `promptSelector` + PracticeScreen | `tests/p9/recallPrompt.test.js` + 浏览器 | P9 | ✅ |
| R-P9-16 | 默认自动选择记忆周期单元/设计页默认勾选（门槛见 ADR-0090） | `selectAutoUnits` + main/setup | `tests/p9/unitProgress.test.js` + 浏览器 | P9 | ✅ |
| R-P9-17 | 单元掌握进度条/百分比 | `masteryProgress` + PracticeSetupScreen | `tests/p9/masteryProgress.test.js` | P9 | ✅ |
| R-P9-18 | 元音组合拆字母 T-FILL | `QuestionSpecBuilder` + TFill | `tests/p9/focusSelection.test.js` | P9 | ✅ |
| R-P9-19 | 相似音/相似拼写干扰项 | `ConfusableGraphemes` + builder/scheduler | `tests/p9/confusableGraphemes.test.js` + focus tests | P9 | ✅ |
| R-P9-20 | 历史错误优先干扰项 | `ErrorHistory` + builder/scheduler | `tests/p9/errorHistory.test.js` + focus tests | P9 | ✅ |
| R-P9-21 | T-JUDGE-FIX 仅历史错题回放 | `QuestionSpecBuilder` + Scheduler | `tests/p9/judgeClaim.test.js` + probe test | P9 | ✅ |
| R-P9-22 | 提示去标签/视觉收口与 /admin | tokens/practice/serve | 浏览器 + ADR-0035 | P9 | ✅ |
| R-P9-23 | 旧单元自动复习只读/新单元可复选 | PracticeSetupScreen | 浏览器 + ADR-0036 | P9 | ✅ |
| R-P9-24 | 同阶段题型轮转/会话种子 | `TypeVariety` + Scheduler/bootstrap | `tests/p9/typeVariety.test.js` | P9 | ✅ |
| R-P9-25 | 后台学习状态/单元放置 | `LearningStateService` + AdminApp | `tests/p9/learningStateService.test.js` + 浏览器 | P9 | ✅ |
| R-P10-01 | PointerAdapter 将点选/拖放/间隙翻译为 InputEvent | `PointerAdapter` | `tests/p10/adapters.test.js` | P10 | ✅ |
| R-P10-02 | KeyboardAdapter 将输入/IME 翻译为 key-text | `KeyboardAdapter` | `tests/p10/adapters.test.js` | P10 | ✅ |
| R-P11-01 | RapidTapChallenge 默认关闭且不写主状态 | `RapidTapChallenge` | `tests/p11/challenge.test.js` | P11 | ✅ |
| R-P11-02 | 不限时计时/每题速度/历史最佳 | `speedStats` + PracticeScreen | `tests/p11/speedStats.test.js` + 浏览器 | P11 | ✅ |
| R-P9-26 | 到期复习优先/未掌握进度封顶 | `Scheduler.fillers` + `masteryProgress` | `tests/p9/unitSelection.test.js` + `masteryProgress.test.js` | P9 | ✅ |
| R-P9-27 | 当次错题换题型插入后半段 | `PracticeScreen` + `PracticeSession` + `buildRepairSpec` | `tests/p9/repairAlternative.test.js` | P9 | ✅ |
| R-SYNC-01 | IndexedDB 快照同步/离线容错 | `src/sync` + `/sync` proxy | `tests/p12/sync.test.js` / `syncManager.test.js` + 浏览器 | P12 | ✅ |
| R-SYNC-02 | 固定 projectId、后台 pairing/状态 | `config.js` + `SyncAdmin.js` | `tests/p12/config.test.js` + 后台浏览器 | P12 | ✅ |
| R-SYNC-04 | 双入口注册/配对码期限/资料禁用 | `SyncAdmin` + `/sync-setup` | 浏览器 | P12 | ✅ |
| R-SYNC-05 | 后台显示 revision/最后同步时间/待同步状态 | `SyncManager` + `SyncAdmin` | 后台浏览器 | P12 | ✅ |
| R-SYNC-06 | 页面隐藏/关闭时 flush 待同步改动 | `SyncManager.flush` + visibility/pagehide + ADR-0048 | `tests/p12/syncFlush.test.js` + 浏览器 | P12 | ✅ |
| R-SYNC-07 | 后台内容/学习状态/设置写入后主动同步 | `AdminApp` + `PracticeSettingsApp` + ADR-0048 | 浏览器 | P12 | ✅ |
| R-SYNC-08 | 启动只同步一次；compose/文档与实际上游一致；上游显式指向 `https://sync.z-core.cn/sync` | `SyncManager.start` + `tools/serve.mjs` + `tools/sync-upstream.mjs` + `docker-compose.yml` + `docs/SYNC.md` + ADR-0048 | `tests/p12/syncFlush.test.js` / `config.test.js` + 容器实测 | P12 | ✅ |
| R-SYNC-09 | HttpOnly cookie 会话：本机不存 token 也能同步 | `SyncManager.detectSession` + `client.credentials` + ADR-0049 | `tests/p12/syncCookieSession.test.js` + dewfor 实测 | P12 | ✅ |
| R-SYNC-10 | 首次同步不阻塞首屏；cookie 探测失败会重试 | `bootstrap.js` + `SyncManager.start/#retryDetect` + ADR-0050 | `tests/p12/syncManager.test.js` + 浏览器 | P12 | ✅ |
| R-SYNC-11 | 无变化不重复整库同步；同步中新增写入立即补一轮 | `SyncManager.syncOnce` + `pendingSeq` + ADR-0050 | `tests/p12/syncManager.test.js` | P12 | ✅ |
| R-SYNC-12 | 内容版本跟随内容来源，避免 meta 与内容不一致 | `mergeSnapshots.mergeMeta` + ADR-0050 | `tests/p12/sync.test.js` | P12 | ✅ |
| R-SYNC-13 | 页眉显示实时同步状态；同步落地后重绘设计页 | `SyncStatus.js` + 两屏页眉 + `onSyncApplied` + ADR-0050 | `tests/p12/syncStatus.test.js` + 浏览器 | P12 | ✅ |
| R-DEPLOY-01 | 部署注入版本化 base，绕过客户端旧缓存 | `tools/deploy-en.mjs` + nginx `/en/rNN/*` 重写 + ADR-0050 | 线上 curl | P12 | ✅ |
| R-ADMIN-HISTORY-01 | 历次做题分析/家长关注 | `HistoryAnalytics` + AdminApp | `tests/p12/historyAnalytics.test.js` + 后台浏览器 | P12 | ✅ |
| R-ADMIN-HISTORY-02 | 练习场次展开错误详情 | `HistoryAnalytics` | `tests/p12/historyAnalytics.test.js` + 后台浏览器 | P12 | ✅ |
| R-P5-04 | T-MATCH 必须选全并明确提示 | `TMatch.js` + `PracticeScreen` | `tests/p5/match.test.js` + 浏览器 | P5 | ✅ |
| R-UI-04 | 全键盘操作/焦点恢复 | `PracticeScreen.js` + CSS | 浏览器键盘实测 | P12 | ✅ |
| R-UI-06 | 设置页「本次练习」数字 = 真实队列，模式/单元变化即时刷新 | `src/ui/PracticeSetupScreen.js` + `src/ui/bootstrap.js`（`previewPractice`） | `tests/p13/setupPreview.test.js` + 浏览器实测 | P13 | ✅ |
| R-UI-07 | §2.1/§6.2 自动确认只判对；填满/输入错误不自动判错，可修改；T-FILL 可改答 | `src/ui/autoSubmit.js` + `PracticeSession.preview` + `PracticeScreen.js`（ADR-0055） | `tests/p1/autoSubmit.test.js` + `tests/p1/session.test.js` | P1/P13 | ✅ |
| R-UI-08 | §2.1/§6.2 用提示色 Don't know 取代 Check：显式放弃一律按错误记录，Enter 只确认正确输入 | `src/ui/giveUp.js` + `PracticeScreen.js` + `styles/practice.css`（ADR-0056） | `tests/p1/giveUp.test.js` + `tests/p1/architecture.test.js` + 浏览器实测 | P1/P13 | ✅ |
| R-UI-09 | §2.1/§6.2 所有题型自动确认与提交同源；触摸 pointerup 即时处理；重复字母按可见文本；操作按钮进入焦点环 | `src/ui/answerEvents.js` + `PracticeScreen.js` + `TReorder.js` + `styles/practice.css`（ADR-0057） | `tests/p1/answerEvents.test.js` + `tests/p4/types.test.js` + Chrome 触摸/拖拽/焦点实测 | P1/P4/P13 | ✅ |
| R-UI-10 | §6.2 儿童端禁止捏合/双击/触控板缩放与整页拖动，纵向滚动与拖拽题保留；`?zoom=1` 可解除；样式仅触屏粗指针设备生效，PC 滚动不受影响 | `index.html` + `styles/app.css` + `src/ui/viewportLock.js`（ADR-0058/0059） | `tests/p10/viewportLock.test.js` + Chrome 桌面/触摸实测 | P10 | ✅ |
| R-UI-11 | §2.1/§6.2 点击优先：≤18px 漂移仍点击按下控件，拖拽超阈值才启动；答案控件无浏览器手势、同题重绘不重播动画；键盘忽略 repeat、焦点按相邻控件恢复、操作按钮方向键回答案 | `src/ui/pointerGesture.js` + `src/ui/focusNavigation.js` + `src/ui/PracticeScreen.js` + `styles/practice.css`（ADR-0060） | `tests/p1/pointerGesture.test.js` + `tests/p1/practiceStability.test.js` + `tests/p12/focusNavigation.test.js` + Chrome CDP 笔/键盘实测 | P1/P12 | ✅ |
| R-SYNC-14 | 页眉同步图标可点击弹出完整同步面板；配对码配对后首次同步成功即整页刷新 | `SyncStatus.js` + `SyncAdmin.js`（`pairAndSync`/`openSyncPanel`）+ `main.js` + `styles/app.css`（ADR-0059） | `tests/p12/syncPanel.test.js` + Chrome CDP 实测 | P12 | ✅ |
| R-UI-05 | 方向键在焦点丢失/无答案控件时仍可移动 | `focusNavigation` + `PracticeScreen` | `tests/p12/focusNavigation.test.js` + 浏览器 | P12 | ✅ |
| R-SCHED-06 | 到期词不足时按“最久未练且今天没练过”补足题量（可跨已学单元） | `Scheduler.buildDailyQueue` + ADR-0044/0046 | `tests/p12/repairAndPadding.test.js` + `queueComposition.test.js` | P12 | ✅ |
| R-SCHED-07 | 新词数量按复习缺口与正确率增补（缺口≥8 按挑战上限；否则 0..模式上限；首次按目标题量） | `practiceLimits` + `Scheduler` + ADR-0046 | `tests/p12/queueComposition.test.js` | P12 | ✅ |
| R-SCHED-08 | 题量不足时练习前自动加入下一个新单元（无开关） | `selectAutoUnits` + `bootstrap` + ADR-0046 | `tests/p12/queueComposition.test.js` + 浏览器 | P12 | ✅ |
| R-SCHED-09 | 运行中自适应队列：答错达标即停新词并换复习题 | 计划：`PracticeSession.replaceUpcoming` + Scheduler + PracticeScreen + ADR-0047 | 待 P15 实现 | P15 | ⏳ |
| R-REPAIR-01 | 错题强化回放孩子真实错误（含插入/漏写分类） | `ErrorReplay` + `QuestionSpecBuilder` + `buildRepairSpec` + ADR-0045 | `tests/p12/repairAndPadding.test.js` | P12 | ✅ |
| R-SPEECH-01 | 原生单词/例句朗读 | `src/ui/speech.js` + PracticeScreen | `tests/p12/speech.test.js` | P12 | ✅ |
| R-SPEECH-02 | 所有题型自动朗读 | `PracticeScreen` 自动朗读 | 浏览器 | P12 | ✅ |
| R-SPEECH-03 | 自动单词/字母块朗读 | `PracticeScreen` + `speech.speakGrapheme` | `tests/p12/speech.test.js` + 浏览器 | P12 | ✅ |
| R-VOICE-01 | §2.1 语音输入链路：Vosk 受限词表经同源 `/vosk/asr` 到项目内 sidecar（聚合引擎之一，也可 `?voice=vosk` 单独使用）；浏览器 16k PCM16，前端不直连内网；**本分支不保留 FunASR 回退** | `src/input/VoiceAdapter.js`（仅 Vosk）+ `VoiceController.js`（仅 Vosk）+ `tools/serve.mjs`（仅 `/vosk/asr`、`/vosk/health` 代理）+ **项目内** `tools/vosk/server.py`/`vosk_service.py` + Compose `vosk` sidecar | `tests/p14/voiceAdapter.test.js`/`voiceController.test.js`；本地真实 Vosk sidecar + Chrome 假麦克风成人 `b` → T-TYPE partial 即填；模拟 Vosk 连续字母流 T-SEQUENCE 判对；`tools/vosk` Python 测试 3 项；tailnet `spellwell.z-core.cn` 已部署，生产 `/vosk/health` 200、真实 `b` 流式通过 | P14 | ✅ |
| R-VOICE-02 | 语音只输出 `a-z`、`-`、`'`；Vosk/Moonshine 服务端清洗 + 应用端解析双重过滤；grammar 只含 26 字母 + `[unk]`，不接受目标词/多字母单位/可见选项整词热词；普通多字母 token 不展开，必须逐字母拼出 | `src/input/voiceTranscript.js` + `tools/vosk/vosk_service.py` + `tools/moonshine/app/server.py` | `tests/p14/voiceTranscript.test.js` + `tests/p14/voiceCoverage.test.js` + `tools/vosk` Python 测试更新；X1 整词 `desk` 无字母输出 | P14 | ✅ |
| R-VOICE-03 | 文本题型：逐字符流式校验，仅目标当前位置的字符立即填入，错误字符忽略；T-EDIT/T-JUDGE-FIX 未修改预填由首个正确字符清空后重拼；T-CLOZE/T-TYPE 写出不依赖输入框焦点；只接受字母流，整词不展开；撇号/连字符需由字母名/符号词逐字母提供 | `voiceTranscript.js`（`advanceVoiceLetter`、`extractVoiceLetters`）+ `PracticeScreen.js`（T-TYPE/T-CLOZE/T-EDIT/T-JUDGE-FIX 输入、`#voiceGrammar`、partial/final 去重） | `tests/p14/voiceTranscript.test.js` + `tests/p14/voiceCoverage.test.js`；Chrome 假麦克风 + 真实 Vosk 说 `fish` 在 T-CLOZE 逐字符填入 `fish`（焦点在/不在输入框均通过） | P14 | ✅ |
| R-VOICE-04 | 选项/字母块题型：T-SEQUENCE/T-FILL 按单字符流逐块填入（多字母单位完整后落块）；T-SEGMENT 按目标单位流依次选中单位后间隙；选项型按完整选项最终结果匹配，前缀歧义等待，不匹配不输入 | `voiceTranscript.js`（`extractVoiceLetters`）+ `PracticeScreen.js`（`#acceptVoiceUnitLetter` / `#acceptVoiceSegmentLetter` / `#applyVoiceTranscript`） | `tests/p14/voiceTranscript.test.js` + `tests/p14/voiceCoverage.test.js`；真实 Vosk 说 `fish` 在 T-SEGMENT 选中间隙 1、2 并判对 | P14 | ✅ |
| R-VOICE-05 | 语音开关在 Sound 旁、首次默认关闭、启用意图缓存并跨题保持；状态含 off/connecting/listening/heard/retrying/error/unavailable | `src/ui/VoiceController.js` + `PracticeScreen.js` + `main.js` | `tests/p14/voiceController.test.js` + Chrome 无头实测开关/缓存/停止释放 | P14 | ✅ |
| R-VOICE-06 | 开始聆听与一次识别结束播放提示音；不跟随静音开关、只跟随语音开关 | `src/ui/sound.js`（listenStart/listenEnd）+ `VoiceController.js` | `tests/p14/voiceSound.test.js` + `tests/p14/voiceController.test.js` | P14 | ✅ |
| R-VOICE-07 | 朗读期间暂停送音频；断线退避重试；关闭/隐藏/离开释放麦克风与 WebSocket | `VoiceAdapter.js` + `VoiceController.js` + `speech.js` + `PracticeScreen.destroy`/`main.js` | `tests/p14/voiceAdapter.test.js` + `voiceController.test.js` + `voiceSpeechHook.test.js` | P14 | ✅ |
| R-VOICE-08 | SpellWell 项目内 Vosk sidecar 提供 `/vosk/asr`（`/vosk/health`）；当前 Vosk 分支不调用 FunASR；FunASR 旧语言/清洗改动仅在旧分支保留 | `tools/vosk/server.py`/`vosk_service.py` + Compose `vosk`；FunASR 仓库 `feat/asr-letter-options` 保留历史；生产 `spellwell`/`vosk` 容器已部署 | `tools/vosk` Python 测试 3 项（fake health/partial/final/stop）；Vosk 0.3.45 真实模型 b/c/d 实验与本地 sidecar E2E 通过；生产 `/vosk/health` 200、真实 `b` 流式与模拟连续字母链路通过 | P14 | ✅ |
| R-VOICE-09 | Vosk grammar 固定只含 26 字母 + `[unk]`，忽略客户端整词/选项；客户端把 partial/final 拆成字符流、只展开字母名 token，同一 utterance 前缀去重；语音开启时不朗读字母/选项（关闭语音后手动输入保持原朗读） | `tools/vosk/vosk_service.py`（`normalize_grammar`）+ `voiceTranscript.js`（`extractVoiceLetters`）+ `PracticeScreen.js`（`#consumeVoiceLetters`、`#voiceGrammar`、`#speakGrapheme` 语音静音守卫） | `tools/vosk/test_vosk.py` 更新；`tests/p14/voiceTranscript.test.js` + `tests/p14/voiceCoverage.test.js`；X1 整词 `desk` 无字母输出，拼读 `D E S K` 有字母事件；本地浏览器 E2E 通过 | P14 | ✅ |
| R-VOICE-10 | Moonshine 字母口述后端（ADR-0067，默认 small-streaming）：`tools/moonshine` 瘦镜像只装依赖，`server.py`/模型只读挂载；`/moonshine/asr`、`/moonshine/health` 同源代理；AlphanumericMatcher + 增量 LineTextChanged 逐字母输出；前端可与 Vosk 聚合或通过 `?voice=moonshine` 单独使用；KWS 已放弃并清理（ADR-0066） | `tools/moonshine/**` + `docker-compose.yml`（`moonshine`）+ `tools/serve.mjs` + `VoiceAdapter.js`（`backend`）+ `VoiceController.js` + `PracticeScreen.js`（`voiceBackendFromLocation`） | `tests/p14/moonshineSidecar.test.js` + `tests/p14/voiceAdapter.test.js`；容器 `/moonshine/asr` 连续 `A B C` → `abc`；Chrome 假麦克风 Moonshine T-CLOZE `F` → `f`；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-11 | Vosk + Moonshine 聚合语音（ADR-0069）：同一份 PCM16 同时发给两个 sidecar，合并 partial/final；前端默认 `ensemble`，`?voice=vosk`/`?voice=moonshine` 单独对照；健康检查要求两上游均 ok | `tools/ensemble/app/server.py` + `docker-compose.yml`（`ensemble`，127.0.0.1:8769）+ `tools/serve.mjs` + `VoiceAdapter.js`/`VoiceController.js`（默认 `ensemble`）+ `PracticeScreen.js`（`voiceBackendFromLocation`） | `tests/p14/ensembleSidecar.test.js` + `tests/p14/voiceAdapter.test.js`；X1 `/ensemble/health` 两个上游 ok；真人录音两 source final 均有事件；Chrome 默认聚合 `F` → T-CLOZE `f`；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-12 | Moonshine 起始第一个字母优化（ADR-0070）：VoiceAdapter 在 `started` 前缓存约 1.5s 开头 PCM，连接后补发；Moonshine VAD 采用更早触发/更短窗口/更大回补参数 | `src/input/VoiceAdapter.js`（`prebuffer`/`flushPrebuffer`）+ `tools/moonshine/app/server.py`（`vad_threshold`/`vad_window_duration`/`vad_look_behind_sample_count`）+ `docker-compose.yml` | `tests/p14/voiceAdapter.test.js` 新增 prebuffer 测试；X1 `/ensemble/asr` 起始去静音 `A B C` 首个 Moonshine 事件为 `a`；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-13 | TTS 后语音恢复与 Vosk 先行放行（ADR-0071）：`speech.js` 轮询 synth 状态，end 丢失也能约 0.5s 恢复麦克风；ensemble 首个引擎 started 即放行音频，Vosk 先就绪时先识别 | `src/ui/speech.js`（pollTimer）+ `tools/ensemble/app/server.py`（首个 started 放行、单边失败继续）+ `VoiceAdapter.js`（暂停清 prebuffer、resume 唤醒 AudioContext） | `tests/p14/voiceSpeechHook.test.js` + `tests/p14/ensembleSidecar.test.js` + `tests/p14/voiceAdapter.test.js`；X1 `/ensemble/asr` `started` 约 76ms 且两 source final 均有事件；p14 gate 440 passed | P14 | ✅ |
| R-VOICE-14 | 语音只做逐字母拼写（ADR-0072）：前端不下发目标词/单位/选项；Vosk grammar 只保留 26 字母 + `[unk]`；Moonshine 不把普通整词拆成字母 | `PracticeScreen.js`（`#voiceGrammar`）+ `tools/vosk/vosk_service.py` + `tools/moonshine/app/server.py` + `voiceTranscript.js` | `voiceCoverage.test.js` + `moonshineSidecar.test.js` + `tools/vosk/test_vosk.py`；X1 整词 `desk` 输出为空；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-15 | 错误识别字母可视化（ADR-0073）：文本题型错误字母直接作为输入框值显示；T-SEQUENCE/T-FILL 显示在下一个空槽位；T-SEGMENT 在字母行末尾临时警示槽位；均使用 `--sw-wrong` 警示色，正确字母到来替换/清除 | `src/ui/PracticeScreen.js`（`#showVoiceWrongInInput`、`#showVoiceWrongInSlot`、`#clearVoiceWrongLetter`）+ `styles/tokens.css` + `styles/practice.css` | `tests/p14/voiceCoverage.test.js`；X1/Chromium 假麦克风目标 `cat`：输入框内出现错误 `f` 并带 `is-voice-wrong`，无独立徽标 | P14 | ✅ |
| R-VOICE-17 | 错误字母显示节流（ADR-0075）：600ms hold 内不显示新错误；ensemble 下 Vosk 错误不显示、只显示 Moonshine 错误，Vosk 正确字母仍接受 | `src/ui/voiceWrongGate.js` + `src/ui/PracticeScreen.js`（source/backend 过滤）+ `src/input/VoiceAdapter.js` + `src/ui/VoiceController.js` | `tests/p14/voiceWrongGate.test.js` + `tests/p14/voiceAdapter.test.js` + `tests/p14/voiceController.test.js`；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-18 | 单词朗读缓存与共享音频播放（ADR-0076/0077）：`/tts/word` 代理 Easy TTS、服务端内存 + 浏览器长缓存；单词用共享 AudioContext 解码播放并回退 speechSynthesis；移除 HTMLAudioElement；只有真实开始播放才暂停语音 | `tools/serve.mjs` + `src/ui/speech.js` + `src/input/audioSession.js` + `src/input/VoiceAdapter.js` + `src/ui/PracticeScreen.js` | `tests/p14/voiceWordAudio.test.js` + `tests/p14/voiceSpeechHook.test.js`；X1 `/tts/word` 首次/缓存耗时；浏览器无 `<audio>` 且 AudioContext source 播放；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-19 | 手势解锁与语音状态 UI（ADR-0077）：开始练习点击同步解锁共享 AudioContext，上次开启语音时预取麦克风权限；Hear word 只显示耳朵图标；语音开启时同行显示人头状态图标按钮并同步右上角状态 | `src/ui/PracticeSetupScreen.js` + `src/input/audioSession.js` + `src/ui/PracticeScreen.js` + `styles/app.css` | `tests/p14/voiceCoverage.test.js` + `voiceWordAudio.test.js`；X1 真实 Chrome 假麦克风自动朗读/行内按钮状态/颜色验证；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-20 | TTS/ASR 状态机（ADR-0078/0079）：speechActive 开始暂停 ASR、结束恢复 inputPaused；朗读期间忽略 partial/final；新题首次朗读输入区灰化不影响布局 | `src/ui/VoiceController.js`（inputPaused/speechActive）+ `src/ui/speech.js` + `src/ui/PracticeScreen.js` + `styles/practice.css` | `tests/p14/voiceController.test.js` + `voiceWordAudio.test.js` + `voiceCoverage.test.js`；X1 Chromium 朗读中 slot 灰色/选项保留、朗读后恢复；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-21 | 仅暂停 ASR 发送（ADR-0079）：`VoiceAdapter.pause()` 保留麦克风/音频上下文/WebSocket，`resume()` 不重新 getUserMedia；开始练习不再 primeMicrophone；输入区灰化但选项块保留 | `src/input/VoiceAdapter.js` + `src/ui/PracticeSetupScreen.js` + `src/ui/PracticeScreen.js` + `styles/practice.css` | `tests/p14/voiceAdapter.test.js`（resume 后 getUserMedia 仍 1 次、track 不 stop）+ `voiceCoverage.test.js`；X1 Chrome 实测仅 1 次 getUserMedia、0 次 track stop；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-22 | 下一题单词音频预取与图标状态（ADR-0080）：当前题预取下一题词；Hear word 显示 idle/loading/speaking 图标与颜色；顶部和行内语音按钮共用图标+颜色状态 | `src/ui/speech.js`（playbackState/preloadWord）+ `src/ui/PracticeScreen.js`（#updateSpeechButtons/#voiceStatusIcon）+ `styles/app.css` + `styles/practice.css` | `tests/p14/voiceCoverage.test.js` + `voiceWordAudio.test.js`；X1 Chrome 首题即请求 giraffe/elephant，按钮状态 loading→speaking→idle，语音按钮双端 listening sky 色；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-23 | TTS 静音裁剪与 paused 语音状态（ADR-0081）：播放按阈值裁剪首尾静音（40ms 余量），状态与真实语音结束对齐；语音按钮 paused 图标/颜色与 listening 区分 | `src/ui/speech.js`（trimSilenceBounds/source.start offset+duration）+ `src/ui/PracticeScreen.js`（#voiceVisualStatus）+ `styles/app.css` + `styles/practice.css` | `tests/p14/voiceWordAudio.test.js` + `voiceCoverage.test.js`；X1 Chrome `desk` speaking≈555ms（原 mp3 1.872s），paused 中性色/listening sky 色；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-24 | 音量驱动波形（ADR-0082）：麦克风 PCM RMS 驱动 listening 4 柱波形；单词播放 AnalyserNode 驱动 speaking 5 柱波形；无新依赖/CSS token 着色 | `src/input/VoiceAdapter.js`（onLevel）+ `src/ui/VoiceController.js` + `src/ui/speech.js`（AnalyserNode/onLevelChange）+ `src/ui/PracticeScreen.js`（#waveformHtml/#applyWaveLevel）+ `styles/app.css` | X1 Chrome fake mic tone：speech 波形最高 18px、voice 双端 2 个波形且柱高变化 5.1–6.8px；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-25 | 答对复述与操作行复用（ADR-0083）：答对先逐字母（`D, E, S, K`）再读单词，完成后再切下一题；顶部 Hear word/语音/Hear sentence 同一行并在反馈时复用 | `src/ui/speech.js`（speakSpellingWord/onEnd）+ `src/ui/PracticeScreen.js`（#speakCorrectWord/#ensureTopSentenceButton）+ `styles/practice.css` | `tests/p14/voiceCoverage.test.js` + `voiceWordAudio.test.js`；X1 Chrome 顺序 `D, E, S, K`→单词→约 3.8s 进入 2/2，答题/答对 top dy=111 h=42、input dy=175 h=66、feedback dy=257 h=27；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-26 | 单条 TTS 拼读音频（ADR-0084）：`/tts/spell?word=desk` 生成 `D, E, S, K, desk` 一条 mp3；当前题预取，答对后一次播放，失败回退单条 speechSynthesis，完成后切题 | `tools/serve.mjs`（handleWordTts spelling）+ `src/ui/speech.js`（spellAudioUrl/speakSpellingWord/preloadSpellingWord）+ `src/ui/PracticeScreen.js` | X1 `/tts/spell` 首次 2.75s/24768B、二次 0.001s、时长 4.128s；X1 Chrome 预取 `/tts/spell?word=desk`，spoken=[]，单音频播放后 3.29s 进入 2/2；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-27 | 拼读音频更连续（ADR-0086）：`/tts/spell` 空格分隔字母 `D E S K, desk`，`TTS_SPELL_RATE=-20`（正常语速 80%），speechSynthesis 回退语速 `0.8`，前端 URL `v=3` 避免旧音频缓存，缓存 key 含 rate/phrase | `tools/serve.mjs` + `docker-compose.yml` + `src/ui/speech.js` | `tests/p14/voiceWordAudio.test.js`；Easy TTS desk 4.128s→2.616s，rate -50 5.184s，rate -10 2.904s，rate -20 3.264s；X1 `/tts/spell` rate -20 3.264s；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-28 | 朗读后 ASR 守卫与不可用隐藏按钮（ADR-0093）：朗读中不处理/不发送 PCM；结束后 300ms 继续暂停并忽略 partial/final；ASR health 失败 `available=false` 时隐藏顶部与行内语音按钮 | `src/ui/VoiceController.js`（`VOICE_SPEECH_GUARD_MS`/`checkAvailability`/`available`）+ `src/input/VoiceAdapter.js`（暂停复位重采样）+ `src/ui/PracticeScreen.js`（`#voiceAvailable`/hidden）+ `styles/app.css` | `tests/p14/voiceController.test.js`；`tests/p14/voiceCoverage.test.js`；X1 `/ensemble/health` 200 与线上 JS 校验；`--phase=p14` 通过 | P14 | ✅ |
| R-VOICE-16 | iOS TTS 后恢复采集（ADR-0074）：`VoiceAdapter.resume()` 在 iOS/异常 AudioContext/音轨失效时重建麦克风采集并保留 WebSocket；播放按钮播放中按下、结束恢复 | `src/input/VoiceAdapter.js`（`recoverAudio`、`audioNeedsRecovery`、`armGestureRecovery`）+ `src/ui/PracticeScreen.js`（`.is-speaking`）+ `styles/app.css` | `tests/p14/voiceAdapter.test.js`；X1 真实 Chrome + iPad UA + 真实 TTS：`audio-recovery-needed/recovered` 日志、TTS 后音频发送恢复、按钮 class 恢复；`--phase=p14` 通过 | P14 | ✅ |
| R-SYNC-03 | 首次绑定远端优先，之后设备平等 | `mergeSnapshots` + `SyncManager.firstBind` | `tests/p12/sync.test.js` / `syncManager.test.js` | P12 | ✅ |
| R-P9-28 | 每个年级/学期独立推导下一个新单元 | `unitProgress` + `PracticeSetupScreen` | `tests/p9/unitProgress.test.js` | P9 | ✅ |
| R-P9-29 | 学期末自动激活下一学期 | `unitProgress` | `tests/p9/unitProgress.test.js` | P9 | ✅ |
| R-P9-30 | 手机单屏布局与翻译拼音（ADR-0085）：首界面去大标题、开始按钮合并；单元短标签网格+内部滚动；答题去多余标题，中文翻译逐字拼音（静态表） | `PracticeSetupScreen` + `PracticeScreen` + `pinyinData.js` + `styles/practice.css` | `tests/p9/setupPinyinUi.test.js`；390×844 doc=844、360×640 注入 31 单元仍 doc=640 且单元区内部滚动；`--phase=p14` 通过 | P9 | ✅ |
| R-P9-31 | 手机整页拖动锁定与音标位置（ADR-0086）：触屏 kiosk body fixed/100% 不滚动拖动；音标在中文/拼音下一行 | `styles/app.css` + `styles/practice.css` | `tests/p9/setupPinyinUi.test.js`；390×844 触摸拖动前后 scrollY=0、stage y/h 不变；pinyin bottom 282 → phonetic top 286；`--phase=p14` 通过 | P9 | ✅ |
| R-P9-32 | 年级学期块按内容收缩并共享滚动（ADR-0087）：terms grid align-content start / grid-auto-rows max-content，details 折叠立即收缩；所有学期块在同一 terms 容器内部滚动 | `styles/practice.css` | `tests/p9/setupPinyinUi.test.js`；390×844 注入一年级下：open 90px、collapsed 38px，两个都折叠 38/38，details overflow visible、terms overflow auto，doc 844；`--phase=p14` 通过 | P9 | ✅ |
| R-P9-33 | iOS 动态视口高度（ADR-0088）：触屏 kiosk 与 `.sw-practice` 使用 `100dvh`（回退 `100%`），底部 safe-area padding，Safari 工具栏下开始按钮/链接可见 | `styles/app.css` + `styles/practice.css` | `tests/p9/setupPinyinUi.test.js`；390×760 两个学期块全展开：doc=760、actions bottom=687、links bottom=737 均可见；`--phase=p14` 通过 | P9 | ✅ |
| R-P9-34 | 单元进度/自动勾选/Unit 标签（ADR-0089）：进度填充排除文本 span 规则；默认勾选严格用 auto.selected，不强制 nextNew；第N单元→Unit N | `styles/practice.css` + `PracticeSetupScreen.js` | `tests/p9/setupPinyinUi.test.js`；浏览器 review dueCount=18 + new：selected=[review]、new checked=false、fill 34/104×44/46、标签 Unit 5/6；queueComposition 门槛测试；`--phase=p14` 通过 | P9 | ✅ |
| R-P9-35 | 自动带下一新单元门槛（ADR-0090）：有复习单元时 `reviewWords`（所有未掌握单元总词数）< 目标题量才自动勾选 nextNews[0]；`dueWords+newSlots` 不再决定 | `src/ui/unitProgress.js` | `tests/p9/unitProgress.test.js`（22≥20 不带/8<20 带）+ `tests/p12/queueComposition.test.js` + `tests/p9/setupPinyinUi.test.js`；浏览器 review count=22 due=3 → newChecked=false，count=12 due=18 → checked=true；`--phase=p14` 通过 | P9 | ✅ |
| R-P9-36 | PWA 主屏幕独立模式与图标（ADR-0091）：apple-mobile-web-app-capable + manifest display standalone + apple-touch-icon 180 + 192/512 PNG；房子+铅笔图标；serve MIME 与 deploy archive 包含 manifest/icons | `index.html` + `manifest.webmanifest` + `icons/*` + `tools/serve.mjs` + `tools/deploy-en.mjs` | `tests/p9/pwa.test.js`；浏览器 meta=yes、manifest content-type application/manifest+json、display=standalone、图标 192/512/180 均 200 image/png；`--phase=p14` 通过 | P9 | ✅ |
| R-P7-12 | 例句库与混淆项预制 | `sentences.json` + `confusables.json` | content tests | P7 | ✅ |
| R-P7-09 | 批量单元标题行切换后续词单元 | `WordImporter.parseBatch` + AdminApp | `tests/p7/import.test.js` + `tests/p7/editor.test.js` | P7 | ✅ |
| R-P7-10 | 词库单独导入/导出与重复词合并/替换/不动 | `WordLibrary` + AdminApp | `tests/p7/wordLibrary.test.js` + 浏览器 | P7 | ✅ |
| R-P8-05 | 本机数据全量迁移独立于内容编辑 | `MigrationApp` | 浏览器迁移页 | P8 | ✅ |
| R-P8-01 | 本次练习效果统计 | `summarizeSession` + Done 页 | `tests/p8/analytics.test.js` + 浏览器 | P8 | ✅ |
| R-P8-02 | 历史答题汇总/按日/按词 | `summarizeAttempts` / `groupAttemptsByDay` | `tests/p8/analytics.test.js` + Stats 页 | P8 | ✅ |
| R-P8-03 | 词状态与 probe 分布 | `summarizeWordStates` | `tests/p8/analytics.test.js` | P8 | ✅ |
| R-P8-04 | Stats 只读，不写状态/不参与调度 | `PracticeScreen.loadReport` | P8 浏览器 + 架构检查 | P8 | ✅ |

### 5.1 九题型覆盖（与 `QUESTION_TYPE_IDS` 一一对应）

| 题型 | 阶段 | 当前状态 | 验证 |
|---|---|---|---|
| `T-SEQUENCE` | P1 | 已实现 | `tests/p1/tsequence.test.js` |
| `T-FILL` | P1 | 已实现 | `tests/p1/tfill.test.js` |
| `T-REORDER` | P4 | 已实现 | `tests/p4/types.test.js` |
| `T-TYPE` | P1 | 已实现 | `tests/p1/ttype.test.js` |
| `T-JUDGE-FIX` | P6 | 已实现 | `tests/p6/types.test.js` |
| `T-EDIT` | P4 | 已实现 | `tests/p4/types.test.js` |
| `T-MATCH` | P5 | 骨架 | 同上 |
| `T-CLOZE` | P6 | 已实现 | `tests/p6/types.test.js` |
| `T-SEGMENT` | P4 | 已实现 | `tests/p4/types.test.js` |

### 5.2 P1 最小闭环

| ID | 设计条款 | 实现位置 | 验证方式 | 阶段 | 状态 |
|---|---|---|---|---|---|
| R-P1-01 | §2.1 3 词 × 3 题型最小队列 | `src/ui/PracticeSession.js` | `tests/p1/session.test.js` | P1 | ✅ |
| R-P1-02 | §5.2 资源装配不查库 | `src/ui/bootstrap.js` | `tests/p1/architecture.test.js` + 浏览器 | P1 | ✅ |
| R-P1-03 | §3.4 T-SEQUENCE 出题与判定 | `src/questionTypes/TSequence.js` | `tests/p1/tsequence.test.js` | P1 | ✅ |
| R-P1-04 | §3.4 T-FILL 出题与判定 | `src/questionTypes/TFill.js` | `tests/p1/tfill.test.js` | P1 | ✅ |
| R-P1-05 | §3.4 T-TYPE 出题与判定 | `src/questionTypes/TType.js` | `tests/p1/ttype.test.js` | P1 | ✅ |
| R-P1-06 | §1.2 错误定位到 unit/position/type | `src/questionTypes/shared.js` | 三题型错误用例测试 | P1 | ✅ |
| R-P1-07 | §6.2 学习端纯英文、不显示“错误” | `src/ui/PracticeScreen.js` | `tests/p1/architecture.test.js` + 👁 | P1 | ✅ |
| R-P1-08 | P1 不持久化、不写调度状态 | `PracticeSession` 内存 results | `tests/p1/architecture.test.js` | P1 | ✅ |
| R-P1-09 | 同 spec.seed 渲染稳定 | `createRng` + 各 build | `tests/p1/tsequence.test.js` 等 | P1 | ✅ |
| R-P1-10 | 3 词 × 3 题型端到端 | 浏览器 `/` | 无头 Edge 3×3 + `?debug=1` | P1 | ✅ |
| R-P1-11 | T-SEQUENCE 点选 + 拖拽 + 点击已填槽取消/修改；灰色待选块禁用 | `src/ui/PracticeScreen.js` | 鼠标/触摸拖拽 + 槽位取消 + disabled 待选块的浏览器验收 | P1 | ✅ |
| R-P1-12 | 拖拽靠近槽位吸附，未命中弹回待选区 | `src/ui/dragGeometry.js` + PracticeScreen | `tests/p1/dragGeometry.test.js` + 浏览器远/近放置 | P1 | ✅ |
| R-P1-13 | 轻量互动音效 + 静音开关 | `src/ui/sound.js` | `tests/p1/sound.test.js` + 浏览器 Sound/Muted | P1 | ✅ |
| R-P1-14 | 已到位块可重排，按左右半边插入并顺移；拖拽中实时侧滑 | `src/ui/sequenceOrder.js` + PracticeScreen | `tests/p1/sequenceOrder.test.js` + 浏览器悬停/释放 | P1 | ✅ |
| R-UNIT-01 | 组合可拆成字母、支持混合粒度 | `spec.params.unitGranularity`（P3/P4） | ADR-0004；P3/P4 测试待建 | P3/P4 | ⏳ |
| R-DIFF-01 | §3.5 同词同脚手架：grapheme < mixed < letter | `DifficultyPolicy`（P3） | `tests/p1/difficultyDesign.test.js` + ADR-0006 | P3/P4 | 🧪 |
| R-DIFF-02 | §3.5 难度是向量，不用题型 ID 代替 | `QuestionSpec.params.difficulty`（P3） | P3 `DifficultyPolicy` 测试待建 | P3 | ⏳ |

## 6. 内容与后台

| ID | 设计条款 | 实现位置 | 验证方式 | 阶段 | 状态 |
|---|---|---|---|---|---|
| R-CONTENT-01 | §1.4 / §2.3 人工切分 | `src/content/words.json` 的 `units[]` | `tests/p0/content.test.js`（join + grapheme 引用 + 禁止自动切分） | P0 | ✅ |
| R-CONTENT-02 | §2.3 混淆项成对，禁止单边 | `src/content/confusables.json` | `tests/p0/content.test.js` 对称/重复检查 | P0 | ✅ |
| R-CONTENT-03 | §2.3 句子语义唯一 | `src/content/sentences.json` | `tests/p0/content.test.js` 挖空恰好一次；语义唯一 👁 | P0 | 🧪 |
| R-CONTENT-04 | §2.3 T1—T4 分层 | `graphemes.json` 的 `tier` | `tests/p0/content.test.js` | P0 | ✅ |
| R-CONTENT-05 | 未审核内容不得生产导出 | `reviewStatus` + `buildExport` | `tests/p7/content.test.js` | P0/P7 | ✅ |
| R-ADMIN-01 | §2.3 后台只产内容、只校验 | `src/admin/*`（P7） | P7 测试：不写学习状态 | P7 | ⏳ |
| R-ADMIN-02 | §2.3 切分校验阻断错误导出 | `ContentValidator`（P7） | P7 测试 | P7 | ⏳ |

## 7. 体验与阶段纪律

| ID | 设计条款 | 实现位置 | 验证方式 | 阶段 | 状态 |
|---|---|---|---|---|---|
| R-UI-01 | §6.2 色彩/圆角/动效 token | `styles/tokens.css` | `tests/p0/traceability.test.js` 检查 token 存在 | P0 | ✅ |
| R-UI-02 | §6.2 学习端不出现中文 | `PracticeScreen` | P1 静态扫描；P9 再扩到全部学习视图 | P1/P9 | ✅ |
| R-UI-03 | §6.2 点选与拖拽等价（全部题型/适配器） | PointerAdapter / 其余题型；T-SEQUENCE 已由 R-P1-11 覆盖 | P8 双端测试 | P8 | ⏳ |
| R-UI-04 | §6.2 答错温和反馈，无红色/弹窗 | `styles/practice.css` + PracticeScreen | 👁 评审 + 浏览器 | P1 | 👁 |
| R-CHALLENGE-01 | §2.1 挑战模式不写主状态 | `RapidTapChallenge` | `tests/p11/challenge.test.js` | P11 | ✅ |
| R-DOC-01 | §四 阶段门禁累计运行 | `tests/runTests.js` | `--phase=p0` 自身即验证 | P0 | ✅ |
| R-DOC-02 | 文档条款 → 代码 → 测试可追溯 | `docs/TRACEABILITY.md` + 文件头 `@doc` | `tests/p0/traceability.test.js` | P0 | ✅ |
| R-DOC-03 | 偏离设计必须 ADR | `docs/decisions/` | `tests/p0/traceability.test.js` 检查目录与索引 | P0 | ✅ |
| R-DOC-04 | 未到阶段的题型明确抛 NotImplementedError | 未实现题型 build/judge | `tests/p0/registry.test.js` | P0 | ✅ |

---

## 8. 文档歧义裁决记录

| 编号 | 歧义 | 裁决 | 位置 |
|---|---|---|---|
| A-01 | §3.2 称“6 个存储方法”，实际列出 7 个 | 以 7 个为准；`STORAGE_METHODS` 精确冻结 | ADR-0001 |
| A-02 | §3.3 `errorProfile` 单对象 vs. 一次多错 | 落库为有界数组（最多 8 条）；`AttemptResult.firstError` 为主错误 | ADR-0001 |
| A-03 | `wordState.status` / `graphemeState.status` 未给枚举 | 词：`learning/reviewing/probe/mastered`；组合：`learning/reviewing/probe/steady` | ADR-0001 |
| A-04 | `query` 语义未定义 | P0 仅等值过滤 + limit/offset；P2 再基于索引优化 | ADR-0001 |
| A-05 | 内容 `reviewStatus` 未定义 | `unreviewed/reviewed/retired`；生产导出只放行 reviewed | CONTENT_SPEC |
| A-06 | P1 的内容装配、迷你队列、judge 上下文未定义 | 同源 fetch → MemoryAdapter；PracticeSession 生成 9 条 spec；judge 接收只读 bundle 与注入 now | ADR-0003 |
| A-07 | 是否只能按 grapheme 整块选择 | 内容仍人工标注 grapheme；P3/P4 用 spec 粒度参数支持字母/混合，不由题型猜 | ADR-0004 |
| A-08 | 拖拽未命中如何处理、音效尺度 | 64px 吸附 + 240ms 弹回；Web Audio 低音量合成音 + Sound/Muted | ADR-0005 |
| A-09 | 已到位块如何重排/插入 | 左右半边决定插前/插后；移源后修正边界；满槽拒绝新候选 | ADR-0007 |
| A-10 | 内容如何进入 IndexedDB、失败如何降级 | meta.contentVersion 幂等；IndexedDB 优先、Memory 回退；导出导入覆盖 8 库 | ADR-0008 |
| A-11 | 每日队列排序、错词优先级与状态迁移 | 5—8 队列；错词→到期→新词→填充；答错次日；答对清错；P3 难度向量 | ADR-0009 |
| A-12 | P4 三种修复题型如何交互与定位 | 点击交换、预填修错、字母间隙；P4 错误映射 | ADR-0010 |
| A-13 | 组合独立阶梯与 T-MATCH 形态 | 多选分类、wordsPassed、跨 2 词 probe、每日 1 组 | ADR-0011 |
| A-14 | 判断纠错、语境抽查与 probe 迁移 | claim 判断+改错、句子挖空、60 天 probe、答错退回 | ADR-0012 |
| A-15 | 后台校验与生产导出如何阻断 | V1—V10、只读后台、只导出 reviewed、后台不碰状态 | ADR-0013 |
| A-16 | 前台学习分析包含什么、如何避免游戏化 | 本次/历史/按日/状态；无积分排名；只读报告 | ADR-0014 |
| A-17 | 后台编辑如何进入学习端、迁移是否内容发布 | 共享 IndexedDB + BroadcastChannel；全量迁移独立 | ADR-0015 |
| A-18 | 后台自动切分与人工确认边界 | 最长匹配仅后台草稿；保存校验；批量/翻译/音标 | ADR-0016 |
| A-19 | 后台列表如何展示学习情况 | 错/对次数只读聚合；level 折叠；隐藏内部 ID | ADR-0017 |
| A-20 | 练习入口/题量/单元/内容更新如何决定 | 单元多选+Review/Effort；后台20题；下一轮读新 revision；revise 预留 | ADR-0018 |
| A-21 | 选词权重如何从真实数据校准 | 按词/题型错误率、小样本平滑、约束优先、下一次计划生效 | ADR-0019 |
| A-22 | 提示词优先用哪种资源 | 句子→音标→中文→单词；只读；CLOZE 句子即题面 | ADR-0020 |
| A-23 | 词库导入导出如何与迁移区分 | 只含 words；合并/替换/不动；导入校验落库；全量迁移独立 | ADR-0021 |
| A-24 | 多套教材如何共存/切换 | textbook 字段；meta.activeTextbook；同名单词独立 ID | ADR-0022 |
| A-25 | 练习单元如何解锁 | 完成=全部词练过；显示已完成+下一个；不足20不跨单元 | ADR-0023 |
| A-26 | 答错后如何反馈/记录/结束 | 显示答案并重试；只记录第一次；结束先正确率再错词 | ADR-0024 |
| A-27 | 词库切分如何修正与发布 | 152 组合；后缀词尾；例外表；静态词库随包 | ADR-0025 |
| A-28 | 练习顺序/题型为何这样排 | 修复→复习→新词→巩固；阶段决定题型；phase 可解释 | ADR-0026 |

---

## 9. 维护规则

1. 新增代码文件若对应新规则，先在本表加一行，再写代码。
2. 删除/重命名测试，必须同步改本表“验证方式”列，并在 CHANGELOG 说明。
3. 每个阶段门禁前，逐行检查本阶段状态；`⏳` 不得出现在已完成阶段。
4. `👁 人工评审` 的条款在阶段验收时由人确认，确认后在 CHANGELOG 记录。
