# ADR-0071：TTS 后语音恢复与 Vosk 先行放行

- 状态：Accepted（分支 `feat/p14-voice-ensemble`）
- 日期：2026-12-30
- 影响条款：R-VOICE-13
- 相关文件：`src/ui/speech.js`、`tools/ensemble/app/server.py`

## 问题

1. 点击朗读单词后，`speechSynthesis` 会把语音输入暂停；部分浏览器/语音包
   不触发 utterance 的 `end` 事件，原来的看门狗要等 2—20 秒才恢复，表现为
   “TTS 结束后 mic 没有恢复识别”。
2. Moonshine 单引擎在开口第一个字母上偏弱；聚合 sidecar 原先要等 Vosk 和
   Moonshine 都 `started` 才让浏览器开始送音频，启动较慢的 Moonshine 会拖住
   Vosk 的开头识别。

## 决定

1. `src/ui/speech.js` 在原有 utterance `end/error` 与看门狗之外增加
   250ms 的 `synth.speaking`/`pending` 状态轮询：连续两次确认已停止就调用
   `finish()` 触发 `onChange(false)`，恢复麦克风；`stop()` 会清理轮询定时器。
2. `tools/ensemble/app/server.py` 只要有任意一个引擎 `started` 就向浏览器
   发 `started` 放行音频（Vosk 先就绪时立即开始识别），`start` 消息已提前
   发给另一个引擎，后续音频仍按 WebSocket 顺序进入；health 仍要求两个引擎都
   健康。一个引擎启动失败时保留另一个继续工作，两个都断开才报错。
3. 前端继续按目标当前位置只接受正确字母；Vosk 的 partial/final 与 Moonshine
   的 final 共同参与，不需要额外的服务端判分。
4. 补充 TTS 期间的音频上下文防护：`VoiceAdapter.pause()` 丢弃连接前 prebuffer，
   避免 TTS 前的旧音频在 TTS 后才被补发；`VoiceAdapter.resume()` 在
   `AudioContext.state !== running` 时显式 `resume()`，防止某些移动浏览器在
   speechSynthesis 播放期间挂起 AudioContext 后麦克风一直不出音频。
5. 状态轮询只有在观察到 `speaking/pending=true` 后才允许判定“已停止”，
   避免浏览器瞬时报告空闲导致 TTS 播放中提前恢复麦克风、把 TTS 本身识别成答案；
   TTS 开始时 `PracticeScreen` 清空上一段语音的 utterance 去重前缀，防止
   TTS 结束后的新字母被误判为旧 utterance 的重复前缀而忽略。

## 验证

- `tests/p14/voiceSpeechHook.test.js` 新增“end 丢失但 synth 已停止时状态轮询
  约 0.5 秒内复位”；
- `tests/p14/ensembleSidecar.test.js` 检查聚合服务与代理；X1 Tablet 实测
  `/ensemble/asr` `started` 约 76ms（先由 Vosk 放行），最终两个 source 均收到
  final，且 `A B C` 音频经聚合后首字母可正常进入；
- 新增单元测试验证暂停清空 prebuffer、resume 唤醒 suspended AudioContext、
  轮询不会在未观察到 speaking 时提前复位、TTS 开始时清空 utterance 去重前缀；
- 门禁：`p14 gate 440 passed`。

## 后果

- TTS 结束后即使浏览器不触发 `end`，麦克风也能快速恢复；若极少数浏览器让
  `speaking` 一直为 true，仍由原看门狗兜底；
- 聚合启动延迟降低到 Vosk 就绪时间；Moonshine 仍接收完整音频，不因提前
  放行丢音；
- Vosk 第一个字母结果可先于 Moonshine 进入，两个引擎继续互补。
