/**
 * @layer tests
 * @phase P13
 * @doc §2.3 内容后台
 *
 * 后台顶栏四项，当前页有 is-active；根目录页面用另一套相对路径。
 */

import { adminNavMarkup } from '../../src/admin/nav.js';
import { assertEqual, test } from '../harness.js';

test('后台顶栏：四项，当前页高亮', () => {
  const html = adminNavMarkup('settings');
  const labels = [...html.matchAll(/>([^<>]+)<\/a>/g)].map((m) => m[1]);
  assertEqual(labels.join(','), '做题分析,学习设置,内容库,同步,返回练习');
  assertEqual((html.match(/sw-admin__nav-link/g) ?? []).length, 4);
  // 页签单独一层（可横向滚动），返回按钮在同一行的右端
  assertEqual(html.includes('sw-admin__nav-tabs'), true);
  assertEqual(html.includes('sw-admin__nav-back'), true);
  assertEqual(html.includes('返回练习'), true);
  assertEqual(html.includes('is-active'), true);
  assertEqual((html.match(/is-active/g) ?? []).length, 1);
  assertEqual(html.includes('aria-current="page"'), true);
});

test('后台顶栏：从根目录页面渲染时路径不同', () => {
  const fromAdmin = adminNavMarkup('analytics');
  const fromRoot = adminNavMarkup('analytics', { fromRoot: true });
  assertEqual(fromAdmin.includes('../../analytics.html?from=admin'), true);
  assertEqual(fromAdmin.includes('./library.html'), true);
  assertEqual(fromRoot.includes('src/admin/library.html'), true);
  assertEqual(fromRoot.includes('../../analytics.html'), false);
});
