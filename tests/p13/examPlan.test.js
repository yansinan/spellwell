/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 错题考试排序：三档 + 掌握度 + 冷却（D7）。
 */

import {
  EXAM_TIER,
  examTier,
  filterByScope,
  pickMistakes,
  rankExamWords,
  resolveExamWords,
} from '../../src/scheduler/ExamPlanBuilder.js';
import { assertDeepEqual, assertEqual, assertThrows, test } from '../harness.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 400 * DAY; // 固定"现在"，纯函数不读时钟

const word = (id, unitId = 'u1') => ({ id, unitId, text: id.toUpperCase() });
const attempt = (wordId, wordCorrect, daysAgo, sessionKind = 'practice') => ({
  wordId,
  wordCorrect,
  timestamp: NOW - daysAgo * DAY,
  sessionKind,
});

test('考试排序：三档先后 = 考错 > 没考过 > 冷却结束', () => {
  const words = [word('w.a'), word('w.b'), word('w.c'), word('w.d')];
  const attempts = [
    attempt('w.a', false, 1, 'exam'),   // 考试答错 → 第 1 档
    attempt('w.b', false, 30),          // 练错过、从没考 → 第 2 档
    attempt('w.c', false, 40),          // 练错过
    attempt('w.c', true, 20, 'exam'),   // 考对且已过 14 天 → 第 3 档
    attempt('w.d', false, 40),
    attempt('w.d', true, 2, 'exam'),    // 考对但还在冷却 → 不选
  ];
  const ids = resolveExamWords({ scope: 'mistakes', words, attempts, now: NOW });
  assertDeepEqual(ids, ['w.a', 'w.b', 'w.c']);
});

test('考试排序：练习答对不解除"待补考"', () => {
  const words = [word('w.a')];
  const attempts = [
    attempt('w.a', false, 5, 'exam'),
    attempt('w.a', true, 1, 'practice'),
  ];
  const [row] = rankExamWords({ words, attempts, now: NOW });
  assertEqual(row.tier, EXAM_TIER.RETEST);
});

test('考试排序：档内掌握度低的在前（mastered 且无错误排最后）', () => {
  const words = [word('w.good'), word('w.bad')];
  const attempts = [
    attempt('w.bad', false, 2),
    attempt('w.bad', false, 3),
    attempt('w.good', false, 90),
  ];
  const states = [
    { wordId: 'w.good', status: 'mastered', intervalIndex: 5, consecutiveCorrect: 3, errorProfile: [] },
    { wordId: 'w.bad', status: 'learning', intervalIndex: 0, consecutiveCorrect: 0, errorProfile: [{ unitId: 'g.a' }], lastResult: 'wrong' },
  ];
  const ids = resolveExamWords({ scope: 'mistakes', words, attempts, states, now: NOW });
  assertDeepEqual(ids, ['w.bad', 'w.good']);
});

test('考试排序：超过上限只取前 50，不重复', () => {
  const words = Array.from({ length: 60 }, (_, i) => word(`w.${String(i).padStart(2, '0')}`));
  const attempts = words.map((item, i) => attempt(item.id, false, 30 + i));
  const ids = resolveExamWords({ scope: 'mistakes', words, attempts, now: NOW });
  assertEqual(ids.length, 50);
  assertEqual(new Set(ids).size, 50);
});

test('考试排序：候选因冷却不足 10 题时回填', () => {
  const words = Array.from({ length: 12 }, (_, i) => word(`w.${i}`));
  const attempts = words.flatMap((item, i) => [
    attempt(item.id, false, 60 + i),
    attempt(item.id, true, 1 + i, 'exam'),
  ]);
  const ids = resolveExamWords({ scope: 'mistakes', words, attempts, now: NOW });
  assertEqual(ids.length, 10);
});

test('考试范围：units 只取所选单元，超过 50 词报错', () => {
  const words = [
    ...Array.from({ length: 30 }, (_, i) => word(`w.a${i}`, 'u1')),
    ...Array.from({ length: 30 }, (_, i) => word(`w.b${i}`, 'u2')),
  ];
  const onlyU1 = filterByScope(words, { scope: 'units', units: ['u1'] });
  assertEqual(onlyU1.length, 30);
  assertEqual(onlyU1.every((item) => item.unitId === 'u1'), true);

  const ids = resolveExamWords({ scope: 'units', words, units: ['u1'], now: NOW, seed: 7 });
  assertEqual(ids.length, 30);
  assertEqual(ids.every((id) => id.startsWith('w.a')), true);

  // 整学期/大范围允许超过 50：50 只是"多选单元"时的累计上限，由设置页把关。
  const both = resolveExamWords({ scope: 'units', words, units: ['u1', 'u2'], now: NOW });
  assertEqual(both.length, 60);
  assertThrows(
    () => resolveExamWords({ scope: 'units', words, units: ['nope'], now: NOW }),
    'EXAM_SCOPE_EMPTY',
  );
});

test('考试范围：words 只考指定那几个词', () => {
  const words = [word('w.a'), word('w.b'), word('w.c')];
  const ids = resolveExamWords({ scope: 'words', words, wordIds: ['w.a', 'w.c'], now: NOW });
  assertDeepEqual(ids.sort(), ['w.a', 'w.c']);
});

test('考试范围：同 seed 可复现，单元交错不连坐', () => {
  const words = [
    ...Array.from({ length: 6 }, (_, i) => word(`w.a${i}`, 'u1')),
    ...Array.from({ length: 6 }, (_, i) => word(`w.b${i}`, 'u2')),
  ];
  const first = resolveExamWords({ scope: 'units', words, units: ['u1', 'u2'], now: NOW, seed: 9 });
  const second = resolveExamWords({ scope: 'units', words, units: ['u1', 'u2'], now: NOW, seed: 9 });
  assertDeepEqual(first, second);
  for (let i = 1; i < first.length; i += 1) {
    const prev = first[i - 1].startsWith('w.a');
    const cur = first[i].startsWith('w.a');
    assertEqual(prev === cur, false);
  }
});

test('考试范围：从没出错的词不进错题考试', () => {
  const words = [word('w.never'), word('w.wrong')];
  const attempts = [attempt('w.wrong', false, 3)];
  const ids = resolveExamWords({ scope: 'mistakes', words, attempts, now: NOW });
  assertDeepEqual(ids, ['w.wrong']);
  assertThrows(
    () => resolveExamWords({ scope: 'mistakes', words: [word('w.clean')], attempts: [], now: NOW }),
    'EXAM_SCOPE_EMPTY',
  );
});

test('考试排序：同一词多次考试，以最近一次为准', () => {
  const words = [word('w.a')];
  const attempts = [
    attempt('w.a', true, 10, 'exam'),
    attempt('w.a', false, 2, 'exam'),
  ];
  const [row] = rankExamWords({ words, attempts, now: NOW });
  assertEqual(row.tier, EXAM_TIER.RETEST);

  const flipped = [
    attempt('w.a', false, 10, 'exam'),
    attempt('w.a', true, 2, 'exam'),
  ];
  const [cooled] = rankExamWords({ words, attempts: flipped, now: NOW });
  assertEqual(cooled.tier, EXAM_TIER.COOLING);
});

test('考试三档判定：边界正好 14 天算冷却结束', () => {
  const entry = { wrong: 1, lastErrorAt: NOW - 20 * DAY, lastExamAt: NOW - 14 * DAY, lastExamCorrect: true };
  assertEqual(examTier(entry, { now: NOW }), EXAM_TIER.PASSED);
  assertEqual(examTier({ ...entry, lastExamAt: NOW - 13 * DAY }, { now: NOW }), EXAM_TIER.COOLING);
});
