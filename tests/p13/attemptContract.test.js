/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 考试标记是可选字段：旧记录不带，校验必须继续通过。
 */

import { validateAttemptResult } from '../../src/core/contracts.js';
import { assertEqual, assertThrows, test } from '../harness.js';

const base = {
  specId: 's1',
  wordId: 'w.cat',
  wordCorrect: false,
  timestamp: 1_700_000_000_000,
};

test('attempt 契约：不带考试字段仍通过（旧数据兼容）', () => {
  assertEqual(validateAttemptResult({ ...base }), true);
});

test('attempt 契约：sessionKind 只接受 practice / exam', () => {
  assertEqual(validateAttemptResult({ ...base, sessionKind: 'practice' }), true);
  assertEqual(validateAttemptResult({ ...base, sessionKind: 'exam' }), true);
  assertThrows(
    () => validateAttemptResult({ ...base, sessionKind: 'homework' }),
    'ATTEMPT_RESULT_INVALID',
  );
});

test('attempt 契约：sessionId 必须是字符串', () => {
  assertEqual(validateAttemptResult({ ...base, sessionId: 'exm-1733-1' }), true);
  assertThrows(
    () => validateAttemptResult({ ...base, sessionId: 42 }),
    'ATTEMPT_RESULT_INVALID',
  );
});

test('attempt 契约：examScope 只接受四种范围', () => {
  for (const scope of ['mistakes', 'words', 'units', 'term']) {
    assertEqual(validateAttemptResult({ ...base, examScope: scope }), true);
  }
  assertThrows(
    () => validateAttemptResult({ ...base, examScope: 'all' }),
    'ATTEMPT_RESULT_INVALID',
  );
});
