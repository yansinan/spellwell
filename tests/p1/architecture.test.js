/**
 * @layer tests
 * @phase P1
 * @doc §3.2 三层解耦架构
 *
 * P1 边界守卫：屏幕不判定、不写状态；学习端不出现中文。
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');
const uiFiles = [
  'src/ui/PracticeScreen.js',
  'src/ui/PracticeSession.js',
  'src/ui/bootstrap.js',
];

const sources = new Map();
for (const relative of uiFiles) {
  sources.set(relative, await readFile(path.join(root, relative), 'utf8'));
}

test('P1 UI：PracticeScreen 不直接 import 题型或调用 judge', () => {
  const screen = sources.get('src/ui/PracticeScreen.js');
  assert(!screen.includes('getQuestionType'), 'screen must not select/implement question types');
  assert(!/\.judge\s*\(/.test(screen), 'screen must not call judge directly');
});

test('P1 UI：屏幕/会话不写学习状态，不触碰持久化', () => {
  for (const relative of ['src/ui/PracticeScreen.js', 'src/ui/PracticeSession.js']) {
    const source = sources.get(relative);
    assert(
      !/from\s+['"][^'"]*(StateRepository|AttemptRepository)\.js/.test(source),
      `${relative} must not import learning-state repositories`,
    );
    assert(
      !/\b(?:localStorage|indexedDB)\s*[.[]/.test(source),
      `${relative} must not touch browser persistence`,
    );
  }
});

test('P1 学习端：PracticeScreen 不出现中文字符串', () => {
  const screen = sources.get('src/ui/PracticeScreen.js');
  const withoutComments = screen
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  assert(!/[\u4e00-\u9fff]/.test(withoutComments), 'PracticeScreen must stay English-only');
});

test('P1 UI：答案操作区只有 Don\'t know，不再保留 Check', () => {
  const screen = sources.get('src/ui/PracticeScreen.js');
  assert(!screen.includes('data-action="check"'), 'question UI must not render a Check action');
  assert(!screen.includes('then Check'), 'question copy must not point at Check');
  assert(screen.includes('data-action="dont-know"'), 'question UI must keep the give-up action');
});

test('P1 UI：答案事件委托只归属当前 screen，Don\'t know 可键盘聚焦', () => {
  const screen = sources.get('src/ui/PracticeScreen.js');
  assert(screen.includes('__swPracticeOwner'), 'root listeners must forward to the current screen only');
  assert(screen.includes('#onAnswerPointerUp'), 'touch answers must be handled on pointerup');
  assert(screen.includes('buildAnswerEvents'), 'auto-confirm and submit must share one event builder');
  assert(screen.includes('data-focus-key="action:dont-know"'), 'give-up must join the focus ring');
});
