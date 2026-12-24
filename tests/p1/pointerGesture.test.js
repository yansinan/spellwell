/**
 * @layer tests
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 *
 * 点击优先的手势阈值（ADR-0060）：轻微漂移仍算点击，超过阈值才进入拖拽/滚动。
 */

import { assertEqual, test } from '../harness.js';
import { isTapMovement, TAP_SLOP } from '../../src/ui/pointerGesture.js';

test('点击容差：10px 左右的手抖/笔尖漂移仍算点击', () => {
  assertEqual(TAP_SLOP >= 16, true, '容差要明显大于原来的 8px 拖拽阈值');
  assertEqual(isTapMovement(0, 0), true);
  assertEqual(isTapMovement(10, 2), true);
  assertEqual(isTapMovement(-9, 6), true);
  assertEqual(isTapMovement(12, 12), true, '欧氏距离 16.97px 仍在容差内');
  assertEqual(isTapMovement(TAP_SLOP, 0), true, '边界值算点击');
});

test('点击容差：明确拖拽/滚动超过阈值才不算点击', () => {
  assertEqual(isTapMovement(TAP_SLOP + 1, 0), false);
  assertEqual(isTapMovement(30, 0), false);
  assertEqual(isTapMovement(0, -40), false);
  assertEqual(isTapMovement(10, 0, 9), false, '可显式传更小容差');
  assertEqual(isTapMovement(Number.NaN, 0), true, '异常坐标按无位移处理');
});
