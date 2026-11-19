/**
 * @layer ui
 * @phase P9
 * @doc §2.1 孩子端（学习模块）
 *
 * 单元顺序解锁：已完成单元 + 下一个未完成单元；后续单元不显示。
 * 完成定义：该 unit 的所有词都至少完成过一次练习（有 wordState）。
 */

import { NEW_WORDS_WHEN_SHORT } from '../core/practiceLimits.js';

/**
 * @param {Array<{id: string, grade?: number, term?: string, unit?: number, count: number, practiced?: number, completed?: boolean}>} units
 * @returns {Array<{id: string, status: 'completed'|'in-progress'|'next'}>}
 */
export function orderUnits(units) {
  return [...units].sort((a, b) => {
    const grade = Number(a.grade ?? 0) - Number(b.grade ?? 0);
    if (grade !== 0) return grade;
    const term = String(a.term ?? '上') === String(b.term ?? '上') ? 0 : String(a.term) === '上' ? -1 : 1;
    if (term !== 0) return term;
    return Number(a.unit ?? 0) - Number(b.unit ?? 0);
  });
}

/**
 * 按年级/学期分组；每个序列独立计算“已完成 + 下一个新单元”。
 * @param {Record<string, any>} unit
 */
export function sequenceKey(unit) {
  return `${Number(unit.grade ?? 0)}|${String(unit.term ?? '上')}`;
}

/**
 * @param {Record<string, any>[]} units
 * @returns {Map<string, Record<string, any>[]>}
 */
export function groupSequences(units) {
  const groups = new Map();
  for (const unit of orderUnits(units)) {
    const key = sequenceKey(unit);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(unit);
  }
  return groups;
}

/**
 * 每个序列以最后一个“已练过”的单元为基准，计算下一个未开始单元。
 * 未启动过的序列不提供新单元，避免把每个年级/学期都展开。
 * @param {Record<string, any>[]} seq
 * @param {boolean} allowFirst 全新用户只允许第一个序列的首单元
 */
function sequenceNextNew(seq, allowFirst = false) {
  let lastActive = -1;
  seq.forEach((unit, index) => {
    if ((unit.practiced ?? 0) > 0) lastActive = index;
  });
  if (lastActive < 0 && !allowFirst) return null;
  const after = lastActive >= 0 ? seq.slice(lastActive + 1) : seq;
  return after.find((unit) => (unit.practiced ?? 0) === 0 && !unit.completed) ?? null;
}

/**
 * @param {Array<{id: string, count: number, practiced?: number, completed?: boolean}>} units
 * @returns {{visible: any[], completed: any[], current: any|null, currents: any[], nextNews: any[], sequences: Map<string, any[]>}}
 */
export function visibleUnitProgress(units) {
  const completed = [];
  const currents = [];
  const nextNews = [];
  const sequences = groupSequences(units);
  const hasHistory = units.some((unit) => (unit.practiced ?? 0) > 0);
  let firstSequence = true;
  let bridgeNext = false;
  for (const seq of sequences.values()) {
    let lastActive = -1;
    seq.forEach((unit, index) => {
      if ((unit.practiced ?? 0) > 0) lastActive = index;
    });
    // 没启动过的序列默认不展开；全新用户只展示第一个序列。
    // 前一序列已经练到末尾时，允许激活紧邻的下一序列。
    const activated = bridgeNext;
    const shouldShow = lastActive >= 0 || (!hasHistory && firstSequence) || activated;
    firstSequence = false;
    bridgeNext = false;
    if (!shouldShow) continue;
    const after = lastActive >= 0 ? seq.slice(lastActive + 1) : seq;
    const current = after.find((unit) => !unit.completed) ?? null;
    if (current) currents.push(current);
    const next = sequenceNextNew(seq, !hasHistory || activated);
    if (next) nextNews.push(next);
    if (lastActive >= 0 && !next) bridgeNext = true;
    const cutoff = current ? seq.indexOf(current) : seq.length;
    for (const unit of seq.slice(0, cutoff)) {
      if (unit.completed) completed.push(unit);
    }
  }
  completed.sort((a, b) => orderUnits([a, b])[0].id === a.id ? -1 : 1);
  const current = currents[0] ?? null;
  return {
    visible: [...completed, ...currents],
    completed,
    current,
    currents,
    nextNews,
    sequences,
  };
}

/**
 * 自动练习选择：
 * - 所有 learned && !mastered 的单元（记忆周期内）；
 * - 按「今天到期词 + 本轮可用新词」估算题量，不足目标题量就自动带入下一个新单元；
 * - 没有复习单元时，只有已有学习历史才自动带入下一个新单元。
 * @param {Array<{id: string, count: number, practiced?: number, completed?: boolean, mastered?: boolean, dueCount?: number}>} units
 * @param {number} target
 * @param {{newWordLimit?: number}} [options]
 */
export function selectAutoUnits(units, target = 20, { newWordLimit = 4 } = {}) {
  const ordered = orderUnits(units);
  const review = ordered.filter((unit) => (unit.practiced ?? 0) > 0 && !unit.mastered);
  const history = ordered.some((unit) => (unit.practiced ?? 0) > 0);
  const sequences = groupSequences(units);
  const nextNews = [];
  let firstSequence = true;
  let bridgeNext = false;
  for (const seq of sequences.values()) {
    const hasActive = seq.some((unit) => (unit.practiced ?? 0) > 0);
    const activated = bridgeNext;
    const shouldShow = hasActive || (!history && firstSequence) || activated;
    firstSequence = false;
    bridgeNext = false;
    if (!shouldShow) continue;
    const next = sequenceNextNew(seq, !history || activated);
    if (next) nextNews.push(next);
    if (hasActive && !next) bridgeNext = true;
  }
  const selected = [...review];
  const reviewWords = review.reduce((sum, unit) => sum + unit.count, 0);
  const dueKnown = review.length > 0 && review.every((unit) => unit.dueCount !== undefined);
  const dueWords = review.reduce((sum, unit) => sum + Number(unit.dueCount ?? 0), 0);
  const nextNewWords = nextNews.reduce((sum, unit) => sum + unit.count, 0);
  // 复习题缺口 ≥ 8：新词按挑战上限补足；缺口较小：新词只作补充（上限按模式）。
  const shortfall = Math.max(0, target - dueWords);
  let newSlots;
  if (dueWords === 0) newSlots = Math.min(nextNewWords, target);
  else if (shortfall >= NEW_WORDS_WHEN_SHORT) newSlots = Math.min(NEW_WORDS_WHEN_SHORT, nextNewWords);
  else newSlots = Math.min(shortfall, Math.max(0, newWordLimit), nextNewWords);
  const available = dueWords + newSlots;
  const allReviewComplete = review.length > 0 && review.every((unit) => unit.completed);
  if (review.length === 0) {
    selected.push(...nextNews);
  } else if (dueKnown) {
    // 题目不够：练习开始前自动把下一个新单元加入本轮，不需要孩子操作。
    if (available < target && nextNews.length > 0) selected.push(nextNews[0]);
  } else if (allReviewComplete && reviewWords < target) {
    // 旧调用方没有 dueCount：沿用“复习单元全部练完才加新单元”的保守规则。
    selected.push(...nextNews);
  }
  return {
    selected,
    review,
    nextNew: nextNews[0] ?? null,
    nextNews,
    reviewWords,
    dueWords,
    newSlots,
    available,
    allReviewComplete,
    autoStart: selected.length > 0 && (review.length > 0 || history || selected.length === 1),
  };
}
