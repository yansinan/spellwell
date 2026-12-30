/**
 * @layer tests
 * @phase P12
 * @doc §2.1 孩子端（学习模块）
 */

import { readFile } from 'node:fs/promises';
import { MemoryAdapter } from '../../src/storage/MemoryAdapter.js';
import { WordRepository } from '../../src/repositories/WordRepository.js';
import { StateRepository } from '../../src/repositories/StateRepository.js';
import { AttemptRepository } from '../../src/repositories/AttemptRepository.js';
import { Scheduler } from '../../src/scheduler/Scheduler.js';
import { selectAutoUnits } from '../../src/ui/unitProgress.js';
import { NEW_WORDS_BY_MODE, newWordsPerPractice } from '../../src/core/practiceLimits.js';
import { assert, assertEqual, test } from '../harness.js';

const words = JSON.parse(await readFile(new URL('../../src/content/words.json', import.meta.url), 'utf8'));
const graphemes = JSON.parse(await readFile(new URL('../../src/content/graphemes.json', import.meta.url), 'utf8'));
const pepWords = words.items.filter((word) => (word.textbook ?? 'pep-2026') === 'pep-2026');
const map = Object.fromEntries(graphemes.items.map((item) => [item.id, item]));
const pool = graphemes.items.map((item) => ({ id: item.id, text: item.text }));
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 10, 11, 10);

async function setup() {
  const adapter = new MemoryAdapter({ initialData: { words: pepWords, graphemes: graphemes.items } });
  await adapter.init();
  const scheduler = new Scheduler({
    wordRepository: new WordRepository(adapter),
    stateRepository: new StateRepository(adapter),
    attemptRepository: new AttemptRepository(adapter),
    graphemeMap: map,
    distractorPool: pool,
    seed: 20261111,
    now: () => NOW,
  });
  return { scheduler, adapter };
}

async function markReviewing(adapter, unitId, dueDate, filter = () => true) {
  const unitWords = (await adapter.query('words', {}))
    .filter((word) => word.unitId === unitId)
    .filter((word, index) => filter(word, index));
  for (const word of unitWords) {
    await adapter.put('wordStates', {
      wordId: word.id,
      intervalIndex: 2,
      consecutiveCorrect: 2,
      lastResult: 'correct',
      errorProfile: [],
      status: 'reviewing',
      dueDate,
      updatedAt: NOW.toISOString(),
    });
  }
  return unitWords;
}

test('新词上限：简单模式 4、挑战模式 8，设置可覆盖', () => {
  assertEqual(NEW_WORDS_BY_MODE.review, 4);
  assertEqual(NEW_WORDS_BY_MODE.effort, 8);
  assertEqual(newWordsPerPractice('review'), 4);
  assertEqual(newWordsPerPractice('effort'), 8);
  assertEqual(newWordsPerPractice('review', { newWordsByMode: { review: 6 } }), 6);
  assertEqual(newWordsPerPractice('review', { newWordsByMode: { review: 99 } }), 4);
});

test('新词上限：复习不足目标题量时按挑战上限补新词', async () => {
  const { scheduler, adapter } = await setup();
  await markReviewing(adapter, 'g1-s2-u1', '2026-11-11', (word, index) => index < 3);
  const review = await scheduler.buildDailyQueue({ size: 20, units: ['g1-s2-u1'], mode: 'review' });
  assertEqual(review.filter((spec) => spec.params.plan.phase === 'new').length, 8);
});

test('新词上限：复习缺口小时，简单模式按正确率给 0..4 个新词', async () => {
  const { scheduler, adapter } = await setup();
  await markReviewing(adapter, 'g1-s2-u1', '2026-11-11');
  await markReviewing(adapter, 'g1-s2-u2', '2026-11-11', (word, index) => index < 4);
  for (let index = 0; index < 20; index += 1) {
    await adapter.put('attempts', {
      id: `a.good.${index}`,
      wordId: 'w.book',
      wordCorrect: true,
      firstError: null,
      timestamp: NOW.getTime() - index * 1000,
    });
  }
  const specs = await scheduler.buildDailyQueue({
    size: 20,
    units: ['g1-s2-u1', 'g1-s2-u2', 'g1-s2-u3'],
    mode: 'review',
    newWordLimit: 4,
  });
  assertEqual(specs.filter((spec) => spec.params.plan.phase === 'new').length, 4);
});

test('新词上限：复习缺口小且最近答得差时，不推新词', async () => {
  const { scheduler, adapter } = await setup();
  await markReviewing(adapter, 'g1-s2-u1', '2026-11-11');
  await markReviewing(adapter, 'g1-s2-u2', '2026-11-11', (word, index) => index < 4);
  for (let index = 0; index < 20; index += 1) {
    await adapter.put('attempts', {
      id: `a.bad.${index}`,
      wordId: 'w.book',
      wordCorrect: false,
      firstError: { type: 'OMISSION', unitKind: 'grapheme', unitId: 'g.o', position: 1, expected: 'o', actual: '' },
      timestamp: NOW.getTime() - index * 1000,
    });
  }
  const specs = await scheduler.buildDailyQueue({
    size: 20,
    units: ['g1-s2-u1', 'g1-s2-u2', 'g1-s2-u3'],
    mode: 'review',
    newWordLimit: 4,
  });
  assertEqual(specs.filter((spec) => spec.params.plan.phase === 'new').length, 0);
});

test('新词上限：纯新词轮次按目标题量出题，而不是只剩 4 题', async () => {
  const { scheduler } = await setup();
  const specs = await scheduler.buildDailyQueue({ size: 20, units: ['g1-s2-u1'], mode: 'review' });
  assertEqual(specs.filter((spec) => spec.params.plan.phase === 'new').length, 11);
});

test('跨单元补足：所选单元不够时，用其它已学单元的词补到目标题量', async () => {
  const { scheduler, adapter } = await setup();
  const dueWords = await markReviewing(adapter, 'g1-s2-u1', '2026-11-11');
  await markReviewing(adapter, 'g1-s2-u2', '2099-01-01');
  const specs = await scheduler.buildDailyQueue({ size: 20, units: ['g1-s2-u1'], mode: 'review' });
  assertEqual(specs.length, 20);
  const padded = specs.filter((spec) => spec.params.plan?.reason === 'padding');
  assert(padded.length > 0, '应有跨单元补足题');
  for (const spec of padded) {
    const word = await adapter.get('words', spec.target.id);
    assertEqual(word.unitId, 'g1-s2-u2');
  }
  assertEqual(specs.some((spec) => spec.target.id === dueWords[0].id), true);
});

test('自动选单元：今日题量不足时练习前自动带上下一个新单元', () => {
  const units = [
    { id: 'g1-s1-u1', grade: 1, term: '上', unit: 1, count: 8, practiced: 8, completed: true, mastered: false, dueCount: 3 },
    { id: 'g1-s1-u2', grade: 1, term: '上', unit: 2, count: 8, practiced: 0, completed: false, mastered: false, dueCount: 0 },
    { id: 'g1-s1-u3', grade: 1, term: '上', unit: 3, count: 8, practiced: 0, completed: false, mastered: false, dueCount: 0 },
  ];
  const short = selectAutoUnits(units, 20, { newWordLimit: 4 });
  // 3 个到期词 + 最多 8 个新词 = 11 < 20 → 自动加入下一个新单元
  assertEqual(short.selected.map((unit) => unit.id).includes('g1-s1-u2'), true);
  assertEqual(short.available, 11);
  assertEqual(short.selected.filter((unit) => unit.practiced === 0).length, 1);

  const busy = { ...units[0], count: 20, practiced: 20, dueCount: 18 };
  const plenty = selectAutoUnits([busy, ...units.slice(1)], 20, { newWordLimit: 4 });
  // 未掌握单元已有 20 个词（达到目标题量），不再加新单元
  assertEqual(plenty.selected.some((unit) => unit.id === 'g1-s1-u2'), false);
});

test('自动选单元：没有到期词但复习单元还在，也会推进下一个新单元', () => {
  const units = [
    { id: 'g1-s1-u1', grade: 1, term: '上', unit: 1, count: 8, practiced: 8, completed: true, mastered: false, dueCount: 0 },
    { id: 'g1-s1-u2', grade: 1, term: '上', unit: 2, count: 8, practiced: 0, completed: false, mastered: false, dueCount: 0 },
  ];
  const result = selectAutoUnits(units, 20, { newWordLimit: 4 });
  assertEqual(result.selected.map((unit) => unit.id).includes('g1-s1-u2'), true);
  assertEqual(result.dueWords, 0);
});
