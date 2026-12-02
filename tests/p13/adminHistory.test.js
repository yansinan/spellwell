/**
 * @layer tests
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 后台场次归组：考试按 sessionId，练习按 30 分钟间隔；考试场次有 kind 标记。
 */

import { buildHistoryAnalytics, groupPracticeSessions, renderHistoryAnalytics } from '../../src/admin/HistoryAnalytics.js';
import { assertEqual, test } from '../harness.js';

const BASE = Date.UTC(2026, 11, 2, 10, 0, 0);

test('后台场次：考试与练习相邻（间隔 < 30 分钟）也分成两场', () => {
  const sessions = groupPracticeSessions([
    { wordId: 'w.a', wordCorrect: true, timestamp: BASE },
    { wordId: 'w.b', wordCorrect: true, timestamp: BASE + 60_000 },
    { wordId: 'w.a', wordCorrect: false, timestamp: BASE + 120_000, sessionKind: 'exam', sessionId: 'exm-1' },
    { wordId: 'w.c', wordCorrect: true, timestamp: BASE + 180_000, sessionKind: 'exam', sessionId: 'exm-1' },
  ]);

  assertEqual(sessions.length, 2);
  assertEqual(sessions[0].kind, 'exam');
  assertEqual(sessions[0].total, 2);
  assertEqual(sessions[0].sessionId, 'exm-1');
  assertEqual(sessions[1].kind, 'practice');
});

test('后台场次：旧数据没有 sessionId 时仍按时间间隔归组', () => {
  const sessions = groupPracticeSessions([
    { wordId: 'w.a', wordCorrect: true, timestamp: BASE },
    { wordId: 'w.b', wordCorrect: true, timestamp: BASE + 5 * 60_000 },
    { wordId: 'w.c', wordCorrect: true, timestamp: BASE + 45 * 60_000 },
  ]);
  assertEqual(sessions.length, 2);
  assertEqual(sessions.every((session) => session.kind === 'practice'), true);
});

test('后台分析：考试场次出现在同一列表且带 kind', () => {
  const analysis = buildHistoryAnalytics({
    words: [{ id: 'w.a', text: 'a' }, { id: 'w.b', text: 'b' }],
    wordStates: [],
    attempts: [
      { specId: 's1', wordId: 'w.a', wordCorrect: true, timestamp: BASE },
      { specId: 's2', wordId: 'w.a', wordCorrect: false, timestamp: BASE + 60_000, sessionKind: 'exam', sessionId: 'exm-2' },
      { specId: 's3', wordId: 'w.b', wordCorrect: true, timestamp: BASE + 120_000, sessionKind: 'exam', sessionId: 'exm-2' },
    ],
    now: BASE + 3 * 60 * 60_000,
  });
  assertEqual(analysis.sessions.length, 2);
  assertEqual(analysis.sessions[0].kind, 'exam');
  assertEqual(analysis.sessions[0].accuracy, 50);
  assertEqual(analysis.sessions[1].kind, 'practice');
});

test('后台列表：有“全部/练习/考试”筛选，场次带 kind 标记', () => {
  const analysis = buildHistoryAnalytics({
    words: [{ id: 'w.a', text: 'a' }],
    wordStates: [],
    attempts: [
      { specId: 's1', wordId: 'w.a', wordCorrect: true, timestamp: BASE },
      { specId: 's2', wordId: 'w.a', wordCorrect: false, timestamp: BASE + 60_000, sessionKind: 'exam', sessionId: 'exm-3' },
    ],
    now: BASE + 3 * 60 * 60_000,
  });
  const html = renderHistoryAnalytics(analysis);
  assertEqual(html.includes('data-session-filter="all"'), true);
  assertEqual(html.includes('data-session-filter="practice"'), true);
  assertEqual(html.includes('data-session-filter="exam"'), true);
  assertEqual(html.includes('data-kind="exam"'), true);
  assertEqual(html.includes('data-kind="practice"'), true);
});
