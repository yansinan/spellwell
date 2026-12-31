# 单词与例句朗读

单词朗读优先使用服务端缓存的 mp3（`/tts/word?text=word`，代理 Easy TTS/Edge TTS），
通过整场共享的 AudioContext `decodeAudioData` + `AudioBufferSourceNode` 播放（不用
HTMLAudioElement）；例句与字母仍使用浏览器原生 `speechSynthesis`；音频接口失败时回退 speechSynthesis。

## 行为

- 单词：通过 `/tts/word` 播放 Edge TTS `en-US-JennyNeural`（`rate=-10`）的完整 mp3，
  服务端内存缓存最多 512 个词、Easy TTS 自身磁盘缓存、浏览器长期 HTTP 缓存；
  题目渲染时预取当前词音频；接口失败回退 speechSynthesis（语速约 `0.86`）；
- 整场音频会话：开始练习按钮、右上角语音按钮的手势内解锁共享 AudioContext；
  若上次开启了语音，开始练习点击时同时预取麦克风权限；进入新题自动朗读会复用该
  已解锁上下文；未解锁时播放失败会回退且不提前暂停语音；
- 统一 TTS/ASR 状态机：朗读开始暂停 ASR，结束恢复朗读前的 inputPaused 状态（新题朗读后打开，答题提交后保持关闭到下一题）；朗读期间不处理/不发送 PCM，且朗读结束后保留 300ms ASR 守卫，忽略在途 partial/final 后才恢复发送；新题首次朗读仅以 `is-reading` 灰化输入区（选项块保留、高度不变），不隐藏答题区；成功反馈不隐藏；
  pause/resume 只暂停 ASR 发送，保留麦克风与 AudioContext，不重新请求权限（ADR-0079）；ASR health 检查失败时隐藏语音按钮（ADR-0093）；
- 当前题渲染时预取当前词（前景）和下一题单词（后台）；
- 单词音频播放前裁剪首尾静音（阈值 0.006、40ms 余量），播放状态与真实语音结束对齐；
- 语音按钮在 TTS/锁定期间显示 `paused`（人头+暂停双竖条、中性色），结束后回到 `listening`（sky 色 4 柱波形，由麦克风 PCM RMS 驱动）；
- Hear word 的 `speaking` 显示主绿色 5 柱波形（由 AnalyserNode 输出音量驱动）；
- 答对后使用 `/tts/spell?word=desk` 生成单条拼读音频（`D E S K, desk`，`TTS_SPELL_RATE=-20`，正常语速 80%），当前题预取后一次播放；失败回退单条 speechSynthesis（语速 `0.8`）；复述结束后才切下一题（ADR-0084/0086）；
- 首界面「开始练习」「开始挑战」两个按钮都在手势内解锁共享 AudioContext（ADR-0085）；
- Hear word/语音状态/Hear sentence 始终复用题目上方同一操作行，反馈不新增按钮行；
- 朗读状态 3 种（idle/loading/speaking）；语音底层状态 7 种 + paused 视觉状态共 8 种；
- Hear word 只显示图标：idle 耳朵、loading 沙漏+peach 浅色呼吸、speaking 耳朵声波+主绿色；
- 顶部与行内语音按钮共用图标+颜色状态（listening 为 sky 色声波，connecting 虚线圆点，heard 勾，error 感叹号）；语音开启时在同一行动态显示人头语音状态图标按钮，
  状态与右上角语音按钮同步（listening 波纹、heard 勾、connecting 圆点、error 感叹号）；
- 例句：完整句子朗读，保留标点，语速约 `0.94`；
- 题面出现时（非 iOS 自动播放；iOS 仅预取）朗读目标词（仅答前可见词的题型）；
- 答对/答错后自动朗读正确单词；
- 点击字母块（tile）朗读该字母/组合；T-REORDER 点击也朗读；
- 朗读按钮为高对比 pill，带喇叭图标；
- Feedbacks 提供 `Hear word` / `Hear sentence`；
- 所有题型都显示 `Hear word` 按钮；
- 所有题型都自动朗读目标词；朗读作为拼写提示，不承担中英文对照考察；
- 浏览器不支持 SpeechSynthesis 时显示禁用的 `Voice unavailable` 按钮；
- 手动点击播放按钮属于用户主动提示，可能会听到答案；
- T-SEQUENCE/T-FILL/T-SEGMENT/T-MATCH/T-REORDER 答前可 `Hear word`；
- 例句在答题后朗读。

## 字母组合限制

`speechSynthesis` 对 `sh`、`ue`、`ea` 等孤立组合的发音依赖语音引擎，
可能读成字母名或近似音，而不是精确音素。当前为 best-effort；
若要稳定的自然发音，需要后续为 152 个 grapheme 预生成音频。

## 兼容性

- 语音列表异步加载，监听 `voiceschanged`；
- 首轮自动朗读会等待 voice 就绪（最多约 800ms），避免先用默认音色导致第一声异常；
- 优先 `en-US`、自然/神经 voice、本地 voice；
- 移动端必须在点击事件中调用；
- 没有语音或 API 不可用时静默降级；
- 自动朗读在 `await` 之前调用，保留用户手势上下文。

## 测试

```bash
node tests/runTests.js --phase=p12
```

覆盖：

- voice 选择；
- 单词/例句语速；
- 不支持时返回 false；
- 所有题型自动朗读。
