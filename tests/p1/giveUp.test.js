/**
 * @layer tests
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 */

import { readFile } from 'node:fs/promises';
import { getQuestionType } from '../../src/questionTypes/registry.js';
import { buildGiveUpEvents } from '../../src/ui/giveUp.js';
import { assert, assertEqual, test } from '../harness.js';

const words = JSON.parse(await readFile(new URL('../../src/content/words.json', import.meta.url), 'utf8'));
const graphemes = JSON.parse(await readFile(new URL('../../src/content/graphemes.json', import.meta.url), 'utf8'));
const word = words.items.find((item) => item.id === 'w.fish');
const bundle = {
  word,
  graphemes: Object.fromEntries(graphemes.items.map((item) => [item.id, item])),
};

function spec(typeId, params = {}) {
  return {
    specId: `spec.test.${typeId}`,
    typeId,
    target: { kind: 'word', id: word.id },
    focus: { kind: 'grapheme', id: 'g.sh' },
    params,
    resourceHints: {
      wordIds: [word.id],
      graphemeIds: word.units.map((unit) => unit.graphemeId),
    },
    seed: 123,
  };
}

const CASES = [
  ['T-SEQUENCE', {}],
  ['T-FILL', { blankUnitIndex: 1 }],
  ['T-TYPE', {}],
  ['T-EDIT', { initialText: 'fis' }],
  ['T-REORDER', {}],
  ['T-SEGMENT', {}],
  ['T-MATCH', {
    options: [
      { wordId: 'w.fish', text: 'fish', correct: true },
      { wordId: 'w.dish', text: 'dish', correct: false },
    ],
  }],
  ['T-JUDGE-FIX', { claim: 'fis' }],
  ['T-CLOZE', { sentence: 'A fish can swim.' }],
];

for (const [typeId, params] of CASES) {
  test(`Don't know：${typeId} 的放弃事件必定判错`, () => {
    const questionSpec = spec(typeId, params);
    const { build, judge } = getQuestionType(typeId);
    const renderModel = build(questionSpec, bundle);
    const events = buildGiveUpEvents({ spec: questionSpec, renderModel, bundle });
    const result = judge({ spec: questionSpec, renderModel, events, bundle, now: 1 });
    assertEqual(result.wordCorrect, false);
  });
}

test("Don't know：T-JUDGE-FIX 在 claim 正确时也判错", () => {
  const questionSpec = spec('T-JUDGE-FIX', { claim: 'fish' });
  const { build, judge } = getQuestionType('T-JUDGE-FIX');
  const renderModel = build(questionSpec, bundle);
  const events = buildGiveUpEvents({ spec: questionSpec, renderModel, bundle });
  const result = judge({ spec: questionSpec, renderModel, events, bundle, now: 1 });
  assertEqual(result.wordCorrect, false);
});

test("Don't know：T-MATCH 没有正确选项时仍能构造错误选择", () => {
  const questionSpec = spec('T-MATCH', {
    options: [
      { wordId: 'w.fish', text: 'fish', correct: false },
      { wordId: 'w.dish', text: 'dish', correct: false },
    ],
  });
  const { build, judge } = getQuestionType('T-MATCH');
  const renderModel = build(questionSpec, bundle);
  const events = buildGiveUpEvents({ spec: questionSpec, renderModel, bundle });
  assert(events.length > 0, 'should select an option');
  const result = judge({ spec: questionSpec, renderModel, events, bundle, now: 1 });
  assertEqual(result.wordCorrect, false);
});
