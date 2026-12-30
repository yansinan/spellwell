/**
 * @layer tests
 * @phase P12
 * @doc §5.3 存储层平移策略
 */

import { SYNC_BASE_URL, SYNC_PROJECT_ID } from '../../src/sync/config.js';
import { resolveSyncUpstream } from '../../tools/sync-upstream.mjs';
import { assertEqual, test } from '../harness.js';

test('同步固定项目：项目 ID 内置，默认走同源 /sync', () => {
  assertEqual(SYNC_PROJECT_ID, 'proj_ZRzMM2YkwEg8Q3AEDPjs_g');
  assertEqual(SYNC_BASE_URL, '/sync');
});

test('同步上游解析：显式 /sync 路径、旧域名根兼容与直连 IP', () => {
  const explicit = resolveSyncUpstream({
    syncServer: 'https://sync.z-core.cn/sync',
    pathname: '/sync/v1/snapshots',
    search: '?x=1',
  });
  assertEqual(explicit.protocol, 'https:');
  assertEqual(explicit.hostname, 'sync.z-core.cn');
  assertEqual(explicit.port, '443');
  assertEqual(explicit.path, '/sync/v1/snapshots?x=1');
  assertEqual(explicit.host, 'sync.z-core.cn');

  const legacy = resolveSyncUpstream({
    syncServer: 'https://sync.z-core.cn',
    keepPrefix: true,
    pathname: '/sync/v1/me',
  });
  assertEqual(legacy.path, '/sync/v1/me');

  const direct = resolveSyncUpstream({
    syncServer: 'http://100.66.66.210:4010',
    pathname: '/sync/v1/me',
    search: '?a=b',
  });
  assertEqual(direct.protocol, 'http:');
  assertEqual(direct.port, '4010');
  assertEqual(direct.path, '/v1/me?a=b');

  const root = resolveSyncUpstream({ syncServer: 'https://sync.z-core.cn/sync', pathname: '/sync' });
  assertEqual(root.path, '/sync/');

  const health = resolveSyncUpstream({ syncServer: 'https://sync.z-core.cn/sync', pathname: '/sync/health' });
  assertEqual(health.path, '/sync/health');
});
