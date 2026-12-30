# 单词与例句朗读

单词朗读优先使用服务端缓存的 mp3（`/tts/word?text=word`，代理 Easy TTS/Edge TTS），
例句与字母仍使用浏览器原生 `speechSynthesis`；音频接口失败时回退 speechSynthesis。

## 行为

- 单词：通过 `/tts/word` 播放 Edge TTS `en-US-JennyNeural`（`rate=-10`）的完整 mp3，
  服务端内存缓存最多 512 个词、Easy TTS 自身磁盘缓存、浏览器长期 HTTP 缓存；
  题目渲染时预取当前词音频；接口失败回退 speechSynthesis（语速约 `0.86`）；
- iOS/iPadOS 进入新题不自动播放（自动播放被拦截且会误暂停语音），但会预取；
  点击 Hear word 在用户手势内同步播放；桌面端仍尝试自动朗读，只有真实开始播放
  （utterance `start` 或 audio `playing`）才暂停语音，播放中被拦截不会影响麦克风；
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
