/**
 * @layer tests
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 */

import { createVoiceWrongGate, VOICE_WRONG_HOLD_MS } from '../../src/ui/voiceWrongGate.js';
import { assert, assertEqual, test } from '../harness.js';

test('voiceWrongGate：首个错误保留 holdMs，期间忽略新错误，超时可显示下一个', () => {
  const timers = [];
  const gate = createVoiceWrongGate({
    holdMs: 600,
    setTimeoutImpl: (fn, ms) => {
      const timer = { fn, ms };
      timers.push(timer);
      return timer;
    },
    clearTimeoutImpl: () => {},
  });
  assertEqual(VOICE_WRONG_HOLD_MS, 600);
  assertEqual(gate.canShow(), true);
  gate.markShown();
  assertEqual(gate.canShow(), false);
  assertEqual(timers[0].ms, 600);
  timers[0].fn();
  assertEqual(gate.canShow(), true);
  gate.markShown();
  assertEqual(gate.canShow(), false);
});

test('voiceWrongGate：正确字母到来后 reset 可立即显示下一次错误', () => {
  const timers = [];
  const gate = createVoiceWrongGate({
    holdMs: 500,
    setTimeoutImpl: (fn, ms) => {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return timer;
    },
    clearTimeoutImpl: (timer) => { if (timer) timer.cancelled = true; },
  });
  gate.markShown();
  assertEqual(gate.canShow(), false);
  gate.reset();
  assertEqual(gate.canShow(), true);
  assertEqual(timers[0].cancelled, true);
  gate.dispose();
  assertEqual(gate.canShow(), true);
});
