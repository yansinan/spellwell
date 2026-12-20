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
  isInteractiveTap,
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

function touchEvent({ touches = [], changed = [], time = 0, target = null } = {}) {
  return {
    touches,
    changedTouches: changed,
    timeStamp: time,
    target,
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

test('控件判定：按钮/输入等交互元素不吞第二击的 click', () => {
  const button = { closest: (selector) => (selector.includes('button') ? { tagName: 'BUTTON' } : null) };
  const background = { closest: () => null };
  assertEqual(isInteractiveTap(button), true);
  assertEqual(isInteractiveTap(background), false);
  assertEqual(isInteractiveTap(null), false);
  assertEqual(isInteractiveTap({}), false);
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

  detach();
  assertEqual(target.count(), 0);
  assertEqual(view.count(), 0);
});

/** 一次真实轻点必须是 touchstart + touchend 成对出现。 */
function tap(target, x, y, time, eventTarget = null) {
  target.dispatch('touchstart', touchEvent({ touches: [point(x, y)], time }));
  const end = touchEvent({ changed: [point(x, y)], time: time + 40, target: eventTarget });
  target.dispatch('touchend', end);
  return end;
}

test('双击守卫：真实 start/end 序列，拖动与捏合不算轻点', () => {
  const target = new FakeTarget();
  const view = new FakeTarget();
  const detach = installViewportLock({ target, view });

  const first = tap(target, 40, 60, 1000);
  assertEqual(first.prevented, false, '第一次轻点不能挡');
  const second = tap(target, 42, 61, 1120);
  assertEqual(second.prevented, true, '第二次轻点要挡（回归：touchstart 不能清掉上一击）');
  const third = tap(target, 42, 61, 1180);
  assertEqual(third.prevented, false, '一次双击只挡一次');

  // 拖动过的手指不能当成双击的前一半
  target.dispatch('touchstart', touchEvent({ touches: [point(10, 10)], time: 2000 }));
  target.dispatch('touchmove', touchEvent({ touches: [point(10, 200)], time: 2030 }));
  const dragged = touchEvent({ changed: [point(10, 200)], time: 2060 });
  target.dispatch('touchend', dragged);
  assertEqual(dragged.prevented, false, '拖动结束不是轻点');
  const afterDrag = tap(target, 10, 200, 2120);
  assertEqual(afterDrag.prevented, false, '滚动后紧接着的单点不算双击');

  // 捏合结束也不能留下“上一击”
  target.dispatch('touchstart', touchEvent({ touches: [point(100, 100), point(200, 100)], time: 3000 }));
  target.dispatch('touchend', touchEvent({ touches: [point(200, 100)], changed: [point(100, 100)], time: 3040 }));
  const pinchEnd = touchEvent({ changed: [point(200, 100)], time: 3080 });
  target.dispatch('touchend', pinchEnd);
  assertEqual(pinchEnd.prevented, false, '捏合结束不是双击');
  const afterPinch = tap(target, 100, 100, 3120);
  assertEqual(afterPinch.prevented, false, '捏合后单点不算双击');

  // 捏合结束后双击守卫仍然工作
  tap(target, 50, 50, 4000);
  const afterPinchDouble = tap(target, 50, 50, 4100);
  assertEqual(afterPinchDouble.prevented, true, '捏合后双击仍然要挡');

  detach();
});

test('双击守卫：按钮上的第二击保留 click，背景上的照旧吞掉', () => {
  const target = new FakeTarget();
  const view = new FakeTarget();
  const detach = installViewportLock({ target, view });
  const button = { closest: () => ({ tagName: 'BUTTON' }) };
  const background = { closest: () => null };

  tap(target, 10, 10, 1000, button);
  const onButton = tap(target, 10, 10, 1100, button);
  assertEqual(onButton.prevented, false, '同一按钮快速连点不能被吞掉');

  tap(target, 20, 20, 2000, background);
  const onBackground = tap(target, 20, 20, 2100, background);
  assertEqual(onBackground.prevented, true, '背景双击仍要挡，防缩放');

  detach();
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

test('样式：视口锁只在触屏（粗指针）设备生效，PC 浏览器滚动不受影响', async () => {
  const css = await read('styles/app.css');
  const media = css.indexOf('@media (hover: none) and (pointer: coarse)');
  const kiosk = css.indexOf('html.sw-kiosk,');
  assert(media >= 0, 'kiosk 样式必须包在触屏媒体查询里');
  assert(kiosk > media, '视口锁规则必须在媒体查询内部，不能无条件作用于桌面');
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
