/**
 * @layer tests
 * @phase P12
 * @doc §5.3 存储层平移策略
 *
 * 同步图标可点击弹出完整同步面板；配对成功后首次同步完成并整页刷新（ADR-0059）。
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SYNC_STORAGE_KEYS } from '../../src/sync/SyncManager.js';
import { pairAndSync } from '../../src/admin/SyncAdmin.js';
import { syncBadgeMarkup } from '../../src/ui/SyncStatus.js';
import { assert, assertEqual, assertMatch, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');

async function read(relativePath) {
  return readFile(path.join(root, relativePath), 'utf8');
}

function withLocalStorage(fn) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: {
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, String(value)),
      removeItem: (key) => map.delete(key),
    },
  });
  return Promise.resolve()
    .then(() => fn(map))
    .finally(() => {
      if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
      else delete globalThis.localStorage;
    });
}

test('页眉同步图标是按钮，点击语义指向同步面板', () => {
  const html = syncBadgeMarkup({ state: 'synced' });
  assert(html.startsWith('<button'), '同步图标必须是可点击的 button');
  assert(html.includes('type="button"'), '必须声明 button type');
  assert(html.includes('data-sync-action="open-panel"'), '必须带打开面板的语义标记');
  assert(html.includes('aria-haspopup="dialog"'), '要告诉辅助技术会弹出面板');
});

test('入口接线：main.js 委托同步图标点击并打开完整同步面板', async () => {
  const main = await read('main.js');
  assertMatch(main, /import \{ openSyncPanel \} from '\.\/src\/admin\/SyncAdmin\.js';/);
  assert(main.includes("closest('[data-sync-badge]')"), '必须能响应各屏重绘后的同步图标');
  assert(main.includes('openSyncPanel({'), '点击后必须打开同步面板');
});

test('同步面板：包含完整 SyncAdmin 挂载点、关闭按钮与遮罩', async () => {
  const source = await read('src/admin/SyncAdmin.js');
  assertMatch(source, /export function openSyncPanel/);
  assert(source.includes('data-sync-modal-body'), '面板主体容器');
  assert(source.includes('mountSyncAdmin(body'), '必须复用完整同步面板');
  assert(source.includes('data-sync-modal-close'), '需要关闭按钮/遮罩');
  assert(source.includes("event.key === 'Escape'"), 'Esc 可关闭');
  assert(source.includes('disposeSyncAdmin'), '关闭时清理倒计时定时器');
  const css = await read('styles/app.css');
  assertMatch(css, /\.sw-sync-modal\s*\{[^}]*position: fixed;/s);
  assertMatch(css, /\.sw-sync-modal__card\s*\{[^}]*overflow: hidden;/s);
  assertMatch(css, /\.sw-sync-modal__body\s*\{[^}]*overflow: auto;/s);
  assertMatch(css, /\.sw-sync-modal__body\s*\{[^}]*min-height: 0;/s);
});

test('配对码配对：enroll → first-bind 同步 → 整页刷新', async () => {
  await withLocalStorage(async (map) => {
    const calls = [];
    let reloads = 0;
    const result = await pairAndSync({
      pairingCode: 'ABCD-EFGH',
      deviceName: '测试设备',
      createClient: ({ baseUrl }) => ({
        enroll: async (input) => {
          calls.push({ kind: 'enroll', baseUrl, input });
          return {
            projectId: 'proj_ZRzMM2YkwEg8Q3AEDPjs_g',
            deviceToken: 'dev_new',
            device: { name: input.deviceName },
          };
        },
      }),
      manager: {
        syncOnce: async () => {
          calls.push({ kind: 'sync', firstBind: map.get(SYNC_STORAGE_KEYS.FIRST_BIND) });
          return { state: 'synced', revision: 3 };
        },
      },
      reload: () => {
        reloads += 1;
        calls.push({ kind: 'reload' });
      },
    });
    assertEqual(result.deviceToken, 'dev_new');
    assertEqual(map.get(SYNC_STORAGE_KEYS.FIRST_BIND), '1', '首次绑定标记必须设置');
    assertEqual(map.get(SYNC_STORAGE_KEYS.TOKEN), 'dev_new');
    assertEqual(JSON.stringify(calls.map((item) => item.kind)), JSON.stringify(['enroll', 'sync', 'reload']));
    assertEqual(calls[1].firstBind, '1', '同步时必须是 first-bind 远端优先');
    assertEqual(reloads, 1, '同步成功后整页刷新一次');
  });
});

test('配对码配对：首次同步失败不刷新页面，保留注册信息可重试', async () => {
  await withLocalStorage(async (map) => {
    let reloads = 0;
    let failed = null;
    try {
      await pairAndSync({
        pairingCode: 'ABCD-EFGH',
        deviceName: '测试设备',
        createClient: () => ({
          enroll: async () => ({
            projectId: 'proj_ZRzMM2YkwEg8Q3AEDPjs_g',
            deviceToken: 'dev_new',
            device: { name: '测试设备' },
          }),
        }),
        manager: { syncOnce: async () => ({ state: 'offline', revision: null }) },
        reload: () => { reloads += 1; },
      });
    } catch (error) {
      failed = error;
    }
    assert(failed instanceof Error, '同步失败要抛错给面板提示');
    assertEqual(failed.state, 'offline');
    assertEqual(reloads, 0, '同步没完成不能刷新页面');
    assertEqual(map.get(SYNC_STORAGE_KEYS.TOKEN), 'dev_new');
  });
});
