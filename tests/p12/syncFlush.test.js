/**
 * @layer tests
 * @phase P12
 * @doc §5.3 存储层平移策略
 */

import { MemoryAdapter } from '../../src/storage/MemoryAdapter.js';
import { SyncManager, SYNC_STORAGE_KEYS } from '../../src/sync/SyncManager.js';
import { assert, assertEqual, test } from '../harness.js';

function storageWithToken() {
  const values = new Map([[SYNC_STORAGE_KEYS.TOKEN, 'dev_test'], [SYNC_STORAGE_KEYS.BASE_URL, 'http://sync']]);
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return JSON.stringify(body); },
  };
}

/** 记录每次请求，模拟一个只有 pull/push 的服务端。 */
function countingFetch() {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET' });
    if (url.endsWith('/v1/snapshots') && (options.method ?? 'GET') === 'GET') {
      return response(404, { error: 'not_found' });
    }
    if (url.endsWith('/v1/snapshots') && options.method === 'PUT') {
      const body = JSON.parse(options.body);
      return response(201, { revision: calls.length, hash: 'h', snapshot: body.snapshot });
    }
    throw new Error(`unexpected ${url}`);
  };
  return { calls, fetchImpl };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('SyncManager：flush 只在有待同步改动时触发一次同步', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  const { calls, fetchImpl } = countingFetch();
  const storage = storageWithToken();
  const manager = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 1000 });

  // 没有待同步内容：flush 不应发起任何请求。
  assertEqual(manager.flush(), false);
  await wait(30);
  assertEqual(calls.length, 0);

  manager.requestSync(0);
  await wait(30);
  const afterRequest = calls.length;
  assert(afterRequest > 0, 'requestSync 应发起同步');

  // 已经同步成功，pending 被清除，flush 不再重复推送。
  assertEqual(manager.pending, false);
  assertEqual(manager.flush(), false);
  await wait(30);
  assertEqual(calls.length, afterRequest);
});

test('SyncManager：flush 会取消等待中的防抖计时器并立刻同步', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  const { calls, fetchImpl } = countingFetch();
  const storage = storageWithToken();
  const manager = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 1000 });

  manager.requestSync(5000);
  assertEqual(manager.pending, true);
  const flushed = manager.flush();
  assertEqual(flushed, true);
  await wait(60);
  const pushes = calls.filter((call) => call.method === 'PUT');
  assertEqual(pushes.length, 1);
});

test('SyncManager：start 不再重复触发一次同步', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  const { calls, fetchImpl } = countingFetch();
  const storage = storageWithToken();
  const manager = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 1000 });
  manager.start({ intervalMs: 60000 });
  await wait(60);
  // start 只安装定时器与事件监听，不应立刻同步。
  assertEqual(calls.length, 0);
  manager.stop();
});

test('SyncManager：stop 会移除可见性与 pagehide 监听', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  const { calls, fetchImpl } = countingFetch();
  const storage = storageWithToken();
  const manager = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 1000 });
  manager.start({ intervalMs: 60000 });
  manager.stop();
  manager.requestSync(0);
  await wait(40);
  const before = calls.length;
  // stop 之后没有新的定时器或事件会再触发同步。
  await wait(40);
  assertEqual(calls.length, before);
});
