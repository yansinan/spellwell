/**
 * @layer tests
 * @phase P9
 * @doc §6.2 视觉与交互规范
 */

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, assertEqual, assertMatch, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');
const html = await readFile(path.join(root, 'index.html'), 'utf8');
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.webmanifest'), 'utf8'));
const serve = await readFile(path.join(root, 'tools/serve.mjs'), 'utf8');
const deploy = await readFile(path.join(root, 'tools/deploy-en.mjs'), 'utf8');

test('PWA：iOS Safari 添加到主屏幕以 standalone 模式运行', () => {
  assertMatch(html, /<meta name="apple-mobile-web-app-capable" content="yes" \/>/);
  assertMatch(html, /<meta name="mobile-web-app-capable" content="yes" \/>/);
  assertMatch(html, /<meta name="apple-mobile-web-app-title" content="SpellWell" \/>/);
  assertMatch(html, /<link rel="manifest" href="\.\/manifest\.webmanifest" \/>/);
  assertMatch(html, /<link rel="apple-touch-icon" sizes="180x180" href="\.\/icons\/icon-180\.png" \/>/);
  assertMatch(html, /<link rel="icon" type="image\/svg\+xml" href="\.\/icons\/icon\.svg" \/>/);
  assertEqual(manifest.display, 'standalone');
  assertEqual(manifest.start_url, './');
  assertEqual(manifest.scope, './');
  assert(manifest.icons.some((icon) => icon.sizes === '192x192' && icon.type === 'image/png'));
  assert(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.type === 'image/png'));
});

test('PWA：图标文件存在且部署与静态服务包含 manifest/icons', async () => {
  for (const file of ['icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png']) {
    const info = await stat(path.join(root, 'icons', file));
    assert(info.size > 0, `${file} 不能为空`);
  }
  assertMatch(serve, /'\.webmanifest': 'application\/manifest\+json; charset=utf-8'/);
  assertMatch(deploy, /git archive HEAD index\.html analytics\.html main\.js src styles migration icons manifest\.webmanifest/);
});

test('PWA：短名称便于主屏幕识别', () => {
  assertEqual(manifest.short_name, 'SpellWell');
  assert(manifest.name.includes('SpellWell'));
  assertEqual(manifest.theme_color, '#FBFAFF');
});
