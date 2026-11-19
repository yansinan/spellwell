/**
 * @layer tests
 * @phase P12
 * @doc §3.4 9 个题型注册表
 */

import { readFile } from 'node:fs/promises';
import { analyzeTyped } from '../../src/questionTypes/shared.js';
import { replayWrongText } from '../../src/scheduler/ErrorReplay.js';
import { buildWordSpec } from '../../src/scheduler/QuestionSpecBuilder.js';
import { MemoryAdapter } from '../../src/storage/MemoryAdapter.js';
import { WordRepository } from '../../src/repositories/WordRepository.js';
import { StateRepository } from '../../src/repositories/StateRepository.js';
import { AttemptRepository } from '../../src/repositories/AttemptRepository.js';
import { Scheduler } from '../../src/scheduler/Scheduler.js';
import { assert, assertEqual, test } from '../harness.js';

const photo = {
  id: 'w.fltrp-photo',
  text: 'photo',
  units: [
    { text: 'ph', graphemeId: 'g.ph' },
    { text: 'o', graphemeId: 'g.o' },
    { text: 't', graphemeId: 'g.t' },
    { text: 'o', graphemeId: 'g.o' },
  ],
};

const graphemes = JSON.parse(await readFile(new URL('../../src/content/graphemes.json', import.meta.url), 'utf8'));
const words = JSON.parse(await readFile(new URL('../../src/content/words.json', import.meta.url), 'utf8'));
const pool = graphemes.items.map((item) => ({ id: item.id, text: item.text }));
const map = Object.fromEntries(graphemes.items.map((item) => [item.id, item]));
const pepWords = words.items.filter((word) => (word.textbook ?? 'pep-2026') === 'pep-2026');

test('错题回放：photo 写成 phowto 记为“多打一个字母”而不是替换', () => {
  const result = analyzeTyped({ word: photo, typed: 'phowto' });
  assertEqual(result.wordCorrect, false);
  assertEqual(result.firstError.type, 'EXTRA');
  assertEqual(result.firstError.actual, 'w');
  assertEqual(replayWrongText({ word: photo, error: result.firstError }), 'phowto');
});

test('错题强化：T-EDIT 的错词就是孩子当时写错的词', () => {
  const { firstError } = analyzeTyped({ word: photo, typed: 'phowto' });
  const spec = buildWordSpec({
    word: photo,
    typeId: 'T-EDIT',
    graphemeMap: map,
    distractorPool: pool,
    seed: 7,
    specId: 'spec.test.replay.edit',
    replayError: firstError,
  });
  assertEqual(spec.params.initialText, 'phowto');
});

test('错题强化：T-JUDGE-FIX 的 claim 就是孩子当时写错的词', () => {
  const { firstError } = analyzeTyped({ word: photo, typed: 'phowto' });
  for (let seed = 0; seed < 10; seed += 1) {
    const spec = buildWordSpec({
      word: photo,
      typeId: 'T-JUDGE-FIX',
      graphemeMap: map,
      distractorPool: pool,
      seed,
      specId: `spec.test.replay.judge.${seed}`,
      replayError: firstError,
    });
    assertEqual(spec.params.claim, 'phowto');
    assertEqual(spec.params.claim === photo.text, false);
  }
});

test('错题强化：没有真实错误时只用相似组合，不拼出词表外的乱码', () => {
  const spec = buildWordSpec({
    word: photo,
    typeId: 'T-EDIT',
    graphemeMap: map,
    distractorPool: pool,
    seed: 3,
    specId: 'spec.test.replay.fallback',
  });
  const initial = String(spec.params.initialText);
  assert(initial !== photo.text, '错词不能等于正确词');
  assert(/^[a-z]+$/.test(initial), `只允许小写字母：${initial}`);
  assert(initial.startsWith('ph'), `应当保留词首组合：${initial}`);
});

test('错题强化：Scheduler.buildRepairSpec 会把本次错误带进题面', async () => {
  const adapter = new MemoryAdapter({ initialData: { words: words.items, graphemes: graphemes.items } });
  await adapter.init();
  const scheduler = new Scheduler({
    wordRepository: new WordRepository(adapter),
    stateRepository: new StateRepository(adapter),
    attemptRepository: new AttemptRepository(adapter),
    graphemeMap: map,
    distractorPool: pool,
    seed: 20261111,
    now: () => new Date(2026, 10, 11, 10),
  });
  const { firstError } = analyzeTyped({ word: photo, typed: 'phowto' });
  const spec = await scheduler.buildRepairSpec({
    wordId: photo.id,
    originalType: 'T-TYPE',
    errorType: firstError.type,
    firstError,
    seed: 'repair-test',
  });
  assertEqual(spec.typeId, 'T-EDIT');
  assertEqual(spec.params.initialText, 'phowto');
  assertEqual(spec.params.plan.reason, 'in-session-repair');
});

async function setupScheduler({ day = new Date(2026, 10, 11, 10) } = {}) {  const adapter = new MemoryAdapter({
    initialData: { words: pepWords, graphemes: graphemes.items },
  });
  await adapter.init();
  const scheduler = new Scheduler({
    wordRepository: new WordRepository(adapter),
    stateRepository: new StateRepository(adapter),
    attemptRepository: new AttemptRepository(adapter),
    graphemeMap: map,
    distractorPool: pool,
    seed: 20261111,
    now: () => day,
  });
  return { scheduler, adapter };
}

test('题量补足：到期词不足目标题量时补到目标，而不是只出 8 题', async () => {
  const { scheduler, adapter } = await setupScheduler();
  const unitWords = (await adapter.query('words', {})).filter((word) => word.unitId === 'g1-s2-u1');
  const padWords = (await adapter.query('words', {})).filter((word) => word.unitId === 'g1-s2-u2');
  assert(unitWords.length > 0 && padWords.length > 0, '需要两个都有词的单元');
  const now = new Date(2026, 10, 11, 10).toISOString();
  for (const word of unitWords) {
    await adapter.put('wordStates', {
      wordId: word.id,
      intervalIndex: 2,
      consecutiveCorrect: 2,
      lastResult: 'correct',
      errorProfile: [],
      status: 'reviewing',
      dueDate: '2026-11-11',
      updatedAt: now,
    });
  }
  for (const word of padWords) {
    await adapter.put('wordStates', {
      wordId: word.id,
      intervalIndex: 2,
      consecutiveCorrect: 2,
      lastResult: 'correct',
      errorProfile: [],
      status: 'reviewing',
      dueDate: '2099-01-01',
      updatedAt: now,
    });
  }
  const specs = await scheduler.buildDailyQueue({
    size: 20,
    units: ['g1-s2-u1', 'g1-s2-u2'],
    mode: 'review',
  });
  assert(specs.length > unitWords.length, `题量应被补足：${specs.length}`);
  const padded = specs.filter((spec) => spec.params.plan?.reason === 'padding');
  assert(padded.length > 0, '应有补足题');
  for (const spec of padded) {
    const word = await adapter.get('words', spec.target.id);
    assertEqual(word.unitId, 'g1-s2-u2');
  }
});

test('题量补足：今天已经练过的词不会当天重复补进来', async () => {
  const { scheduler, adapter } = await setupScheduler();
  const unitWords = (await adapter.query('words', {})).filter((word) => word.unitId === 'g1-s2-u1');
  const padWords = (await adapter.query('words', {})).filter((word) => word.unitId === 'g1-s2-u2');
  const now = new Date(2026, 10, 11, 10).toISOString();
  for (const word of [...unitWords, ...padWords]) {
    await adapter.put('wordStates', {
      wordId: word.id,
      intervalIndex: 2,
      consecutiveCorrect: 2,
      lastResult: 'correct',
      errorProfile: [],
      status: 'reviewing',
      dueDate: word.unitId === 'g1-s2-u1' ? '2026-11-11' : '2099-01-01',
      updatedAt: now,
    });
  }
  const practicedToday = padWords.slice(0, 2);
  for (const [index, word] of practicedToday.entries()) {
    await adapter.put('attempts', {
      id: `a.today.${index}`,
      wordId: word.id,
      wordCorrect: true,
      firstError: null,
      timestamp: new Date(2026, 10, 11, 9).getTime(),
    });
  }
  const specs = await scheduler.buildDailyQueue({
    size: 20,
    units: ['g1-s2-u1', 'g1-s2-u2'],
    mode: 'review',
  });
  const ids = new Set(specs.map((spec) => spec.target.id));
  for (const word of practicedToday) {
    assertEqual(ids.has(word.id), false);
  }
});
