/**
 * @layer tests
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 */

import { validateRenderModel } from '../../src/core/contracts.js';
import { PracticeSession, PRACTICE_TYPE_ROTATION } from '../../src/ui/PracticeSession.js';
import { assert, assertDeepEqual, assertEqual, assertThrows, test } from '../harness.js';
import {
  FIXED_NOW,
  correctEvents,
  loadP1Bundles,
} from './helpers.js';

const { bundles, graphemesDoc } = await loadP1Bundles();
const distractorPool = graphemesDoc.items.map((grapheme) => ({
  id: grapheme.id,
  text: grapheme.text,
}));

function createSession(seed = 20261111) {
  return new PracticeSession({
    bundles,
    distractorPool,
    seed,
    now: () => FIXED_NOW,
  });
}

test('PracticeSession：3 个词 × 3 个题型，每个词覆盖全部 P1 题型', () => {
  const session = createSession();
  assertEqual(session.size, 9);
  const byWord = new Map();
  const byType = new Map();
  for (const spec of session.specs) {
    byWord.set(spec.target.id, (byWord.get(spec.target.id) ?? 0) + 1);
    byType.set(spec.typeId, (byType.get(spec.typeId) ?? 0) + 1);
    assert(
      PRACTICE_TYPE_ROTATION.includes(spec.typeId),
      `unexpected type ${spec.typeId}`,
    );
  }
  assertDeepEqual([...byWord.values()], [3, 3, 3]);
  assertDeepEqual([...byType.values()], [3, 3, 3]);
  assertDeepEqual([...byType.keys()].sort(), [...PRACTICE_TYPE_ROTATION].sort());
});

test('PracticeSession：同 seed 的 spec 序列可复现，不同 seed 不同', () => {
  const a = createSession(20261111);
  const b = createSession(20261111);
  const c = createSession(20261112);
  assertDeepEqual(a.specs.map((spec) => spec.specId), b.specs.map((spec) => spec.specId));
  assertDeepEqual(a.specs.map((spec) => spec.seed), b.specs.map((spec) => spec.seed));
  assert(
    a.specs.some((spec, index) => spec.seed !== c.specs[index].seed),
    'different session seeds should change at least one spec seed',
  );
});

test('PracticeSession：T-SEQUENCE/T-FILL 带干扰项，T-TYPE 不带候选', () => {
  const session = createSession();
  for (const spec of session.specs) {
    if (spec.typeId === 'T-SEQUENCE') {
      assert(Array.isArray(spec.params.distractorGraphemeIds));
      assert(spec.params.distractorGraphemeIds.length > 0);
    }
    if (spec.typeId === 'T-FILL') {
      assert(Number.isInteger(spec.params.blankUnitIndex));
      assert(spec.params.distractorGraphemeIds.length > 0);
    }
    if (spec.typeId === 'T-TYPE') {
      assertDeepEqual(spec.params, {});
    }
  }
});

test('PracticeSession：9 题全部答对可完整走完，结果只在内存', () => {
  const session = createSession();
  const specIds = [];
  while (!session.isComplete) {
    const { spec, renderModel, bundle } = session.buildCurrent();
    validateRenderModel(renderModel);
    const events = correctEvents({
      typeId: /** @type {any} */ (spec.typeId),
      spec,
      renderModel,
      word: /** @type {any} */ (bundle.word),
    });
    const result = session.submit(events);
    assertEqual(result.wordCorrect, true, `${spec.specId} should be correct`);
    assertEqual(result.timestamp, FIXED_NOW);
    assertEqual(result.wordId, spec.target.id);
    specIds.push(spec.specId);
    session.advance();
  }
  assertEqual(session.results.length, 9);
  assertEqual(new Set(specIds).size, 9);
  assertThrows(() => session.buildCurrent(), 'PRACTICE_COMPLETE');

  session.restart();
  assertEqual(session.currentIndex, 0);
  assertEqual(session.results.length, 0);
  assertEqual(session.isComplete, false);
});

test('PracticeSession：未提交不能前进，重复提交被拒绝', () => {
  const session = createSession();
  assertThrows(() => session.advance(), 'PRACTICE_NOT_SUBMITTED');

  const { spec, renderModel, bundle } = session.buildCurrent();
  const events = correctEvents({
    typeId: /** @type {any} */ (spec.typeId),
    spec,
    renderModel,
    word: /** @type {any} */ (bundle.word),
  });
  session.submit(events);
  assertThrows(() => session.submit(events), 'PRACTICE_ALREADY_SUBMITTED');
  session.advance();
  assertEqual(session.currentIndex, 1);
});

test('PracticeSession：错误尝试产生结构化 firstError，仍可继续', () => {
  const session = createSession();
  const { spec, renderModel, bundle } = session.buildCurrent();
  assertEqual(spec.typeId, 'T-SEQUENCE');
  const events = correctEvents({
    typeId: 'T-SEQUENCE',
    spec,
    renderModel,
    word: /** @type {any} */ (bundle.word),
  }).slice(0, 2);
  const result = session.submit(events);
  assertEqual(result.wordCorrect, false);
  assertEqual(result.firstError.type, 'OMISSION');
  assertEqual(result.firstError.position, 2);
  session.advance();
  assertEqual(session.currentIndex, 1);
});

test('PracticeSession：答错后可重试，session 只记录第一次结果', () => {
  const session = createSession();
  const { spec, renderModel, bundle } = session.buildCurrent();
  const wrong = correctEvents({
    typeId: 'T-SEQUENCE',
    spec,
    renderModel,
    word: /** @type {any} */ (bundle.word),
  }).slice(0, 2);
  session.submit(wrong);
  assertEqual(session.results.length, 1);
  session.retry();
  const correct = correctEvents({
    typeId: 'T-SEQUENCE',
    spec,
    renderModel,
    word: /** @type {any} */ (bundle.word),
  });
  const result = session.submit(correct, { record: false });
  assertEqual(result.wordCorrect, true);
  assertEqual(session.results.length, 1);
  assertEqual(session.results[0].wordCorrect, false);
  session.advance();
  assertEqual(session.currentIndex, 1);
});

test('PracticeSession：preview 只判定不记录，填满但错误不会锁死提交', () => {
  const session = createSession();
  const { spec, renderModel, bundle } = session.buildCurrent();
  const correct = correctEvents({
    typeId: 'T-SEQUENCE',
    spec,
    renderModel,
    word: /** @type {any} */ (bundle.word),
  });
  // 填满全部槽位，但顺序错误：UI 自动确认前必须能预览到 false。
  const wrong = correct.map((event, index) => ({
    ...event,
    unitId: correct[(index + 1) % correct.length].unitId,
  }));

  const wrongPreview = session.preview(wrong);
  assertEqual(wrongPreview.wordCorrect, false);
  assertEqual(session.results.length, 0);
  assertEqual(session.currentIndex, 0);

  const correctPreview = session.preview(correct);
  assertEqual(correctPreview.wordCorrect, true);
  assertEqual(session.results.length, 0);

  // 预览不占用提交机会：仍然可以正常硬判定并记录。
  const result = session.submit(wrong);
  assertEqual(result.wordCorrect, false);
  assertEqual(session.results.length, 1);
});

test('PracticeSession：T-FILL 填满错误空位时 preview 为 false，可继续修改', () => {
  const source = createSession();
  const fillSpec = source.specs.find((spec) => spec.typeId === 'T-FILL');
  assert(fillSpec, 'practice session should contain a T-FILL spec');
  const session = new PracticeSession({
    bundles,
    specs: [/** @type {any} */ (fillSpec)],
    now: () => FIXED_NOW,
  });
  const { spec, renderModel, bundle } = session.buildCurrent();
  const word = /** @type {any} */ (bundle.word);
  const blankIndex = Number(spec.params?.blankUnitIndex);
  const wrongUnit = renderModel.units.find((unit) => unit.text !== word.units[blankIndex].text);
  assert(wrongUnit, 'T-FILL should offer at least one wrong unit');

  const wrong = [{ kind: 'tap-unit', unitId: wrongUnit.unitId, slotIndex: blankIndex }];
  const preview = session.preview(/** @type {any} */ (wrong));
  assertEqual(preview.wordCorrect, false);
  assertEqual(session.results.length, 0);

  const correct = correctEvents({
    typeId: 'T-FILL',
    spec,
    renderModel,
    word,
  });
  assertEqual(session.preview(correct).wordCorrect, true);
});
