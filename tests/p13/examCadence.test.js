/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 考试节奏：3 个练习日提醒一次；最多跳 3 次；第 4 次强制。
 */

import { examCadence, lastExamAt, practiceDaysSince } from '../../src/core/examCadence.js';
import { normalizePracticeSettings } from '../../src/storage/practiceSettings.js';
import { canAddUnit } from '../../src/ui/ExamSetupScreen.js';
import { assertEqual, test } from '../harness.js';

const at = (day, hour = 9) => new Date(2026, 11, day, hour, 0, 0).getTime();
const practice = (day) => ({ specId: 's', wordId: 'w.a', wordCorrect: true, timestamp: at(day) });
const exam = (day) => ({ specId: 'e', wordId: 'w.a', wordCorrect: true, timestamp: at(day), sessionKind: 'exam' });

test('考试节奏：练满 3 个练习日就提醒', () => {
  const attempts = [practice(1), practice(2), practice(3)];
  const status = examCadence({ attempts, now: at(3, 20) });
  assertEqual(status.practiceDays, 3);
  assertEqual(status.due, true);
  assertEqual(status.canSkip, true);
  assertEqual(status.forced, false);
});

test('考试节奏：今天跳过之后当天不再提醒', () => {
  const attempts = [practice(1), practice(2), practice(3)];
  const first = examCadence({ attempts, now: at(3, 20) });
  const skipped = examCadence({ attempts, now: at(3, 21), skips: 1, skippedOn: first.today });
  assertEqual(skipped.due, false);
  assertEqual(skipped.skippedToday, true);
});

test('考试节奏：跳过 3 次后强制进入考试', () => {
  const attempts = [practice(1), practice(2), practice(3)];
  const status = examCadence({ attempts, now: at(4, 9), skips: 3, skippedOn: null });
  assertEqual(status.forced, true);
  assertEqual(status.canSkip, false);
  assertEqual(status.due, true);
});

test('考试节奏：考试当天和考试记录不计入练习日', () => {
  const attempts = [practice(1), practice(2), exam(3)];
  assertEqual(practiceDaysSince(attempts, 0).length, 2);
  assertEqual(lastExamAt(attempts), at(3));

  // 考试之后只练了 1 天，不该提醒
  const after = examCadence({ attempts: [...attempts, practice(4)], now: at(4, 20) });
  assertEqual(after.practiceDays, 1);
  assertEqual(after.due, false);
});

test('考试选单元：第一个不限量，之后累计不超过 50', () => {
  assertEqual(canAddUnit({ selectedWords: 0, selectedCount: 0, unitWords: 80 }), true);
  assertEqual(canAddUnit({ selectedWords: 40, selectedCount: 1, unitWords: 10 }), true);
  assertEqual(canAddUnit({ selectedWords: 40, selectedCount: 1, unitWords: 20 }), false);
  assertEqual(canAddUnit({ selectedWords: 50, selectedCount: 1, unitWords: 1 }), false);
});

test('后台开关：自动考试默认开启，显式 false 才关闭', () => {
  assertEqual(normalizePracticeSettings({}).examCadenceEnabled, true);
  assertEqual(normalizePracticeSettings({ examCadenceEnabled: false }).examCadenceEnabled, false);
  assertEqual(normalizePracticeSettings({ examCadenceEnabled: true }).examCadenceEnabled, true);
  // 老数据没有字段 → 视为开启
  assertEqual(normalizePracticeSettings({ questionsPerPractice: 12, defaultMode: 'review' }).examCadenceEnabled, true);
});
