/**
 * @layer ui
 * @phase P9
 * @doc §2.1 孩子端（学习模块）
 *
 * 单元掌握进度：用真实 attempts 校准记忆曲线，而不是固定权重。
 * 只读，不写学习状态，不参与调度。
 *
 * 记忆曲线的计算已下沉到 core/mastery.js（考试排序也要用同一份实现），
 * 这里只保留聚合与对外 re-export。
 */

import { collectAttemptStats, wordProgress } from '../core/mastery.js';

export { collectAttemptStats, wordProgress };

/**
 * @param {Record<string, any>[]} states
 * @param {{id: string}[]} words
 * @param {Record<string, any>[]} [attempts]
 * @returns {{progress: number, percent: number, practiced: number, mastered: number, sampleSize: number}}
 */
export function unitProgress(states, words, attempts = []) {
  const stats = collectAttemptStats(attempts);
  const byId = new Map((states ?? []).map((state) => [String(state.wordId), state]));
  let total = 0;
  let practiced = 0;
  let mastered = 0;
  let sampleSize = 0;
  for (const word of words ?? []) {
    const state = byId.get(String(word.id));
    const wordStats = stats.byWord.get(String(word.id));
    if (state && state.status !== 'unstarted') practiced += 1;
    if (state?.status === 'mastered' && (state?.errorProfile?.length ?? 0) === 0) mastered += 1;
    if (wordStats) sampleSize += wordStats.correct + wordStats.wrong;
    total += wordProgress(state, wordStats, stats.globalAccuracy);
  }
  const progress = words?.length ? total / words.length : 0;
  return {
    progress: Number(progress.toFixed(4)),
    percent: Math.round(progress * 100),
    practiced,
    mastered,
    sampleSize,
  };
}
