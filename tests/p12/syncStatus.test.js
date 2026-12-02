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

test('页眉同步状态：完成后带本地时间，且状态写进 data-state', () => {
  const at = new Date(2026, 11, 2, 9, 5, 0).getTime();
  const view = syncBadgeView({ state: 'synced', lastSyncAt: at });
  assertEqual(view.at, '09:05');
  const html = syncBadgeMarkup({ state: 'synced', lastSyncAt: at });
  assertEqual(html.includes('data-sync-badge'), true);
  assertEqual(html.includes('data-state="synced"'), true);
  assertEqual(html.includes('sw-sync__at'), true);
});

test('页眉同步状态：离线不显示时间（避免误以为刚同步过）', () => {
  const html = syncBadgeMarkup({ state: 'offline', lastSyncAt: Date.now(), error: 'network' });
  assertEqual(html.includes('sw-sync__at'), false);
  assertEqual(html.includes('data-state="offline"'), true);
});
