#!/usr/bin/env node
/**
 * @layer tools
 * @doc §5.3 部署与发布
 *
 * SpellWell 一键发布：
 *   node tools/release.mjs release -m "fix: ..."   # 门禁 → 提交 → 推送 → 生产部署 → 线上校验
 *   node tools/release.mjs commit -m "fix: ..."    # 只门禁并提交
 *   node tools/release.mjs push                    # 只推送到 GitHub origin/main
 *   node tools/release.mjs deploy                  # 只部署（自动递增 r14-N）
 *
 * 环境适配：
 * - GitHub 默认尝试 HTTPS，失败后自动改用 GitHub SSH（并用 -F /dev/null 规避本机
 *   坏掉的系统 ssh_config.d 权限问题；可用 SPELLWELL_SSH_CONFIG 显式指定）。
 * - 生产部署前自动备份远端 en/ 到 ~/workspace/amberHomework/en-backup-<旧版本>-<时间>.tgz。
 * - 不使用 shell 拼接用户输入；git/ssh 参数均以数组传递。
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_HOST = 'dr@100.66.66.210';
const REMOTE_ROOT = '~/workspace/amberHomework';
const REMOTE_EN = `${REMOTE_ROOT}/en`;
const PUBLIC_URL = 'https://wx.z-core.cn/en/';
const GATE_PHASE = 'p14';

function parseArgs(argv) {
  const [action, ...rest] = argv;
  const options = {
    action: action && !action.startsWith('-') ? action : null,
    message: null,
    release: null,
    host: DEFAULT_HOST,
    remote: 'origin',
    branch: 'main',
    sshConfig: process.env.SPELLWELL_SSH_CONFIG ?? null,
    dryRun: false,
    gate: true,
  };
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--message' || arg === '-m') options.message = rest[++index] ?? null;
    else if (arg === '--release') options.release = rest[++index] ?? null;
    else if (arg === '--host') options.host = rest[++index] ?? options.host;
    else if (arg === '--remote') options.remote = rest[++index] ?? options.remote;
    else if (arg === '--branch') options.branch = rest[++index] ?? options.branch;
    else if (arg === '--ssh-config') options.sshConfig = rest[++index] ?? options.sshConfig;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--no-gate') options.gate = false;
    else throw new Error(`未知参数：${arg}`);
  }
  return options;
}

function fail(message) {
  throw new Error(message);
}

/**
 * wx.z-core.cn 公网生产冻结：P14 语音代码不得经旧发布脚本推到 dewfor。
 * 只有完成 docs/WX_FUNASR_ACCESS.md 的安全方案并显式解除冻结后才移除本守卫。
 */
function assertWxFrozen() {
  if (existsSync(resolve(root, 'src/ui/VoiceController.js'))) {
    fail('wx.z-core.cn 生产冻结在 P14 之前的版本：当前工作区含语音代码，禁止部署到公网 wx；请先确定 docs/WX_FUNASR_ACCESS.md 的安全访问方案');
  }
}

function capture(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    ...options,
  });
  if (result.error) fail(`${command} 无法执行：${result.error.message}`);
  return result;
}

function git(args, options = {}) {
  return capture('git', args, options);
}

function gitOrFail(args, label, options = {}) {
  const result = git(args, options);
  if (result.status !== 0) {
    fail(`${label}失败：\n${(result.stderr || result.stdout || '').trim()}`);
  }
  return result.stdout.trim();
}

function currentBranch() {
  return gitOrFail(['rev-parse', '--abbrev-ref', 'HEAD'], '读取当前分支');
}

function requireMain(options) {
  const branch = currentBranch();
  if (branch !== options.branch) {
    fail(`发布/推送只允许在 ${options.branch} 分支执行，当前是 ${branch}`);
  }
}

function worktreeStatus() {
  return gitOrFail(['status', '--porcelain'], '读取工作区状态');
}

function headShort() {
  return gitOrFail(['rev-parse', '--short', 'HEAD'], '读取 HEAD');
}

function runGate(options) {
  if (!options.gate) return;
  console.log(`== 门禁：node tests/runTests.js --phase=${GATE_PHASE}`);
  const result = capture('node', ['tests/runTests.js', `--phase=${GATE_PHASE}`], { stdio: 'inherit' });
  if (result.status !== 0) fail(`门禁未通过（--phase=${GATE_PHASE}），已中止`);
}

function runCommit(options) {
  const dirty = worktreeStatus();
  if (!dirty) {
    console.log('== 提交：工作区干净，没有需要提交的改动');
    return false;
  }
  if (!options.message) fail('工作区有改动，需要 -m "提交说明"');
  if (options.dryRun) {
    console.log('[dry-run] 将提交以下改动：');
    console.log(dirty);
    console.log(`[dry-run] 提交说明：${options.message}`);
    return false;
  }
  runGate(options);
  gitOrFail(['add', '-A'], 'git add');
  const result = git(['commit', '-m', options.message], { stdio: 'inherit' });
  if (result.status !== 0) fail('git commit 失败');
  console.log(`== 提交完成：${headShort()} ${options.message}`);
  return true;
}

function attemptPush(gitArgs, env) {
  return git(gitArgs, {
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
  });
}

function runPush(options) {
  requireMain(options);
  if (worktreeStatus()) fail('工作区有未提交改动，请先 commit 或运行 release');
  const remoteUrl = gitOrFail(['remote', 'get-url', options.remote], '读取 Git 远端');
  const originalArgs = [options.remote, options.branch];
  const baseEnv = {};
  if (options.dryRun) {
    console.log(`[dry-run] 将推送 ${options.remote}/${options.branch}（${remoteUrl}）`);
    return;
  }
  const basePushArgs = ['push', ...originalArgs];
  let attempt = attemptPush(basePushArgs, baseEnv);
  if (attempt.status === 0) {
    console.log(`== 推送完成：${options.remote}/${options.branch}`);
    return;
  }
  const firstError = (attempt.stderr || attempt.stdout || '').trim();

  let fallbackPushArgs = basePushArgs;
  let canUseSsh = false;
  if (/^https:\/\/github\.com\//.test(remoteUrl)) {
    fallbackPushArgs = ['-c', 'url.git@github.com:.insteadOf=https://github.com/', ...basePushArgs];
    canUseSsh = true;
  } else if (/^(git@|ssh:\/\/)/.test(remoteUrl)) {
    canUseSsh = true;
  }
  if (!canUseSsh) fail(`git push 失败：\n${firstError}`);

  if (!/^(git@|ssh:\/\/)/.test(remoteUrl)) {
    attempt = attemptPush(fallbackPushArgs, baseEnv);
    if (attempt.status === 0) {
      console.log(`== 推送完成（SSH 回退）：${options.remote}/${options.branch}`);
      return;
    }
  }
  const isolated = options.sshConfig ?? '/dev/null';
  attempt = attemptPush(fallbackPushArgs, { GIT_SSH_COMMAND: `ssh -F ${isolated}` });
  if (attempt.status === 0) {
    console.log(`== 推送完成（GitHub SSH，ssh -F ${isolated}）：${options.remote}/${options.branch}`);
    return;
  }
  const lastError = (attempt.stderr || attempt.stdout || '').trim();
  fail(`git push 失败：\nHTTPS: ${firstError}\nSSH: ${lastError}`);
}

function sshArgs(options, command) {
  return [
    ...(options.sshConfig ? ['-F', options.sshConfig] : []),
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=15',
    options.host,
    command,
  ];
}

function sshRun(options, command) {
  const result = capture('ssh', sshArgs(options, command));
  if (result.status !== 0) {
    fail(`SSH 失败（${options.host}）：\n${(result.stderr || result.stdout || '').trim()}`);
  }
  return result.stdout.trim();
}

function resolveSshConfig(options) {
  if (options.sshConfig) return;
  const probe = (extra) => capture('ssh', [
    ...extra,
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=8',
    options.host,
    'true',
  ]);
  const normal = probe([]);
  if (normal.status === 0) return;
  const isolated = probe(['-F', '/dev/null']);
  if (isolated.status === 0) {
    options.sshConfig = '/dev/null';
    console.log('== SSH：本机系统 ssh_config 不可用，自动改用 ssh -F /dev/null');
    return;
  }
  fail(`SSH 连接 ${options.host} 失败：\n${(isolated.stderr || normal.stderr || '').trim()}`);
}

function bumpRelease(release) {
  const match = /^(r\d+)-(\d+)$/.exec(release);
  if (!match) fail(`无法自动递增版本号 ${release}，请用 --release 指定`);
  return `${match[1]}-${Number(match[2]) + 1}`;
}

function readRemoteRelease(options) {
  const output = sshRun(
    options,
    `set -e; cd ${REMOTE_EN}; grep -o '<base href="/en/[^"]*/"' index.html | head -1`,
  );
  const match = /\/en\/([^/]+)\//.exec(output);
  if (!match) fail(`无法从远端 index.html 读取当前 release：${output}`);
  return match[1];
}

function backupRemote(options, currentRelease) {
  const command = [
    'set -e',
    `cd ${REMOTE_ROOT}`,
    'ts=$(date +%Y%m%d-%H%M%S)',
    `name="en-backup-${currentRelease}-$ts.tgz"`,
    'tar -czf "$name" en',
    'echo "$name"',
  ].join('; ');
  return sshRun(options, command);
}

async function verifyPublic(release) {
  const bust = Date.now();
  const pageResponse = await fetch(`${PUBLIC_URL}?t=${bust}`, {
    signal: AbortSignal.timeout(15000),
  });
  if (!pageResponse.ok) fail(`线上首页 HTTP ${pageResponse.status}`);
  const html = await pageResponse.text();
  if (!html.includes(`<base href="/en/${release}/"`)) {
    fail(`线上首页 base 不是 /en/${release}/`);
  }
  const cssResponse = await fetch(`${PUBLIC_URL}styles/practice.css?v=${release}`, {
    signal: AbortSignal.timeout(15000),
  });
  if (!cssResponse.ok) fail(`线上样式表 HTTP ${cssResponse.status}`);
  const versionedResponse = await fetch(`${PUBLIC_URL}${release}/`, {
    signal: AbortSignal.timeout(15000),
  });
  if (!versionedResponse.ok) fail(`版本化入口 /en/${release}/ HTTP ${versionedResponse.status}`);
  console.log(`== 线上校验通过：${PUBLIC_URL} → base ${release}`);
}

async function runDeploy(options) {
  requireMain(options);
  assertWxFrozen();
  resolveSshConfig(options);
  const current = readRemoteRelease(options);
  const release = options.release ?? bumpRelease(current);
  if (!/^[A-Za-z0-9._-]+$/.test(release)) fail('release 只能包含字母、数字、点、下划线、连字符');
  const backupName = `${REMOTE_ROOT}/en-backup-${current}-<时间戳>.tgz`;
  if (options.dryRun) {
    if (worktreeStatus()) console.log('[dry-run] 注意：工作区有未提交改动；实际 deploy 会要求先提交');
    console.log(`[dry-run] 线上当前 ${current}，将发布 ${release}（HEAD ${headShort()}）`);
    console.log(`[dry-run] 部署前备份到 ${backupName}`);
    console.log('[dry-run] 随后运行 tools/deploy-en.mjs 并校验线上 base/样式/版本化入口');
    return;
  }
  if (worktreeStatus()) fail('工作区有未提交改动，请先 commit；deploy 只发布已提交的 HEAD');
  runGate(options);
  console.log(`== 备份远端 en/（当前 ${current}）`);
  const backup = backupRemote(options, current);
  console.log(`   备份：${REMOTE_ROOT}/${backup}`);
  console.log(`== 部署 ${release}`);
  const deployArgs = [
    'tools/deploy-en.mjs',
    '--release', release,
    '--host', options.host,
    ...(options.sshConfig ? ['--ssh-config', options.sshConfig] : []),
  ];
  const deployed = capture('node', deployArgs, { stdio: 'inherit' });
  if (deployed.status !== 0) fail(`deploy-en 失败；远端备份保留在 ${REMOTE_ROOT}/${backup}`);
  await verifyPublic(release);
  console.log(`== 生产发布完成：${PUBLIC_URL}（base ${release}）`);
  console.log(`   回滚备份：${REMOTE_ROOT}/${backup}`);
}

async function runRelease(options) {
  requireMain(options);
  assertWxFrozen();
  if (options.dryRun) {
    console.log(`[dry-run] 目标分支 ${options.branch}，HEAD ${headShort()}`);
    if (worktreeStatus()) {
      console.log(options.message
        ? `[dry-run] 将提交工作区改动：${options.message}`
        : '[dry-run] 工作区有改动，但未提供 -m "提交说明"（实际运行会失败）');
    }
    if (options.gate) console.log(`[dry-run] 门禁：node tests/runTests.js --phase=${GATE_PHASE}`);
    console.log('[dry-run] 提交 → 推送 → 部署生产 → 校验线上');
    return;
  }
  runGate(options);
  const committed = runCommit({ ...options, gate: false });
  if (committed === false && worktreeStatus()) fail('提交未完成，工作区仍有改动');
  runPush({ ...options, dryRun: false });
  await runDeploy({ ...options, gate: false, dryRun: false });
  console.log(`\n已发布 HEAD ${headShort()}：${PUBLIC_URL}`);
}

function usage() {
  console.log(`用法：
  node tools/release.mjs release -m "提交说明" [--dry-run]   # 门禁→提交→推送→部署→校验
  node tools/release.mjs commit -m "提交说明" [--dry-run]    # 门禁并提交
  node tools/release.mjs push [--dry-run]                    # 推送 origin/main
  node tools/release.mjs deploy [--release r14-13] [--dry-run] # 备份并部署生产
选项：--no-gate --ssh-config <path> --host <ssh目标> --remote <git远端> --branch <分支>`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options.action) {
    usage();
    fail('缺少动作：release / commit / push / deploy');
  }
  if (options.action === 'release') await runRelease(options);
  else if (options.action === 'commit') runCommit(options);
  else if (options.action === 'push') runPush(options);
  else if (options.action === 'deploy') await runDeploy(options);
  else fail(`未知动作：${options.action}`);
}

main().catch((error) => {
  console.error(`\n失败：${error.message}`);
  process.exit(1);
});
