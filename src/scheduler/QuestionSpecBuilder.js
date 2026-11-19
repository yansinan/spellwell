/**
 * @layer scheduler
 * @phase P3
 * @doc §3.4 9 个题型注册表 / §3.5 难度梯度
 *
 * 为单个词构造一条 QuestionSpec。只做数据装配，不 build/judge、不读写库。
 */

import { ContractError } from '../core/errors.js';
import { validateQuestionSpec } from '../core/contracts.js';
import { createRng, hashSeed } from '../core/seedRandom.js';
import { confusableGraphemes } from './ConfusableGraphemes.js';
import { historicalActuals, historicalErrorsForWord } from './ErrorHistory.js';
import { replayWrongText, unitIndexForError } from './ErrorReplay.js';

export const P1_AVAILABLE_TYPES = Object.freeze(['T-SEQUENCE', 'T-FILL', 'T-TYPE']);
export const P4_AVAILABLE_TYPES = Object.freeze([...P1_AVAILABLE_TYPES, 'T-REORDER', 'T-EDIT', 'T-SEGMENT']);
export const P6_AVAILABLE_TYPES = Object.freeze([...P4_AVAILABLE_TYPES, 'T-JUDGE-FIX', 'T-CLOZE']);

/**
 * @param {{units: {text: string, graphemeId: string}[]}} word
 * @returns {number}
 */
export function chooseFocusIndex(word, seed = 0) {
  const units = Array.isArray(word.units) ? word.units : [];
  if (units.length === 0) return 0;
  // 元音 unit 50% 权重，其余位置共享 50%：让 T-FILL 有机会练 _ish / f_sh / fi_h。
  const all = units.map((_, index) => index);
  const vowels = units
    .map((unit, index) => ({ unit, index }))
    .filter((entry) => /[aeiou]/.test(String(entry.unit.text)))
    .map((entry) => entry.index);
  const rng = createRng(hashSeed(`${word.id}|focus|${seed}`));
  if (vowels.length > 0 && rng.float() < 0.5) return rng.pick(vowels);
  return rng.pick(all);
}

/**
 * @param {{id: string, units: {text: string, graphemeId: string}[]}} word
 * @param {{id: string, text: string}[]} pool
 * @param {number|string} seed
 * @returns {{ids: string[], confusableCount: number, historicalCount: number}}
 */
function chooseDistractorIds(word, pool, seed, focusText = '', errorHistory = null) {
  const usedIds = new Set(word.units.map((unit) => unit.graphemeId));
  const usedTexts = new Set(word.units.map((unit) => unit.text));
  const candidates = pool.filter(
    (grapheme) => !usedIds.has(grapheme.id) && !usedTexts.has(grapheme.text),
  );
  if (candidates.length === 0) return { ids: [], confusableCount: 0, historicalCount: 0 };
  const rng = createRng(hashSeed(`${word.id}|distractor|${seed}`));
  const ids = [];
  for (const actual of historicalActuals(errorHistory, { wordId: String(word.id), expected: focusText }, 2)) {
    const candidate = candidates.find((grapheme) => grapheme.text === actual && !ids.includes(grapheme.id));
    if (candidate) ids.push(candidate.id);
  }
  const historicalCount = ids.length;
  const similar = rng.shuffle(confusableGraphemes(focusText, candidates)).slice(0, 2);
  for (const grapheme of similar) {
    if (ids.length < 2 && !ids.includes(grapheme.id)) ids.push(grapheme.id);
  }
  if (ids.length < 2) {
    const multi = rng.shuffle(candidates.filter(
      (grapheme) => !ids.includes(grapheme.id) && grapheme.text.length > 1,
    ));
    const fallback = multi.length > 0
      ? multi
      : rng.shuffle(candidates.filter((grapheme) => !ids.includes(grapheme.id)));
    if (fallback.length > 0) ids.push(fallback[0].id);
  }
  return { ids, confusableCount: ids.length, historicalCount };
}

/**
 * @param {string} typeId
 * @returns {'fill'|'sequence'|'type'}
 */
function scaffoldOf(typeId) {
  if (typeId === 'T-FILL' || typeId === 'T-SEGMENT') return 'fill';
  if (typeId === 'T-SEQUENCE' || typeId === 'T-REORDER') return 'sequence';
  return 'type';
}

/**
 * @param {string|undefined} tier
 * @returns {number}
 */
function tierNumber(tier) {
  const match = /^T([1-4])$/.exec(tier ?? '');
  return match ? Number(match[1]) : 1;
}

/**
 * 构造 T-EDIT 的错词文本。只使用 spec 提供的错误类型与候选池，不自动推断切分。
 * @param {{
 *   word: {text: string, units: {text: string, graphemeId: string}[]},
 *   focusIndex: number,
 *   errorType?: string,
 *   distractorPool?: {id: string, text: string}[]
 * }} input
 * @returns {string}
 */
function initialEditText({ word, focusIndex, errorType, replayError = null, distractorPool = [] }) {
  // 有真实错误时直接回放孩子当时写出的错词，不臆造。
  const replayed = replayError ? replayWrongText({ word, error: replayError }) : null;
  if (replayed) return replayed;
  const texts = word.units.map((unit) => unit.text);
  const focus = texts[focusIndex] ?? texts[0];
  const candidates = distractorPool.filter((item) => item.text !== focus && item.text.length > 0);
  const replacement = confusableGraphemes(focus, candidates)[0]?.text
    ?? candidates.find((item) => item.text.length === 1)?.text
    ?? (focus.length > 1 ? focus[0] : `${focus}x`);
  let edited = [...texts];
  switch (errorType) {
    case 'OMISSION':
      edited.splice(focusIndex, 1);
      break;
    case 'EXTRA':
      edited.splice(focusIndex, 0, replacement);
      break;
    case 'TRANSPOSITION':
      if (edited.length > 1) {
        const next = focusIndex + 1 < edited.length ? focusIndex + 1 : focusIndex - 1;
        [edited[focusIndex], edited[next]] = [edited[next], edited[focusIndex]];
      }
      break;
    case 'SUBSTITUTION':
    case 'SUFFIX_RULE':
    case 'UNKNOWN':
    default:
      edited[focusIndex] = replacement;
      break;
  }
  const text = edited.join('');
  if (text !== word.text) return text;
  if (word.text.length > 1) return `${word.text.slice(1)}${word.text[0]}`;
  return `${word.text}${word.text}`;
}

/**
 * @param {{
 *   word: {id: string, text: string, units: {text: string, graphemeId: string}[]},
 *   typeId: string,
 *   graphemeMap?: Record<string, {tier?: string}>,
 *   distractorPool?: {id: string, text: string}[],
 *   seed?: number|string,
 *   errorType?: string,
 *   sentence?: { text: string }|null,
 *   claim?: string,
 *   specId: string
 * }} input
 * @returns {import('../core/contracts.js').QuestionSpec}
 */
/**
 * T-JUDGE-FIX 的 claim：只使用该词自己的历史错误，制造可信错词。
 * @param {{word: any, focusIndex: number, errorHistory: any, seed: number|string}} input
 * @returns {{claim: string, focusIndex: number}|null}
 */
function buildWrongClaim({ word, errorHistory, seed }) {
  const candidates = [];
  for (const error of historicalErrorsForWord(errorHistory, word.id)) {
    const text = replayWrongText({ word, error });
    if (!text || candidates.some((item) => item.text === text)) continue;
    const index = unitIndexForError(word, error);
    candidates.push({ text, index: index >= 0 && index < word.units.length ? index : 0 });
  }
  if (candidates.length === 0) return null;
  const pick = candidates[hashSeed(`${word.id}|claim-pick|${seed}`) % candidates.length];
  if (pick.text === word.text || pick.text.length === 0) return null;
  return { claim: pick.text, focusIndex: pick.index };
}

export function buildWordSpec({
  word,
  typeId,
  graphemeMap = {},
  distractorPool = [],
  seed = 20261111,
  errorType,
  sentence = null,
  claim,
  specId,
  errorHistory = null,
  replayError = null,
}) {
  if (!word || typeof word.id !== 'string' || !Array.isArray(word.units) || word.units.length === 0) {
    throw new ContractError('SPEC_BUILD_INVALID', 'word with at least one unit is required');
  }
  if (!P6_AVAILABLE_TYPES.includes(typeId)) {
    throw new ContractError('SPEC_BUILD_INVALID', `P6 cannot build type ${typeId}`);
  }

  let focusIndex = chooseFocusIndex(word, seed);
  let magicBlanks = null;
  let vowelSplit = null;
  if (typeId === 'T-FILL' && word.magicE) {
    const vowelIndex = word.units.findIndex((unit) => unit.magicE === true);
    const finalEIndex = word.units.findIndex((unit) => unit.silent === true);
    if (vowelIndex >= 0 && finalEIndex >= 0) {
      magicBlanks = [vowelIndex, finalEIndex];
      focusIndex = vowelIndex;
    }
  }
  if (typeId === 'T-FILL' && !magicBlanks) {
    const vowelIndex = word.units.findIndex((unit) => /^[aeiou]{2,4}$/.test(unit.text));
    if (vowelIndex >= 0 && hashSeed(`${word.id}|vowel-split|${seed}`) % 3 === 0) {
      vowelSplit = { unitIndex: vowelIndex, letters: [...word.units[vowelIndex].text] };
      focusIndex = vowelIndex;
    }
  }
  let judgeClaim = null;
  if (typeId === 'T-JUDGE-FIX' && typeof claim !== 'string') {
    // 本轮的错题强化优先回放孩子刚刚写错的词；其余情况才用该词的历史错误。
    const replayed = replayError ? replayWrongText({ word, error: replayError }) : null;
    if (replayed) {
      judgeClaim = replayed;
      const index = unitIndexForError(word, replayError);
      if (index >= 0 && index < word.units.length) focusIndex = index;
    } else {
      // 日常队列仍然一半给正确词、一半给历史错词，避免孩子总结出“永远选 Wrong”。
      if (hashSeed(`${word.id}|claim-side|${seed}`) % 2 === 0) {
        const wrong = buildWrongClaim({
          word,
          errorHistory,
          seed,
        });
        if (wrong) {
          judgeClaim = wrong.claim;
          focusIndex = wrong.focusIndex;
        }
      }
    }
  }
  const focusUnit = word.units[focusIndex];
  const distractorSelection = chooseDistractorIds(word, distractorPool, seed, focusUnit.text, errorHistory);
  const distractors = distractorSelection.ids;
  const params = typeId === 'T-SEQUENCE'
    ? { distractorGraphemeIds: distractors }
    : typeId === 'T-FILL'
      ? {
        blankUnitIndex: focusIndex,
        ...(magicBlanks ? { blankUnitIndices: magicBlanks } : {}),
        ...(vowelSplit ? { vowelSplit } : {}),
        distractorGraphemeIds: distractors,
      }
      : typeId === 'T-EDIT'
        ? {
          initialText: initialEditText({
            word,
            focusIndex,
            errorType,
            replayError,
            distractorPool,
          }),
          operation: errorType ?? 'replace',
        }
        : typeId === 'T-JUDGE-FIX'
          ? { claim: typeof claim === 'string' ? claim : (judgeClaim ?? word.text) }
          : typeId === 'T-CLOZE'
            ? { sentence: sentence?.text ?? word.text, sentenceTranslation: sentence?.translation ?? '' }
            : {};

  params.difficulty = {
    scaffold: scaffoldOf(typeId),
    granularity: 'grapheme',
    slotCount: word.units.length,
    letterCount: word.text.length,
    graphemeTierMax: Math.max(
      1,
      ...word.units.map((unit) => tierNumber(graphemeMap[unit.graphemeId]?.tier)),
    ),
    distractorCount: ['T-SEQUENCE', 'T-FILL'].includes(typeId) ? distractors.length : 0,
    confusableCount: distractorSelection.confusableCount,
    historicalCount: distractorSelection.historicalCount,
    inputMode: ['T-TYPE', 'T-EDIT', 'T-CLOZE', 'T-JUDGE-FIX'].includes(typeId) ? 'keyboard' : 'tap',
  };

  const spec = {
    specId,
    typeId,
    target: { kind: /** @type {const} */ ('word'), id: word.id },
    focus: { kind: /** @type {const} */ ('grapheme'), id: focusUnit.graphemeId },
    params,
    resourceHints: {
      wordIds: [word.id],
      graphemeIds: [...new Set([
        ...word.units.map((unit) => unit.graphemeId),
        ...distractors,
      ])],
    },
    seed: hashSeed(`${seed}|${word.id}|${typeId}|${specId}`),
  };
  validateQuestionSpec(spec);
  return spec;
}
