/**
 * @layer tests
 * @phase P12
 * @doc §5.3 存储层平移策略
 */

import { MemoryAdapter } from '../../src/storage/MemoryAdapter.js';
import { SyncManager } from '../../src/sync/SyncManager.js';
import { SYNC_STORAGE_KEYS } from '../../src/sync/SyncManager.js';
import { assertEqual, test } from '../harness.js';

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

test('SyncManager：无远端时推送本地快照，成功后标记 synced', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  await adapter.put('words', { id: 'w.a', text: 'a' });
  let pushed = null;
  const fetchImpl = async (url, options = {}) => {
    if (url.endsWith('/v1/snapshots') && (!options.method || options.method === 'GET')) {
      return response(404, { error: 'not_found' });
    }
    if (url.endsWith('/v1/snapshots') && options.method === 'PUT') {
      pushed = JSON.parse(options.body);
      return response(201, { revision: 1, hash: 'h', snapshot: pushed.snapshot });
    }
    throw new Error(`unexpected ${url}`);
  };
  const storage = storageWithToken();
  const manager = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 1000 });
  const result = await manager.syncOnce();
  assertEqual(result.state, 'synced');
  assertEqual(pushed.baseRevision, 0);
  assertEqual(pushed.snapshot.stores.words[0].id, 'w.a');
  assertEqual(manager.status.state, 'synced');
  assertEqual(manager.lastRevision, 1);
  assertEqual(storage.getItem(SYNC_STORAGE_KEYS.LAST_REVISION), '1');
  assertEqual(storage.getItem(SYNC_STORAGE_KEYS.PENDING), null);
});

test('SyncManager：服务不可用时保持离线且不抛错', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  const manager = new SyncManager({
    adapter,
    storage: storageWithToken(),
    timeoutMs: 50,
    fetchImpl: async () => { throw new Error('connection refused'); },
  });
  const result = await manager.syncOnce();
  assertEqual(result.state, 'offline');
  assertEqual(manager.status.state, 'offline');
});

test('SyncManager：远端没变化且无待推改动时不再整库推送', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  await adapter.put('words', { id: 'w.a', text: 'a' });
  const storage = storageWithToken();
  let serverRevision = 0;
  let puts = 0;
  let pushes = 0;
  const fetchImpl = async (url, options = {}) => {
    if (url.endsWith('/v1/snapshots') && (!options.method || options.method === 'GET')) {
      if (serverRevision === 0) return response(404, { error: 'not_found' });
      return response(200, { revision: serverRevision, snapshot: payload(serverRevision) });
    }
    if (url.endsWith('/v1/snapshots') && options.method === 'PUT') {
      serverRevision += 1;
      puts += 1;
      pushes += 1;
      return response(201, { revision: serverRevision });
    }
    throw new Error(`unexpected ${url}`);
  };
  function payload() {
    return {
      schemaVersion: 1,
      exportedAt: 'x',
      stores: {
        words: [{ id: 'w.a', text: 'a' }], graphemes: [], sentences: [], confusables: [],
        wordStates: [], graphemeStates: [], attempts: [], meta: [],
      },
    };
  }
  const manager = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 1000 });
  const first = await manager.syncOnce();
  assertEqual(first.state, 'synced');
  assertEqual(puts, 1);

  // 第二轮：远端版本 == 上次同步版本，本地没有 pending → 不导库、不推送
  const second = await manager.syncOnce();
  assertEqual(second.state, 'synced');
  assertEqual(second.changed, false);
  assertEqual(puts, 1);

  // 有本地写入（答题）时必须照常推送
  manager.markPending();
  const third = await manager.syncOnce();
  assertEqual(third.changed, true);
  assertEqual(puts, 2);
  assertEqual(pushes, 2);
});

test('SyncManager：上传超时与读取超时分开，慢上传不会被中断', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  await adapter.put('words', { id: 'w.a', text: 'a' });
  const storage = storageWithToken();

  // 模拟真实网络：PUT 需要 120ms，GET 很快；fetch 尊重 AbortSignal。
  const fetchImpl = (url, options = {}) => new Promise((resolve, reject) => {
    options.signal?.addEventListener('abort', () => {
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    });
    if (url.endsWith('/v1/snapshots') && (!options.method || options.method === 'GET')) {
      resolve(response(404, { error: 'not_found' }));
      return;
    }
    if (url.endsWith('/v1/snapshots') && options.method === 'PUT') {
      setTimeout(() => resolve(response(201, { revision: 1 })), 120);
      return;
    }
    reject(new Error(`unexpected ${url}`));
  });

  // 读超时 50ms 远小于上传耗时：旧实现会把这次上传 abort 掉（线上表现为 499）。
  const slowRead = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 50, uploadTimeoutMs: 2000 });
  assertEqual((await slowRead.syncOnce()).state, 'synced');

  // 上传超时也给得很短时，才应该判离线。
  const tightUpload = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 50, uploadTimeoutMs: 30 });
  assertEqual((await tightUpload.syncOnce()).state, 'offline');
});

test('SyncManager：首次绑定以远端为准，成功后清除标记', async () => {
  const adapter = new MemoryAdapter();
  await adapter.init();
  await adapter.put('attempts', { id: 'local', wordId: 'w.local', timestamp: 99 });
  const storage = storageWithToken();
  storage.setItem(SYNC_STORAGE_KEYS.FIRST_BIND, '1');
  const remoteSnapshot = {
    schemaVersion: 1,
    exportedAt: '2026-01-01T00:00:00Z',
    stores: {
      words: [], graphemes: [], sentences: [], confusables: [],
      wordStates: [{ wordId: 'w.a', updatedAt: '2026-01-01T00:00:00Z', intervalIndex: 2 }],
      graphemeStates: [],
      attempts: [{ id: 'remote', wordId: 'w.a', timestamp: 1 }],
      meta: [],
    },
  };
  let pushed = null;
  const fetchImpl = async (url, options = {}) => {
    if (url.endsWith('/v1/snapshots') && (!options.method || options.method === 'GET')) {
      return response(200, { revision: 1, snapshot: remoteSnapshot });
    }
    if (url.endsWith('/v1/snapshots') && options.method === 'PUT') {
      pushed = JSON.parse(options.body);
      return response(201, { revision: 2, snapshot: pushed.snapshot });
    }
    throw new Error(`unexpected ${url}`);
  };
  const manager = new SyncManager({ adapter, storage, fetchImpl, timeoutMs: 1000 });
  await manager.syncOnce();
  assertEqual(pushed.baseRevision, 1);
  assertEqual(pushed.snapshot.stores.attempts.some((item) => item.id === 'local'), false);
  assertEqual((await adapter.query('wordStates', {}))[0].intervalIndex, 2);
  assertEqual(storage.getItem(SYNC_STORAGE_KEYS.FIRST_BIND), null);
});
