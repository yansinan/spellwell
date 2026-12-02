/**
 * @layer tests
 * @phase P12
 * @doc §2.1 孩子端（学习模块）
 */

import { syncBadgeMarkup, syncBadgeView } from '../../src/ui/SyncStatus.js';
import { assertEqual, test } from '../harness.js';

test('页眉同步状态：五种状态各自的文案', () => {
  assertEqual(syncBadgeView({ state: 'syncing' }).text, 'Syncing');
  assertEqual(syncBadgeView({ state: 'synced', lastSyncAt: 0 }).text, 'Synced');
  assertEqual(syncBadgeView({ state: 'offline' }).text, 'Offline');
  assertEqual(syncBadgeView({ state: 'unconfigured' }).text, 'Local');
  assertEqual(syncBadgeView(null).text, 'Sync');
});

test('页眉同步状态：只画图标，文案进 title/aria-label 和隐藏文本', () => {
  const at = new Date(2026, 11, 2, 9, 5, 0).getTime();
  const view = syncBadgeView({ state: 'synced', lastSyncAt: at });
  assertEqual(view.at, '09:05');

  const html = syncBadgeMarkup({ state: 'synced', lastSyncAt: at });
  assertEqual(html.includes('data-sync-badge'), true);
  assertEqual(html.includes('data-state="synced"'), true);
  assertEqual(html.includes('<svg'), true);
  assertEqual(html.includes('sw-sync__label'), true);
  assertEqual(html.includes('aria-label="Sync: Synced 09:05"'), true);
});

test('页眉同步状态：离线不出时间、状态写进 data-state', () => {
  const html = syncBadgeMarkup({ state: 'offline', lastSyncAt: Date.now(), error: 'network' });
  assertEqual(html.includes('data-state="offline"'), true);
  assertEqual(html.includes('09:'), false);
  assertEqual(html.includes('aria-label="Sync: Offline"'), true);
});

test('页眉同步状态：每种状态都有自己的图标，不是同一个占位', () => {
  const states = ['syncing', 'synced', 'offline', 'unconfigured'];
  const paths = states.map((state) => syncBadgeMarkup({ state }));
  assertEqual(new Set(paths).size, states.length);
});
