/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 后台"需要关注"列表与考试用同一口径：掌握度低的先看，不是错次多的先看。
 */

import { buildHistoryAnalytics } from '../../src/admin/HistoryAnalytics.js';
import { assertEqual, test } from '../harness.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 2, 2, 0, 0);

const attempt = (wordId, wordCorrect, daysAgo) => ({
  specId: `spec.daily.${wordId}`,
  wordId,
  wordCorrect,
  timestamp: NOW - daysAgo * DAY,
});

test('后台关注列表：已掌握的词即使错很多次也不排第一', () => {
  const analysis = buildHistoryAnalytics({
    words: [
      { id: 'w.old', text: 'old', translation: '' },
      { id: 'w.now', text: 'now', translation: '' },
    ],
    wordStates: [
      // 历史上错过 5 次，但后来练回来了
      { wordId: 'w.old', status: 'mastered', intervalIndex: 4, consecutiveCorrect: 3, errorProfile: [], dueDate: null },
      // 最近还在学习状态，只错过 1 次
      { wordId: 'w.now', status: 'learning', intervalIndex: 0, consecutiveCorrect: 0, errorProfile: [{ unitId: 'g.a' }], lastResult: 'wrong', dueDate: '2026-12-03' },
    ],
    attempts: [
      attempt('w.old', false, 60),
      attempt('w.old', false, 59),
      attempt('w.old', false, 58),
      attempt('w.old', false, 57),
      attempt('w.old', false, 56),
      attempt('w.now', false, 1),
    ],
    now: NOW,
  });

  assertEqual(analysis.focusWords[0].wordId, 'w.now');
  assertEqual(analysis.focusWords[0].wrong, 1);
  assertEqual(analysis.focusWords[1].wordId, 'w.old');
});

test('后台关注列表：没有状态的错词（掌握度 0）排在已掌握之前', () => {
  const analysis = buildHistoryAnalytics({
    words: [
      { id: 'w.new', text: 'new', translation: '' },
      { id: 'w.done', text: 'done', translation: '' },
    ],
    wordStates: [
      { wordId: 'w.done', status: 'mastered', intervalIndex: 5, consecutiveCorrect: 3, errorProfile: [], dueDate: null },
    ],
    attempts: [
      attempt('w.new', false, 3),
      attempt('w.done', false, 30),
    ],
    now: NOW,
  });

  assertEqual(analysis.focusWords[0].wordId, 'w.new');
});
