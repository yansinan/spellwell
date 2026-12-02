/**
 * @layer tests
 * @phase P12
 * @doc §5.3 存储层平移策略
 */

import { MemoryAdapter } from '../../src/storage/MemoryAdapter.js';
import { SyncManager, SYNC_STORAGE_KEYS } from '../../src/sync/SyncManager.js';
import { assert, assertEqual, test } from '../harness.js';

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function response(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name] ?? null },
    async text() { return JSON.stringify(body); },
  };
}

test('SyncManager：没有 token 时探测 cookie 会话，成功后切换会话模式', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  const storage = memoryStorage();
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET', credentials: options.credentials });
    if (url.endsWith('/v1/me')) return response(200, { projectId: 'proj_x', user: {}, device: {} });
    if (url.endsWith('/v1/snapshots') && (options.method ?? 'GET') === 'GET') {
      return response(404, { error: 'snapshot_not_found' });
    }
    if (url.endsWith('/v1/snapshots') && options.method === 'PUT') {
      return response(201, { revision: 1, hash: 'h', snapshot: JSON.parse(options.body).snapshot });
    }
    throw new Error(`unexpected ${url}`);
  };
  const manager = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 1000 });

  assertEqual(manager.configured, false);
  const detected = await manager.detectSession();
  assertEqual(detected, true);
  assertEqual(storage.getItem(SYNC_STORAGE_KEYS.SESSION), 'cookie');
  assertEqual(manager.configured, true);
  // cookie 会话下不保存 device token。
  assertEqual(storage.getItem(SYNC_STORAGE_KEYS.TOKEN), null);
  // 请求必须带上 same-origin，浏览器才会带上 HttpOnly cookie。
  assertEqual(calls[0].credentials, 'same-origin');
});

test('SyncManager：探测 cookie 会话失败时保持未配置', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  const storage = memoryStorage();
  const manager = new SyncManager({
    adapter,
    storage,
    timeoutMs: 50,
    fetchImpl: async () => { throw new Error('network down'); },
  });
  assertEqual(await manager.detectSession(), false);
  assertEqual(manager.configured, false);
  assertEqual(storage.getItem(SYNC_STORAGE_KEYS.SESSION), null);
});

test('SyncManager：有 token 时不探测 cookie 会话', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  const storage = memoryStorage({ [SYNC_STORAGE_KEYS.TOKEN]: 'dev_abc' });
  let called = false;
  const manager = new SyncManager({
    adapter,
    storage,
    timeoutMs: 50,
    fetchImpl: async () => { called = true; return response(200, {}); },
  });
  assertEqual(manager.configured, true);
  assertEqual(await manager.detectSession(), false);
  assertEqual(called, false);
});
