# ADR-0062：语音字母模式改用 Vosk 受限词表

- 状态：Accepted（已合并 `main`；Vosk sidecar 已部署 tailnet `spellwell.z-core.cn`；逐字母流式规则见 ADR-0063）
- 日期：2026-12-29
- 影响条款：DESIGN §2.1 语音输入、R-VOICE-01/02/04/07/08
- 相关文件：`src/input/VoiceAdapter.js`、`src/ui/VoiceController.js`、
  `src/ui/PracticeScreen.js`、`tools/serve.mjs`、`tools/vosk/server.py`、
  `tools/vosk/vosk_service.py`、`docker-compose.yml`、`docs/VOSK_LETTERS.md`、ADR-0061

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
   - 服务端对每个会话使用 grammar = 26 个小写字母 + `[unk]`（**不包含目标词/选项**；
     早期曾加入，后因会直接解码出 `book`/`pencil` 而按 ADR-0063 移除）；
   - 一次 ASR 返回 `partial`（流式过程文本）与 `final`（VAD 结束后的稳定结果）；
   - 客户端控制台继续输出 `interim`/`final`/解析日志。
2. Vosk 服务放在 **SpellWell 本项目**的 `tools/vosk/`（独立 Python sidecar，默认端口
   8767），提供 `/vosk/asr` 与 `/vosk/health`；`docker-compose.yml` 增加 `vosk` 服务，
   SpellWell 后端通过 Compose 网络 `ws://vosk:8767/vosk/asr` 访问。**Vosk 不放进
   funASR 仓库**；FunASR 仓库仍只保留 `/asr`、`/v2/asr` 与可选语言/字母清洗改动。
3. **当前 `feat/p14-voice-vosk` 分支只保留 Vosk**：去掉 FunASR 的 legacy/v2 适配器、
   FunASR 同源代理和健康检查失败回退；Vosk 不可用时语音进入错误状态，不再尝试 `/asr`。
   原 FunASR 实现只保留在其他分支作历史参考，不在本分支运行。
4. 目标/选项词表不再进入 grammar；26 个字母与 `[unk]` 始终存在。逐字母校验规则见 ADR-0063。
5. 当前分支：
   - SpellWell：`feat/p14-voice-vosk` 已合并 `main`（从 `feat/p14-voice-input` 分出）；
   - FunASR 仓库：保留 `feat/asr-letter-options`（`main` 之前已有的语言/清洗改动），
     不包含 Vosk；Vosk 的临时分支已删除。当前分支不调用 FunASR。
6. 部署边界：`spellwell.z-core.cn`（tailnet）已部署 Compose `vosk` sidecar 并重建
   `spellwell` 后端；`wx.z-core.cn` 仍冻结在 `r14-11`，不公开暴露任何 ASR。

## 后果

- 优点：字母空间受限、同音词少、有流式 partial；模型 40MB、离线、低延迟。
- 成本/风险：本项目新增一个 Python+Vosk sidecar 镜像并放置模型（下一次构建/部署时）；
  每个会话题目变化会重建 recognizer（`set_grammar`）；儿童真实发音仍待收集验证；
  Vosk grammar 对整词/vowelSplit 的行为仍需 a—z 与更多词表样本回归；Vosk 不可用
  时语音直接报错，没有 FunASR 兜底。
- 回退：切回 `feat/p14-voice-input` 分支（保留 FunASR 实现），或部署 Vosk sidecar。

## 被否决的方案

- 只用 FunASR `/v2/asr`：2pass 中文模型对孤立英文字母仍差。
- 浏览器下载 40MB WASM 模型：会给零依赖静态站引入大资产和前端构建/加载风险。
- 在 Vosk 分支保留 FunASR 回退：实测字母效果差，所有者明确要求去掉，避免误用。
- 公网 wx 直接反代 ASR：敏感且无鉴权，仍按 `docs/WX_FUNASR_ACCESS.md` 待定。
