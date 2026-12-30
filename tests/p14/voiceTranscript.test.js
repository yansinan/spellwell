/**
 * @layer tests
 * @phase P14
 * @doc §3.2 三层解耦架构
 */

import {
  advanceVoiceLetter,
  applyVoiceToText,
  extractVoiceLetters,
  flushVoiceOption,
  matchVoiceTargetSequence,
  normalizeVoiceSpelling,
  normalizeVoiceText,
  parseVoiceTokens,
  resolveVoiceOption,
} from '../../src/input/voiceTranscript.js';
import { assert, assertDeepEqual, assertEqual, test } from '../harness.js';

const option = (kind, text) => ({ kind, text });

test('voiceTranscript：白名单过滤中文、标点与数字，并折叠弯引号/横线', () => {
  assertEqual(normalizeVoiceText('C, A, T.'), 'c a t');
  assertEqual(normalizeVoiceText('嗯 c 啊 a t 的'), 'c a t');
  assertEqual(normalizeVoiceText('  cat-dog  '), 'cat-dog');
  assertEqual(normalizeVoiceText("don’t"), "don't");
  assertEqual(normalizeVoiceText('cat–dog'), 'cat-dog');
  assertEqual(normalizeVoiceText('１２３ＡＢＣ'), 'abc');
  assertEqual(normalizeVoiceText(''), '');
  assertEqual(normalizeVoiceSpelling('c a t'), 'cat');
  assertEqual(normalizeVoiceSpelling('嗯 c 啊 a t 的'), 'cat');
});

test('voiceTranscript：字母名、符号词与多字母 token 分类', () => {
  assertDeepEqual(parseVoiceTokens('see ay tee'), [
    option('letters', 'c'),
    option('letters', 'a'),
    option('letters', 't'),
  ]);
  assertDeepEqual(parseVoiceTokens('C A T'), [
    option('letters', 'c'),
    option('letters', 'a'),
    option('letters', 't'),
  ]);
  assertDeepEqual(parseVoiceTokens('ch'), [option('word', 'ch')]);
  assertDeepEqual(parseVoiceTokens('double u'), [option('letters', 'w')]);
  assertDeepEqual(parseVoiceTokens('double-u'), [option('letters', 'w')]);
  assertDeepEqual(parseVoiceTokens('jy in'), [option('letters', 'j'), option('letters', 'n')]);
  assertDeepEqual(parseVoiceTokens('apostrophe s'), [option('letters', "'s")]);
  assertDeepEqual(parseVoiceTokens('apostrophe yes'), [option('letters', "'s")]);
  assertDeepEqual(parseVoiceTokens('apostrophe'), [option('letters', "'")]);
  assertDeepEqual(parseVoiceTokens('single quote'), [option('letters', "'")]);
  assertDeepEqual(parseVoiceTokens('dash'), [option('letters', '-')]);
  assertDeepEqual(parseVoiceTokens('嗯 c 啊 a t 的'), [
    option('letters', 'c'),
    option('letters', 'a'),
    option('letters', 't'),
  ]);
  assertDeepEqual(parseVoiceTokens('the'), [option('word', 'the')]);
  assertDeepEqual(parseVoiceTokens('cat-dog'), [option('word', 'cat-dog')]);
  assertDeepEqual(parseVoiceTokens('...'), []);
});

test('voiceTranscript：文本题型接受字母、字母名与整词/整段拼写', () => {
  const whole = applyVoiceToText('c a t', { targetWord: 'cat' });
  assertEqual(whole.text, 'cat');
  assertEqual(whole.matchedWholeTarget, true);

  const fromPunctuation = applyVoiceToText('C, A, T.', { targetWord: 'cat' });
  assertEqual(fromPunctuation.text, 'cat');

  const fromLetterNames = applyVoiceToText('see ay tee', { targetWord: 'cat' });
  assertEqual(fromLetterNames.text, 'cat');
  assertEqual(fromLetterNames.matchedWholeTarget, false);

  const word = applyVoiceToText('cat', { targetWord: 'cat' });
  assertEqual(word.text, 'cat');
  assertEqual(word.matchedWholeTarget, true);

  const prefix = applyVoiceToText('cat', { targetWord: 'caterpillar' });
  assertEqual(prefix.text, 'cat');
  assertEqual(prefix.matchedWholeTarget, false);

  const splitWord = applyVoiceToText('c at', { targetWord: 'caterpillar' });
  assertEqual(splitWord.text, 'cat');

  const noisy = applyVoiceToText('the c a t', { targetWord: 'cat' });
  assertEqual(noisy.text, 'cat');
});

test('voiceTranscript：多字母 token 受目标前缀约束，单字母错误保留', () => {
  const garbageWord = applyVoiceToText('catter', { targetWord: 'cat' });
  assertEqual(garbageWord.text, '');
  assertEqual(garbageWord.appended, '');

  const partialGarbage = applyVoiceToText('c xt', { targetWord: 'cat' });
  assertEqual(partialGarbage.text, 'c');

  const wrongLetter = applyVoiceToText('b', { targetWord: 'cat' });
  assertEqual(wrongLetter.text, 'b');

  const chineseOnly = applyVoiceToText('嗯嗯', { targetWord: 'cat' });
  assertEqual(chineseOnly.text, '');
  assertEqual(chineseOnly.appended, '');
});

test('voiceTranscript：T-EDIT/T-JUDGE-FIX 未修改的预填由首个语音字母清空重拼', () => {
  const prefilled = applyVoiceToText('f i', {
    targetWord: 'fish',
    currentInput: 'fia',
    initialText: 'fia',
  });
  assertEqual(prefilled.text, 'fi');
  assertEqual(prefilled.resetPrefill, true);

  const prefilledWordChunks = applyVoiceToText('fi xt', {
    targetWord: 'fixture',
    currentInput: 'fxt',
    initialText: 'fxt',
  });
  assertEqual(prefilledWordChunks.text, 'fixt');
  assertEqual(prefilledWordChunks.resetPrefill, true);

  const edited = applyVoiceToText('s h', {
    targetWord: 'fish',
    currentInput: 'fi',
    initialText: 'fia',
  });
  assertEqual(edited.text, 'fish');
  assertEqual(edited.resetPrefill, false);
});

test('voiceTranscript：完整拼写替换当前输入并包含符号', () => {
  const replaced = applyVoiceToText('fish', {
    targetWord: 'fish',
    currentInput: 'xyz',
    initialText: 'xyz',
  });
  assertEqual(replaced.text, 'fish');
  assertEqual(replaced.matchedWholeTarget, true);

  const hyphen = applyVoiceToText('c a t dash d o g', { targetWord: 'cat-dog' });
  assertEqual(hyphen.text, 'cat-dog');

  const apostrophe = applyVoiceToText('d o n apostrophe t', { targetWord: "don't" });
  assertEqual(apostrophe.text, "don't");

  const literalApostrophe = applyVoiceToText("don't", { targetWord: "don't" });
  assertEqual(literalApostrophe.text, "don't");
});

test('voiceTranscript：选项题型只有完整拼出选项才选中', () => {
  const options = ['ae', 'ie', 'ou', 'ch'];

  const chWord = resolveVoiceOption('ch', { options });
  assertEqual(chWord.selectedIndex, 3);
  assertEqual(chWord.selectedText, 'ch');
  assertEqual(chWord.buffer, '');

  const chSpelled = resolveVoiceOption('c h', { options });
  assertEqual(chSpelled.selectedIndex, 3);

  const chNames = resolveVoiceOption('see aitch', { options });
  assertEqual(chNames.selectedIndex, 3);

  const partial = resolveVoiceOption('c', { options });
  assertEqual(partial.selectedIndex, null);
  assertEqual(partial.buffer, 'c');
  assertEqual(partial.pending, true);

  const completed = resolveVoiceOption('h', { options, buffer: partial.buffer });
  assertEqual(completed.selectedIndex, 3);
  assertEqual(completed.buffer, '');
});

test('voiceTranscript：短选项与更长选项有前缀歧义时先等待，超时才选短项', () => {
  const options = ['a', 'ae'];

  const shortOnly = resolveVoiceOption('a', { options });
  assertEqual(shortOnly.selectedIndex, null);
  assertEqual(shortOnly.buffer, 'a');
  assertEqual(shortOnly.pending, true);

  const long = resolveVoiceOption('e', { options, buffer: shortOnly.buffer });
  assertEqual(long.selectedIndex, 1);
  assertEqual(long.selectedText, 'ae');

  const wait = resolveVoiceOption('a', { options });
  const flushed = flushVoiceOption(wait.buffer, options);
  assertEqual(flushed.selectedIndex, 0);
  assertEqual(flushed.selectedText, 'a');

  const exact = resolveVoiceOption('ae', { options });
  assertEqual(exact.selectedIndex, 1);

  const timeoutPrefixOnly = flushVoiceOption('a', ['ae']);
  assertEqual(timeoutPrefixOnly.selectedIndex, null);
  assertEqual(timeoutPrefixOnly.buffer, '');
});

test('voiceTranscript：禁用选项、未知文本、重复选项与单词选项', () => {
  const disabled = resolveVoiceOption('ch', {
    options: [{ text: 'ch', disabled: true }, 'ae'],
  });
  assertEqual(disabled.selectedIndex, null);
  assertEqual(disabled.buffer, '');

  const unknown = resolveVoiceOption('the', { options: ['ae', 'ch'] });
  assertEqual(unknown.selectedIndex, null);
  assertEqual(unknown.buffer, '');
  assertEqual(unknown.pending, false);

  const duplicate = resolveVoiceOption('ch', { options: ['ch', 'ch'] });
  assertEqual(duplicate.selectedIndex, 0);

  const words = resolveVoiceOption('cat', { options: ['cat', 'dog'] });
  assertEqual(words.selectedIndex, 0);

  const wordSpelled = resolveVoiceOption('c a t', { options: ['cat', 'dog'] });
  assertEqual(wordSpelled.selectedIndex, 0);

  const resetBuffer = resolveVoiceOption('h', { options: ['ch', 'sh'], buffer: 'c' });
  assertEqual(resetBuffer.selectedIndex, 0);
});

test('voiceTranscript：T-SEQUENCE 整段拼写匹配目标单位序列，而不是单个选项', () => {
  const pencil = matchVoiceTargetSequence('P, E, N C I L.', ['p', 'e', 'n', 'c', 'i', 'l']);
  assertDeepEqual(pencil.indices, [0, 1, 2, 3, 4, 5]);
  assertEqual(pencil.consumed, 6);

  const book = matchVoiceTargetSequence('B, O O, K.', ['b', 'oo', 'k']);
  assertDeepEqual(book.indices, [0, 1, 2]);
  assertEqual(book.consumed, 4);

  assertDeepEqual(matchVoiceTargetSequence('P, E, N', ['p', 'e', 'n', 'c', 'i', 'l']).indices, [0, 1, 2]);
  assertDeepEqual(matchVoiceTargetSequence('oo k', ['b', 'oo', 'k'], { startIndex: 1 }).indices, [1, 2]);
  assertDeepEqual(matchVoiceTargetSequence('xyz', ['p', 'e', 'n', 'c', 'i', 'l']).indices, []);
  assertDeepEqual(matchVoiceTargetSequence('b o', ['b', 'oo', 'k']).indices, []);
});


test('voiceTranscript：过程文本拆成单字母流，连着的字母/整词也逐个处理', () => {
  assertDeepEqual(extractVoiceLetters('b'), ['b']);
  assertDeepEqual(extractVoiceLetters('p e n c i l'), ['p', 'e', 'n', 'c', 'i', 'l']);
  assertDeepEqual(extractVoiceLetters('pencil'), []);
  assertDeepEqual(extractVoiceLetters('[unk] B, A, [unk]'), ['b', 'a']);
  assertDeepEqual(extractVoiceLetters('bee'), ['b']);
});

test('voiceTranscript：逐字母拼写包含撇号/连字符时按完整字符流填入', () => {
  assertDeepEqual(extractVoiceLetters("don't"), []);
  assertDeepEqual(extractVoiceLetters('cat-dog'), []);
  assertDeepEqual(extractVoiceLetters('d o n apostrophe t'), ['d', 'o', 'n', "'", 't']);
  assertDeepEqual(extractVoiceLetters('c a t dash d o g'), ['c', 'a', 't', '-', 'd', 'o', 'g']);

  let text = '';
  for (const letter of extractVoiceLetters('f i s h')) {
    const result = advanceVoiceLetter('fish', text, letter);
    if (result.accepted) text = result.text;
  }
  assertEqual(text, 'fish');

  let apostrophe = '';
  for (const letter of extractVoiceLetters('d o n apostrophe t')) {
    const result = advanceVoiceLetter("don't", apostrophe, letter);
    if (result.accepted) apostrophe = result.text;
  }
  assertEqual(apostrophe, "don't");
});

test('voiceTranscript：逐字母只接受当前期待位置上的正确字母', () => {
  let state = advanceVoiceLetter('book', '', 'b');
  assertEqual(state.accepted, true);
  assertEqual(state.text, 'b');
  state = advanceVoiceLetter('book', state.text, 'b');
  assertEqual(state.accepted, false);
  assertEqual(state.text, 'b');
  state = advanceVoiceLetter('book', 'b', 'p');
  assertEqual(state.accepted, false);
  state = advanceVoiceLetter('book', 'b', 'o');
  assertEqual(state.accepted, true);
  assertEqual(state.text, 'bo');
  state = advanceVoiceLetter('book', 'bo', 'o');
  assertEqual(state.text, 'boo');
  state = advanceVoiceLetter('book', 'boo', 'k');
  assertEqual(state.text, 'book');
  assertEqual(advanceVoiceLetter('book', 'book', 'x').accepted, false);
  assertEqual(advanceVoiceLetter('book', 'zz', 'b').accepted, false);
});
