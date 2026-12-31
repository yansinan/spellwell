# SpellWell 当前工程状态

> 更新时间：2026-12-30 · contentVersion 13 · P14 语音输入与 TTS/UI/PWA 已完成；当前开发分支 `feat/p14-voice-ensemble` 运行在 X1 Tablet（Vosk + Moonshine 聚合默认，逐字母输入；Moonshine medium-streaming；`?voice=vosk`/`?voice=moonshine` 回退）；本站由 `spellwell.fa.z-core.cn` 提供，`wx.z-core.cn/en` 与 `/vosk` 跳转到该站点 · 下一步 P15
>
> 产品介绍、主要特点与核心设计理念见 [OVERVIEW](OVERVIEW.md)。

## 1. 阶段

| 阶段 | 状态 |
|---|---|
| P0—P11 | ✅ 完成 |
| P12 平移/Node adapter | ⏸ 顺延到 P15 之后 |
| P13 考试模块（错题/单元/学期） | ✅ 完成（已上线） |
| P14 语音输入与 TTS/UI/PWA | ✅ 已完成（2026-12-30，`feat/p14-voice-ensemble`）：当前 p14 gate 472 passed；X1 Tablet 运行 Vosk + Moonshine 聚合（Moonshine medium-streaming，`?voice=vosk`/`?voice=moonshine` 可回退），生产健康检查 HTTP 200；Vosk grammar 固定 26 字母 + `[unk]`，只做逐字母拼写并显示错误字母提示；语音开启时不朗读字母/选项；站点由 `spellwell.fa.z-core.cn` 提供，`wx.z-core.cn/en` 与 `/vosk` 302 跳转到该站点；Helix 旧容器/自定义镜像已清理。<br>实现与裁决：letter-KWS 已放弃并清理（ADR-0066）；Moonshine（ADR-0067）、Vosk + Moonshine 聚合默认（ADR-0069）、X1 medium-streaming（ADR-0068）、首字优化（ADR-0070）、TTS 恢复/Vosk 先行（ADR-0071）、整词热词取消（ADR-0072）、错误字母（ADR-0073/0075）、单词 TTS 缓存（ADR-0076）、共享 AudioContext/手势解锁/图标状态（ADR-0077）、TTS/ASR 状态机/朗读屏蔽（ADR-0078）、只暂停 ASR 与新题灰化（ADR-0079）、预取/图标（ADR-0080）、静音裁剪/paused（ADR-0081）、波形（ADR-0082）、答对复述与操作行复用（ADR-0083）、单条拼读 `/tts/spell`（ADR-0084）、手机单屏/按钮合并/翻译拼音（ADR-0085）、整页拖动锁定/音标独立行/80% 语速拼读（ADR-0086）、朗读后 300ms ASR 守卫与不可用隐藏语音按钮（ADR-0093）、学期块自然高度/共享滚动（ADR-0087）、iOS 动态视口 100dvh/safe-area（ADR-0088）、进度条/自动勾选门槛/Unit N（ADR-0089）、未掌握单元总词数门槛（ADR-0090）、PWA standalone/图标（ADR-0091）、iOS TTS 后麦克风重建（ADR-0074） |
| P15 运行中自适应队列（方案 B） | ⏳ 下一步 |

门禁：

```bash
node tests/runTests.js --phase=p14
# PASS p14 gate · 472 passed（累计测试文件 97）
```

编号调整（2026-12-02）：考试模块插入为 P13，原 P13「自适应队列」顺延为 P14，
见 ADR-0052 与 ADR-0047。
编号调整（2026-12-28）：语音输入插入为 P14，原 P14「自适应队列」顺延为 P15；
详见 ADR-0061、`docs/VOICE_INPUT_PLAN.md` 与 ROADMAP 文首。P12 顺延到 P15 之后。

## 当前版本能力（2026-12-30）

- 学习闭环：两套教材（1474 词/144 单元）、9 种题型、错题画像、间隔复习与 probe、考试模块、T-CLOZE 中文翻译；
- 提示与输入：中文翻译逐字拼音 + IPA，T-TYPE 中文/音标回忆；逐字母语音输入（Vosk + Moonshine 聚合）；
- 朗读：Easy TTS `/tts/word` 与 `/tts/spell`（正常语速 80%）、Web Audio 播放、静音裁剪、状态图标/波形，失败回退 speechSynthesis；
- 手机体验：单屏不纵向滚动、单元区内部共享滚动、开始练习/开始挑战两按钮均解锁 AudioContext、iOS `100dvh`/safe-area；
- PWA：manifest `display=standalone`、Apple meta、apple-touch-icon 180 与 192/512 图标（房子+铅笔）；
- 数据：IndexedDB 本地优先 + 可选自建快照同步；家长内容后台 `/admin`、练习设置 `/admin/settings.html`。

## 2. 教材与内容

| 内容 | 数量 |
|---|---:|
| 教材 | 2（人教新起点 / 外研新交际北京专版） |
| words | 1474 |
| graphemes | 152 |
| sentences | 241 |
| confusables | 7 |
| word families | 7 |
| units | 144（每套 72） |
| magic-e 标注 | 108 |
| reviewStatus | 全部 unreviewed |

静态文件：

```text
src/content/words.json
src/content/graphemes.json
src/content/sentences.json
src/content/confusables.json
```

首次启动从同源静态文件导入 IndexedDB；上线包自带，不依赖远程内容。

## 3. 学习流程

```text
练习设计（年级学期折叠 + 已完成/下一个 unit）
  → Warm-up 修复错词
  → Review 到期复习
  → New 新词（先 T-SEQUENCE）
  → Practice 巩固
  → 结束页：正确率 → 错词
```

题量与新词规则（ADR-0046）：

```text
复习缺口 = 目标题量 - 今日到期复习词
复习缺口 ≥ 8  → 新词按挑战上限 8 补足
复习缺口 < 8  → 新词按最近 20 题正确率给 0..上限（简单 4 / 挑战 8，≤60% 为 0）
未掌握单元总词数 < 目标题量 → 自动勾选下一个新单元（ADR-0090）；否则不自动勾选，可手动选择
题量仍不足 → 跨已学单元补足（排除今天练过的词）
```

前台只读显示本轮构成：`20 q · 5 review · 4 new · 11 practice`。

其他关键行为：

- 答错显示正确答案，必须重试正确才进入下一题；
- 自动确认只在答案正确时发生；填满/输入错误不自动判错，可继续修改（ADR-0055）；
- 操作区只有提示色 `Don't know`（Check 已移除）：显式放弃一律按错误记录（ADR-0056）；
- 所有交互路径的自动确认都经同一 judge 预览；T-REORDER 重复字母按可见文本判定；
- 触摸在 `pointerup` 即时处理，root 监听不跨练习视图残留；`Don't know` / `Clear` 进入焦点环（ADR-0057）；
- 点击优先（ADR-0060）：18px 内漂移仍点击按下控件，T-SEQUENCE 超阈值才拖拽；同题选择重绘不重播动画；键盘忽略 repeat、焦点按相邻控件恢复、T-FILL 空槽不占初始焦点；
- 只记录第一次作答；
- 错词按记忆曲线下次回来；
- 本轮错题在后半段换题型强化一次，题面回放孩子真实错误（ADR-0045）；
- 当前会话不因后台内容更新中断。

## 4. 同步

自建快照同步服务已部署到 dewfor（ADR-0049）：

```text
服务端   dewfor 100.66.66.210:4010（容器 indexdb-snapshot-sync）
对外入口 https://sync.z-core.cn/sync/*（nginx 反代）
SpellWell SYNC_SERVER_URL=https://sync.z-core.cn/sync
```

同步时点（ADR-0048 / ADR-0050）：

```text
启动同步一次（不阻塞首屏）· 答题后防抖 · 记录速度 · 30 秒轮询（无变化则只 GET）
online 事件 · 页面隐藏/关闭 flush · 后台写入后主动同步
```

页眉显示实时状态：`Syncing` / `Synced HH:MM` / `Offline` / `Local`；
同步带回远端改动时，设计页自动重绘（正在做题时不动）。

认证两种模式：HttpOnly cookie 会话（`ss_device`）或本机 bearer token；
本机不保存 token 也能同步。详见 [SYNC](SYNC.md)。

## 5. 部署

内网部署（x1tablet 容器，bind mount 只读，`restart: unless-stopped` 随主机自启）：

```bash
docker compose up -d           # 容器 spellwell，端口 4173，源码 bind mount 只读
```

对外经 serverhome 的 nginx 泛域名路由（`conf.d/00-http-common.conf` 的 map）：

```text
spellwell.z-core.cn          → x1tablet:4173   （本站）
math.z-core.cn / psm.z-core.cn → x1tablet:4003 （小学数学）
easy-tts.z-core.cn           → x1tablet:4011   （Easy TTS）
```

这些是 serverhome 上的部署配置，不随本仓库发布；写在这里只为了定位服务在哪个主机。

生产入口说明：当前用户主入口为 `spellwell.fa.z-core.cn`（反代到 X1 Tablet:4173）；`wx.z-core.cn/en/`、`/vosk` 由 dewfor 302 跳转到 `spellwell.fa.z-core.cn`。如需发布 dewfor `/en` 静态版本：

```bash
node tools/release.mjs release -m "提交说明"  # 门禁→提交→推送→备份→部署→校验（自动递增 r14-N）
node tools/release.mjs deploy                # 只部署，自动递增 release
node tools/release.mjs deploy --release r14-13
```

`tools/release.mjs` 封装了 `tools/deploy-en.mjs`、远端备份与线上校验；发布前只允许在 `main`
且工作区干净时执行，备份写入 dewfor `~/workspace/amberHomework/en-backup-*.tgz`。
部署脚本从 HEAD 打包（不带工作区未提交改动），给 `index.html`、后台、同步设置页注入
`<base href="/en/<release>/">`；nginx 侧 `/en/rNN/*` 前缀重写回 `/en/*` 并设 30 天缓存，
旧客户端因此换到新模块 URL，不再受旧缓存影响（ADR-0050）。

`base href` 里的 release id 只是**URL 版本标记**，用于让旧客户端的模块缓存失效；
实际文件始终是同一份 `/en/` 目录。判断线上是否含某功能，要看文件内容而不是 base 里的
版本号（例：2026-12-14 上线的视口锁在 base `r14-10`；更早的考试模块曾在 base `r14-6` 时上线）。

## 6. 关键文档

| 文档 | 内容 |
|---|---|
| [DESIGN](DESIGN.md) | 产品契约 |
| [ROADMAP](ROADMAP.md) | 阶段任务 |
| [TRACEABILITY](TRACEABILITY.md) | 条款→代码→测试 |
| [SYNC](SYNC.md) | 同步部署与协议 |
| [SPEECH](SPEECH.md) | 朗读行为 |
| [CONTENT_SPEC](CONTENT_SPEC.md) | 内容格式 |
| [CONTENT_INVENTORY](CONTENT_INVENTORY.md) | 预制内容清单 |
| [SESSION_FLOW](SESSION_FLOW.md) | 出题顺序/题型 |
| [SEGMENTATION_AUDIT](SEGMENTATION_AUDIT.md) | 分词审计 |
| [PEP_VOCAB_BASE](PEP_VOCAB_BASE.md) | 人教词库来源 |
| [FLTRP_VOCAB_BASE](FLTRP_VOCAB_BASE.md) | 外研词库来源 |
| [decisions/](decisions/) | ADR-0001—0054 |

## 7. 已知限制

1. **全部内容 `unreviewed`**，V10 阻断生产导出；
2. 全部 1474 词已补 IPA，但仍需人工复核；
3. 241 条例句只覆盖核心词，不是 1474 词全覆盖；
4. T-TYPE 只用中文/音标回忆，不显示目标单词；中文为主、IPA 同屏辅助；
5. T-FILL 对纯元音组合约 1/3 拆成字母双空（如 r _ _ n）；干扰项按历史错误→相似组→随机；
6. T-JUDGE-FIX 只在该词有历史错误时出现，claim 回放该词自己的错误；
7. 记忆周期旧单元在设置页只读自动复习；只有下一个新单元可复选；
8. 后台可受控设置单词/单元的 unstarted/reviewing/mastered，保留 attempts；
9. 魔法 e 词支持 T-FILL 双空 `n_m_`（选 a、e）；
10. 一个词目前只能属于一个 unit；跨单元重复会被折叠；
11. 7 个词族是人工示例，未覆盖全词库；
12. 单元完成定义是"全部词练过一次"，不是"全部掌握"；
13. **同步仍是全量快照**：每次同步上传完整快照（约 1.5 MB），没有增量；
14. **服务端没有 `PATCH /v1/me`**：后台「编辑资料」保持禁用；
15. **后台访问控制缺失**：`/admin` 能改内容与学习状态，且服务绑定 `0.0.0.0`；
16. 语音用原生 `speechSynthesis`，不同设备音色不同；同形异音词可能读错；
17. 152 个 grapheme 没有预生成音频，孤立组合发音依赖系统语音引擎；
18. 本轮题目在开始时预计算，答差不会中途停新词（属 P15）；
19. 考试场次不写学习状态（ADR-0052），考试结果与日常练习进度分开记录。
