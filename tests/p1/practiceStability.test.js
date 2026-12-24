/**
 * @layer tests
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 *
 * 交互稳定性守卫（ADR-0060）：选择重绘不重播入场动画；触屏答案控件不被浏览器手势接管；
 * hover 位移只在支持悬停的设备上生效；键盘按住不重复触发；焦点按同组相邻控件恢复。
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, assertMatch, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');

async function read(relativePath) {
  return readFile(path.join(root, relativePath), 'utf8');
}

const screen = await read('src/ui/PracticeScreen.js');
const css = await read('styles/practice.css');

test('重绘不抖：选择更新使用静态容器，不重播 sw-rise 入场动画', () => {
  assertMatch(screen, /#afterSelectionChange\(\)[\s\S]*?#questionTemplate\(\{ animate: false \}\)/);
  assertMatch(screen, /class="sw-practice\$\{animate \? '' : ' sw-practice--static'\}"/);
  assertMatch(css, /\.sw-practice--static\s*\{[^}]*animation: none;/s);
  assertMatch(css, /\.sw-practice\s*\{[^}]*animation: sw-rise/s, '首次进入/新题仍保留入场动画');
});

test('点击优先：非鼠标抬起按按下时的控件处理，轻微漂移仍激活原控件', () => {
  assert(screen.includes('#onAnswerPointerDown'), 'pointerdown 要记住按下的答案控件');
  assert(screen.includes('this.#press'), 'pointerup 以按下目标判定，而不是抬起位置');
  assertMatch(screen, /window\.addEventListener\('pointerup', rootEl\.__swPracticePointerUpHandler\)/);
  assertMatch(screen, /window\.addEventListener\('pointercancel', rootEl\.__swPracticePointerCancelHandler\)/);
  assertMatch(screen, /#onAnswerPointerUp\(event\)[\s\S]*?isTapMovement\(/);
  assert(!screen.includes('Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8'), '不能再使用 8px 硬阈值');
  assertMatch(screen, /#onDragMove\(event\)[\s\S]*?isTapMovement\(event\.clientX - drag\.startX/);
});

test('触屏稳定：答案控件不回退到 manipulation，hover 上浮只用于可悬停设备', () => {
  assertMatch(css, /\.sw-slot\s*\{[^}]*touch-action: none;/s);
  assertMatch(css, /\.sw-tile\s*\{[^}]*touch-action: none;/s);
  assertMatch(css, /\.sw-gap\s*\{[^}]*touch-action: none;/s);
  assertMatch(css, /\.sw-match__option\s*\{[^}]*touch-action: none;/s);
  assertMatch(css, /\.sw-judge__choice\s*\{[^}]*touch-action: none;/s);
  assert(!/T-FILL[^\n]*\.sw-tile/.test(css), 'T-FILL 不保留单独的手势回退规则');
  assertMatch(css, /@media \(hover: hover\)\s*\{[\s\S]*?\.sw-tile:hover:not\(:disabled\)\s*\{[^}]*transform: translateY\(-2px\);/);
});

test('键盘稳定：按住 Enter/Space 不重复触发，重绘焦点用相邻控件恢复', () => {
  assertMatch(
    screen,
    /__swPracticeControlKeyHandler[\s\S]*?event\.preventDefault\(\);[\s\S]*?if \(event\.repeat\) return;/,
    'repeat 也要先 preventDefault，否则浏览器原生 button 会重复触发 click',
  );
  assert(screen.includes('restoreFocusKey'), '重绘后焦点恢复复用纯函数');
  assertMatch(screen, /#focusQuestionStart\(\)[\s\S]*?stage\.querySelector\('\[data-unit-id\]:not\(:disabled\)'\)/);
  assertMatch(screen, /data-focus-key="fill:\$\{slotIndex\}" tabindex="\$\{selected \? '0' : '-1'\}"/);
});
