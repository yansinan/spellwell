/**
 * @layer core
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 掌握度：记忆曲线 × 实测准确率。纯函数，只读，不写状态。
 * 原先只在 ui 层用（单元进度条），考试排序也要用，故下沉到 core。
 * 单元进度的聚合（unitProgress）仍留在 ui 层。
 */

import { MAX_INTERVAL_INDEX, PROBE_STREAK } from './reviewConstants.js';

/**
 * @param {Record<string, any>[]} attempts
 * @returns {{globalAccuracy: number, byWord: Map<string, {correct: number, wrong: number}>}}
 */
export function collectAttemptStats(attempts) {
  const byWord = new Map();
  let correct = 0;
  let total = 0;
  for (const attempt of Array.isArray(attempts) ? attempts : []) {
    const wordId = String(attempt.wordId ?? '');
    if (!wordId) continue;
    const bucket = byWord.get(wordId) ?? { correct: 0, wrong: 0 };
    if (attempt.wordCorrect) bucket.correct += 1;
    else bucket.wrong += 1;
    byWord.set(wordId, bucket);
    total += 1;
    if (attempt.wordCorrect) correct += 1;
  }
  return {
    globalAccuracy: total === 0 ? 0.5 : correct / total,
    byWord,
  };
}

/**
 * @param {Record<string, any>|undefined} state
 * @param {{correct: number, wrong: number}|undefined} stats
 * @param {number} priorAccuracy
 * @returns {number} 0—1
 */
export function wordProgress(state, stats, priorAccuracy = 0.5) {
  if (!state || state.status === 'unstarted') return 0;
  if (state.status === 'mastered' && (state.errorProfile?.length ?? 0) === 0) return 1;
  const interval = Number(state.intervalIndex ?? 0);
  const memory = MAX_INTERVAL_INDEX > 0 ? Math.min(1, interval / MAX_INTERVAL_INDEX) : 0;
  const streak = Math.min(Number(state.consecutiveCorrect ?? 0), PROBE_STREAK) / PROBE_STREAK;
  const errors = Math.min(4, Number(state.errorProfile?.length ?? 0));
  const errorPenalty = (errors / 4) * 0.35;
  const wrongPenalty = state.lastResult === 'wrong' ? 0.1 : 0;
  const model = Math.max(0, Math.min(1, memory * 0.55 + streak * 0.45 - errorPenalty - wrongPenalty));

  const observed = stats ? stats.correct + stats.wrong : 0;
  const cap = state.status === 'probe' ? 0.96 : state.status === 'reviewing' ? 0.92 : 0.88;
  if (observed === 0) return Number(Math.min(cap, model).toFixed(4));

  // 真实答题准确率：小样本向全局准确率平滑；样本越多，权重越高。
  const empirical = (stats.correct + priorAccuracy * 4) / (observed + 4);
  const confidence = Math.min(1, observed / 8);
  const calibrated = model * (1 - 0.45 * confidence) + empirical * (0.45 * confidence);
  return Number(Math.max(0, Math.min(cap, calibrated)).toFixed(4));
}
