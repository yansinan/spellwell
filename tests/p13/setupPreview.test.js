/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 设置页「本次练习」的数字来自真实队列（previewPractice → buildDailyQueue），
 * 这里的场景用来固定「模式 → 组成」的对应关系，避免预览与实际开练不一致。
 */

import { readFile } from 'node:fs/promises';
import { MemoryAdapter } from '../../src/storage/MemoryAdapter.js';
import { WordRepository } from '../../src/repositories/WordRepository.js';
import { StateRepository } from '../../src/repositories/StateRepository.js';
import { AttemptRepository } from '../../src/repositories/AttemptRepository.js';
import { Scheduler } from '../../src/scheduler/Scheduler.js';
import { assertEqual, test } from '../harness.js';

const words = JSON.parse(await readFile(new URL('../../src/content/words.json', import.meta.url), 'utf8'));
const graphemes = JSON.parse(await readFile(new URL('../../src/content/graphemes.json', import.meta.url), 'utf8'));
const pepWords = words.items.filter((word) => (word.textbook ?? 'pep-2026') === 'pep-2026');
const map = Object.fromEntries(graphemes.items.map((item) => [item.id, item]));
const pool = graphemes.items.map((item) => ({ id: item.id, text: item.text }));
const NOW = new Date(2026, 11, 2, 10);
const TODAY = '2026-12-02';

async function setup() {
  const adapter = new MemoryAdapter({ initialData: { words: pepWords, graphemes: graphemes.items } });
  await adapter.init();
  const scheduler = new Scheduler({
    wordRepository: new WordRepository(adapter),
    stateRepository: new StateRepository(adapter),
    attemptRepository: new AttemptRepository(adapter),
    graphemeMap: map,
    distractorPool: pool,
    seed: 20261202,
    now: () => NOW,
  });
  return { scheduler, adapter };
}

/** 把某个单元里的前 n 个词标成「今天到期」。 */
async function markDue(adapter, unitId, n) {
  const unitWords = (await adapter.query('words', {})).filter((word) => word.unitId === unitId).slice(0, n);
  for (const word of unitWords) {
    await adapter.put('wordStates', {
      wordId: word.id,
      intervalIndex: 2,
      consecutiveCorrect: 2,
      lastResult: 'correct',
      errorProfile: [],
      status: 'reviewing',
      dueDate: TODAY,
      updatedAt: NOW.toISOString(),
    });
  }
  return unitWords;
}

/** 最近 4 次里错 1 次 → 准确率 75%，落在「按正确率给新词」的区间。 */
async function seedAccuracy(adapter, wordId, total = 4, correct = 3) {
  for (let index = 0; index < total; index += 1) {
    await adapter.put('attempts', {
      id: `a.${wordId}.${index}`,
      wordId,
      wordCorrect: index < correct,
      firstError: index < correct ? null : { type: 'OMISSION', unitKind: 'grapheme', unitId: 'g.o', position: 1, expected: 'o', actual: '' },
      timestamp: NOW.getTime() - index * 1000,
    });
  }
}

const countByReason = (specs, reason) => specs
  .filter((spec) => (spec?.params?.plan?.reason ?? '') === reason).length;

test('设置页预览：复习题接近题量时，挑战模式比简单模式多给新词', async () => {
  const { scheduler, adapter } = await setup();
  // 单测单元只有 6 个词，凑够 20 题要选三个单元。
  const units = [...new Set(pepWords.map((word) => word.unitId))].slice(0, 3);
  // 目标 20 题、到期复习 16 题 → 缺口 4（< 8），新词按「模式上限 + 正确率」给。
  const due = [];
  for (const unitId of units) due.push(...await markDue(adapter, unitId, 6));
  assertEqual(due.length >= 16, true);
  await seedAccuracy(adapter, due[0].id);

  const review = await scheduler.buildDailyQueue({ size: 20, mode: 'review', units });
  const effort = await scheduler.buildDailyQueue({ size: 20, mode: 'effort', units });

  assertEqual(countByReason(effort, 'new-word') >= countByReason(review, 'new-word'), true);
  assertEqual(review.length, effort.length);
});

test('设置页预览：没有待复习词时两种模式都由题量决定（首练新单元）', async () => {
  const { scheduler } = await setup();
  const units = [...new Set(pepWords.map((word) => word.unitId))].slice(0, 4);
  const review = await scheduler.buildDailyQueue({ size: 20, mode: 'review', units });
  const effort = await scheduler.buildDailyQueue({ size: 20, mode: 'effort', units });
  assertEqual(countByReason(review, 'new-word') > 0, true);
  assertEqual(countByReason(review, 'new-word'), countByReason(effort, 'new-word'));
  assertEqual(review.length, effort.length);
});
