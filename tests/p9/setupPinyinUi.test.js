/**
 * @layer tests
 * @phase P9
 * @doc §2.1 孩子端（学习模块）
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinyinForText } from '../../src/ui/pinyinData.js';
import { PracticeSetupScreen } from '../../src/ui/PracticeSetupScreen.js';
import { selectAutoUnits } from '../../src/ui/unitProgress.js';
import { assert, assertDeepEqual, assertEqual, assertMatch, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');
const setup = await readFile(path.join(root, 'src/ui/PracticeSetupScreen.js'), 'utf8');
const screen = await readFile(path.join(root, 'src/ui/PracticeScreen.js'), 'utf8');
const css = await readFile(path.join(root, 'styles/practice.css'), 'utf8');
const appCss = await readFile(path.join(root, 'styles/app.css'), 'utf8');

test('setupPinyinUi：首界面去掉标题，开始练习/开始挑战两按钮都解锁媒体上下文', () => {
  assert(!setup.includes('sw-setup__title'), '不再渲染首界面大标题');
  assert(!setup.includes('准备好拼写了吗'), '不再显示首界面标题文案');
  assert(!setup.includes('data-setup-mode'), '不再保留简单/挑战模式按钮');
  assertMatch(setup, /data-setup-start="review"[\s\S]*?开始练习/);
  assertMatch(setup, /data-setup-start="effort"[\s\S]*?开始挑战/);
  assertMatch(setup, /for \(const button of this\.root\.querySelectorAll\('\[data-setup-start\]'\)\) \{[\s\S]*?const mode = button\.dataset\.setupStart === 'effort' \? 'effort' : 'review';[\s\S]*?sharedAudioSession\.unlock\(\);/);
});

test('setupPinyinUi：单元按钮去掉年级前缀并改网格，单元区内部滚动不撑出手机视口', () => {
  assertMatch(setup, /const shortUnitLabel = \(unit\) => \{[\s\S]*?label\.startsWith\(term\.label\)[\s\S]*?label\.slice\(term\.label\.length\)/);
  assertMatch(setup, /<span>\$\{escape\(shortUnitLabel\(unit\)\)\}<\/span>/);
  assertMatch(css, /\.sw-practice \{[\s\S]*?height: 100%;[\s\S]*?overflow: hidden;/);
  assertMatch(appCss, /html\.sw-kiosk,[\s\S]*?body\.sw-kiosk \{[\s\S]*?height: 100%;[\s\S]*?overflow: hidden;[\.\s\S]*?position: fixed;/);
  assertMatch(css, /\.sw-setup__section--units \{[\s\S]*?min-height: 0;[\s\S]*?overflow: hidden;/);
  assertMatch(css, /\.sw-setup__terms \{[\s\S]*?align-content: start;[\s\S]*?grid-auto-rows: max-content;[\s\S]*?overflow-y: auto;/);
  assertMatch(css, /\.sw-setup__term \{[\s\S]*?align-self: start;/);
  assertMatch(css, /\.sw-setup__units \{[\s\S]*?grid-template-columns: repeat\(auto-fill, minmax\(88px, 1fr\)\);/);
});

test('setupPinyinUi：答题页移除多余标题，中文翻译逐字显示拼音', () => {
  assert(!screen.includes('<p class="sw-practice__kind">'), '不再渲染题型标题');
  assert(!screen.includes('sw-practice__mix" aria-label="Question mix"'), '不再渲染本轮组成标题');
  assertMatch(screen, /import \{ pinyinForText \} from '\.\/pinyinData\.js';/);
  assertMatch(screen, /#pinyinTextHtml\(text\)/);
  assertMatch(screen, /prompt\?\.kind === 'translation'[\s\S]*?this\.#pinyinTextHtml\(prompt\.text\)/);
  assertMatch(screen, /sentenceTranslation \? `<p class="sw-cloze__translation">\$\{this\.#pinyinTextHtml\(this\.#current\.spec\.params\.sentenceTranslation\)\}/);
  assertMatch(css, /\.sw-pinyin-char \{[\s\S]*?flex-direction: column;[\s\S]*?align-items: center;/);
  assertMatch(css, /\.sw-practice__prompt\.is-translation \{[\s\S]*?flex-direction: column;[\s\S]*?row-gap: 4px;/);
  assertMatch(css, /\.sw-practice__prompt\.is-translation \.sw-practice__prompt-secondary \{[\s\S]*?display: block;/);
});

test('setupPinyinUi：静态拼音表覆盖多音字与标点对齐', () => {
  assertDeepEqual(pinyinForText('我喜欢苹果。'), ['wǒ', 'xǐ', 'huān', 'píng', 'guǒ', '']);
  assertDeepEqual(pinyinForText('书，书籍'), ['shū', '', 'shū', 'jí']);
  assertEqual(pinyinForText('书')[0], 'shū');
  assertEqual(pinyinForText('a。')[0], '');
});

test('setupPinyinUi：默认勾选严格遵循自动选择门槛，不强制勾选 nextNew', () => {
  const units = [
    { id: 'review', label: '一年级上 · 第1单元', grade: 1, term: '上', unit: 1, count: 20, practiced: 20, completed: true, mastered: false, dueCount: 18 },
    { id: 'new', label: '一年级上 · 第2单元', grade: 1, term: '上', unit: 2, count: 8, practiced: 0, completed: false, mastered: false, dueCount: 0 },
  ];
  const workspace = {
    units,
    terms: [{ id: 'g1-s1', label: '一年级上', units }],
    settings: { questionsPerPractice: 20, defaultMode: 'review' },
    autoSelection: (target, mode) => selectAutoUnits(units, target, { newWordLimit: 4 }),
  };
  const screen = new PracticeSetupScreen({ root: null, workspace, onStart() {} });
  assertEqual(screen.selectedUnits.has('review'), true);
  assertEqual(screen.selectedUnits.has('new'), false, '未掌握单元总词数已达目标题量，不应自动勾下一新单元');
  assertMatch(setup, /this\.selectedUnits = new Set\(auto\.selected\.map\(\(unit\) => unit\.id\)\);/);
  assert(!setup.includes('if (auto.nextNew) this.selectedUnits.add(auto.nextNew.id)'));
  assert(!setup.includes('this.auto.nextNew && Number(this.auto.newSlots'));
});

test('setupPinyinUi：单元短标签使用 Unit N，进度填充不受文本 span 规则干扰', () => {
  assertMatch(setup, /const match = short\.match\(\/第\\s\*\(\\d\+\)\\s\*单元\/\);/);
  assertMatch(setup, /if \(match\) return `Unit \$\{match\[1\]\}`;/);
  assertMatch(css, /\.sw-setup__unit-fill \{[\s\S]*?position: absolute;[\s\S]*?width: var\(--unit-progress, 0%\);[\s\S]*?height: 100%;/);
  assert(!css.includes('.sw-setup__unit span {'), '进度条 span 不应套用文本列的 grid/overflow 规则');
});
