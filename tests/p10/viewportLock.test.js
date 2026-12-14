/**
 * @layer tests
 * @phase P10
 * @doc §6.2 视觉与交互规范
 *
 * 儿童学习端视口锁（ADR-0058）：缩放/拖动入口都挡住，纵向滚动保留。
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  installViewportLock,
  isDoubleTapZoom,
  isPinchTouch,
  unlockViewport,
} from '../../src/ui/viewportLock.js';
import { assert, assertDeepEqual, assertEqual, assertMatch, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');

async function read(relativePath) {
  return readFile(path.join(root, relativePath), 'utf8');
}

class FakeTarget {
  constructor() {
    this.listeners = new Map();
  }

  addEventListener(type, fn, options) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push({ fn, options });
  }

  removeEventListener(type, fn) {
    const entries = this.listeners.get(type) ?? [];
    this.listeners.set(type, entries.filter((entry) => entry.fn !== fn));
  }

  dispatch(type, event) {
    for (const { fn } of this.listeners.get(type) ?? []) fn(event);
  }

  count() {
    let total = 0;
    for (const entries of this.listeners.values()) total += entries.length;
    return total;
  }
}

function touchEvent({ touches = [], changed = [], time = 0 } = {}) {
  return {
    touches,
    changedTouches: changed,
    timeStamp: time,
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
  };
}

function point(x, y) {
  return { clientX: x, clientY: y };
}

test('双击守卫：只有同一位置、320ms 内的第二击才挡', () => {
  const first = { x: 100, y: 200, time: 1000 };
  assertEqual(isDoubleTapZoom(null, first), false, '首击不能挡');
  assertEqual(isDoubleTapZoom(first, { x: 106, y: 204, time: 1180 }), true);
  assertEqual(isDoubleTapZoom(first, { x: 100, y: 200, time: 1500 }), false, '超时不算双击');
  assertEqual(isDoubleTapZoom(first, { x: 160, y: 200, time: 1180 }), false, '相距太远不算双击');
  assertEqual(isDoubleTapZoom(first, { x: 100, y: 200, time: 900 }), false, '时间倒退不挡');
});

test('捏合判定：只有两根以上手指才算', () => {
  assertEqual(isPinchTouch(undefined), false);
  assertEqual(isPinchTouch([]), false);
  assertEqual(isPinchTouch([{}]), false);
  assertEqual(isPinchTouch([{}, {}]), true);
});

test('安装守卫：触摸/手势/滚轮监听全部非 passive，卸载后清空', () => {
  const target = new FakeTarget();
  const view = new FakeTarget();
  const detach = installViewportLock({ target, view });

  for (const type of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'gestureend', 'dblclick']) {
    assert(target.listeners.has(type), `missing ${type} listener`);
    for (const entry of target.listeners.get(type)) {
      assertEqual(entry.options.passive, false, `${type} must be non-passive`);
    }
  }
  assert(view.listeners.has('wheel'));

  const pinchMove = touchEvent({ touches: [{}, {}] });
  target.dispatch('touchmove', pinchMove);
  assertEqual(pinchMove.prevented, true, '双指拖动要挡');

  const scrollMove = touchEvent({ touches: [{}] });
  target.dispatch('touchmove', scrollMove);
  assertEqual(scrollMove.prevented, false, '单指纵向滚动不能挡');

  const pinchStart = touchEvent({ touches: [{}, {}] });
  target.dispatch('touchstart', pinchStart);
  assertEqual(pinchStart.prevented, true, '双指开始就要挡');

  const gesture = touchEvent({});
  target.dispatch('gesturestart', gesture);
  assertEqual(gesture.prevented, true, 'Safari gesture 要挡');

  const ctrlWheel = { ctrlKey: true, prevented: false, preventDefault() { this.prevented = true; } };
  view.dispatch('wheel', ctrlWheel);
  assertEqual(ctrlWheel.prevented, true, '触控板捏合（Ctrl+滚轮）要挡');

  const plainWheel = { ctrlKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  view.dispatch('wheel', plainWheel);
  assertEqual(plainWheel.prevented, false, '普通滚轮不挡');

  const firstTap = touchEvent({ changed: [point(40, 60)], time: 1000 });
  target.dispatch('touchend', firstTap);
  assertEqual(firstTap.prevented, false, '单次轻点不挡');

  const secondTap = touchEvent({ changed: [point(42, 61)], time: 1120 });
  target.dispatch('touchend', secondTap);
  assertEqual(secondTap.prevented, true, '第二次轻点要挡，避免双击缩放');

  detach();
  assertEqual(target.count(), 0);
  assertEqual(view.count(), 0);
});

test('页面声明：viewport 锁缩放，html/body 带 sw-kiosk', async () => {
  const html = await read('index.html');
  assertMatch(html, /<html lang="en" class="sw-kiosk">/);
  assertMatch(html, /<body class="sw-app sw-kiosk">/);
  assertMatch(html, /maximum-scale=1/);
  assertMatch(html, /user-scalable=no/);
});

test('样式：pan-y + overscroll 锁住缩放与整页拖动，输入框仍可选中', async () => {
  const css = await read('styles/app.css');
  assertMatch(css, /html\.sw-kiosk,\s*body\.sw-kiosk\s*\{[^}]*overscroll-behavior: none;/s);
  assertMatch(css, /body\.sw-kiosk\s*\{[^}]*touch-action: pan-y;/s);
  assertMatch(css, /body\.sw-kiosk\s*\{[^}]*overflow-x: clip;/s);
  assertMatch(css, /body\.sw-kiosk\s*\{[^}]*user-select: none;/s);
  assertMatch(css, /body\.sw-kiosk input[\s\S]*?user-select: text;/);
});

test('入口：main.js 默认安装守卫，?zoom=1 走逃生口', async () => {
  const source = await read('main.js');
  assertMatch(source, /import \{ installViewportLock, unlockViewport \} from '\.\/src\/ui\/viewportLock\.js';/);
  assertMatch(source, /if \(params\.get\('zoom'\) === '1'\) unlockViewport\(\);/);
  assertMatch(source, /else installViewportLock\(\);/);
});

test('逃生口：恢复 viewport meta 并移除 sw-kiosk', () => {
  const classes = new Set(['sw-kiosk']);
  const meta = { content: 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no', setAttribute(name, value) { this[name] = value; } };
  const doc = {
    documentElement: { classList: { remove: (name) => classes.delete(name) } },
    body: { classList: { remove: (name) => classes.delete(name) } },
    querySelector: (selector) => (selector === 'meta[name="viewport"]' ? meta : null),
  };
  unlockViewport(doc);
  assertDeepEqual([...classes], []);
  assertEqual(meta.content, 'width=device-width, initial-scale=1');
});