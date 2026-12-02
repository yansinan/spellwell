/**
 * @layer core
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 考试节奏：练满 3 个练习日就提醒一次考试；孩子可以当天跳过，最多跳 3 次，
 * 第 4 次（第 3 次跳过之后）不再提供跳过，直接进考试。
 * 纯函数：不读时钟、不写库；跳过次数由调用方从 meta 读出传入。
 */

import { toDayKey } from './time.js';

export const EXAM_EVERY_PRACTICE_DAYS = 3;
export const EXAM_MAX_SKIPS = 3;

/**
 * 练习日（不含考试当天与考试场次）。
 * @param {Record<string, any>[]} attempts
 * @param {number} [sinceMs] 只统计这个时间之后的记录
 * @returns {string[]} 去重后的日期
 */
export function practiceDaysSince(attempts, sinceMs = 0) {
  const days = new Set();
  for (const attempt of Array.isArray(attempts) ? attempts : []) {
    if (attempt?.sessionKind === 'exam') continue;
    const at = Number(attempt?.timestamp);
    if (!Number.isFinite(at) || at <= sinceMs) continue;
    days.add(toDayKey(new Date(at)));
  }
  return [...days].sort();
}

/**
 * 最近一次考试的时间（没有考试过则为 0）。
 * @param {Record<string, any>[]} attempts
 * @returns {number}
 */
export function lastExamAt(attempts) {
  let latest = 0;
  for (const attempt of Array.isArray(attempts) ? attempts : []) {
    if (attempt?.sessionKind !== 'exam') continue;
    latest = Math.max(latest, Number(attempt?.timestamp) || 0);
  }
  return latest;
}

/**
 * @param {{
 *   attempts?: Record<string, any>[],
 *   now?: number,
 *   skips?: number,
 *   skippedOn?: string|null,
 * }} input
 * @returns {{
 *   today: string, practiceDays: number, reached: boolean, due: boolean,
 *   canSkip: boolean, forced: boolean, skips: number, skippedToday: boolean, lastExamAt: number,
 * }}
 */
export function examCadence({ attempts = [], now = 0, skips = 0, skippedOn = null } = {}) {
  const today = toDayKey(new Date(now));
  const since = lastExamAt(attempts);
  const practiceDays = practiceDaysSince(attempts, since).length;
  const reached = practiceDays >= EXAM_EVERY_PRACTICE_DAYS;
  const skippedToday = skippedOn === today;
  const due = reached && !skippedToday;
  const safeSkips = Math.max(0, Number(skips) || 0);

  return {
    today,
    practiceDays,
    reached,
    due,
    canSkip: due && safeSkips < EXAM_MAX_SKIPS,
    forced: due && safeSkips >= EXAM_MAX_SKIPS,
    skips: safeSkips,
    skippedToday,
    lastExamAt: since,
  };
}
