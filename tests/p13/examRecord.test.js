/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 考试记录：只写 attempts（错次仍记账），不动 wordState。
 */

import { readFile } from 'node:fs/promises';
import { MemoryAdapter } from '../../src/storage/MemoryAdapter.js';
import { WordRepository } from '../../src/repositories/WordRepository.js';
import { StateRepository, createWordState } from '../../src/repositories/StateRepository.js';
import { AttemptRepository } from '../../src/repositories/AttemptRepository.js';
import { Scheduler } from '../../src/scheduler/Scheduler.js';
import { buildExamIndex } from '../../src/scheduler/ExamPlanBuilder.js';
import { assertEqual, test } from '../harness.js';

const NOW = new Date(2026, 11, 2, 10, 0, 0);

async function loadJson(name) {
  return JSON.parse(await readFile(new URL(`../../src/content/${name}.json`, import.meta.url), 'utf8'));
}

async function setup() {
  const [words, graphemes] = await Promise.all([loadJson('words'), loadJson('graphemes')]);
  const adapter = new MemoryAdapter({ initialData: { words: words.items, graphemes: graphemes.items } });
  await adapter.init();
  const stateRepository = new StateRepository(adapter);
  const attemptRepository = new AttemptRepository(adapter);
  const scheduler = new Scheduler({
    wordRepository: new WordRepository(adapter),
    stateRepository,
    attemptRepository,
    graphemeMap: Object.fromEntries(graphemes.items.map((item) => [item.id, item])),
    distractorPool: graphemes.items.map((item) => ({ id: item.id, text: item.text })),
    seed: 20261202,
    size: 6,
    now: () => NOW,
  });
  return { scheduler, stateRepository, attemptRepository, words: words.items };
}

test('考试记录：updateState=false 只写 attempts，不动到期与状态', async () => {
  const { scheduler, stateRepository, attemptRepository, words } = await setup();
  const wordId = words[0].id;
  await stateRepository.saveWordState({
    ...createWordState(wordId),
    status: 'reviewing',
    intervalIndex: 2,
    consecutiveCorrect: 1,
    dueDate: '2026-12-05',
  });
  const before = await stateRepository.getWordState(wordId);

  await scheduler.recordAttempt({
    specId: 'spec.exam.1',
    wordId,
    wordCorrect: false,
    timestamp: NOW.getTime(),
    sessionKind: 'exam',
    sessionId: 'exm-1',
  }, { updateState: false });

  const after = await stateRepository.getWordState(wordId);
  assertEqual(after.status, before.status);
  assertEqual(after.intervalIndex, before.intervalIndex);
  assertEqual(after.consecutiveCorrect, before.consecutiveCorrect);
  assertEqual(after.dueDate, before.dueDate);
  assertEqual(after.errorProfile.length, 0);

  const attempts = await attemptRepository.all();
  assertEqual(attempts.length, 1);
  assertEqual(attempts[0].sessionKind, 'exam');
  assertEqual(attempts[0].wordCorrect, false);
});

test('考试记录：答错照样计入错次，供考试排序使用', async () => {
  const { scheduler, attemptRepository, words } = await setup();
  const wordId = words[0].id;

  for (let i = 0; i < 2; i += 1) {
    await scheduler.recordAttempt({
      specId: `spec.exam.${i}`,
      wordId,
      wordCorrect: false,
      timestamp: NOW.getTime() + i,
      sessionKind: 'exam',
    }, { updateState: false });
  }

  // 考试排序消费的是这份账本：错次 + 最近错时间。
  const index = buildExamIndex(await attemptRepository.all());
  assertEqual(index.get(wordId).wrong, 2);
  assertEqual(index.get(wordId).lastExamCorrect, false);
});

test('练习记录：默认仍然写状态（回归）', async () => {
  const { scheduler, stateRepository, words } = await setup();
  const wordId = words[0].id;
  const before = await stateRepository.getWordState(wordId);

  await scheduler.recordAttempt({
    specId: 'spec.daily.1',
    wordId,
    wordCorrect: false,
    timestamp: NOW.getTime(),
  });

  const after = await stateRepository.getWordState(wordId);
  assertEqual(after.status, 'learning');
  assertEqual(after.errorProfile.length >= before.errorProfile.length, true);
});
