/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * buildExamQueue：范围外不出现、不补 padding、plan 标成 exam。
 */

import { readFile } from 'node:fs/promises';
import { MemoryAdapter } from '../../src/storage/MemoryAdapter.js';
import { WordRepository } from '../../src/repositories/WordRepository.js';
import { StateRepository } from '../../src/repositories/StateRepository.js';
import { AttemptRepository } from '../../src/repositories/AttemptRepository.js';
import { Scheduler } from '../../src/scheduler/Scheduler.js';
import { assertEqual, test } from '../harness.js';

const NOW = new Date(2026, 11, 2, 10, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

async function loadJson(name) {
  return JSON.parse(await readFile(new URL(`../../src/content/${name}.json`, import.meta.url), 'utf8'));
}

async function setup() {
  const [words, graphemes] = await Promise.all([loadJson('words'), loadJson('graphemes')]);
  const adapter = new MemoryAdapter({
    initialData: { words: words.items, graphemes: graphemes.items },
  });
  await adapter.init();
  const graphemeMap = Object.fromEntries(graphemes.items.map((item) => [item.id, item]));
  const scheduler = new Scheduler({
    wordRepository: new WordRepository(adapter),
    stateRepository: new StateRepository(adapter),
    attemptRepository: new AttemptRepository(adapter),
    graphemeMap,
    distractorPool: graphemes.items.map((item) => ({ id: item.id, text: item.text })),
    seed: 20261202,
    size: 6,
    now: () => NOW,
  });
  return { scheduler, attemptRepository: new AttemptRepository(adapter), words: words.items };
}

test('考试卷：指定词就只出这些词，不补到 6 题', async () => {
  const { scheduler, words } = await setup();
  const picked = words.slice(0, 3).map((word) => word.id);
  const specs = await scheduler.buildExamQueue({ scope: 'words', wordIds: picked });

  assertEqual(specs.length, 3);
  assertEqual(new Set(specs.map((spec) => spec.target.id)).size, 3);
  assertEqual(specs.every((spec) => picked.includes(spec.target.id)), true);
  assertEqual(specs.every((spec) => spec.params.plan.phase === 'exam'), true);
  assertEqual(specs.every((spec) => spec.params.plan.reason === 'exam'), true);
  assertEqual(specs.every((spec) => String(spec.specId).startsWith('spec.exam.')), true);
});

test('考试卷：错题考试先出考试答错的词', async () => {
  const { scheduler, attemptRepository, words } = await setup();
  const [first, second] = words.slice(0, 2).map((word) => word.id);
  for (const wordId of [first, second]) {
    await attemptRepository.record({
      specId: `spec.daily.${wordId}`,
      wordId,
      wordCorrect: false,
      timestamp: NOW.getTime() - 2 * DAY,
      sessionKind: 'exam',
    });
  }

  const specs = await scheduler.buildExamQueue({ scope: 'mistakes' });
  const ids = specs.map((spec) => spec.target.id);
  assertEqual(specs.length, 2);
  assertEqual(ids.slice(0, 2).sort().join(','), [first, second].sort().join(','));
  assertEqual(new Set(ids).size, ids.length);
});
