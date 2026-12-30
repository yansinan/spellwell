#!/usr/bin/env node
/**
 * @layer tools
 * @doc §5.3 存储层平移策略
 *
 * 部署英语站到 dewfor 的 /en 目录。
 *
 * 为什么需要它：
 *   站点没有构建步骤，模块 URL 不带内容指纹；nginx 即使把 js/css 设成
 *   no-cache，已经缓存了旧响应的客户端在过期前也不会重新请求。
 *   这里给三个入口 HTML 注入 `<base href="/en/<release>/">`，
 *   让整棵模块图换到新的 URL 空间，旧缓存自然失效。
 *
 * nginx 侧需要一条前缀重写（一次性配置）：
 *   location ~ ^/en/r[A-Za-z0-9._-]+/(.*)$ {
 *       root /usr/share/nginx/html/amberHomework;
 *       expires 30d;
 *       rewrite ^/en/r[A-Za-z0-9._-]+/(.*)$ /en/$1 break;
 *   }
 *
 * 用法：
 *   node tools/deploy-en.mjs --release r13-1
 *   node tools/deploy-en.mjs --release r13-1 --dry-run
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
const has = (name) => process.argv.includes(`--${name}`);

const release = arg('release');
const host = arg('host', 'dr@100.66.66.210');
const remoteDir = arg('dir', '~/workspace/amberHomework/en');
const sshConfig = arg('ssh-config', process.env.SPELLWELL_SSH_CONFIG ?? null);
const dryRun = has('dry-run');
const sshOptions = `${sshConfig ? `-F ${JSON.stringify(sshConfig)} ` : ''}-o BatchMode=yes`;

if (!release) {
  console.error('缺少 --release，例如：--release r13-1');
  process.exit(1);
}
if (!/^[A-Za-z0-9._-]+$/.test(release)) {
  console.error('release 只能包含字母、数字、点、下划线、连字符');
  process.exit(1);
}

const base = `/en/${release}/`;
function listHtml(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) listHtml(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

const work = mkdtempSync(join(tmpdir(), 'spellwell-deploy-'));
const tarball = join(tmpdir(), `spellwell-${release}.tgz`);

function run(command, label) {
  const result = spawnSync('bash', ['-lc', command], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`\n失败：${label}`);
    process.exit(result.status ?? 1);
  }
}

try {
  // 1) 只部署已提交的内容，避免把工作区里的半成品带上线
  run(
    `git archive HEAD index.html analytics.html main.js src styles migration icons manifest.webmanifest | tar -x -C ${JSON.stringify(work)}`,
    'git archive',
  );

  // 2) 注入版本化 base：
  //    - 根 index.html 没有 base，插入 /en/<release>/
  //    - 其他页面若写了绝对 base（/src/admin/ 之类）补上 /en/<release>/ 前缀
  //    - 相对 base（./）和没有 base 的跳转页原样通过，路径自带版本前缀
  for (const file of listHtml(work)) {
    let source = readFileSync(file, 'utf8');
    if (file === join(work, 'index.html')) {
      if (source.includes('<base ')) throw new Error('index.html 已有 base，脚本不再猜');
      source = source.replace(/<head>/i, `<head>\n    <base href="${base}" />`);
    } else {
      const match = source.match(/<base href="\/(?!en\/)([^"]*)" \/>/);
      if (!match) continue;
      source = source.replace(match[0], `<base href="${base}${match[1]}" />`);
    }
    // 给样式表引用加版本参数：同一个文件路径换新版号也不会命中旧缓存。
    source = source.replace(/(href=\"[^\"]+\.css)\"/g, `$1?v=${release}\"`);
    writeFileSync(file, source);
    console.log(`base → ${file.slice(work.length + 1)}`);
  }

  // 3) 打包
  run(`tar -czf ${JSON.stringify(tarball)} -C ${JSON.stringify(work)} .`, 'tar');
  if (dryRun) {
    console.log(`\n[dry-run] ${tarball}`);
    process.exit(0);
  }

  // 4) 上传并解包
  run(`scp ${sshOptions} ${JSON.stringify(tarball)} ${host}:/tmp/`, 'scp');
  // --no-overwrite-dir：归档里的 "./" 会带上 mktemp 的 0700，
  // 不保留原目录权限的话 nginx worker 会进不去（403/500）。
  run(
    `ssh ${sshOptions} ${host} 'tar --no-overwrite-dir -xzf /tmp/${`spellwell-${release}.tgz`} -C ${remoteDir}`
      + ` && chmod 755 ${remoteDir}`
      + ` && rm -f /tmp/${`spellwell-${release}.tgz`}'`,
    'ssh extract',
  );

  console.log(`\n已部署 ${release} → ${host}:${remoteDir}`);
  console.log(`验证：curl -s https://wx.z-core.cn/en/src/storage/contentImport.js | grep CONTENT_VERSION`);
  console.log(`      curl -s https://wx.z-core.cn${base}src/storage/contentImport.js | grep CONTENT_VERSION`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
