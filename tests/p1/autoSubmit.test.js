/**
 * @layer tests
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 */

import { shouldAutoConfirm } from '../../src/ui/autoSubmit.js';
import { assertDeepEqual, assertEqual, test } from '../harness.js';

const EVENTS = Object.freeze([{ kind: 'key-text', text: 'fish' }]);

test('自动确认：只有 preview 判定正确时才允许自动提交', () => {
  let received = null;
  const correct = shouldAutoConfirm({
    preview: (events) => {
      received = events;
      return { wordCorrect: true };
    },
  }, EVENTS);

  assertEqual(correct, true);
  assertDeepEqual(received, EVENTS);
});

test('自动确认：错误答案不自动提交，留给 Check 硬判定', () => {
  const wrong = shouldAutoConfirm({ preview: () => ({ wordCorrect: false }) }, EVENTS);
  assertEqual(wrong, false);
});

test('自动确认：preview 异常时保持未提交，不误判错', () => {
  const broken = shouldAutoConfirm({
    preview: () => {
      throw new Error('judge failed');
    },
  }, EVENTS);
  assertEqual(broken, false);
});
