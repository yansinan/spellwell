/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 考试场次不允许重试；练习场次行为不变。
 */

import { PracticeSession } from '../../src/ui/PracticeSession.js';
import { loadP1Bundles, makeSpec } from '../p1/helpers.js';
import { assertEqual, assertThrows, test } from '../harness.js';

async function makeSession({ allowRetry } = {}) {
  const { bundles } = await loadP1Bundles();
  const bundle = bundles[0];
  const specs = [
    makeSpec({ word: bundle.word, typeId: 'T-SEQUENCE', seed: 1 }),
    makeSpec({ word: bundle.word, typeId: 'T-FILL', params: { blankUnitIndex: 1, distractorGraphemeIds: [] }, seed: 2 }),
  ];
  return new PracticeSession({ bundles: [bundle], specs, allowRetry });
}

test('考试会话：retry() 抛 SESSION_NO_RETRY', async () => {
  const session = await makeSession({ allowRetry: false });
  assertEqual(session.allowRetry, false);
  assertThrows(() => session.retry(), 'SESSION_NO_RETRY');
});

test('练习会话：默认允许重试', async () => {
  const session = await makeSession({});
  assertEqual(session.allowRetry, true);
  session.retry(); // 不应抛错
});
