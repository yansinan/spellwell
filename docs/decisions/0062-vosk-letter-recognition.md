# ADR-0062：语音字母模式改用 Vosk 受限词表

- 状态：Accepted（实验分支，生产 Vosk 服务尚未部署）
- 日期：2026-12-29
- 影响条款：DESIGN §2.1 语音输入、R-VOICE-01/02/04/07/08
- 相关文件：`src/input/VoiceAdapter.js`、`src/ui/VoiceController.js`、
  `src/ui/PracticeScreen.js`、`tools/serve.mjs`、`funASR.docker/app/vosk_service.py`、
  `funASR.docker/app/server.py`、`docs/VOSK_LETTERS.md`、ADR-0061

## 背景

ADR-0061 选择 FunASR 旧 `/asr?language=en` 作为字母模式，但真实使用中：

- FunASR 旧 `/asr` 是 SenseVoice 离线识别 + VAD，几乎没有可用流式过程文本；
- 对孤立字母/字母名容易输出 `P, E, N C I L.` 之外的同音词或误识，效果不理想；
- 用户要求换成 Vosk 的 26 字母受限词表（grammar），并把当前实验放到新分支。

Vosk 本地实验（`docs/VOSK_LETTERS.md`）确认：

- 26 字母 + `[unk]` grammar 下，成人 `b/c/d` 样本从 `be/see/the` 变为 `b/c/d`；
- `PartialResult` 有真正的流式 partial 文本，final 稳定；
- 模型约 40MB，CPU 毫秒级。

## 决定

1. 字母/拼写模式的主引擎改为 **Vosk 受限词表**：
   - 服务端对每个会话使用 grammar = 26 个小写字母 + `[unk]` + 当前题目的目标词/可见选项；
   - 一次 ASR 返回 `partial`（流式过程文本）与 `final`（VAD 结束后的稳定结果）；
   - 客户端控制台继续输出 `interim`/`final`/解析日志。
2. Vosk 服务作为 **FunASR 网关的可选子能力**：新增 `/vosk/asr` 与 `/vosk/health`，
   默认 `/asr`、`/v2/asr` 行为不变；`vosk==0.3.45` 加入依赖但通过延迟导入，
   模型缺失或依赖未安装时只把 `/vosk` 标为不可用，不影响既有 FunASR 路由。
3. 浏览器默认优先 Vosk；**Vosk 健康检查失败或服务不可用时回退旧 `/asr?language=en`**，
   防止在 Vosk 服务尚未部署时把现有生产语音打断。
4. 目标/选项词表由题目决定：T-TYPE/T-CLOZE/T-EDIT 等包含目标词；T-SEQUENCE/T-FILL
   包含目标词与字母块；T-MATCH/T-JUDGE-FIX 包含可见选项；26 个字母始终存在。
5. 当前分支：
   - SpellWell：`feat/p14-voice-vosk`（从 `feat/p14-voice-input` 分出）；
   - FunASR 网关：`feat/vosk-letters`（从 `feat/asr-letter-options` 分出）。
6. 不改变部署边界：`wx.z-core.cn` 仍冻结在 `r14-11`；不公开暴露任何 ASR；
   Vosk 的部署/模型安装和 `spellwell.z-core.cn` 切换待所有者另行确认。

## 后果

- 优点：字母空间受限、同音词少、有流式 partial；模型 40MB、离线、低延迟；
  Vosk 不可用时可回退，不会让现有页面立即失效。
- 成本/风险：FunASR 镜像需加入 Vosk 依赖并放置模型（下一次构建/部署时）；
  每个会话题目变化会重建 recognizer（`set_grammar`）；儿童真实发音仍待收集验证；
  Vosk grammar 对整词/vowelSplit 的行为仍需 a—z 与更多词表样本回归。
- 回退：把 `VoiceController` 默认协议设为 `legacy` 并保留 FunASR 旧 `/asr`；
  或切回 `feat/p14-voice-input` 分支。

## 被否决的方案

- 只用 FunASR `/v2/asr`：2pass 中文模型对孤立英文字母仍差。
- 浏览器下载 40MB WASM 模型：会给零依赖静态站引入大资产和前端构建/加载风险。
- 公网 wx 直接反代 ASR：敏感且无鉴权，仍按 `docs/WX_FUNASR_ACCESS.md` 待定。
