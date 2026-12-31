# 决策记录（ADR）

对 DESIGN 未定义点或必须偏离点的裁决。一次偏离一篇；先写 ADR，再改代码。

| 编号 | 标题 | 状态 | 影响 |
|---|---|---|---|
| [0001](0001-storage-contract.md) | 存储契约、状态结构与内容 ID | Accepted | 7 个存储方法、errorProfile 数组、状态枚举、query 语义 |
| [0002](0002-docs-as-code.md) | 让设计文档贯穿开发过程 | Accepted | 追溯矩阵、代码头、架构守卫、阶段门 |
| [0003](0003-p1-runtime-boundaries.md) | P1 运行边界与题型判定上下文 | Accepted | 内容装配、迷你调度、judge bundle/now、不持久化 |
| [0004](0004-unit-granularity.md) | 选择单位的粒度（grapheme/letter/mixed） | Accepted（P3/P4 实现） | spec.params 粒度、字母 unit ID、错误画像、T-SEGMENT 分工 |
| [0005](0005-interaction-feedback.md) | 拖拽吸附/弹回与互动音效 | Accepted | 64px 吸附、240ms 弹回、Web Audio 轻音效、静音开关 |
| [0006](0006-difficulty-gradient.md) | 难度梯度与选题计算 | Accepted（权重 P3 校准） | grapheme < mixed < letter、难度向量、P3 DifficultyPolicy |
| [0007](0007-ordered-reorder.md) | 按序选择的插入式重排 | Accepted | 左右半边插入、移源后边界修正、满槽拒绝、连续 slotIndex |
| [0008](0008-indexeddb-content.md) | IndexedDB 内容导入与降级 | Accepted | contentVersion 幂等、IndexedDB 优先、Memory 回退、8 库导出导入 |
| [0009](0009-daily-queue-state.md) | 每日队列、错词优先级与状态写入 | Accepted | 5—8 队列、错词优先、答错次日、题型映射、P3 难度向量 |
| [0010](0010-p4-repair-types.md) | P4 顺序/边界修复题型与交互 | Accepted | 点击交换、预填修错、字母间隙、P4 题型映射 |
| [0011](0011-grapheme-strengthening.md) | 组合强化包与 T-MATCH | Accepted | 多选分类、独立组合阶梯、跨 2 词 probe、每日 1 组 |
| [0012](0012-probe-judge-cloze.md) | 判断纠错、语境抽查与 probe 迁移 | Accepted | claim 判断+改错、句子挖空、60 天 probe、答错退回 |
| [0013](0013-content-admin-export.md) | ContentValidator、后台与生产导出阻断 | Accepted | V1—V10、只读后台、reviewed-only 导出 |
| [0014](0014-learning-analytics.md) | 前台学习分析与历史答题统计 | Accepted | 本次/历史/按日/状态报告；无积分排名；P8 新增 |
| [0015](0015-shared-content-migration.md) | 后台与前台共享 IndexedDB；迁移独立 | Accepted | 内容直写共享库；BroadcastChannel 提示；迁移全量快照 |
| [0016](0016-auto-segmentation-batch.md) | 后台自动切分建议、组合库扩充与批量录入 | Accepted | 最长匹配建议、人工确认、批量格式、翻译/音标 |
| [0017](0017-admin-list-stats-levels.md) | 后台列表按 level 折叠、显示错/对次数 | Accepted | 只读 attempts 聚合；教学分组；搜索展开 |
| [0018](0018-content-driven-practice.md) | 内容驱动计划、练习设计页与 20 题默认 | Accepted | 单元多选、Review/Effort、后台题量、revision、revise 预留 |
| [0019](0019-attempt-calibrated-weights.md) | 用真实 attempts 校准选词权重 | Accepted | 按词/题型错误率、小样本平滑、同层排序、约束优先 |
| [0020](0020-prompt-resource-priority.md) | 提示词资源优先级 | Accepted | 句子→音标→中文→单词；只读；CLOZE 不重复 |
| [0021](0021-word-library-import-export.md) | 词库单独导入/导出 | Accepted | 只含 words；合并/替换/不动；导入校验后落库 |
| [0022](0022-textbook-switch.md) | 多教材版本与后台切换 | Accepted | textbook 字段；meta.activeTextbook；两套词库共存 |
| [0023](0023-sequential-unit-unlock.md) | 单元顺序解锁与练习设计页 | Accepted | 完成单元 + 下一个；完成=全部词练过；不足20不跨单元 |
| [0024](0024-retry-and-session-summary.md) | 答错重试到正确与结束页 | Accepted | 首次作答记录；答错显示答案；结束时正确率+错词 |
| [0025](0025-segmentation-audit.md) | 基础词库切分审计与组合库扩充 | Accepted | 96→152；后缀词尾约束；例外表；静态自带 |
| [0026](0026-session-phase-order.md) | 练习阶段顺序与题型策略 | Accepted | 修复→复习→新词→巩固；新词先搭；计划带 phase |
| [0027](0027-admin-unit-pagination.md) | 后台单元分页 | Accepted | 12 unit/页；搜索跨全部；折叠上下文保留 |
| [0028](0028-input-ux-auto-check.md) | 输入体验：高亮目标词/自动判定/IME | Accepted | 高亮目标；composition 防误提交；正确自动提交；自动聚焦 |
| [0029](0029-auto-practice-selection.md) | 默认自动选择记忆周期内单元 | Accepted | 复习全选；mastered 排除；有余地加一个新单元；默认直接进入 |
| [0030](0030-unit-mastery-progress.md) | 单元掌握总进度 | Accepted | 记忆曲线+连对+错题；整行背景条+百分比 |
| [0031](0031-vowel-split-fill.md) | 元音组合拆字母练习 | Accepted | T-FILL 约1/3把 ai/ea/oo 拆成字母双空；保留原 units |
| [0032](0032-confusable-distractors.md) | 相似音/相似拼写干扰项 | Accepted | ir/er/ur、ea/ee/e/a 等；T-FILL/T-MATCH 优先同组干扰 |
| [0033](0033-history-distractors.md) | 历史错误优先于人工相似组 | Accepted | attempts 历史 actual 优先；静态表次之 |
| [0034](0034-judge-claim.md) | T-JUDGE-FIX 历史错题回放 | Accepted | 仅该词有历史错误时出现；claim 用自己的 actual |
| [0035](0035-visual-polish.md) | P9 视觉收口/后台入口 | Accepted | 去标签/去重复提示；圆角主按钮；/admin |
| [0036](0036-auto-review-rows.md) | 旧单元自动复习只读 | Accepted | 记忆周期旧单元固定加入；只复选下一个新单元 |
| [0037](0037-type-variety.md) | 同阶段题型轮转 | Accepted | 强复习 T-TYPE/T-FILL 交替；新词穿插 T-FILL；会话种子变化 |
| [0038](0038-admin-learning-state.md) | 后台受控维护学习状态 | Accepted | unstarted/reviewing/mastered；服务写入；单元状态派生 |
| [0039](0039-review-spacing-and-progress-cap.md) | 复习间隔优先/进度封顶 | Accepted | 未到期不 filler；未 mastered 不显示 100% |
| [0040](0040-in-session-repair.md) | 当次练习后半段的错题强化 | Accepted | 首次错词换题型强化一次；不额外写状态 |
| [0041](0041-snapshot-sync.md) | 浏览器 IndexedDB + 自建快照同步 | Accepted | /sync 代理；快照 merge；离线容错 |
| [0042](0042-tmatch-select-all.md) | T-MATCH 必须选全，提示必须明确 | Accepted | 选全正确词；提示/反馈明确 |
| [0043](0043-keyboard-operability.md) | 全键盘操作与焦点恢复 | Accepted | Enter/Space、焦点恢复、focus ring |
| [0044](0044-queue-padding.md) | 题量补足与当天去重 | Accepted | 到期不足补到目标；排除当天已练 |
| [0045](0045-error-replay.md) | 错题强化回放真实错误 | Accepted | 只用孩子真实错误；插入/漏写/替换分开记 |
| [0046](0046-rolling-units-and-new-word-cap.md) | 滚动教学、新词上限与跨单元补足 | Accepted | 新词上限随复习缺口/正确率；自动带下一单元 |
| [0047](0047-adaptive-queue.md) | 运行中自适应队列（P15，先于 P12；原 P14） | Accepted | 答错达标停新词、换复习题 |
| [0048](0048-sync-trigger-consolidation.md) | 同步时点收敛 | Accepted | 启动/答题后/轮询/隐藏 flush |
| [0049](0049-cookie-session-and-dewfor-deploy.md) | cookie 会话与部署到 dewfor | Accepted | HttpOnly cookie；本机不存 token |
| [0050](0050-sync-timing-and-release-versioning.md) | 同步时机修正、页眉状态与版本指纹 | Accepted | 状态图标；无变化不整库推 |
| [0051](0051-setup-screen-chinese.md) | 练习设计页统一中文，模式改名「简单 / 挑战」 | Accepted | 学习端仍英文；设计页中文 |
| [0052](0052-exam-module.md) | 考试模块（P13，先于自适应队列） | Accepted | 错题/单元/学期；不写学习状态 |
| [0053](0053-progress-page.md) | 学习进度页（只读分析）与后台设置页修复 | Accepted | 只读分析；后台四页拆分 |
| [0054](0054-setup-preview.md) | 练习设置页「本次练习」与真实队列同源 | Accepted | previewPractice；模式/单元即时联动 |
| [0055](0055-auto-confirm-only-correct.md) | 自动确认只判对，错误留给孩子修改 | Accepted（D3 由 0056 取代） | 自动提交先 preview；错误可改；不再有 Check |
| [0056](0056-dont-know-button.md) | 用 Don't know 取代 Check | Accepted（临时入口） | 提示色按钮；必判错；Enter 只确认正确；复用错误/重试/考试流程 |
| [0057](0057-answer-events-touch-focus.md) | 自动确认同源、触摸即时处理与焦点环修复 | Accepted | 统一答案事件；重复字母按文本；pointerup 委托；当前 screen 监听；操作按钮焦点环 |
| [0058](0058-child-viewport-lock.md) | 儿童端锁住浏览器缩放与整页拖动 | Accepted | viewport meta + pan-y/overscroll + 手势守卫；`?zoom=1` 逃生口 |
| [0059](0059-sync-panel-and-pc-scroll.md) | PC 滚动回归、同步面板与配对后整页刷新 | Accepted | 视口锁仅触屏生效；同步图标弹出完整面板；配对同步成功后 reload |
| [0060](0060-tap-priority-and-keyboard-stability.md) | 点击优先、选择重绘不抖与键盘稳定 | Accepted | 18px 点击容差与按下控件判定；重绘不重播动画；repeat 忽略与焦点相邻恢复 |
| [0061](0061-voice-input.md) | 语音输入（P14，先于运行中自适应队列） | Accepted | FunASR 同源链路、字母/符号与选项语音、双层过滤、提示音、开关缓存 |
| [0062](0062-vosk-letter-recognition.md) | 语音字母模式改用 Vosk 受限词表 | Accepted（实验分支） | Vosk 26 字母 grammar、partial/final；已移除 FunASR 回退；不公开暴露 ASR |
| [0063](0063-voice-streaming-letters.md) | 语音输入改为单字母流式校验 | Accepted | grammar 仅 26 字母；partial/final 逐字母，仅填期待位置；错误忽略 |
| [0064](0064-public-voice-and-helix.md) | 公网 wx 启用 Vosk 语音并迁移到 Helix | Accepted | 解除 wx 冻结；/vosk 经 dewfor→Helix；tailnet 上游改 Helix；最后移动目录 |
| [0065](0065-voice-whole-word-and-segment.md) | 语音输入支持整词并补齐 T-SEGMENT | Superseded（整词部分由 ADR-0072 取消） | 受限整词 grammar；T-SEGMENT 按单位流选间隙仍有效 |
| [0066](0066-letter-kws-abandoned.md) | letter-KWS 实验评估与放弃 | Rejected | GigaSpeech KWS 不适合孤立字母；清理 sidecar/代理/开关，保留 Vosk；下一步试 Moonshine |
| [0067](0067-moonshine-letter-recognition.md) | Moonshine 字母口述后端 | Accepted | 项目内 `tools/moonshine` 瘦镜像 + 代码/模型挂载；默认 small-streaming，`?voice=vosk` 回退 |
| [0068](0068-spellwell-back-to-x1tablet.md) | SpellWell 整站迁回 X1 Tablet | Accepted | X1 运行完整 Compose；serverhome/fa nginx 指向 X1；dewfor `/en`、`/vosk` 跳转 fa；Helix 容器与自定义镜像已清理 |
| [0069](0069-vosk-moonshine-ensemble.md) | Vosk + Moonshine 聚合语音后端 | Accepted | `/ensemble/asr` 同时 fanout 两个引擎并合并事件；前端默认聚合，`?voice=vosk`/`?voice=moonshine` 回退 |
| [0070](0070-moonshine-onset-optimization.md) | Moonshine 起始首字优化 | Accepted | VoiceAdapter 连接前缓存 1.5s 音频补发；VAD threshold 0.45、window 0.3、lookbehind 12288 |
| [0071](0071-tts-recovery-and-vosk-first-start.md) | TTS 后恢复与 Vosk 先行放行 | Accepted | speech.js 轮询 synth 状态快速复位；ensemble 首个引擎 started 即放行音频 |
| [0068](0068-spellwell-back-to-x1tablet.md) | SpellWell 整站迁回 X1 Tablet | Accepted | X1 运行完整 Compose；serverhome/fa/dewfor nginx 指向 X1；Helix 容器与自定义镜像已清理 |
| [0040](0040-in-session-repair.md) | 当次错题后半段换题型强化 | Accepted | 首次错词插入同词不同题型；最多一次 |
| [0041](0041-snapshot-sync.md) | 浏览器 IndexedDB 快照同步 | Accepted | /sync 代理；浏览器 merge；离线容错 |
| [0042](0042-tmatch-select-all.md) | T-MATCH 必须选全并明确提示 | Accepted | 选中全部正确词；提示/反馈明确 |
| [0043](0043-keyboard-operability.md) | 全键盘操作与焦点恢复 | Accepted | Enter/Space、焦点恢复、focus ring |

新增 ADR 的模板：

```md
# ADR-000N：标题

- 状态：Proposed / Accepted / Superseded
- 日期：
- 影响条款：DESIGN §x.y
- 相关文件：

## 背景
## 决定
## 后果
## 被否决的方案
```

| [0072](0072-letters-only-no-whole-word.md) | 语音只做逐字母拼写 | Accepted | 去掉整词/选项热词；Vosk 只保留 26 字母 + [unk]；Moonshine 不拆普通单词 |
| [0073](0073-wrong-letter-indicator.md) | 错误识别字母可视化 | Accepted | 输入框内 `!` + 警示色徽标；正确字母到来清除替换 |
| [0074](0074-ios-tts-mic-recovery-and-speak-button.md) | iOS TTS 后重建麦克风采集与播放按钮状态 | Accepted | iOS/异常音频 TTS 后重建 capture、保留 WebSocket；播放按钮按 speech 状态恢复 |
| [0075](0075-wrong-letter-hold-and-source-filter.md) | 错误字母显示节流与来源过滤 | Accepted | 600ms hold；ensemble 只显示 Moonshine 错误；T-SEQUENCE/T-FILL/T-SEGMENT 槽位内显示 |
| [0076](0076-word-tts-cache-and-ios-autoplay.md) | 单词朗读缓存与 iOS 自动播放策略 | Accepted | `/tts/word` 代理 Easy TTS + 内存/浏览器缓存；iOS 不自动朗读但预取，点击手势播放 |
| [0077](0077-shared-audio-context-and-voice-status-ui.md) | 共享 AudioContext、手势解锁与语音状态按钮 | Accepted | 播放/采集共用 AudioContext；Start/语音按钮手势解锁；Hear word 耳朵图标 + 行内语音状态图标 |
| [0078](0078-mute-asr-during-speech-and-hide-answer.md) | TTS/ASR 状态机、朗读屏蔽与新题首次朗读隐藏答题区 | Accepted | speechActive + inputPaused 统一状态机；新题 is-reading visibility 隐藏保留高度；成功反馈不隐藏 |
| [0079](0079-pause-asr-send-only-and-gray-input.md) | 只暂停 ASR 发送不重建麦克风；新题朗读输入区灰化保留选项 | Accepted | pause 只停 streaming；resume 不 getUserMedia；is-reading 灰化输入区，选项保留 |
| [0080](0080-next-word-prefetch-and-speech-state-icons.md) | 下一题单词音频预取与朗读/语音图标状态 | Accepted | 当前题预取下一题音频；Hear word loading 沙漏/speaking 耳朵声波；语音按钮图标+颜色状态 |
| [0081](0081-trim-tts-silence-and-paused-voice-state.md) | 裁剪 TTS 首尾静音与独立 paused 语音状态 | Accepted | 播放有效语音段消除尾部静音空白；paused 暂停图标/颜色与 listening 区分 |
| [0082](0082-volume-driven-waveform.md) | 基于真实音量的朗读/语音波形动画 | Accepted | 采集 RMS + AnalyserNode 驱动 CSS 柱状波形；speaking/listening 状态显示 |
| [0083](0083-spell-before-word-and-reuse-top-actions.md) | 答对后逐字母再读单词，反馈复用顶部操作行 | Accepted | speakSpellingWord 先字母后单词；顶部 Hear word/语音/句子同一行，反馈不再新增按钮行 |
| [0084](0084-single-tts-spelling-audio.md) | 答对复述改为单条 TTS 拼读音频 | Accepted | `/tts/spell` 生成 `D, E, S, K, desk` 单条 mp3；前端预取并一次播放，失败回退单条 utterance |
| [0085](0085-mobile-setup-layout-and-pinyin.md) | 手机单屏布局、开始按钮合并与中文翻译拼音 | Accepted | 首界面两按钮+单元短标签网格内部滚动；答题去标题；中文翻译逐字拼音 |
| [0086](0086-kiosk-drag-lock-phonetic-line-and-faster-spelling.md) | 手机整页拖动锁定、音标独立行与拼读语速 | Accepted | 触屏 body fixed/100%；音标在中文下一行；/tts/spell 空格分隔+rate -20（正常语速 80%） |
| [0087](0087-setup-terms-natural-height-and-shared-scroll.md) | 年级学期块按内容收缩并共用内部滚动 | Accepted | grid align-content start/grid-auto-rows max-content；details 折叠即收缩；所有学期块同一 terms 容器滚动 |
| [0088](0088-ios-dynamic-viewport-height.md) | iOS 动态视口高度与底部安全区 | Accepted | kiosk/.sw-practice 使用 100dvh 回退 100%；设置 safe-area 底部 padding；按钮在 Safari 工具栏上方可见 |
| [0089](0089-unit-progress-fill-auto-selection-and-unit-labels.md) | 单元进度条、自动勾选门槛与 Unit N 标签 | Accepted | 进度填充排除文本 span 规则；默认勾选严格用 auto.selected；第N单元→Unit N |
| [0090](0090-auto-next-unit-by-non-mastered-words.md) | 自动带下一新单元改用未掌握单元总词数门槛 | Accepted | reviewWords<目标题量才带 nextNews[0]；dueWords+newSlots 不再决定；巩固词足够时不自动勾选 |
| [0091](0091-pwa-standalone-and-home-screen-icon.md) | PWA 独立应用模式与主屏幕图标 | Accepted | apple-mobile-web-app-capable + manifest standalone + apple-touch-icon；房子+铅笔图标；部署归档 icons/manifest |
| [0093](0093-voice-post-speech-guard-and-hide-unavailable.md) | 朗读后 ASR 守卫与不可用时隐藏语音按钮 | Accepted | 朗读中不发送 PCM；结束后 300ms 守卫并忽略在途结果；ASR health 失败隐藏语音按钮 |
