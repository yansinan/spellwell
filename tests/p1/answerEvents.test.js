/**
 * @layer tests
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 */

import { buildAnswerEvents } from '../../src/ui/answerEvents.js';
import { assertDeepEqual, assertEqual, test } from '../harness.js';

const spec = (typeId) => ({ typeId });

test('当前答案事件：选择类题型直接使用语义事件', () => {
  const events = [{ kind: 'tap-unit', unitId: 'w.fish#0', slotIndex: 0 }];
  assertDeepEqual(buildAnswerEvents({ spec: spec('T-SEQUENCE'), events }), events);
  assertDeepEqual(buildAnswerEvents({ spec: spec('T-FILL'), events }), events);
  assertDeepEqual(buildAnswerEvents({ spec: spec('T-MATCH'), events }), events);
});

test('当前答案事件：文本输入为空时不可自动确认', () => {
  assertEqual(buildAnswerEvents({ spec: spec('T-TYPE'), events: [], inputText: '  ' }), null);
  assertEqual(buildAnswerEvents({ spec: spec('T-CLOZE'), events: [], inputText: '' }), null);
  assertEqual(buildAnswerEvents({ spec: spec('T-EDIT'), events: [], inputText: '' }), null);
});

test('当前答案事件：T-JUDGE-FIX 必须做决定，Wrong 还必须填写修正', () => {
  assertEqual(buildAnswerEvents({ spec: spec('T-JUDGE-FIX'), events: [] }), null);
  assertDeepEqual(
    buildAnswerEvents({ spec: spec('T-JUDGE-FIX'), events: [], judgeDecision: 'correct' }),
    [{ kind: 'tap-unit', unitId: 'judge:correct' }],
  );
  assertEqual(buildAnswerEvents({
    spec: spec('T-JUDGE-FIX'), events: [], judgeDecision: 'wrong', inputText: '',
  }), null);
  assertDeepEqual(
    buildAnswerEvents({
      spec: spec('T-JUDGE-FIX'), events: [], judgeDecision: 'wrong', inputText: 'fish',
    }),
    [
      { kind: 'tap-unit', unitId: 'judge:wrong' },
      { kind: 'edit', text: 'fish' },
    ],
  );
});
