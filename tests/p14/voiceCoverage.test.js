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
const tokens = await readFile(path.join(root, 'styles/tokens.css'), 'utf8');

test('voiceCoverage：文本输入题型直接按当前题型输入框写入，与焦点位置无关', () => {
  assertMatch(
    screen,
    /#voiceTextInput\(\)[\s\S]*?\[data-role="type-input"\], \[data-role="cloze-input"\], \[data-role="edit-input"\], \[data-role="judge-input"\]/,
  );
  assertMatch(screen, /#acceptVoiceTextLetter\(letter, input\)[\s\S]*?input\.value = result\.text;/);
  assert(!screen.includes('document.activeElement === input'), '不能用焦点门控语音写入');
});

test('voiceCoverage：语音只下发字母 grammar，不再把整词/选项作为热词', () => {
  assertMatch(screen, /#voiceGrammar\(\) \{\n    return \[\];\n  \}/);
  assertMatch(screen, /#bindQuestion\(\)[\s\S]*?this\.#voice\.setGrammar\(this\.#voiceGrammar\(\)\)/);
  assertMatch(service, /def normalize_grammar\(extra: Any = None\)/);
  assert(!screen.includes('words.add(target)'), '前端不应再下发目标词 grammar');
  assert(!service.includes('grammar.append(word)'), 'Vosk 服务端不应再加入整词 grammar');
});

test('voiceCoverage：T-SEGMENT 接入语音字母流并按单位选中间隙', () => {
  assertMatch(screen, /spec\.typeId === 'T-SEGMENT'\) return true;/);
  assertMatch(screen, /#acceptVoiceLetter\(letter\)[\s\S]*?spec\?\.typeId === 'T-SEGMENT'[\s\S]*?#acceptVoiceSegmentLetter\(letter\)/);
  assertMatch(screen, /#acceptVoiceSegmentLetter\(letter\)[\s\S]*?this\.#toggleGap\(gapIndex\)/);
});

test('voiceCoverage：TTS 开始朗读时清空上一段语音的 utterance 去重前缀', () => {
  assertMatch(screen, /#speech = createSpeechService\(\{[\s\S]*?if \(speaking\) \{[\s\S]*?this\.#voiceUtteranceFed = '';/);
});

test('voiceCoverage：iOS 不自动播放但预取音频，播放按钮由真实音频状态驱动', async () => {
  assertMatch(screen, /#autoSpeakWord\(\)[\s\S]*?this\.#speech\.preloadWord\?\.\(word\);/);
  assertMatch(screen, /isIOSAudioAutoplayRestricted\(\)\) return false;/);
  const speech = await readFile(path.join(root, 'src/ui/speech.js'), 'utf8');
  assertMatch(speech, /playWordAudio/);
  assertMatch(speech, /utterance\.addEventListener\?\.\('start', \(\) => \{[\s\S]*?setSpeaking\(true\);/);
  assertMatch(speech, /preloadWord/);
});

test('voiceCoverage：错误识别字母在答案输入框内显示，并在正确字母到来时清除', () => {
  assertMatch(screen, /#showVoiceWrongInInput\(/);
  assertMatch(screen, /#showVoiceWrongInSlot\(/);
  assertMatch(screen, /#clearVoiceWrongLetter\(/);
  assertMatch(screen, /#shouldShowVoiceWrong\(/);
  assertMatch(screen, /#voiceBackend === 'ensemble' && this\.#voiceEventSource === 'vosk'/);
  assertMatch(screen, /createVoiceWrongGate/);
  assertMatch(screen, /classList\.add\('is-voice-wrong'\)/);
  assertMatch(screen, /#acceptVoiceTextLetter\(letter, input\)[\s\S]*?#showVoiceWrongInInput/);
  assertMatch(screen, /#showVoiceWrongInInput\(input, base, letter\)[\s\S]*?input\.value = `\$\{base\}\$\{normalized\}`/);
  assertMatch(screen, /#acceptVoiceUnitLetter\(letter\)[\s\S]*?#showVoiceWrongInSlot/);
  assertMatch(screen, /#acceptVoiceSegmentLetter\(letter\)[\s\S]*?#showVoiceWrongInSlot/);
  assert(!screen.includes('voiceWrongBadgeHtml'), '不再使用独立错误徽标');
  assert(!screen.includes('sw-voice-wrong'), '输入框外不再有独立错误徽标样式');
  assert(tokens.includes('--sw-wrong:'), '错误字母必须有独立颜色 token');
  assert(tokens.includes('--sw-wrong-soft:'));
});
