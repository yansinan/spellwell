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
// 复习题不足目标题量、需要新词补足时，按挑战模式的上限走。
export const NEW_WORDS_WHEN_SHORT = 8;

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

// ── 考试（P13）────────────────────────────────────────────
// 考试不设题量：范围里选中的词全考，但范围最多 50 个。
export const EXAM_MAX_WORDS = 50;
// 考试答对后，这段时间内不再抽到这个词。
export const EXAM_COOLDOWN_DAYS = 14;
// 冷却导致候选不足时，回填到至少这么多题，避免考试过短。
export const EXAM_MIN_QUESTIONS = 10;

/**
 * 复习题已经够题量时，新词按最近答题正确率给 0..cap 个：
 * 60% 及以下不加新词，90% 及以上加满，中间线性。
 * @param {number} cap
 * @param {number} accuracy 0..1
 * @returns {number}
 */
export function performanceNewWordBudget(cap, accuracy) {
  if (!Number.isFinite(accuracy)) return 0;
  const ratio = Math.min(1, Math.max(0, (accuracy - 0.6) / 0.3));
  return Math.round(Math.min(Math.max(0, cap), cap * ratio));
}

