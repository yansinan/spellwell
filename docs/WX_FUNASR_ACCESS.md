# wx.z-core.cn 访问 ASR 的安全方案

**状态**：2026-12-29 所有者批准公网发布 P14；`wx.z-core.cn` 已启用 **Vosk** 语音，
未使用 FunASR。dewfor nginx 不再反代 SpellWell；`/en`、`/vosk` 统一 302 跳转到
`https://spellwell.fa.z-core.cn`（EdgeOne→fa→X1 Tablet，`100.66.66.249:4173`），
后续只改 fa/X1；详见 ADR-0064、ADR-0068。
下文保留当时的安全讨论与历史约束。

## 1. 现状（2026-12-28 核对）

- `wx.z-core.cn`：公网 A → dewfor `47.92.106.194`；`en/` 部署为 `r14-11`
  （2026-12-24，语音输入之前）。`https://wx.z-core.cn/en/src/ui/VoiceController.js`
  与 `VoiceAdapter.js` 均为 404；`/en/src/ui/PracticeScreen.js` 不含 voice 按钮；
  `/asr`、`/health`、`/v2/asr`、`/v2/health` 没有反代，均落入静态首页 HTML。
- `spellwell.z-core.cn` / `funasr.z-core.cn`：通配 A → serverhome
  `100.66.66.203`（tailnet）；`spellwell.z-core.cn` 由 serverhome nginx 转发到
  x1tablet 的 SpellWell 后端，后端再经同源 `/asr?language=en` 访问 funasr；
  公网不可直接访问。**通配 A 必须保持 `100.66.66.203`**，不能改成 LAN IP 或为单域
  加 LAN A 记录。
- dewfor 自己在 tailnet（`100.66.66.210`），能够访问 x1tablet 的 8766/4173；
  但 `wx.z-core.cn` 本身是公网站点，任何直接加到该 nginx 的 ASR 反代都会变成公网
  可调用的 ASR 入口（且当前无应用级登录）。
- 因此“wx 上安全访问 funasr”本质上是：**要么不把 ASR 放到公网 wx 上；要么先给
  wx 增加一个可强制执行的身份/访问控制层**，后者需要新建鉴权，不是一条 nginx
  `proxy_pass` 就能安全解决。

## 2. 方案对比

### 方案 A（当前推荐）：双入口分层

- 公网 `wx.z-core.cn`：继续停留在 funasr 之前的最后一个版本，不提供语音输入，
  不加 `/asr`、`/health` 或任何 ASR 路由。
- tailnet 内的 `spellwell.z-core.cn`：提供语音输入；ASR 只在这个仅 tailnet 可达的
  入口后面。家庭成员设备安装 Tailscale 后使用这个地址。
- 不在公网暴露 FunASR；无需新增鉴权系统；`funasr` 可以继续只绑定内网/tailnet。
- 代价：公网用户没有语音；需要孩子设备加入 tailnet（如果家庭设备已经都在 tailnet，
  这通常是最简单也最安全的路径）。
- 结论：如果产品接受“语音只在家庭 tailnet 设备上使用”，这就是最终方案。

### 方案 B：公网 wx + 设备鉴权的 ASR 中继

只有在必须让**不在 tailnet 的设备**也使用 wx 语音时才考虑。浏览器仍然只连
`https://wx.z-core.cn` 同源入口，由 wx 的受控后端转发到 tailnet 的 funasr；
但所有 ASR 路由必须先通过设备级鉴权，而不是裸 `proxy_pass`。

最低安全要求：

1. **身份**：使用现有 sync 设备配对或独立的一次性配对码，给设备发
   `HttpOnly; Secure; SameSite=Lax` 会话 cookie；不把长期密钥写进静态 JS 或 URL。
   是否复用 `ss_device` cookie 需要先确认其域、有效期和吊销方式，不能想当然。
2. **路由门禁**：`/asr`、`/health`、`/v2/asr`、`/v2/health` 只允许已配对设备；
   未配对返回 401/404，不泄露后端细节。若页面静态资源公开，语音按钮也按会话状态
   隐藏，但这只是 UX，真正的门禁在后端。
3. **Origin/CSRF**：WebSocket 升级前校验 `Origin: https://wx.z-core.cn`；同源
   `wss://`，禁止 CORS 通配；cookie 设置 `SameSite`；不把 token 放查询串。
4. **资源保护**：每设备/每 IP 并发连接与请求速率限制，ASR 会话超时、音频字节上限；
   `funasr` 只接受来自 dewfor 中继（tailnet IP/ACL）的连接，不暴露公网端口。
5. **失败关闭**：中继、鉴权或 ASR 不可用时返回错误，不回退到无鉴权转发。
6. **最小化**：识别结果只经 TLS 回浏览器；日志不记录原始音频/完整拼写，只记录
   stream id、字节数、耗时和结果码。

这个方案要新增：

- 设备配对/会话签发与验证（可复用 sync 的配对机制，但先确认 cookie 域和 API）；
- wx 侧受控中继或把现有 SpellWell 后端放到 wx 可达的鉴权边界内；
- 设备吊销、限流、审计与测试（含未登录/过期/重复连接/Origin 伪造）。

在三个前提没有确定前，不应把 `/asr` 加到公网 wx：

1. 谁来签发设备身份、如何配对、如何吊销；
2. 是否允许公网设备使用 ASR，还是只允许 tailnet；
3. 现有 sync cookie 能否安全复用，还是要独立鉴权服务。

### 方案 C：把 wx 也迁到 tailnet

- 将 wx 的访问限制为 tailnet（或把 wx 入口重定向到 `spellwell.z-core.cn`），
  本质上回到方案 A，但会影响公网可访问性；且 `wx.z-core.cn` 现在是显式公网 A
  记录，是否改动需要单独决定，不能动通配 A。

### 不推荐

- 公网 wx nginx 直接 `proxy_pass http://100.66.66.249:8766`（等于公开共享 ASR，
  可被任意消耗会话/算力）；
- 页面里放固定 token 或 `?token=`（静态站无秘密）；
- 只靠 IP allowlist 讨论公网 wx（tailnet 客户端访问公网 ECS 时源地址仍是公网 IP，
  区分不了，除非让这些设备改用 `spellwell.z-core.cn`）。

## 3. 当前决定与待办

- **已执行**：wx 保持 funasr 之前的版本，不新增 ASR 路由、不运行会向 wx 发布
  P14 的部署。
- **待所有者选择**：方案 A（推荐，若家庭设备可走 tailnet）还是方案 B（若必须覆盖
  非 tailnet 的公网设备）。
- 选择 B 时，先补充 ADR（鉴权模型、cookie/配对、吊销、限流），再动 wx nginx 和
  前端；选择 A 时只需冻结 wx，并保持 `spellwell.z-core.cn` 为语音入口。
- 注意：本仓库现有 `tools/release.mjs` 仍以 dewfor 的 `wx.z-core.cn/en/` 为部署
  目标；在方案未定/未实施前不要运行它的 `deploy`/`release` 动作，避免把 P14 语音
  代码发布到公网 wx。
