/**
 * @layer tests
 * @phase P14
 * @doc §3.2 三层解耦架构
 *
 * 全题型语音覆盖守卫：文本输入题型不依赖焦点；整词 grammar 会下发；
 * T-SEGMENT 也能按字母/整词流选择间隙。
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, assertMatch, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');
const screen = await readFile(path.join(root, 'src/ui/PracticeScreen.js'), 'utf8');
const service = await readFile(path.join(root, 'tools/vosk/vosk_service.py'), 'utf8');

test('voiceCoverage：文本输入题型直接按当前题型输入框写入，与焦点位置无关', () => {
  assertMatch(
    screen,
    /#voiceTextInput\(\)[\s\S]*?\[data-role="type-input"\], \[data-role="cloze-input"\], \[data-role="edit-input"\], \[data-role="judge-input"\]/,
  );
  assertMatch(screen, /#acceptVoiceTextLetter\(letter, input\)[\s\S]*?input\.value = result\.text;/);
  assert(!screen.includes('document.activeElement === input'), '不能用焦点门控语音写入');
});

test('voiceCoverage：当前题目的目标词/单位/选项会下发给 Vosk 以支持整词识别', () => {
  assertMatch(screen, /#voiceGrammar\(\)[\s\S]*?bundle\?\.word\?\.text/);
  assertMatch(screen, /#voiceGrammar\(\)[\s\S]*?#voiceOptionButtons\(\)/);
  assertMatch(screen, /#bindQuestion\(\)[\s\S]*?this\.#voice\.setGrammar\(this\.#voiceGrammar\(\)\)/);
  assertMatch(service, /isinstance\(extra, \(list, tuple\)\)/);
  assert(service.includes('grammar.append(word)'), '服务端应保留合法的整词 grammar');
});

test('voiceCoverage：T-SEGMENT 接入语音字母流并按单位选中间隙', () => {
  assertMatch(screen, /spec\.typeId === 'T-SEGMENT'\) return true;/);
  assertMatch(screen, /#acceptVoiceLetter\(letter\)[\s\S]*?spec\?\.typeId === 'T-SEGMENT'[\s\S]*?#acceptVoiceSegmentLetter\(letter\)/);
  assertMatch(screen, /#acceptVoiceSegmentLetter\(letter\)[\s\S]*?this\.#toggleGap\(gapIndex\)/);
});

test('voiceCoverage：TTS 开始朗读时清空上一段语音的 utterance 去重前缀', () => {
  assertMatch(screen, /#speech = createSpeechService\(\{[\s\S]*?if \(speaking\) \{[\s\S]*?this\.#voiceUtteranceFed = '';/);
});
