/**
 * @layer scheduler
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 考试出题：范围解析 + 错题三档排序 + 单元交错。
 * 纯函数：不读时钟（now 由调用方传入）、不写库、不渲染。
 *
 * 三档（D7）：
 *   1 上次考试答错 → 待补考，永远排最前，直到考试答对
 *   2 从没考试过   → 按掌握度从差到好
 *   3 考试答对且已过冷却 → 排最后
 *   0 考试答对但仍在冷却 → 本次不选
 * 档内排序：wordProgress 升序 → 错次 desc → 最近错 desc → wordId
 */

import { ContractError } from '../core/errors.js';
import { collectAttemptStats, wordProgress } from '../core/mastery.js';
import {
  EXAM_COOLDOWN_DAYS,
  EXAM_MAX_WORDS,
  EXAM_MIN_QUESTIONS,
} from '../core/practiceLimits.js';
import { createRng } from '../core/seedRandom.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export const EXAM_TIER = Object.freeze({
  COOLING: 0,
  RETEST: 1,
  UNTESTED: 2,
  PASSED: 3,
});

/**
 * 每个词的考试账本：错次、最近错、最近一次考试的时间与对错。
 * @param {Record<string, any>[]} attempts
 * @returns {Map<string, {wrong: number, lastErrorAt: number, lastExamAt: number, lastExamCorrect: boolean|null}>}
 */
export function buildExamIndex(attempts) {
  const index = new Map();
  for (const attempt of Array.isArray(attempts) ? attempts : []) {
    const wordId = String(attempt.wordId ?? '');
    if (!wordId) continue;
    const at = Number(attempt.timestamp) || 0;
    const entry = index.get(wordId)
      ?? { wrong: 0, lastErrorAt: 0, lastExamAt: 0, lastExamCorrect: null };
    if (!attempt.wordCorrect) {
      entry.wrong += 1;
      entry.lastErrorAt = Math.max(entry.lastErrorAt, at);
    }
    if (attempt.sessionKind === 'exam' && at >= entry.lastExamAt) {
      entry.lastExamAt = at;
      entry.lastExamCorrect = Boolean(attempt.wordCorrect);
    }
    index.set(wordId, entry);
  }
  return index;
}

/**
 * @param {{lastExamAt: number, lastExamCorrect: boolean|null}|undefined} entry
 * @param {{now: number, cooldownDays?: number}} options
 * @returns {number} EXAM_TIER.*
 */
export function examTier(entry, { now, cooldownDays = EXAM_COOLDOWN_DAYS }) {
  if (!entry || entry.lastExamCorrect === null) return EXAM_TIER.UNTESTED;
  if (entry.lastExamCorrect === false) return EXAM_TIER.RETEST;
  return now - entry.lastExamAt >= cooldownDays * DAY_MS
    ? EXAM_TIER.PASSED
    : EXAM_TIER.COOLING;
}

/**
 * 给候选词打分并按三档排序（含冷却中的词，调用方自行过滤）。
 * @returns {{word: any, id: string, tier: number, progress: number, wrong: number, lastErrorAt: number}[]}
 */
export function rankExamWords({ words, attempts = [], states = [], now = 0, cooldownDays = EXAM_COOLDOWN_DAYS }) {
  const stats = collectAttemptStats(attempts);
  const index = buildExamIndex(attempts);
  const stateById = new Map((states ?? []).map((state) => [String(state.wordId), state]));

  return (words ?? [])
    .map((word) => {
      const id = String(word.id);
      const entry = index.get(id);
      return {
        word,
        id,
        tier: examTier(entry, { now, cooldownDays }),
        progress: wordProgress(stateById.get(id), stats.byWord.get(id), stats.globalAccuracy),
        wrong: entry?.wrong ?? 0,
        lastErrorAt: entry?.lastErrorAt ?? 0,
      };
    })
    .sort((a, b) => a.tier - b.tier
      || a.progress - b.progress
      || b.wrong - a.wrong
      || b.lastErrorAt - a.lastErrorAt
      || a.id.localeCompare(b.id));
}

/**
 * 错题考试选词：三档排序 + 冷却回填。
 * @returns {any[]}
 */
export function pickMistakes({
  words,
  attempts = [],
  states = [],
  now = 0,
  maxWords = EXAM_MAX_WORDS,
  minQuestions = EXAM_MIN_QUESTIONS,
  cooldownDays = EXAM_COOLDOWN_DAYS,
}) {
  const rows = rankExamWords({ words, attempts, states, now, cooldownDays });
  const ready = rows.filter((row) => row.tier !== EXAM_TIER.COOLING);
  const picked = ready.slice(0, maxWords).map((row) => row.word);
  // 词池本身就少于下限时，有几题考几题，不拿冷却中的词凑数。
  if (picked.length >= minQuestions || picked.length >= maxWords || words.length < minQuestions) {
    return picked;
  }

  // 冷却中的词只用来兜底，不参与正常排序。
  const cooled = rows
    .filter((row) => row.tier === EXAM_TIER.COOLING)
    .sort((a, b) => b.wrong - a.wrong
      || b.lastErrorAt - a.lastErrorAt
      || a.id.localeCompare(b.id));
  for (const row of cooled) {
    if (picked.length >= minQuestions || picked.length >= maxWords) break;
    picked.push(row.word);
  }
  return picked;
}

/**
 * @param {{unitId?: string, level?: number}[]} words
 * @param {{scope: string, units?: string[]|null, wordIds?: string[]|null}} options
 */
export function filterByScope(words, { scope, units = null, wordIds = null }) {
  const active = (words ?? []).filter((word) => word.reviewStatus !== 'retired');
  const unitOf = (word) => String(word.unitId ?? `level-${word.level ?? 1}`);

  if (scope === 'words') {
    const wanted = new Set((wordIds ?? []).map(String));
    return active.filter((word) => wanted.has(String(word.id)));
  }
  if (scope === 'units' || scope === 'term') {
    const wanted = new Set((units ?? []).map(String));
    return wanted.size === 0 ? [] : active.filter((word) => wanted.has(unitOf(word)));
  }
  return active;
}

/**
 * 同单元不连坐：按单元分组，组内用 seed 打散，再轮流取。
 * @param {any[]} words
 * @param {number|string} seed
 */
export function interleaveByUnit(words, seed = 1) {
  const groups = new Map();
  for (const word of words ?? []) {
    const key = String(word.unitId ?? `level-${word.level ?? 1}`);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(word);
  }
  const rng = createRng(seed);
  const buckets = [...groups.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([, bucket]) => rng.shuffle(bucket));

  const out = [];
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (const bucket of buckets) {
      const next = bucket.shift();
      if (next) {
        out.push(next);
        remaining = true;
      }
    }
  }
  return out;
}

/**
 * @param {{scope?: string, words: any[], attempts?: any[], states?: any[], units?: string[]|null, wordIds?: string[]|null, seed?: number|string, now?: number, maxWords?: number}} input
 * @returns {string[]} wordId 列表
 */
export function resolveExamWords({
  scope = 'mistakes',
  words,
  attempts = [],
  states = [],
  units = null,
  wordIds = null,
  seed = 1,
  now = 0,
  maxWords = EXAM_MAX_WORDS,
}) {
  const pool = filterByScope(words, { scope, units, wordIds });
  if (pool.length === 0) {
    throw new ContractError('EXAM_SCOPE_EMPTY', 'exam scope has no active words');
  }
  if (scope === 'mistakes') {
    // 错题考试只考"曾经错过"的词：从没出错的不该出现在错题本里。
    const index = buildExamIndex(attempts);
    const mistakes = pool.filter((word) => (index.get(String(word.id))?.wrong ?? 0) > 0);
    if (mistakes.length === 0) {
      throw new ContractError('EXAM_SCOPE_EMPTY', 'no mistake words to exam');
    }
    return pickMistakes({ words: mistakes, attempts, states, now, maxWords }).map((word) => String(word.id));
  }
  if (pool.length > maxWords) {
    throw new ContractError('EXAM_SCOPE_TOO_LARGE', `exam scope exceeds ${maxWords} words`);
  }
  return interleaveByUnit(pool, seed).map((word) => String(word.id));
}
