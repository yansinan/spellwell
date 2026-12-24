---
name: spellwell-release
description: 用一条命令完成 SpellWell 的测试门禁、git 提交、推送到 GitHub 与生产部署（含远端备份和线上校验）。用户要求提交、推送、上线、发版或部署生产时使用，不要手敲 ssh/scp 或逐条 git 命令。
---

# SpellWell 发布技能

适用于本仓库的提交、推送与生产发布。优先调用 `tools/release.mjs`，不要手工拼 `ssh`/`scp`/`git push` 命令。

## 发布前

- 先看 `git status --short`，确认改动范围；按 `AGENTS.md` 同步 `CHANGELOG.md` / `TRACEABILITY.md` / ADR。
- 提交说明写清对应 R-*、门禁与已知限制。
- 生产目标：`https://wx.z-core.cn/en/`（dewfor `~/workspace/amberHomework/en`）；x1tablet 的 `spellwell` 容器通过 bind mount 直接使用当前工作区。
- 通常只改动应用代码/文档；`--release` 自动递增 `r14-N`，不要手改远端 `en/index.html`。

## 一条命令

```bash
# 门禁 → 提交（-m 必填）→ 推送 GitHub → 备份 → 部署生产 → 校验线上
node tools/release.mjs release -m "fix(ui): 提交说明"

# 分步
node tools/release.mjs commit -m "fix(ui): 提交说明"   # 只跑门禁并提交
node tools/release.mjs push                           # 只推送 origin/main
node tools/release.mjs deploy                         # 只部署（自动递增版本）
node tools/release.mjs deploy --release r14-13        # 指定版本
node tools/release.mjs release -m "..." --dry-run     # 只演练，不改动
```

## 脚本行为与注意

- 门禁固定跑 `node tests/runTests.js --phase=p13`；失败会阻止提交/部署。可用 `--no-gate` 跳过（不建议）。
- `commit` 使用 `git add -A` 提交当前工作区全部改动；未提供 `-m` 且有改动时失败。
- `push` 先试 HTTPS；本机无 HTTPS 凭据时自动改用 GitHub SSH，并在需要时加 `ssh -F /dev/null` 绕过本机损坏的 `/etc/ssh/ssh_config.d` 权限问题。若 SSH 主机密钥未知，先确认 `~/.ssh/known_hosts`，或传 `--ssh-config <path>` / 设置 `SPELLWELL_SSH_CONFIG`。
- `deploy`/`release` 只允许在 `main` 分支且工作区干净时执行；部署前自动在 dewfor 生成 `en-backup-<旧版本>-<时间戳>.tgz`，随后运行 `tools/deploy-en.mjs` 并校验线上 base、`practice.css?v=<release>` 与版本化入口 `/en/<release>/`。
- 部署失败会保留远端备份路径；回滚时在 dewfor `~/workspace/amberHomework` 解压对应 `en-backup-*.tgz` 覆盖 `en/`（需用户确认后再执行）。
- 脚本不会自动改 `CHANGELOG.md` 或创建 release commit 后的文档提交；发布记录请在 `release` 前写好，或部署后单独补文档提交并运行 `push`。
- 生产发布输出以 `==` 开头；失败以非零退出码结束，不要忽略。
