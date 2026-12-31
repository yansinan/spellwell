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
const setupScreen = await readFile(path.join(root, 'src/ui/PracticeSetupScreen.js'), 'utf8');
const speech = await readFile(path.join(root, 'src/ui/speech.js'), 'utf8');
const audioSession = await readFile(path.join(root, 'src/input/audioSession.js'), 'utf8');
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

test('voiceCoverage：共享 AudioContext、手势解锁与音频预取，保留自动朗读', () => {
  assertMatch(screen, /#autoSpeakWord\(\)[\s\S]*?this\.#speech\.preloadWord\?\.\(word, \{ foreground: true \}\);/);
  assert(!screen.includes('isIOSAudioAutoplayRestricted'), '不再直接关闭 iOS 自动朗读，改用已解锁的共享上下文');
  assertMatch(screen, /#speech = createSpeechService\(\{\s*audioSession: sharedAudioSession,/);
  assertMatch(screen, /#voice = createVoiceController\(\{[\s\S]*?audioSession: sharedAudioSession,/);
  assertMatch(speech, /decodeAudioData/);
  assertMatch(speech, /createBufferSource/);
  assert(!speech.includes('new Audio'), '单词播放不使用 HTMLAudioElement');
  assertMatch(speech, /playWordAudio/);
  assertMatch(speech, /utterance\.addEventListener\?\.\('start', \(\) => \{[\s\S]*?setSpeaking\(true\);/);
  assertMatch(speech, /preloadWord/);
  assertMatch(audioSession, /const unlock = \(\) => \{/);
  assertMatch(audioSession, /source\.start\(0\)/);
  assertMatch(setupScreen, /sharedAudioSession\.unlock\(\);/);
  assert(!setupScreen.includes('primeMicrophone'), '开始练习不再重复请求麦克风权限');
});

test('voiceCoverage：Hear word 改为耳朵图标按钮，开启语音时同行显示头部语音状态按钮', () => {
  assertMatch(screen, /const EAR_ICON = /);
  assertMatch(screen, /sw-speech-button--icon/);
  assert(!screen.includes('<span>Hear word</span>'), 'Hear word 按钮不再显示文字');
  assertMatch(screen, /#voiceInlineButtonHtml\(/);
  assertMatch(screen, /data-action="voice-status"/);
  assertMatch(screen, /const hidden = this\.#voiceAvailable \? '' : ' hidden';/);
  assertMatch(screen, /button\.hidden = !available;/);
  assertMatch(screen, /#voiceStatusIcon\(/);
  assertMatch(screen, /statusButton\.dataset\.voiceState = visual;/);
  assertMatch(screen, /statusButton\.hidden = !\(this\.#voice\.enabled && available\);/);
  assertMatch(screen, /statusButton\.innerHTML = this\.#voiceStatusIcon\(visual\);/);
});

test('voiceCoverage：新题首次朗读输入区灰化且选项保留，不隐藏', async () => {
  const practiceCss = await readFile(path.join(root, 'styles/practice.css'), 'utf8');
  assertMatch(practiceCss, /\.sw-practice__stage\.is-reading \.sw-type-row,[\s\S]*?\.sw-practice__stage\.is-reading \.sw-segments \{\s*pointer-events: none;/);
  assertMatch(practiceCss, /\.sw-practice__stage\.is-reading \.sw-type-input,[\s\S]*?\.sw-practice__stage\.is-reading \.sw-slot \{[\s\S]*?var\(--sw-ink-faint\)/);
  assert(!practiceCss.includes('.sw-practice__stage.is-reading .sw-tiles'), '选项区不灰化也不隐藏');
  const readingCss = practiceCss.slice(practiceCss.indexOf('.sw-practice__stage.is-reading'), practiceCss.indexOf('.sw-practice__stage.is-reading') + 600);
  assert(!readingCss.includes('visibility: hidden'), '答题区不再通过 visibility 隐藏');
  assert(!practiceCss.includes('.sw-practice__stage.is-correct .sw-type-row'), '成功确认态不隐藏答案区');
  assertMatch(screen, /#questionReading\) this\.#setQuestionReading\(false\)/);
  assertMatch(screen, /#setVoiceInputPaused\(true\);[\s\S]*?this\.#speech\.stop\(\);/);
});

test('voiceCoverage：当前题预取下一题单词音频，朗读按钮与语音按钮用图标状态表达', () => {
  assertMatch(screen, /const nextSpec = this\.#session\?\.specs\?\.\[this\.#session\?\.currentIndex \+ 1\];/);
  assertMatch(screen, /const nextWord = this\.#session\.getWordText\(nextSpec\.target\.id\);[\s\S]*?this\.#speech\.preloadWord\?\.\(nextWord\);/);
  assertMatch(screen, /const WAIT_ICON = /);
  assertMatch(screen, /#waveformHtml\('speech', this\.#speechLevel\)/);
  assertMatch(screen, /#waveformHtml\('voice', this\.#voiceLevel\)/);
  assertMatch(screen, /data-waveform="\$\{kind\}"/);
  assertMatch(screen, /#applyWaveLevel\(\)/);
  assertMatch(screen, /#speechButtonIcon\(state\)/);
  assertMatch(screen, /#updateSpeechButtons\(\)/);
  assertMatch(screen, /button\.dataset\.speechState = state;/);
  assertMatch(screen, /onPlaybackStateChange/);
  assertMatch(speech, /setPlaybackState\('loading'\)/);
  assertMatch(speech, /setPlaybackState\('speaking'\)/);
  assertMatch(screen, /#voiceButtonHtml\(\)[\s\S]*?this\.#voiceStatusIcon\(visual\)\}<span class="sw-voice__label">/);
  assertMatch(screen, /button\.innerHTML = `\$\{this\.#voiceStatusIcon\(visual\)\}<span class="sw-voice__label">/);
});

test('voiceCoverage：朗读时语音按钮显示独立 paused 图标，音频裁剪首尾静音', async () => {
  assertMatch(screen, /#voiceVisualStatus\(/);
  assertMatch(screen, /return paused \? 'paused' : status;/);
  assertMatch(screen, /status === 'paused'\) \{[\s\S]*?M15\.5 6\.5v5\.5/);
  assertMatch(screen, /this\.#voiceInputPaused \|\| this\.#speechSpeaking/);
  const appCss = await readFile(path.join(root, 'styles/app.css'), 'utf8');
  const practiceCss = await readFile(path.join(root, 'styles/practice.css'), 'utf8');
  assertMatch(appCss, /\.sw-voice-status\[data-voice-state="paused"\]/);
  assertMatch(appCss, /\.sw-voice\[hidden\] \{/);
  assertMatch(practiceCss, /\.sw-voice\[data-voice-state="paused"\]/);
  assertMatch(speech, /trimSilenceBounds/);
  assertMatch(speech, /source\.start\(0, decoded\.offset, decoded\.duration\)/);
});

test('voiceCoverage：答对复述先逐字母再读单词，反馈复用顶部操作行', async () => {
  assertMatch(speech, /const speakSpellingWord = \(text, \{ onDone = null \} = \{\}\) =>/);
  assertMatch(speech, /const phrase = letters\.length > 0 \? `\$\{letters\.join\(', '\)\}, \$\{clean\}` : clean;/);
  assertMatch(speech, /url: spellAudioUrl\(clean\)/);
  assertMatch(screen, /preloadSpellingWord\?\.\(word\)/);
  assertMatch(screen, /#speakCorrectWord\(advance\)/);
  assertMatch(screen, /#speakCorrectWord\(onDone\)/);
  assertMatch(screen, /speakSpellingWord\(word, \{ onDone \}\)/);
  assert(!screen.includes('feedbackSpeechHtml'), '反馈区不再渲染第二套听单词/语音按钮');
  assert(!screen.includes("querySelector('.sw-speech-actions')?.remove()"), '顶部朗读操作行不能被移除');
  assertMatch(screen, /#ensureTopSentenceButton\(\)/);
  assertMatch(screen, /actions\.appendChild\(button\)/);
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
