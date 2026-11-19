/**
 * @layer core
 * @phase P12
 * @doc §2.1 孩子端（学习模块）
 *
 * 每轮练习引入的新词上限。
 * 简单模式（review）少推新词，挑战模式（effort）多推新词。
 * 设置里可覆盖，未配置时用这里默认值。
 */

export const NEW_WORDS_BY_MODE = Object.freeze({ review: 4, effort: 8 });
export const MIN_NEW_WORDS = 0;
export const MAX_NEW_WORDS = 12;

/**
 * @param {string} mode
 * @param {{newWordsByMode?: Record<string, number>}} [settings]
 * @returns {number}
 */
export function newWordsPerPractice(mode, settings = {}) {
  const override = settings?.newWordsByMode;
  const candidate = override && typeof override === 'object' ? Number(override[mode]) : NaN;
  if (Number.isInteger(candidate) && candidate >= MIN_NEW_WORDS && candidate <= MAX_NEW_WORDS) {
    return candidate;
  }
  return NEW_WORDS_BY_MODE[mode] ?? NEW_WORDS_BY_MODE.review;
}
