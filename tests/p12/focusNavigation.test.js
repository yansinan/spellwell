/**
 * @layer tests
 * @phase P12
 * @doc §2.1 孩子端（学习模块）
 */

import { focusGroupOf, nextFocusKey } from '../../src/ui/focusNavigation.js';
import { assertEqual, test } from '../harness.js';

test('方向键：没有焦点控件时 → 落到第一个，← 落到最后一个', () => {
  const keys = ['tile:a', 'tile:b', 'tile:c'];
  assertEqual(nextFocusKey({ keys, currentKey: null, delta: 1 }), 'tile:a');
  assertEqual(nextFocusKey({ keys, currentKey: null, delta: -1 }), 'tile:c');
});

test('方向键：同组内左右循环', () => {
  const keys = ['match:a', 'match:b', 'match:c'];
  assertEqual(nextFocusKey({ keys, currentKey: 'match:a', delta: 1 }), 'match:b');
  assertEqual(nextFocusKey({ keys, currentKey: 'match:c', delta: 1 }), 'match:a');
  assertEqual(nextFocusKey({ keys, currentKey: 'match:a', delta: -1 }), 'match:c');
});

test('方向键：组内只剩一个可用控件时退化为全控件循环', () => {
  const keys = ['fill:0', 'tile:g.ph', 'tile:g.o', 'tile:g.t'];
  // T-FILL 的空格组只有 1 个可聚焦元素时，不该把方向键吞掉。
  assertEqual(nextFocusKey({ keys, currentKey: 'fill:0', delta: 1 }), 'tile:g.ph');
  assertEqual(nextFocusKey({ keys, currentKey: 'fill:0', delta: -1 }), 'tile:g.t');
});

test('方向键：不同组之间不会互相污染', () => {
  const keys = ['judge:correct', 'judge:wrong'];
  assertEqual(nextFocusKey({ keys, currentKey: 'judge:correct', delta: 1 }), 'judge:wrong');
  assertEqual(focusGroupOf('judge:wrong'), 'judge');
});

test('方向键：空列表返回 null，不抛错', () => {
  assertEqual(nextFocusKey({ keys: [], currentKey: null, delta: 1 }), null);
  assertEqual(nextFocusKey({ keys: ['tile:a'], currentKey: 'unknown:x', delta: 1 }), 'tile:a');
});
