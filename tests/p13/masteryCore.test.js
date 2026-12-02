/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * wordProgress 下沉到 core 后，ui 层必须是同一个函数，不能各算一套。
 */

import { wordProgress as coreWordProgress } from '../../src/core/mastery.js';
import { wordProgress as uiWordProgress } from '../../src/ui/masteryProgress.js';
import { assertEqual, test } from '../harness.js';

test('mastery：ui 层与 core 层是同一个 wordProgress 实现', () => {
  assertEqual(uiWordProgress === coreWordProgress, true);
});

test('mastery：搬迁后行为不变（learning / mastered / 无状态）', () => {
  assertEqual(coreWordProgress(undefined), 0);
  assertEqual(coreWordProgress({ status: 'mastered', errorProfile: [] }), 1);
  assertEqual(
    coreWordProgress({ status: 'unstarted', intervalIndex: 0, consecutiveCorrect: 0, errorProfile: [] }),
    0,
  );
  const learning = coreWordProgress({
    status: 'learning',
    intervalIndex: 0,
    consecutiveCorrect: 0,
    errorProfile: [{ unitId: 'g.a' }],
    lastResult: 'wrong',
  });
  assertEqual(learning >= 0 && learning < 0.2, true);
});
