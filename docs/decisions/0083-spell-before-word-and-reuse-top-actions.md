# ADR-0083：答对后逐字母再读单词，反馈复用顶部朗读/语音操作行

- 状态：Superseded in part（逐字母+单词两段音频由 ADR-0084 改为单条 /tts/spell；顶部操作行复用仍有效）
- 日期：2026-12-30
- 影响条款：R-VOICE-25
- 相关文件：`src/ui/speech.js`、`src/ui/PracticeScreen.js`、`styles/practice.css`

## 背景

- 答对后原来只复述单词，用户要求改为先逐个字母读出，再读单词：`D — E — S — K — desk`。
- 截图对比发现：答题时 Hear word / 语音状态按钮在题目上方；答对后
  `#submit` 移除顶部 `.sw-speech-actions`，又在反馈区生成一套 Hear word / 麦克风 /
  Hear sentence，导致按钮跳到输入区下方，同时反馈高度变化使整个 stage 内容上下移动。

## 决定

1. **答对复述顺序**：`speech.js` 新增 `speakSpellingWord(text, { onDone })`：
   - 取单词字母并大写，`speak()` 读 `"D, E, S, K"`（逗号自然停顿）；
   - utterance 结束后调用 `playWordAudio(clean, { onEnd: onDone })` 播放同一单词的
     缓存音频；解码/网络失败回退 speechSynthesis；上下文 suspended 时也通过 onEnd
     结束序列；
   - `spellingToken` 在 `stop()` 与公开 `speakWord/speakSentence/speakGrapheme` 时递增，
     取消旧序列；`playWordAudio` 支持 `onEnd` 回调并在 source 结束/超时/失败时触发。
2. **答题流程**：
   - 正确提交调用 `#speakCorrectWord(advance)`；`advance` 在最终单词读完（或失败/超时）
     后 250ms 切下一题；另有 `max(3500, 字母数 * 750 + 2800)` 兜底，避免手动点击
     打断序列导致卡住；
   - 整个复述期间 `inputPaused` 保持 true，ASR 不发送；下一题首次朗读结束后恢复；
   - 答错仍只读单词，不读字母。
3. **顶部操作行复用**：
   - 不再在 `#submit` 移除 `.sw-speech-actions`；反馈区不再生成第二套 Hear word /
     语音 / 麦克风按钮；
   - 反馈需要 Hear sentence 时，通过 `#ensureTopSentenceButton()` 追加到顶部同一
     `.sw-speech-actions` 行，保持行高 42px；
   - 禁用非朗读按钮时保留 `speak-*`、`voice`、`voice-status`；
   - `.sw-feedback` `min-height`/`line-height` 统一 27px，使空反馈与 `Yes! desk.`
     高度一致。

## 验证

- X1 真实 Chrome 两题 `desk` / `cat`：
  - 答对后先记录 `spoken = ["D, E, S, K"]`，随后 word AudioContext source 播放，
    约 3.8s 后自动进入 `2 / 2` 下一题；
  - 顶部操作行布局答题/答对完全一致：top `dy=111 h=42`，input `dy=175 h=66`，
    feedback `dy=257 h=27`（答对时顶部按钮为 `speak-word`、`voice-status`、
    `speak-sentence`，无 `.sw-feedback__speech`）；
- 本地 Chromium 480x800 截图：答题 `/tmp/spellwell-answer.png`，
  答对 `/tmp/spellwell-correct.png`，输入框 y 432→431、stage 高度 663 不变；
- `tests/p14/voiceCoverage.test.js` 新增答对逐字母/复用顶部行静态守卫；
  `tests/p14/voiceWordAudio.test.js` 新增 `D, E, S, K` → 单词 source → `onDone` 单测；
- `--phase=p14` 通过。

## 后果

- 答对后按 `D—E—S—K—desk` 复述，下一题在复述完成后切换；
- 朗读/语音按钮位置稳定在题目上方，反馈不再造成布局跳动；Hear sentence 复用同一行。
