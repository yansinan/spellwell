/**
 * @layer tests
 * @phase P12
 * @doc §5.3 存储层平移策略
 */

import { mergeSnapshots } from '../../src/sync/mergeSnapshots.js';
import { SCHEMA_VERSION } from '../../src/storage/schema.js';
import { assertDeepEqual, assertEqual, test } from '../harness.js';

function snapshot(stores = {}) {
  return { schemaVersion: SCHEMA_VERSION, exportedAt: 'x', stores };
}

test('快照合并：attempts 并集，状态取更新时间较新者', () => {
  const local = snapshot({
    attempts: [{ id: 'a1', wordId: 'w.a', timestamp: 1 }],
    wordStates: [{ wordId: 'w.a', updatedAt: '2026-01-01T00:00:00Z', intervalIndex: 1 }],
    meta: [{ key: 'contentRevision', value: 2 }, { key: 'speedHistory', value: { items: [{ at: 2, secondsPerQuestion: 2 }] } }],
  });
  const remote = snapshot({
    attempts: [{ id: 'a1', wordId: 'w.a', timestamp: 1 }, { id: 'a2', wordId: 'w.b', timestamp: 2 }],
    wordStates: [{ wordId: 'w.a', updatedAt: '2026-01-02T00:00:00Z', intervalIndex: 3 }],
    meta: [{ key: 'contentRevision', value: 3 }, { key: 'speedHistory', value: { items: [{ at: 1, secondsPerQuestion: 3 }] } }],
  });
  const merged = mergeSnapshots(local, remote);
  assertEqual(merged.stores.attempts.length, 2);
  assertEqual(merged.stores.wordStates[0].intervalIndex, 3);
  assertEqual(merged.stores.meta.find((item) => item.key === 'contentRevision').value, 3);
  assertEqual(merged.stores.meta.find((item) => item.key === 'speedHistory').value.items.length, 2);
});

test('快照合并：contentVersion 跟着内容来源走，不取两边最大值', () => {
  const local = snapshot({
    words: [{ id: 'w.a', text: 'old' }],
    meta: [{ key: 'contentRevision', value: 0 }, { key: 'contentVersion', value: 12 }],
  });
  const remote = snapshot({
    words: [{ id: 'w.a', text: 'new' }],
    meta: [{ key: 'contentRevision', value: 0 }, { key: 'contentVersion', value: 13 }],
  });
  const merged = mergeSnapshots(local, remote);
  // 两侧 revision 相同 → 内容取本地，版本号必须也是 12，否则会出现
  // 「meta=13 但库里还是旧切分，启动时因版本相同跳过重导入」。
  assertEqual(merged.stores.words[0].text, 'old');
  assertEqual(merged.stores.meta.find((item) => item.key === 'contentVersion').value, 12);

  const newerRemote = mergeSnapshots(
    snapshot({
      words: [{ id: 'w.a', text: 'old' }],
      meta: [{ key: 'contentRevision', value: 1 }, { key: 'contentVersion', value: 12 }],
    }),
    snapshot({
      words: [{ id: 'w.a', text: 'new' }],
      meta: [{ key: 'contentRevision', value: 2 }, { key: 'contentVersion', value: 13 }],
    }),
  );
  assertEqual(newerRemote.stores.words[0].text, 'new');
  assertEqual(newerRemote.stores.meta.find((item) => item.key === 'contentVersion').value, 13);
});

test('快照合并：schema 不一致会拒绝', () => {
  let failed = false;
  try {
    mergeSnapshots(snapshot(), { schemaVersion: 999, stores: {} });
  } catch {
    failed = true;
  }
  assertEqual(failed, true);
});

test('新设备同步：本地空状态不会清空远端已有 attempts/wordStates', () => {
  const local = snapshot({
    attempts: [],
    wordStates: [],
    meta: [{ key: 'contentRevision', value: 0 }],
  });
  const remote = snapshot({
    attempts: [{ id: 'a1', wordId: 'w.a', timestamp: 1 }],
    wordStates: [{ wordId: 'w.a', updatedAt: '2026-01-01T00:00:00Z', intervalIndex: 3 }],
    meta: [{ key: 'contentRevision', value: 0 }],
  });
  const merged = mergeSnapshots(local, remote);
  assertEqual(merged.stores.attempts.length, 1);
  assertEqual(merged.stores.wordStates[0].intervalIndex, 3);
});

test('首次绑定：远端已有用户数据覆盖新设备本地数据', () => {
  const local = snapshot({
    attempts: [{ id: 'local', wordId: 'w.local', timestamp: 99 }],
    wordStates: [{ wordId: 'w.a', updatedAt: '2099-01-01T00:00:00Z', intervalIndex: 4 }],
  });
  const remote = snapshot({
    attempts: [{ id: 'remote', wordId: 'w.a', timestamp: 1 }],
    wordStates: [{ wordId: 'w.a', updatedAt: '2026-01-01T00:00:00Z', intervalIndex: 2 }],
  });
  const merged = mergeSnapshots(local, remote, { preferRemote: true });
  assertEqual(merged.stores.attempts.length, 1);
  assertEqual(merged.stores.attempts[0].id, 'remote');
  assertEqual(merged.stores.wordStates[0].intervalIndex, 2);
});
