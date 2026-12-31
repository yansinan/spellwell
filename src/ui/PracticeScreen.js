/**
 * @layer ui
 * @phase P4
 * @doc §2.1 孩子端（学习模块）
 *
 * P1 学习端：只渲染 RenderModel、收集语义 InputEvent、调用 PracticeSession。
 * 不实现判定算法；不写学习状态；学习界面保持纯英文。
 * T-SEQUENCE 同时支持点选与指针拖拽；已选单位可再次点击取消/修改。
 * 拖拽靠近槽位会吸附；未命中会弹回待选区；反馈音效由 Web Audio 合成。
 */

import { findNearestSlot } from './dragGeometry.js';
import { shouldAutoConfirm } from './autoSubmit.js';
import { buildAnswerEvents } from './answerEvents.js';
import { buildGiveUpEvents } from './giveUp.js';
import { nextFocusKey, restoreFocusKey } from './focusNavigation.js';
import { isTapMovement } from './pointerGesture.js';
import { insertUnit, insertionIndexForPoint, previewInsertUnit } from './sequenceOrder.js';
import { createSoundPlayer } from './sound.js';
import { buildReport, summarizeSession } from './analytics.js';
import { buildCompletionSummary } from './completionSummary.js';
import { selectPrompt, selectRecallPrompt } from './promptSelector.js';
import { createSpeechService } from './speech.js';
import { createVoiceWrongGate } from './voiceWrongGate.js';
import { sharedAudioSession } from '../input/audioSession.js';
import { createVoiceController, voiceStatusLabel } from './VoiceController.js';
import {
  advanceVoiceLetter,
  extractVoiceLetters,
  flushVoiceOption,
  normalizeVoiceSpelling,
  resolveVoiceOption,
} from '../input/voiceTranscript.js';
import { addSpeedRecord, bestSpeed, formatElapsed, formatPace } from './speedStats.js';
import { syncBadgeMarkup } from './SyncStatus.js';
import { pinyinForText } from './pinyinData.js';

const TYPE_COPY = Object.freeze({
  'T-SEQUENCE': {
    title: 'Build the word',
    hint: 'Tap the sounds in order.',
  },
  'T-FILL': { title: 'Fill the gap', hint: 'Choose the missing sound.' },
  'T-TYPE': { title: 'Type the word', hint: '' },
  'T-REORDER': { title: 'Put the sounds in order', hint: 'Tap two sounds to swap.' },
  'T-EDIT': { title: 'Fix the word', hint: '' },
  'T-SEGMENT': { title: 'Mark the sounds', hint: 'Tap the gaps.' },
  'T-MATCH': { title: 'Find the sound', hint: 'Select every word with the target sound.' },
  'T-JUDGE-FIX': { title: 'Judge the spelling', hint: '' },
  'T-CLOZE': { title: 'Finish the sentence', hint: '' },
});

/**
 * 默认语音后端为 Vosk + Moonshine 聚合；URL 可用 `?voice=vosk` /
 * `?voice=moonshine` / `?voice=ensemble` 单独对照。
 * 不把后端开关暴露到学习界面。
 * @returns {'vosk'|'moonshine'|'ensemble'}
 */
function voiceBackendFromLocation() {
  try {
    const search = globalThis.location?.search ?? '';
    const voice = new URLSearchParams(search).get('voice');
    if (voice === 'vosk') return 'vosk';
    if (voice === 'moonshine') return 'moonshine';
    return 'ensemble';
  } catch {
  return 'ensemble';
}

}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const SPEAKER_ICON = `<svg class="sw-speech-button__icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const EAR_ICON = `<svg class="sw-speech-button__icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 2.6-1.5 3.9-2.8 5-1 1-1.7 1.8-1.7 3.2a2.5 2.5 0 0 1-5 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.2-.7 1.9-1.5 2.5-1 .8-1.5 1.4-1.5 2.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const WAIT_ICON = `<svg class="sw-speech-button__icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M7 4h10M7 20h10M8 4c0 4 3 5 4 8-1 3-4 4-4 8M16 4c0 4-3 5-4 8 1 3 4 4 4 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;


export class PracticeScreen {
  #root;
  #session;
  #sync = null;
  #debug;
  #current = null;
  #mix = '';
  #events = [];
  #locked = false;
  #timers = new Set();
  #drag = null;
  #press = null;
  #pendingFocusKey = null;
  #suppressClick = false;
  #previewGap = null;
  #previewKey = null;
  #onResult;
  #loadReport;
  #onNewPractice;
  #onChangePractice;
  #reorderOrder = [];
  #reorderInitial = [];
  #reorderSelected = null;
  #judgeDecision = null;
  #composing = false;
  #autoTimer = null;
  #lastPointerAt = 0;
  #speedHistory;
  #onSpeedRecord;
  #buildRepairSpec;
  #repairWords = new Set();
  #startedAt = null;
  #clockHandle = null;
  #speedRecorded = false;
  #variant = 'practice';
  #onRetestWrong;
  #sound = createSoundPlayer();
  #voiceBackend = voiceBackendFromLocation();
  #voiceAvailable = true;
  #voice = createVoiceController({
    sound: this.#sound,
    backend: this.#voiceBackend,
    audioSession: sharedAudioSession,
    onLevel: (level) => {
      this.#voiceLevel = level;
      this.#applyWaveLevel();
    },
    onTranscript: (text, event) => this.#applyVoiceTranscript(text, event),
    onPartial: (text, event) => this.#applyVoicePartial(text, event),
    onStateChange: (state) => {
      this.#voiceAvailable = state.available !== false;
      if (state.status === 'off' || state.status === 'error' || state.status === 'unavailable') {
        this.#voiceUtteranceFed = '';
        this.#voiceUnitPending = '';
        this.#voiceSegmentUnit = 0;
        this.#clearVoiceWrongLetter();
      }
      this.#updateVoiceButton();
    },
  });
  #speech = createSpeechService({
    audioSession: sharedAudioSession,
    onPlaybackStateChange: (state) => {
      this.#speechState = state;
      this.#updateSpeechButtons();
    },
    onLevelChange: (level) => {
      this.#speechLevel = level;
      this.#applyWaveLevel();
    },
    onPlaybackIdle: () => {
      if (this.#speechSpeaking) return;
      if (this.#questionReading) {
        this.#setQuestionReading(false);
        if (!this.#locked) this.#setVoiceInputPaused(false);
      }
    },
    onChange: (speaking) => {
      this.#speechSpeaking = Boolean(speaking);
      if (speaking) {
        // TTS 会打断当前语音流；开始朗读时清掉上一段的去重前缀，
        // 避免 TTS 结束后的新字母被误当成旧 utterance 的重复前缀。
        this.#voiceUtteranceFed = '';
        this.#voiceUnitPending = '';
        this.#voiceSegmentUnit = 0;
        this.#voice.handleSpeechSpeaking(true);
        // 自动朗读开始时把“朗读结束后希望 ASR 处于的状态”设为打开；
        // 朗读期间 speechActive 仍保证暂停，结束后由状态机恢复。
        if (this.#questionReading) this.#setVoiceInputPaused(false);
        this.#updateVoiceButton();
      } else {
        for (const button of this.#root?.querySelectorAll?.('[data-action="speak-sentence"]') ?? []) {
          button.classList.remove('is-speaking');
        }
        if (this.#questionReading) this.#setQuestionReading(false);
        this.#voice.handleSpeechSpeaking(false);
        this.#updateVoiceButton();
      }
    },
  });
  #voiceBuffer = '';
  #voiceOptionTimer = null;
  #voiceUtteranceFed = '';
  #voiceUnitPending = '';
  #voiceSegmentUnit = 0;
  #voiceWrong = null;
  #voiceWrongSlot = null;
  #voiceWrongGate = createVoiceWrongGate();
  #voiceEventSource = '';
  #voiceInputPaused = false;
  #speechSpeaking = false;
  #questionReading = false;
  #speechState = 'idle';
  #voiceLevel = 0;
  #speechLevel = 0;

  /**
   * @param {{
   *   root: HTMLElement,
   *   session: import('./PracticeSession.js').PracticeSession,
   *   debug?: boolean,
   *   onResult?: (result: import('../core/contracts.js').AttemptResult) => Promise<void>|void,
   *   loadReport?: () => Promise<{attempts: any[], wordStates: any[], graphemeStates: any[]}>,
   *   onNewPractice?: (() => void)|null,
   *   onChangePractice?: (() => void)|null,
   *   speedHistory?: {at: number, elapsedMs: number, questions: number, secondsPerQuestion: number}[],
   *   onSpeedRecord?: ((record: {at: number, elapsedMs: number, questions: number, secondsPerQuestion: number}) => void)|null,
   *   buildRepairSpec?: ((input: {wordId: string, originalType: string, errorType?: string, seed?: number|string}) => Promise<import('../core/contracts.js').QuestionSpec|null>)|null
   * }} input
   */
  constructor({ root, session, debug = false, onResult = null, loadReport = null, onNewPractice = null, onChangePractice = null, speedHistory = [], onSpeedRecord = null, buildRepairSpec = null, sync = null, variant = 'practice', onRetestWrong = null }) {
    if (!root) throw new Error('PracticeScreen needs a root element');
    if (!session) throw new Error('PracticeScreen needs a PracticeSession');
    if (onResult !== null && typeof onResult !== 'function') throw new Error('onResult must be a function');
    if (loadReport !== null && typeof loadReport !== 'function') throw new Error('loadReport must be a function');
    if (onNewPractice !== null && typeof onNewPractice !== 'function') throw new Error('onNewPractice must be a function');
    if (onChangePractice !== null && typeof onChangePractice !== 'function') throw new Error('onChangePractice must be a function');
    if (onSpeedRecord !== null && typeof onSpeedRecord !== 'function') throw new Error('onSpeedRecord must be a function');
    if (buildRepairSpec !== null && typeof buildRepairSpec !== 'function') throw new Error('buildRepairSpec must be a function');
    this.#root = root;
    this.#session = session;
    this.#debug = debug;
    this.#onResult = onResult;
    this.#loadReport = loadReport;
    this.#onNewPractice = onNewPractice;
    this.#onChangePractice = onChangePractice;
    this.#speedHistory = Array.isArray(speedHistory) ? speedHistory : [];
    this.#onSpeedRecord = onSpeedRecord;
    if (variant !== 'practice' && variant !== 'exam') throw new Error('variant must be practice or exam');
    this.#variant = variant;
    this.#onRetestWrong = typeof onRetestWrong === 'function' ? onRetestWrong : null;
    this.#buildRepairSpec = buildRepairSpec;
    this.#sync = sync;
  }

  mount() {
    this.#root.dataset.phase = 'P3';
    this.#root.dataset.surface = 'practice';
    // 焦点落在 body 时（Safari 点击按钮不聚焦、页面刚打开、点过空白处），
    // #root 收不到 keydown，这里挂一个 document 级兜底入口。
    // 处理函数存在 root 上，重复 mount 不会叠加监听。
    const rootEl = /** @type {any} */ (this.#root);
    if (!rootEl.__swArrowHandler) {
      rootEl.__swArrowHandler = (event) => rootEl.__swArrowOwner?.(event);
      document.addEventListener('keydown', rootEl.__swArrowHandler, true);
    }
    rootEl.__swArrowOwner = (event) => this.#onGlobalArrow(event);
    // 本轮构成在开始时算一次，避免中途插入强化题后数字跳动。
    this.#mix = this.#buildMixLabel();
    // 所有 root 级监听只安装一次，并转发给当前 PracticeScreen。
    // 否则从练习/考试反复进入时，旧 screen 的监听会残留，造成重复提交和焦点被旧视图抢走。
    if (!rootEl.__swPracticeClickHandler) {
      rootEl.__swPracticePointerDownHandler = (event) => {
        const owner = rootEl.__swPracticeOwner;
        if (!owner) return;
        owner.#sound.unlock();
        owner.#onAnswerPointerDown(event);
      };
      rootEl.__swPracticePointerUpHandler = (event) => {
        rootEl.__swPracticeOwner?.#onAnswerPointerUp(event);
      };
      rootEl.__swPracticePointerCancelHandler = (event) => {
        rootEl.__swPracticeOwner?.#onAnswerPointerCancel(event);
      };
      rootEl.__swPracticeKeyDownHandler = (event) => {
        const owner = rootEl.__swPracticeOwner;
        if (!owner) return;
        owner.#sound.unlock();
        if (event.repeat) return;
        if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
        const target = /** @type {HTMLElement} */ (event.target);
        if (target instanceof Element && target.closest('button, a, input, textarea, select, [contenteditable="true"], [role="button"]')) return;
        const retry = rootEl.querySelector('[data-action="retry"]');
        if (retry) {
          event.preventDefault();
          retry.click();
        }
      };
      rootEl.__swPracticeControlKeyHandler = (event) => {
        const owner = rootEl.__swPracticeOwner;
        if (!owner) return;
        const activate = event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar' || event.code === 'Space';
        if (!activate || event.isComposing || event.keyCode === 229) return;
        const target = /** @type {HTMLElement} */ (event.target);
        const control = target instanceof Element ? target.closest('[data-focus-key]') : null;
        if (!control || /** @type {HTMLButtonElement} */ (control).disabled) return;
        // 必须始终 preventDefault：否则 repeat 事件会走浏览器原生 button 激活，把选择题反复切换。
        event.preventDefault();
        if (event.repeat) return;
        /** @type {HTMLButtonElement} */ (control).click();
      };
      rootEl.__swPracticeClickHandler = (event) => {
        rootEl.__swPracticeOwner?.#onAnswerClick(event);
      };
      rootEl.addEventListener('pointerdown', rootEl.__swPracticePointerDownHandler, { capture: true });
      // 指针可能在 root 外抬起（手抖、触控笔漂移）；窗口级监听按按下时的控件判定点击。
      window.addEventListener('pointerup', rootEl.__swPracticePointerUpHandler);
      window.addEventListener('pointercancel', rootEl.__swPracticePointerCancelHandler);
      rootEl.addEventListener('keydown', rootEl.__swPracticeKeyDownHandler);
      rootEl.addEventListener('keydown', rootEl.__swPracticeControlKeyHandler);
      rootEl.addEventListener('click', rootEl.__swPracticeClickHandler);
    }
    rootEl.__swPracticeOwner = this;
    this.#renderCurrent();
    this.#startClock();
    if (!this.#session.isComplete) this.#voice.init();
  }

  /** 释放本屏幕持有的语音/朗读资源；由导航或替换屏幕时调用。 */
  destroy() {
    this.#clearTimers();
    this.#clearDrag();
    if (this.#voiceOptionTimer) clearTimeout(this.#voiceOptionTimer);
    this.#voiceOptionTimer = null;
    this.#voiceWrongGate.dispose();
    this.#speech.stop();
    this.#voice.destroy();
    this.#stopClock();
  }

  #clearTimers() {
    for (const timer of this.#timers) clearTimeout(timer);
    this.#timers.clear();
    if (this.#autoTimer) clearTimeout(this.#autoTimer);
    this.#autoTimer = null;
  }

  #clearAutoTimer() {
    if (this.#autoTimer) clearTimeout(this.#autoTimer);
    this.#autoTimer = null;
  }

  #resetVoiceQuestionState() {
    this.#voiceBuffer = '';
    this.#voiceUnitPending = '';
    this.#clearVoiceWrongLetter();
    if (this.#voiceOptionTimer) clearTimeout(this.#voiceOptionTimer);
    this.#voiceOptionTimer = null;
  }

  #startClock() {
    if (this.#clockHandle) clearInterval(this.#clockHandle);
    this.#startedAt = this.#startedAt ?? Date.now();
    this.#updateClock();
    this.#clockHandle = setInterval(() => this.#updateClock(), 500);
  }

  #stopClock() {
    if (this.#clockHandle) clearInterval(this.#clockHandle);
    this.#clockHandle = null;
    this.#updateClock();
  }

  #updateClock() {
    const timer = this.#root.querySelector('[data-role="timer"]');
    if (timer) timer.textContent = formatElapsed(Date.now() - (this.#startedAt ?? Date.now()));
  }

  #scheduleAutoSubmit(delay = 240) {
    if (this.#composing || this.#locked) return;
    this.#clearAutoTimer();
    this.#autoTimer = setTimeout(() => {
      this.#autoTimer = null;
      // 自动提交只负责“确认正确”；答案不完整或错误时不判错，
      // 留给孩子继续修改，或点 Don't know 显式放弃。
      this.#submit({ auto: true });
    }, delay);
  }

  #bindTypingAutoCheck(input, { focus = false } = {}) {
    const sync = () => {
      if (this.#voiceWrong?.input === input) this.#clearVoiceWrongLetter({ restore: false });
      this.#scheduleAutoSubmit();
    };
    input.addEventListener('input', sync);
    input.addEventListener('compositionstart', () => { this.#composing = true; this.#clearAutoTimer(); });
    input.addEventListener('compositionend', () => { this.#composing = false; sync(); });
    input.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        // Enter 只负责立即确认“已经正确”的输入；错误答案不因回车被判错。
        this.#submit({ auto: true });
      }
    });
    sync();
    if (focus) input.focus();
  }

  /**
   * @param {() => void} fn
   * @param {number} delay
   */
  #schedule(fn, delay) {
    const timer = setTimeout(() => {
      this.#timers.delete(timer);
      fn();
    }, delay);
    this.#timers.add(timer);
    return timer;
  }

  #renderCurrent({ animate = true } = {}) {
    this.#clearTimers();
    this.#clearDrag();
    this.#press = null;
    this.#pendingFocusKey = null;
    this.#setQuestionReading(false);
    this.#setVoiceInputPaused(true);
    this.#speech.stop();
    this.#resetVoiceQuestionState();
    this.#voiceUtteranceFed = '';
    this.#voiceSegmentUnit = 0;
    if (this.#session.isComplete) {
      this.#renderDone();
      return;
    }
    this.#current = this.#session.buildCurrent();
    this.#events = [];
    this.#locked = false;
    this.#reorderSelected = null;
    this.#judgeDecision = null;
    this.#reorderOrder = this.#current.renderModel.slots.map((slot) => slot.unitId ?? '');
    this.#reorderInitial = [...this.#reorderOrder];
    this.#root.innerHTML = this.#questionTemplate({ animate });
    this.#bindQuestion();
    this.#bindSoundToggle();
    this.#bindProgressButton();
    this.#focusQuestionStart();
    void this.#autoSpeakWord();
  }

  /**
   * 本轮题目构成，例如 `5 review · 4 new · 11 practice`。
   * 让孩子知道今天练的是什么，不参与任何判定。
   * @returns {string}
   */
  #buildMixLabel() {
    const specs = this.#session?.specs ?? [];
    let review = 0;
    let fresh = 0;
    let practice = 0;
    for (const spec of specs) {
      const phase = spec?.params?.plan?.phase ?? '';
      if (phase === 'new') fresh += 1;
      else if (phase === 'padding' || phase === 'practice') practice += 1;
      else review += 1;
    }
    return [
      review ? `${review} review` : '',
      fresh ? `${fresh} new` : '',
      practice ? `${practice} practice` : '',
    ].filter(Boolean).join(' · ');
  }

  #typeCopy() {
    return TYPE_COPY[this.#current?.spec.typeId] ?? {
      title: 'Spell the word',
      hint: 'Complete the word.',
    };
  }

  #unitText(unitId) {
    return this.#current?.renderModel.units.find((unit) => unit.unitId === unitId)?.text ?? '';
  }

  #eventForSlot(slotIndex) {
    return this.#events.find((event) => event.slotIndex === slotIndex);
  }

  #selectedTexts() {
    const slots = this.#current?.renderModel.slots ?? [];
    return slots.map((slot) => {
      const event = this.#eventForSlot(slot.index);
      return event ? this.#unitText(event.unitId) : '';
    });
  }

  #usedUnitIds() {
    return new Set(this.#events.map((event) => event.unitId));
  }

  /**
   * @param {string} progress
   * @returns {string}
   */
  #headerTemplate(progress, { showStats = true } = {}) {
    const muted = this.#sound.isMuted();
    return `
      <header class="sw-practice__header">
        <span class="sw-brand">SpellWell</span>
        ${this.#variant === 'exam' ? '<span class="sw-exam-badge">EXAM</span>' : ''}
        <div class="sw-practice__tools">
          ${syncBadgeMarkup(this.#sync?.status ?? null)}
          <span class="sw-timer" data-role="timer" aria-label="Elapsed time">0:00</span>
          <span class="sw-progress" aria-label="Progress">${progress}</span>
        </div>
        <div class="sw-practice__actions">
          ${this.#onChangePractice && this.#variant !== 'exam' ? '<button type="button" class="sw-sound" data-action="units" aria-label="Change units">Units</button>' : ''}
          ${showStats && this.#variant !== 'exam' ? '<button type="button" class="sw-sound" data-action="progress" aria-label="Progress report">Stats</button>' : ''}
          ${this.#voiceButtonHtml()}
          <button type="button" class="sw-sound" data-action="sound" aria-pressed="${muted}" aria-label="Sound effects">${muted ? 'Muted' : 'Sound'}</button>
        </div>
      </header>
    `;
  }

  /** 中文翻译逐字上方显示拼音（非中文占位为空，保持基线对齐）。 */
  #pinyinTextHtml(text) {
    const value = String(text ?? '');
    const readings = pinyinForText(value);
    return `<span class="sw-pinyin-text">${[...value].map((char, index) => {
      const reading = readings[index] ?? '';
      const pinyin = reading
        ? `<span class="sw-pinyin">${escapeHtml(reading)}</span>`
        : '<span class="sw-pinyin sw-pinyin--empty" aria-hidden="true"></span>';
      return `<span class="sw-pinyin-char">${pinyin}<span class="sw-pinyin-hanzi">${escapeHtml(char)}</span></span>`;
    }).join('')}</span>`;
  }

  #questionTemplate({ animate = true } = {}) {
    const { spec, bundle } = this.#current;
    const copy = this.#typeCopy();
    const progress = `${this.#session.currentIndex + 1} / ${this.#session.size}`;
    const familyWords = Array.isArray(bundle.word.familyWords) ? bundle.word.familyWords : [];
    const familyHtml = familyWords.length > 1
      ? `<p class="sw-practice__family"><span>Word family</span>${familyWords.map((word) => escapeHtml(word)).join(' · ')}</p>`
      : '';
    const magicHtml = bundle.word.magicE
      ? `<p class="sw-practice__magic"><span>Magic e</span>${escapeHtml(bundle.word.magicEPattern ?? '')}</p>`
      : '';
    const isType = spec.typeId === 'T-TYPE';
    const isEdit = spec.typeId === 'T-EDIT';
    const isSegment = spec.typeId === 'T-SEGMENT';
    const isMatch = spec.typeId === 'T-MATCH';
    const isJudge = spec.typeId === 'T-JUDGE-FIX';
    const isCloze = spec.typeId === 'T-CLOZE';
    const allowIpaOnly = Number(bundle.word.grade ?? 0) >= 5;
    const prompt = isCloze
      ? null
      : isType
        ? selectRecallPrompt({ word: bundle.word, allowIpaOnly })
        : selectPrompt({ word: bundle.word, sentences: bundle.sentences, allowIpaOnly });
    const secondary = prompt?.secondary
      ? `<span class="sw-practice__prompt-secondary">${escapeHtml(prompt.secondary.text)}</span>`
      : '';
    const promptTextHtml = prompt?.kind === 'translation'
      ? this.#pinyinTextHtml(prompt.text)
      : escapeHtml(prompt?.text ?? '');
    const promptHtml = prompt
      ? `<p class="sw-practice__prompt is-${prompt.kind}" aria-label="${escapeHtml(prompt.label)} clue">${promptTextHtml}${secondary}</p>`
      : '';
    const hint = copy.hint;
    const hintHtml = hint ? `<p class="sw-practice__hint">${escapeHtml(hint)}</p>` : '';
    // 所有题型都显示播放入口；朗读作为拼写提示，不承担中英文对照考察。
    const speechButton = this.#speech.supported
      ? `<div class="sw-speech-actions"><button type="button" class="sw-speech-button sw-speech-button--icon" data-action="speak-word" data-speech-state="${escapeHtml(this.#speechState)}" aria-label="Hear word">${this.#speechButtonIcon(this.#speechState)}</button>${this.#voiceInlineButtonHtml()}</div>`
      : `<div class="sw-speech-actions"><button type="button" class="sw-speech-button sw-speech-button--icon" data-speech-state="idle" disabled aria-disabled="true" title="Speech is not available in this browser" aria-label="Hear word unavailable">${EAR_ICON}</button>${this.#voiceInlineButtonHtml()}</div>`;
    const wordSpeechHtml = speechButton;
    const slots = isType
      ? this.#typeInputTemplate()
      : isEdit
        ? this.#editInputTemplate()
        : isSegment
          ? this.#segmentTemplate()
          : isMatch
            ? this.#matchTemplate()
            : isJudge
              ? this.#judgeTemplate()
              : isCloze
                ? this.#clozeTemplate()
                : this.#slotsTemplate();
    const tiles = spec.typeId === 'T-SEQUENCE' || spec.typeId === 'T-FILL'
      ? this.#tilesTemplate()
      : '';
    const clear = isType || isEdit || isJudge || isCloze
      ? ''
      : `<button type="button" class="sw-text-button" data-action="clear" data-focus-key="action:clear" ${this.#events.length === 0 ? 'disabled' : ''}>Clear</button>`;
    // 正确输入会自动确认；错误/不会做只有 Don't know 一个主动提交入口。
    const giveUp = '<button type="button" class="sw-dont-know" data-action="dont-know" data-focus-key="action:dont-know">Don\'t know</button>';
    return `
      <div class="sw-practice${animate ? '' : ' sw-practice--static'}" data-type="${escapeHtml(spec.typeId)}" data-word-id="${escapeHtml(bundle.word.id)}">
        ${this.#headerTemplate(progress)}

        <main class="sw-practice__stage">
          ${familyHtml}
          ${magicHtml}
          ${promptHtml}
          ${hintHtml}
          ${wordSpeechHtml}

          ${slots}
          ${tiles}

          <p class="sw-feedback" data-role="feedback" aria-live="polite"></p>

          <div class="sw-actions">
            ${clear}
            ${giveUp}
          </div>

          ${this.#debug ? '<pre class="sw-debug" data-role="debug">DEV · attempt log</pre>' : ''}
        </main>
      </div>
    `;
  }

  #slotsTemplate() {
    const { spec, bundle } = this.#current;
    if (spec.typeId === 'T-REORDER') {
      return `
        <div class="sw-slots sw-slots--reorder" data-role="reorder">
          ${this.#reorderOrder.map((unitId, index) => {
            const text = this.#unitText(unitId);
            const selected = this.#reorderSelected === index;
            return `<button type="button" class="sw-slot is-filled ${selected ? 'is-selected' : ''}" data-reorder-index="${index}" data-focus-key="reorder:${index}" aria-pressed="${selected}" aria-label="Swap ${escapeHtml(text)}">${escapeHtml(text)}</button>`;
          }).join('')}
        </div>
      `;
    }
    if (spec.typeId === 'T-FILL') {
      const blankIndexes = this.#blankIndexes();
      const split = spec.params?.vowelSplit;
      let splitSlot = 0;
      return `
        <div class="sw-slots" data-role="slots">
          ${bundle.word.units.map((unit, index) => {
            if (split && index === split.unitIndex) {
              return split.letters.map(() => {
                const slotIndex = splitSlot;
                splitSlot += 1;
                const event = this.#eventForSlot(slotIndex);
                const selected = event ? this.#unitText(event.unitId) : '';
                return `<button type="button" class="sw-slot sw-slot--blank ${selected ? 'is-filled' : ''}" data-slot-index="${slotIndex}" data-focus-key="fill:${slotIndex}" tabindex="${selected ? '0' : '-1'}" aria-label="Missing letter">${escapeHtml(selected)}</button>`;
              }).join('');
            }
            if (!split && blankIndexes.includes(index)) {
              const event = this.#eventForSlot(index);
              const selected = event ? this.#unitText(event.unitId) : '';
              return `<button type="button" class="sw-slot sw-slot--blank ${selected ? 'is-filled' : ''}" data-slot-index="${index}" data-focus-key="fill:${index}" tabindex="${selected ? '0' : '-1'}" aria-label="Missing sound">${escapeHtml(selected)}</button>`;
            }
            return `<span class="sw-slot sw-slot--fixed">${escapeHtml(unit.text)}</span>`;
          }).join('')}
        </div>
      `;
    }

    const selected = this.#selectedTexts();
    return `
      <div class="sw-slots" data-role="slots">
        ${this.#current.renderModel.slots.map((slot) => {
          const text = selected[slot.index] ?? '';
          const label = text ? `Remove ${text}` : `Slot ${slot.index + 1}`;
          return `<button type="button" class="sw-slot ${text ? 'is-filled' : ''}" data-slot-index="${slot.index}" data-focus-key="slot:${slot.index}" tabindex="${text ? '0' : '-1'}" aria-label="${escapeHtml(label)}">${escapeHtml(text)}</button>`;
        }).join('')}
      </div>
    `;
  }

  #tilesTemplate() {
    const used = this.#usedUnitIds();
    return `
      <div class="sw-tiles" data-role="tiles">
        ${this.#current.renderModel.units.map((unit) => {
          const isUsed = used.has(unit.unitId);
          return `<button type="button" class="sw-tile ${isUsed ? 'is-used' : ''}" data-unit-id="${escapeHtml(unit.unitId)}" data-focus-key="tile:${escapeHtml(unit.unitId)}" data-text="${escapeHtml(unit.text)}" aria-pressed="${isUsed}" ${isUsed ? 'disabled aria-disabled="true"' : ''}>${escapeHtml(unit.text)}</button>`;
        }).join('')}
      </div>
    `;
  }

  #typeInputTemplate() {
    return `
      <div class="sw-type-row">
        <input
          class="sw-type-input"
          data-role="type-input"
          type="text"
          inputmode="text"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          aria-label="Type the word"
          placeholder="type here"
        />
      </div>
    `;
  }

  #editInputTemplate() {
    const value = escapeHtml(this.#current.renderModel.fixedText ?? '');
    return `
      <div class="sw-type-row">
        <input
          class="sw-type-input"
          data-role="edit-input"
          type="text"
          inputmode="text"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          aria-label="Edit the word"
          value="${value}"
        />
      </div>
    `;
  }

  #segmentTemplate() {
    const text = String(this.#current.renderModel.fixedText ?? '');
    const selected = new Set(
      this.#events.filter((event) => event.kind === 'tap-gap').map((event) => event.gapIndex),
    );
    const parts = [];
    for (let index = 0; index < text.length; index += 1) {
      parts.push(`<span class="sw-segment__letter">${escapeHtml(text[index])}</span>`);
      if (index < text.length - 1) {
        const gapIndex = index + 1;
        const on = selected.has(gapIndex);
        parts.push(`<button type="button" class="sw-gap ${on ? 'is-on' : ''}" data-gap-index="${gapIndex}" data-focus-key="gap:${gapIndex}" aria-pressed="${on}" aria-label="Gap ${gapIndex}"></button>`);
      }
    }
    return `<div class="sw-segments" data-role="segments">${parts.join('')}</div>`;
  }

  #matchTemplate() {
    const focusText = escapeHtml(this.#current.spec.params?.focusText ?? '');
    const selected = new Set(
      this.#events.filter((event) => event.kind === 'tap-unit').map((event) => event.unitId),
    );
    return `
      <div class="sw-match" data-role="match">
        <p class="sw-match__focus">Select <strong>every</strong> word with <strong>${focusText}</strong>.</p>
        <p class="sw-match__help">Use ← → to move, Enter/Space to choose. Correct picks confirm automatically.</p>
        <p class="sw-match__count">${selected.size} selected</p>
        <div class="sw-match__options">
          ${this.#current.renderModel.units.map((unit) => {
            const on = selected.has(unit.unitId);
            return `<button type="button" class="sw-match__option ${on ? 'is-selected' : ''}" data-match-id="${escapeHtml(unit.unitId)}" data-focus-key="match:${escapeHtml(unit.unitId)}" aria-pressed="${on}">${escapeHtml(unit.text)}</button>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  #judgeTemplate() {
    const claim = escapeHtml(this.#current.renderModel.fixedText ?? '');
    const decision = this.#judgeDecision;
    const wrong = decision === 'wrong';
    return `
      <div class="sw-judge" data-role="judge">
        <p class="sw-judge__claim">${claim}</p>
        <div class="sw-judge__choices">
          <button type="button" class="sw-judge__choice ${decision === 'correct' ? 'is-selected' : ''}" data-judge="correct" data-focus-key="judge:correct" aria-pressed="${decision === 'correct'}">Correct</button>
          <button type="button" class="sw-judge__choice ${wrong ? 'is-selected' : ''}" data-judge="wrong" data-focus-key="judge:wrong" aria-pressed="${wrong}">Wrong</button>
        </div>
        ${wrong ? `
          <div class="sw-type-row">
            <input
              class="sw-type-input"
              data-role="judge-input"
              type="text"
              inputmode="text"
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              aria-label="Fix the word"
              value="${claim}"
            />
          </div>
        ` : ''}
      </div>
    `;
  }

  #clozeTemplate() {
    return `
      <div class="sw-cloze" data-role="cloze">
        <p class="sw-cloze__sentence">${escapeHtml(this.#current.renderModel.fixedText ?? '')}</p>
        ${this.#current.spec.params?.sentenceTranslation ? `<p class="sw-cloze__translation">${this.#pinyinTextHtml(this.#current.spec.params.sentenceTranslation)}</p>` : ''}
        <div class="sw-type-row">
          <input
            class="sw-type-input"
            data-role="cloze-input"
            type="text"
            inputmode="text"
            autocomplete="off"
            autocapitalize="none"
            spellcheck="false"
            aria-label="Type the missing word"
            placeholder="type the word"
          />
        </div>
      </div>
    `;
  }

  #onAnswerClick(event) {
    if (this.#locked || this.#suppressClick) return;
    const target = /** @type {Element|null} */ (event.target instanceof Element ? event.target : null);
    const button = target?.closest('button');
    if (!button || !this.#root.contains(button)) return;
    // 触摸/触控笔已在 pointerup 处理；忽略随后到来的合成 click。
    if (/** @type {MouseEvent} */ (event).detail !== 0 && Date.now() - this.#lastPointerAt < 800) return;
    // T-SEQUENCE 的指针路径由拖拽处理负责（含点击落块/取消），这里只接键盘 click。
    if (this.#current.spec.typeId === 'T-SEQUENCE'
      && (button.hasAttribute('data-unit-id') || button.hasAttribute('data-slot-index'))
      && /** @type {MouseEvent} */ (event).detail !== 0) return;
    if (/** @type {MouseEvent} */ (event).detail !== 0) button.focus({ preventScroll: true });
    this.#activateAnswerButton(button);
  }

  #onAnswerPointerDown(event) {
    if (event.pointerType === 'mouse') {
      this.#lastPointerAt = 0;
      this.#press = null;
      return;
    }
    if (this.#locked || event.isPrimary === false) {
      this.#press = null;
      return;
    }
    // 以按下时的控件为准：手指轻微漂移、甚至在控件外抬起，仍算点了这个控件。
    const target = event.target instanceof Element ? event.target.closest('button') : null;
    if (!target || !this.#root.contains(target) || /** @type {HTMLButtonElement} */ (target).disabled || !this.#isAnswerButton(target)) {
      this.#press = null;
      return;
    }
    this.#press = {
      pointerId: event.pointerId,
      x: Number(event.clientX ?? 0),
      y: Number(event.clientY ?? 0),
      button: target,
    };
  }

  #onAnswerPointerCancel(event) {
    if (this.#press && this.#press.pointerId === event.pointerId) this.#press = null;
  }

  #onAnswerPointerUp(event) {
    const press = this.#press;
    if (!press || press.pointerId !== event.pointerId) return;
    this.#press = null;
    if (event.pointerType === 'mouse') return;
    // 任何非鼠标抬起都记录时间，后续合成 click 一律忽略，避免「漂移=拖拽」又被 click 激活。
    this.#lastPointerAt = Date.now();
    if (this.#locked || this.#drag) return;
    const button = press.button;
    if (!button.isConnected || !this.#root.contains(button) || /** @type {HTMLButtonElement} */ (button).disabled) return;
    if (!isTapMovement(
      Number(event.clientX ?? 0) - press.x,
      Number(event.clientY ?? 0) - press.y,
    )) return;
    // T-SEQUENCE 的 tile/slot 由 #bindDrag 的 pointerup 处理，避免拖拽与点选双触发。
    if (this.#current.spec.typeId === 'T-SEQUENCE'
      && (button.hasAttribute('data-unit-id') || button.hasAttribute('data-slot-index'))) return;
    if (!this.#isAnswerButton(button)) return;
    event.preventDefault();
    button.focus({ preventScroll: true });
    this.#activateAnswerButton(button);
  }

  #isAnswerButton(button) {
    return button.hasAttribute('data-unit-id')
      || button.hasAttribute('data-slot-index')
      || button.hasAttribute('data-reorder-index')
      || button.hasAttribute('data-gap-index')
      || button.hasAttribute('data-match-id')
      || button.hasAttribute('data-judge')
      || button.dataset.action === 'dont-know'
      || button.dataset.action === 'clear';
  }

  #activateAnswerButton(button) {
    if (this.#locked || /** @type {HTMLButtonElement} */ (button).disabled) return;
    this.#clearVoiceWrongLetter();
    const spec = this.#current.spec;
    if (button.hasAttribute('data-unit-id')) {
      this.#activateTile(/** @type {HTMLElement} */ (button).dataset.unitId ?? '');
      return;
    }
    if (button.hasAttribute('data-slot-index')) {
      const index = Number(/** @type {HTMLElement} */ (button).dataset.slotIndex);
      if (this.#eventForSlot(index)) this.#clearSlot(index);
      return;
    }
    if (button.hasAttribute('data-reorder-index')) {
      this.#onReorderTap(Number(/** @type {HTMLElement} */ (button).dataset.reorderIndex));
      return;
    }
    if (button.hasAttribute('data-gap-index')) {
      this.#toggleGap(Number(/** @type {HTMLElement} */ (button).dataset.gapIndex));
      return;
    }
    if (button.hasAttribute('data-match-id')) {
      this.#toggleMatch(/** @type {HTMLElement} */ (button).dataset.matchId ?? '');
      return;
    }
    if (button.hasAttribute('data-judge')) {
      this.#judgeDecision = /** @type {HTMLElement} */ (button).dataset.judge ?? null;
      this.#sound.tap();
      this.#afterSelectionChange();
      this.#scheduleAutoSubmit(180);
      return;
    }
    if (button.dataset.action === 'dont-know') {
      this.#submit({ giveUp: true });
      return;
    }
    if (button.dataset.action === 'clear') {
      this.#clearTimers();
      this.#clearDrag();
      if (this.#events.length > 0) this.#sound.cancel();
      this.#events = [];
      this.#renderCurrent({ animate: false });
    }
  }

  #bindQuestion() {
    const spec = this.#current.spec;
    for (const button of this.#root.querySelectorAll('[data-unit-id]')) {
      if (/** @type {HTMLButtonElement} */ (button).disabled) continue;
      const unitId = /** @type {HTMLElement} */ (button).dataset.unitId ?? '';
      if (spec.typeId === 'T-SEQUENCE') this.#bindDrag(/** @type {HTMLElement} */ (button), unitId, { sourceKind: 'tile' });
    }

    if (spec.typeId === 'T-SEQUENCE') {
      for (const slot of this.#root.querySelectorAll('[data-slot-index]')) {
        const index = Number(/** @type {HTMLElement} */ (slot).dataset.slotIndex);
        const slotEvent = this.#eventForSlot(index);
        if (slotEvent) {
          this.#bindDrag(/** @type {HTMLElement} */ (slot), slotEvent.unitId, {
            sourceKind: 'slot',
            sourceSlotIndex: index,
          });
        }
      }
    }

    const editInput = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="edit-input"]'));
    if (editInput) {
      this.#bindTypingAutoCheck(editInput, { focus: true });
    }

    if (spec.typeId === 'T-JUDGE-FIX') {
      const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="judge-input"]'));
      if (input) {
        this.#bindTypingAutoCheck(input, { focus: true });
      }
    }

    if (spec.typeId === 'T-CLOZE') {
      const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="cloze-input"]'));
      if (input) this.#bindTypingAutoCheck(input, { focus: true });
    }

    this.#root.querySelector('[data-action="units"]')?.addEventListener('click', () => {
      this.#onChangePractice?.();
    });
    this.#root.querySelector('[data-action="speak-word"]')?.addEventListener('click', () => {
      sharedAudioSession.unlock();
      this.#speakWord();
    });

    const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="type-input"]'));
    if (input) {
      this.#bindTypingAutoCheck(input, { focus: true });
    }
    this.#voice.setGrammar(this.#voiceGrammar());
    this.#updateSpeechButtons();
  }

  #bindSoundToggle() {
    const button = this.#root.querySelector('[data-action="sound"]');
    if (button) {
      button.addEventListener('click', () => {
        this.#sound.unlock();
        const muted = this.#sound.toggleMuted();
        button.textContent = muted ? 'Muted' : 'Sound';
        button.setAttribute('aria-pressed', String(muted));
        if (!muted) this.#sound.tap();
      });
    }
    this.#bindVoiceToggle();
  }

  #voiceButtonHtml() {
    const status = this.#voice.status;
    const visual = this.#voiceVisualStatus(status);
    const label = visual === 'paused' ? 'Paused' : voiceStatusLabel(status);
    const disabled = this.#voice.supported ? '' : ' disabled aria-disabled="true"';
    const hidden = this.#voiceAvailable ? '' : ' hidden';
    return `<button type="button" class="sw-sound sw-voice" data-action="voice" data-voice-state="${escapeHtml(visual)}" aria-pressed="${this.#voice.enabled}" aria-label="Voice input: ${escapeHtml(label)}"${disabled}${hidden}>${this.#voiceStatusIcon(visual)}<span class="sw-voice__label">${escapeHtml(label)}</span></button>`;
  }

  /** 语音开关旁、Hear word 同行的图标状态按钮；状态与右上角语音按钮同步。 */
  #voiceInlineButtonHtml() {
    const status = this.#voice.status;
    const visual = this.#voiceVisualStatus(status);
    const label = visual === 'paused' ? 'Paused' : voiceStatusLabel(status);
    const hidden = this.#voice.enabled && this.#voiceAvailable ? '' : ' hidden';
    return `<button type="button" class="sw-voice-status" data-action="voice-status" data-voice-state="${escapeHtml(visual)}" aria-pressed="${this.#voice.enabled}" aria-label="Voice input: ${escapeHtml(label)}" title="Voice input: ${escapeHtml(label)}"${hidden}>${this.#voiceStatusIcon(visual)}</button>`;
  }

  /** 人头说话图标，用附加符号区分 listening / heard / connecting / error。 */
  #voiceStatusIcon(status) {
    if (status === 'listening') return this.#waveformHtml('voice', this.#voiceLevel);
    const head = '<circle cx="8.5" cy="8" r="3" fill="currentColor"/><path d="M3 19c.6-3.4 2.8-5.2 5.5-5.2s4.9 1.8 5.5 5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
    let mark = '';
    if (status === 'listening') {
      mark = '<path d="M14.5 7.2c1 .9 1.5 2.1 1.5 3.6s-.5 2.7-1.5 3.6M17.5 5.2c1.5 1.5 2.3 3.5 2.3 5.6s-.8 4.1-2.3 5.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>';
    } else if (status === 'heard') {
      mark = '<path d="M15.5 8.2l2.1 2.1 3.6-4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
    } else if (status === 'connecting' || status === 'retrying') {
      mark = '<circle cx="15.5" cy="9" r="1" fill="currentColor"/><circle cx="18.5" cy="9" r="1" fill="currentColor"/><circle cx="21.5" cy="9" r="1" fill="currentColor"/>';
    } else if (status === 'error') {
      mark = '<path d="M18.5 5.8v5.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="18.5" cy="14" r="1.1" fill="currentColor"/>';
    } else if (status === 'paused') {
      mark = '<path d="M15.5 6.5v5.5M19.5 6.5v5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
    } else if (status === 'unavailable' || status === 'off') {
      mark = '<path d="M4.5 4.5l15 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
    }
    return `<svg class="sw-voice-status__icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">${head}${mark}</svg>`;
  }

  /** 实际发送给 ASR 暂停（TTS 播放或锁定等待）时，语音按钮显示独立的 paused 状态。 */
  #voiceVisualStatus(status = this.#voice.status) {
    const paused = this.#voice.enabled
      && (this.#voiceInputPaused || this.#speechSpeaking)
      && ['connecting', 'listening', 'heard', 'retrying'].includes(status);
    return paused ? 'paused' : status;
  }

  /** 朗读按钮图标：idle 耳朵 / loading 沙漏等待 / speaking 耳朵+声波。 */
  #speechButtonIcon(state) {
    if (state === 'loading') return WAIT_ICON;
    if (state === 'speaking') return this.#waveformHtml('speech', this.#speechLevel);
    return EAR_ICON;
  }

  #waveformHtml(kind, level) {
    const weights = kind === 'voice' ? [0.7, 1, 0.8, 0.55] : [0.65, 0.9, 1, 0.75, 0.5];
    return `<span class="sw-waveform sw-waveform--${kind}" data-waveform="${kind}" aria-hidden="true">${weights
      .map((weight) => `<span class="sw-waveform__bar" style="transform: scaleY(${this.#waveScale(level, weight)});"></span>`)
      .join('')}</span>`;
  }

  #waveScale(level, weight) {
    const value = Math.max(0, Math.min(1, Number(level) || 0));
    return (0.18 + value * weight * 0.82).toFixed(3);
  }

  #applyWaveLevel() {
    if (!this.#root?.querySelectorAll) return;
    const apply = (kind, level) => {
      const weights = kind === 'voice' ? [0.7, 1, 0.8, 0.55] : [0.65, 0.9, 1, 0.75, 0.5];
      for (const wave of this.#root.querySelectorAll(`[data-waveform="${kind}"]`)) {
        const bars = wave.querySelectorAll?.('.sw-waveform__bar') ?? [];
        bars.forEach((bar, index) => {
          bar.style.transform = `scaleY(${this.#waveScale(level, weights[index] ?? 0.7)})`;
        });
      }
    };
    apply('voice', this.#voiceLevel);
    apply('speech', this.#speechLevel);
  }

  #updateSpeechButtons() {
    const state = this.#speechState;
    for (const button of this.#root?.querySelectorAll?.('[data-action="speak-word"]') ?? []) {
      button.dataset.speechState = state;
      button.classList.toggle('is-loading', state === 'loading');
      button.classList.toggle('is-speaking', state === 'speaking');
      button.innerHTML = this.#speechButtonIcon(state);
    }
    this.#applyWaveLevel();
  }

  /** 显式暂停/恢复麦克风发送；朗读、答题确认、切题期间由这里统一控制。 */
  #setVoiceInputPaused(paused) {
    const next = Boolean(paused);
    if (this.#voiceInputPaused === next) return;
    this.#voiceInputPaused = next;
    this.#voice.setInputPaused?.(next);
    this.#updateVoiceButton();
  }

  /** 新题首次朗读时给答题区加 is-reading（输入区灰化、选项保留）。 */
  #setQuestionReading(active) {
    this.#questionReading = Boolean(active);
    this.#root.querySelector('.sw-practice__stage')?.classList.toggle('is-reading', this.#questionReading);
  }

  #bindVoiceToggle() {
    const button = this.#root.querySelector('[data-action="voice"]');
    if (button && button.dataset.voiceBound !== '1') {
      button.dataset.voiceBound = '1';
      button.addEventListener('click', () => {
        void this.#voice.toggle();
      });
    }
    for (const statusButton of this.#root.querySelectorAll('[data-action="voice-status"]')) {
      if (statusButton.dataset.voiceBound === '1') continue;
      statusButton.dataset.voiceBound = '1';
      statusButton.addEventListener('click', () => {
        void this.#voice.toggle();
      });
    }
    this.#updateVoiceButton();
  }

  #updateVoiceButton() {
    const button = this.#root.querySelector('[data-action="voice"]');
    if (!button) return;
    const available = this.#voiceAvailable !== false;
    const status = this.#voice.status;
    const visual = this.#voiceVisualStatus(status);
    const label = visual === 'paused' ? 'Paused' : voiceStatusLabel(status);
    button.innerHTML = `${this.#voiceStatusIcon(visual)}<span class="sw-voice__label">${escapeHtml(label)}</span>`;
    button.dataset.voiceState = visual;
    button.hidden = !available;
    button.setAttribute('aria-pressed', String(Boolean(this.#voice.enabled)));
    button.setAttribute('aria-label', `Voice input: ${label}`);
    if (this.#voice.supported) {
      button.disabled = false;
      button.removeAttribute('aria-disabled');
    } else {
      button.disabled = true;
      button.setAttribute('aria-disabled', 'true');
    }
    for (const statusButton of this.#root.querySelectorAll('[data-action="voice-status"]')) {
      statusButton.hidden = !(this.#voice.enabled && available);
      statusButton.dataset.voiceState = visual;
      statusButton.setAttribute('aria-pressed', String(Boolean(this.#voice.enabled)));
      statusButton.setAttribute('aria-label', `Voice input: ${label}`);
      statusButton.setAttribute('title', `Voice input: ${label}`);
      statusButton.innerHTML = this.#voiceStatusIcon(visual);
    }
    this.#applyWaveLevel();
  }

  #voiceTextInput() {
    return /** @type {HTMLInputElement|null} */ (
      this.#root.querySelector('[data-role="type-input"], [data-role="cloze-input"], [data-role="edit-input"], [data-role="judge-input"]')
    );
  }

  #voiceOptionButtons() {
    const typeId = this.#current?.spec.typeId;
    let selector = '';
    if (typeId === 'T-SEQUENCE' || typeId === 'T-FILL') selector = '[data-unit-id]';
    else if (typeId === 'T-REORDER') selector = '[data-reorder-index]';
    else if (typeId === 'T-MATCH') selector = '[data-match-id]';
    else if (typeId === 'T-JUDGE-FIX') selector = '[data-judge]';
    if (!selector) return [];
    return [...this.#root.querySelectorAll(selector)];
  }

  /**
   * 语音只做逐字母拼写：不再把目标词/单位/选项作为整词热词下发给后端。
   * Vosk 服务端固定使用 26 个字母 + [unk]；这里返回空数组也会清掉上一题的
   * 旧 grammar（如果后端保留了旧值）。
   * @returns {string[]}
   */
  #voiceGrammar() {
    return [];
  }

  /**
   * ensemble 模式下只显示 Moonshine 的错误字母（Vosk partial 抖动大，
   * 但 Vosk 的正确字母仍会被接受）；同时受 600ms hold gate 节流。
   * @returns {boolean}
   */
  #shouldShowVoiceWrong() {
    if (this.#voiceBackend === 'ensemble' && this.#voiceEventSource === 'vosk') return false;
    return this.#voiceWrongGate.canShow();
  }

  /**
   * 文本输入题型：错误字母看起来就是输入框里的普通输入，但输入框整体显示
   * 警示色/边框；正确字母到来时替换为正确字母。
   * @param {HTMLInputElement} input
   * @param {string} base
   * @param {string} letter
   */
  #showVoiceWrongInInput(input, base, letter) {
    const normalized = String(letter ?? '').toLowerCase();
    if (!/^[a-z'-]$/.test(normalized)) return;
    if (!this.#shouldShowVoiceWrong()) return;
    this.#voiceWrong = { input, base, letter: normalized };
    input.value = `${base}${normalized}`;
    input.closest('.sw-type-row')?.classList.add('is-voice-wrong');
    input.setAttribute('aria-invalid', 'true');
    this.#voiceWrongGate.markShown();
    console.info('[SpellWell voice] wrong-letter', { letter: normalized, surface: 'input' });
  }

  /**
   * T-SEQUENCE/T-FILL：错误字母显示在下一个空槽位；
   * T-SEGMENT：在字母行末尾临时追加一个警示槽位显示错误字母。
   * @param {string} letter
   */
  #showVoiceWrongInSlot(letter) {
    const normalized = String(letter ?? '').toLowerCase();
    if (!/^[a-z'-]$/.test(normalized)) return;
    if (!this.#shouldShowVoiceWrong()) return;
    const spec = this.#current?.spec;
    if (!spec) return;
    let slot = this.#voiceWrongSlot;
    if (!slot || !slot.element?.isConnected) {
      if (spec.typeId === 'T-SEGMENT') {
        const container = this.#root.querySelector('.sw-segments');
        if (!container) return;
        const element = document.createElement('span');
        element.className = 'sw-slot sw-slot--blank sw-slot--voice-wrong';
        element.dataset.role = 'voice-segment-wrong';
        element.setAttribute('aria-label', 'Wrong letter');
        container.appendChild(element);
        slot = { element, baseText: '', created: true };
      } else {
        const selector = spec.typeId === 'T-FILL'
          ? '.sw-slot--blank:not(.is-filled)'
          : '.sw-slots [data-slot-index]:not(.is-filled)';
        const element = /** @type {HTMLElement|null} */ (this.#root.querySelector(selector));
        if (!element) return;
        slot = { element, baseText: element.textContent ?? '', created: false };
      }
      this.#voiceWrongSlot = slot;
    }
    slot.element.textContent = normalized;
    slot.element.classList.add('is-voice-wrong');
    this.#voiceWrongGate.markShown();
    console.info('[SpellWell voice] wrong-letter', { letter: normalized, surface: 'slot' });
  }

  /** @param {{ restore?: boolean }} [options] */
  #clearVoiceWrongLetter({ restore = true } = {}) {
    this.#voiceWrongGate.reset();
    const wrong = this.#voiceWrong;
    this.#voiceWrong = null;
    if (wrong?.input) {
      const { input, base, letter } = wrong;
      if (restore && input.value === `${base}${letter}`) input.value = base;
      input.closest('.sw-type-row')?.classList.remove('is-voice-wrong');
      input.removeAttribute('aria-invalid');
    }
    const slot = this.#voiceWrongSlot;
    this.#voiceWrongSlot = null;
    if (slot?.element?.isConnected) {
      slot.element.classList.remove('is-voice-wrong');
      if (slot.created) slot.element.remove();
      else slot.element.textContent = slot.baseText ?? '';
    }
  }

  /**
   * 当前文本输入框接下来期待的字母（不修改输入框）。
   * @param {HTMLInputElement} input
   * @returns {string}
   */
  #voiceExpectedLetter(input) {
    const spec = this.#current?.spec;
    const word = this.#current?.bundle?.word;
    if (!spec || !word || !input) return '';
    const targetWord = normalizeVoiceSpelling(word.text);
    const initialText = spec.typeId === 'T-EDIT' || spec.typeId === 'T-JUDGE-FIX'
      ? String(this.#current.renderModel.fixedText ?? '')
      : '';
    const wrong = this.#voiceWrong?.input === input ? this.#voiceWrong : null;
    let current = wrong ? wrong.base : normalizeVoiceSpelling(input.value);
    if (!wrong && initialText && input.value === initialText) current = '';
    if (!targetWord.startsWith(current)) return '';
    return targetWord[current.length] ?? '';
  }

  #applyVoicePartial(text, event) {
    if (!this.#current || this.#locked || !this.#voiceIsStreaming()) return;
    const source = typeof event?.source === 'string' ? event.source : '';
    this.#voiceEventSource = source;
    try {
      this.#consumeVoiceLetters(extractVoiceLetters(text), false);
    } finally {
      this.#voiceEventSource = '';
    }
  }

  #voiceIsStreaming() {
    const spec = this.#current?.spec;
    if (!spec) return false;
    if (spec.typeId === 'T-SEQUENCE' || spec.typeId === 'T-FILL' || spec.typeId === 'T-SEGMENT') return true;
    return Boolean(this.#voiceTextInput());
  }

  #applyVoiceTranscript(text, event) {
    const spec = this.#current?.spec;
    if (!spec || this.#locked) return;
    if (this.#voiceIsStreaming()) {
      const source = typeof event?.source === 'string' ? event.source : '';
      this.#voiceEventSource = source;
      try {
        this.#consumeVoiceLetters(extractVoiceLetters(text), true);
      } finally {
        this.#voiceEventSource = '';
      }
      return;
    }
    const buttons = this.#voiceOptionButtons();
    if (buttons.length === 0) {
      console.info('[SpellWell voice] ignored (no input or options)', { raw: text, type: spec.typeId });
      return;
    }
    const options = buttons.map((button) => ({
      text: String(/** @type {HTMLElement} */ (button).dataset.text ?? button.textContent ?? '').trim(),
      disabled: Boolean(/** @type {HTMLButtonElement} */ (button).disabled),
    }));
    console.info('[SpellWell voice] option', {
      raw: text,
      type: spec.typeId,
      buffer: this.#voiceBuffer,
      options: options.map((option) => option.text),
    });
    const result = resolveVoiceOption(text, { options, buffer: this.#voiceBuffer });
    console.info('[SpellWell voice] option-result', result);
    this.#voiceBuffer = result.buffer;
    if (this.#voiceOptionTimer) {
      clearTimeout(this.#voiceOptionTimer);
      this.#voiceOptionTimer = null;
    }
    if (result.selectedIndex !== null) {
      this.#activateVoiceOption(buttons[result.selectedIndex]);
      this.#voiceBuffer = '';
      return;
    }
    if (!result.pending) return;
    this.#voiceOptionTimer = setTimeout(() => {
      this.#voiceOptionTimer = null;
      if (!this.#current || this.#current.spec !== spec) return;
      const currentButtons = this.#voiceOptionButtons();
      const currentOptions = currentButtons.map((button) => ({
        text: String(/** @type {HTMLElement} */ (button).dataset.text ?? button.textContent ?? '').trim(),
        disabled: Boolean(/** @type {HTMLButtonElement} */ (button).disabled),
      }));
      const flushed = flushVoiceOption(this.#voiceBuffer, currentOptions);
      this.#voiceBuffer = flushed.buffer;
      if (flushed.selectedIndex !== null) {
        this.#activateVoiceOption(currentButtons[flushed.selectedIndex]);
        this.#voiceBuffer = '';
      }
    }, 1200);
  }

  /**
   * 同一 Vosk  utterance 的 partial 与 final 会重复同一批字母；
   * 只处理相对已处理前缀新增的字母。final 结束后重置，进入下一段。
   * @param {string[]} letters
   * @param {boolean} isFinal
   */
  #consumeVoiceLetters(letters, isFinal) {
    if (!this.#current || this.#locked) {
      if (isFinal) this.#voiceUtteranceFed = '';
      return;
    }
    const previous = this.#voiceUtteranceFed;
    const next = letters.join('');
    let fresh = [];
    if (next) {
      if (!previous) {
        fresh = letters;
        this.#voiceUtteranceFed = next;
      } else if (next.startsWith(previous)) {
        fresh = letters.slice(previous.length);
        this.#voiceUtteranceFed = next;
      } else if (letters.length >= previous.length) {
        let common = 0;
        while (common < previous.length && common < next.length && previous[common] === next[common]) common += 1;
        if (common > 0) {
          fresh = letters.slice(common);
          this.#voiceUtteranceFed = next;
        }
      }
    }
    for (const letter of fresh) {
      if (this.#locked || !this.#current) break;
      this.#acceptVoiceLetter(letter);
    }
    if (isFinal) this.#voiceUtteranceFed = '';
  }

  /**
   * 一个识别字母只在“等于下一个期待字母”时填入；错误识别显示在输入框本身
   * （文本题型）或提示徽标（字母块/切分题型），不进入判题/学习状态。
   * @param {string} letter
   */
  #acceptVoiceLetter(letter) {
    const input = this.#voiceTextInput();
    if (input) {
      this.#acceptVoiceTextLetter(letter, input);
      return;
    }
    const spec = this.#current?.spec;
    if (spec?.typeId === 'T-SEQUENCE' || spec?.typeId === 'T-FILL') {
      this.#acceptVoiceUnitLetter(letter);
      return;
    }
    if (spec?.typeId === 'T-SEGMENT') {
      this.#acceptVoiceSegmentLetter(letter);
    }
  }

  /**
   * @param {string} letter
   * @param {HTMLInputElement} input
   */
  #acceptVoiceTextLetter(letter, input) {
    const spec = this.#current?.spec;
    const word = this.#current?.bundle?.word;
    if (!spec || !word) return;
    const targetWord = String(word.text ?? '');
    const initialText = spec.typeId === 'T-EDIT' || spec.typeId === 'T-JUDGE-FIX'
      ? String(this.#current.renderModel.fixedText ?? '')
      : '';
    const wrong = this.#voiceWrong?.input === input ? this.#voiceWrong : null;
    let current = wrong ? wrong.base : input.value;
    if (!wrong && initialText && current === initialText) current = '';
    const result = advanceVoiceLetter(targetWord, current, letter);
    const expected = this.#voiceExpectedLetter(input);
    const normalizedLetter = normalizeVoiceSpelling(letter);
    console.info('[SpellWell voice] stream-letter', {
      letter,
      type: spec.typeId,
      targetWord,
      accepted: result.accepted,
      next: result.text,
    });
    if (!result.accepted) {
      if (normalizedLetter.length === 1 && expected && normalizedLetter !== expected) {
        this.#showVoiceWrongInInput(input, normalizeVoiceSpelling(current), normalizedLetter);
      }
      return;
    }
    this.#clearVoiceWrongLetter();
    input.value = result.text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /**
   * @returns {{unitId: string, text: string}|null}
   */
  #voiceNextFillSlot() {
    const spec = this.#current?.spec;
    const word = this.#current?.bundle?.word;
    if (!spec || !word) return null;
    const split = spec.params?.vowelSplit;
    if (split) {
      for (let index = 0; index < split.letters.length; index += 1) {
        if (this.#eventForSlot(index)) continue;
        return {
          unitId: `split-${split.unitIndex}-${index}`,
          text: normalizeVoiceSpelling(split.letters[index] ?? ''),
        };
      }
      return null;
    }
    for (const index of this.#blankIndexes()) {
      if (this.#eventForSlot(index)) continue;
      return {
        unitId: `${word.id}#${index}`,
        text: normalizeVoiceSpelling(word.units?.[index]?.text ?? ''),
      };
    }
    return null;
  }

  /**
   * T-SEQUENCE / T-FILL：仍按单位填块；一个多字母单位（如 oo）先暂存已匹配字母，
   * 收到完整单位后再落块。单个字母单位则识别到就立即落块。
   * @param {string} letter
   */
  #acceptVoiceUnitLetter(letter) {
    const spec = this.#current?.spec;
    const word = this.#current?.bundle?.word;
    if (!spec || !word) return;
    let unitId = '';
    let expected = '';
    if (spec.typeId === 'T-SEQUENCE') {
      const units = (word.units ?? []).map((unit) => ({
        ...unit,
        text: normalizeVoiceSpelling(unit.text),
      }));
      let prefix = 0;
      for (const event of this.#events) {
        if (event.kind !== 'tap-unit' && event.kind !== 'drag-unit') continue;
        const selectedText = normalizeVoiceSpelling(this.#unitText(event.unitId ?? ''));
        if (prefix >= units.length || selectedText !== units[prefix].text) return;
        prefix += 1;
      }
      if (prefix >= units.length) return;
      unitId = `${word.id}#${prefix}`;
      expected = units[prefix].text;
    } else {
      const next = this.#voiceNextFillSlot();
      if (!next) return;
      unitId = next.unitId;
      expected = next.text;
    }
    if (!expected) return;
    const pending = this.#voiceUnitPending;
    if (pending.length >= expected.length) {
      this.#voiceUnitPending = '';
      this.#clearVoiceWrongLetter();
      return;
    }
    if (letter !== expected[pending.length]) {
        this.#showVoiceWrongInSlot(letter);
      return;
    }
    this.#clearVoiceWrongLetter();
    const nextPending = pending + letter;
    if (nextPending.length < expected.length) {
      this.#voiceUnitPending = nextPending;
      console.info('[SpellWell voice] stream-letter', {
        letter,
        type: spec.typeId,
        expected,
        pending: nextPending,
        accepted: true,
        placed: false,
      });
      return;
    }
    this.#voiceUnitPending = '';
    console.info('[SpellWell voice] stream-letter', {
      letter,
      type: spec.typeId,
      expected,
      accepted: true,
      placed: true,
      unitId,
    });
    this.#activateTile(unitId);
  }

  /**
   * T-SEGMENT：按目标单位顺序接收字母流，每完成一个非末尾单位就选中其后的间隙。
   * 整词识别同样会拆成字母流，因此说出整个单词即可完成切分。
   * @param {string} letter
   */
  #acceptVoiceSegmentLetter(letter) {
    const word = this.#current?.bundle?.word;
    if (!word) return;
    const units = (word.units ?? []).map((unit) => normalizeVoiceSpelling(unit.text));
    const index = this.#voiceSegmentUnit;
    if (index >= units.length) return;
    const expected = units[index];
    if (!expected) return;
    const pending = this.#voiceUnitPending;
    if (pending.length >= expected.length) {
      this.#voiceUnitPending = '';
      this.#clearVoiceWrongLetter();
      return;
    }
    if (letter !== expected[pending.length]) {
      this.#showVoiceWrongInSlot(letter);
      return;
    }
    this.#clearVoiceWrongLetter();
    const nextPending = pending + letter;
    if (nextPending.length < expected.length) {
      this.#voiceUnitPending = nextPending;
      console.info('[SpellWell voice] stream-segment', {
        letter,
        expected,
        pending: nextPending,
        accepted: true,
        placed: false,
      });
      return;
    }
    this.#voiceUnitPending = '';
    this.#voiceSegmentUnit = index + 1;
    if (index >= units.length - 1) {
      console.info('[SpellWell voice] stream-segment', {
        letter,
        expected,
        accepted: true,
        placed: false,
        last: true,
      });
      return;
    }
    const gapIndex = units.slice(0, index + 1).reduce((sum, text) => sum + text.length, 0);
    console.info('[SpellWell voice] stream-segment', {
      letter,
      expected,
      accepted: true,
      placed: true,
      gapIndex,
    });
    if (gapIndex > 0 && !this.#events.some((event) => event.kind === 'tap-gap' && event.gapIndex === gapIndex)) {
      this.#toggleGap(gapIndex);
    }
  }

  #activateVoiceOption(button) {
    if (!button || /** @type {HTMLButtonElement} */ (button).disabled || !this.#root.contains(button)) return;
    this.#activateAnswerButton(/** @type {HTMLElement} */ (button));
  }

  /**
   * @param {HTMLElement} button
   * @param {string} unitId
   * @param {{sourceKind?: 'tile'|'slot', sourceSlotIndex?: number}} [options]
   */
  #bindDrag(button, unitId, options = {}) {
    button.addEventListener('pointerdown', (event) => {
      if (this.#locked || this.#drag) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;

      const drag = {
        pointerId: event.pointerId,
        unitId,
        button,
        sourceKind: options.sourceKind ?? 'tile',
        sourceSlotIndex: options.sourceSlotIndex ?? null,
        startX: event.clientX,
        startY: event.clientY,
        active: false,
        ghost: null,
        insertIndex: null,
        targetSide: null,
        targetEl: null,
        move: (moveEvent) => this.#onDragMove(moveEvent),
        up: (upEvent) => this.#onDragEnd(upEvent),
        cancel: (cancelEvent) => this.#onDragCancel(cancelEvent),
      };
      this.#drag = drag;

      // 监听 window 而不是只监听按钮：即使 pointer capture 失效、指针离开按钮，
      // 浮层也能继续跟随，避免“拖到一半按钮不动/逻辑卡住”。
      window.addEventListener('pointermove', drag.move, { passive: false });
      window.addEventListener('pointerup', drag.up);
      window.addEventListener('pointercancel', drag.cancel);
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // 老浏览器不支持 capture 时，window 监听仍然兜底。
      }
    });
  }

  #onDragMove(event) {
    const drag = this.#drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    // 轻微漂移仍属于点击；超过点击容差才进入拖拽，避免抖动引发布局预览重排。
    if (!drag.active && isTapMovement(event.clientX - drag.startX, event.clientY - drag.startY)) return;
    if (!drag.active) {
      drag.active = true;
      drag.button.classList.add('is-dragging');
      drag.ghost = document.createElement('div');
      drag.ghost.className = 'sw-drag-ghost';
      drag.ghost.textContent = drag.button.textContent ?? '';
      document.body.appendChild(drag.ghost);
      this.#sound.pickup();
    }
    event.preventDefault();
    this.#moveDragGhost(event.clientX, event.clientY);
    this.#highlightDropTarget(event.clientX, event.clientY);
  }

  #onDragEnd(event) {
    const drag = this.#drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const wasActive = drag.active;
    const draggedUnitId = drag.unitId;
    const drop = wasActive ? this.#dropAt(event.clientX, event.clientY) : null;
    this.#removeDragListeners(drag);
    this.#suppressClick = true;
    setTimeout(() => {
      this.#suppressClick = false;
    }, 50);

    if (wasActive) {
      event.preventDefault();
      if (!drop) {
        this.#bounceBack(drag);
        return;
      }
      const inserted = this.#insertUnit(draggedUnitId, drop.insertIndex);
      if (!inserted) {
        this.#bounceBack(drag);
        return;
      }
      this.#clearDrag();
      return;
    }

    if (drag.sourceKind === 'slot' && drag.sourceSlotIndex !== null) {
      this.#clearDrag();
      this.#clearSlot(drag.sourceSlotIndex);
      return;
    }

    this.#clearDrag();
    this.#activateTile(draggedUnitId);
  }

  #onDragCancel(event) {
    const drag = this.#drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.active) this.#bounceBack(drag);
    else this.#clearDrag();
  }

  /**
   * @param {NonNullable<typeof this.#drag>} drag
   */
  #removeDragListeners(drag) {
    if (!drag) return;
    window.removeEventListener('pointermove', drag.move);
    window.removeEventListener('pointerup', drag.up);
    window.removeEventListener('pointercancel', drag.cancel);
    try {
      drag.button.releasePointerCapture(drag.pointerId);
    } catch {
      // 浏览器可能已经自动释放。
    }
  }

  #moveDragGhost(x, y) {
    if (!this.#drag?.ghost) return;
    this.#drag.ghost.style.left = `${x}px`;
    this.#drag.ghost.style.top = `${y}px`;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @returns {({index: number, element: Element, distance: number}|null)}
   */
  #nearestSlotAt(x, y) {
    const slots = [...this.#root.querySelectorAll('[data-slot-index]')].map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        index: Number(/** @type {HTMLElement} */ (element).dataset.slotIndex),
        element,
        rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      };
    });
    return findNearestSlot(slots, { x, y }, 64);
  }

  #dropAt(x, y) {
    const nearest = this.#nearestSlotAt(x, y);
    if (!nearest) return null;
    const rect = nearest.element.getBoundingClientRect();
    const insertIndex = insertionIndexForPoint(nearest.index, rect, x);
    const side = x >= rect.left + rect.width / 2 ? 'after' : 'before';
    return { element: nearest.element, slotIndex: nearest.index, insertIndex, side };
  }

  #highlightDropTarget(x, y) {
    const drag = this.#drag;
    if (!drag) return;
    const drop = this.#dropAt(x, y);
    const target = drop?.element ?? null;
    if (drag.targetEl === target && drag.insertIndex === (drop?.insertIndex ?? null)) return;
    drag.targetEl?.classList.remove('is-drop-target', 'is-drop-before', 'is-drop-after');
    drag.targetEl = target;
    drag.insertIndex = drop?.insertIndex ?? null;
    drag.targetSide = drop?.side ?? null;
    if (target && drop) target.classList.add('is-drop-target', `is-drop-${drop.side}`);
    if (drop) this.#applyPreview(drag, drop);
    else this.#clearPreview();
  }

  /**
   * 实时预览：把当前槽位内容按预览映射平移，在插入点显示缺口。
   * 只改 transform/opacity，不改 #events，释放后由 #insertUnit 提交。
   * @param {NonNullable<typeof this.#drag>} drag
   * @param {{insertIndex: number}} drop
   */
  #applyPreview(drag, drop) {
    const current = [...this.#events]
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((event) => event.unitId);
    const preview = previewInsertUnit(
      current,
      drag.unitId,
      drop.insertIndex,
      this.#current.renderModel.slots.length,
    );
    if (!preview) {
      this.#clearPreview();
      return;
    }

    const key = `${preview.insertAt}|${preview.sourceIndex}|${current.join('|')}`;
    if (this.#previewKey === key) return;

    const container = this.#root.querySelector('.sw-slots');
    if (!container) return;
    container.classList.add('is-previewing');
    const slotEls = [...container.querySelectorAll('[data-slot-index]')];

    for (const element of slotEls) {
      const index = Number(/** @type {HTMLElement} */ (element).dataset.slotIndex);
      const event = this.#eventForSlot(index);
      if (!event || index === preview.sourceIndex) {
        element.style.opacity = '0';
        element.style.transform = '';
        continue;
      }
      const move = preview.moves.find((candidate) => candidate.from === index);
      const target = move?.to ?? index;
      const targetEl = slotEls.find(
        (candidate) => Number(/** @type {HTMLElement} */ (candidate).dataset.slotIndex) === target,
      );
      const dx = targetEl ? targetEl.offsetLeft - element.offsetLeft : 0;
      element.style.opacity = '1';
      element.style.transform = dx === 0 ? '' : `translateX(${dx}px)`;
    }

    const gapTarget = slotEls.find(
      (candidate) => Number(/** @type {HTMLElement} */ (candidate).dataset.slotIndex) === preview.insertAt,
    );
    if (!gapTarget) return;
    let gap = this.#previewGap;
    if (!gap) {
      gap = document.createElement('div');
      gap.className = 'sw-preview-gap';
      gap.setAttribute('aria-hidden', 'true');
      container.appendChild(gap);
      this.#previewGap = gap;
    }
    gap.style.left = `${gapTarget.offsetLeft}px`;
    gap.style.top = `${gapTarget.offsetTop}px`;
    gap.style.width = `${gapTarget.offsetWidth}px`;
    gap.style.height = `${gapTarget.offsetHeight}px`;
    this.#previewKey = key;
  }

  #clearPreview() {
    const container = this.#root.querySelector('.sw-slots');
    container?.classList.remove('is-previewing');
    for (const element of container?.querySelectorAll('[data-slot-index]') ?? []) {
      element.style.transform = '';
      element.style.opacity = '';
    }
    this.#previewGap?.remove();
    this.#previewGap = null;
    this.#previewKey = null;
  }

  /**
   * 未命中槽位：把拖拽浮层以 240ms 缓动弹回来源块，原块不移动。
   * @param {NonNullable<typeof this.#drag>} drag
   */
  #bounceBack(drag) {
    if (!drag) return;
    this.#clearPreview();
    this.#removeDragListeners(drag);
    const { ghost, button } = drag;
    drag.targetEl?.classList.remove('is-drop-target', 'is-drop-before', 'is-drop-after');
    button.classList.remove('is-dragging');
    this.#drag = null;
    this.#sound.bounce();

    if (!ghost) return;
    const targetRect = button.getBoundingClientRect();
    const ghostRect = ghost.getBoundingClientRect();
    const fromLeft = ghost.style.left || `${ghostRect.left + ghostRect.width / 2}px`;
    const fromTop = ghost.style.top || `${ghostRect.top + ghostRect.height / 2}px`;
    const toLeft = `${targetRect.left + targetRect.width / 2}px`;
    const toTop = `${targetRect.top + targetRect.height / 2}px`;

    if (typeof ghost.animate !== 'function') {
      ghost.remove();
      return;
    }

    const animation = ghost.animate([
      {
        left: fromLeft,
        top: fromTop,
        opacity: 0.95,
        transform: 'translate(-50%, -50%) rotate(-2deg) scale(1)',
      },
      {
        left: toLeft,
        top: toTop,
        opacity: 0,
        transform: 'translate(-50%, -50%) rotate(0deg) scale(0.82)',
      },
    ], {
      duration: 240,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
    animation.finished.then(() => ghost.remove(), () => ghost.remove());
  }

  #clearDrag() {
    if (!this.#drag) return;
    this.#clearPreview();
    this.#removeDragListeners(this.#drag);
    this.#drag.ghost?.remove();
    this.#drag.button.classList.remove('is-dragging');
    this.#drag.targetEl?.classList.remove('is-drop-target', 'is-drop-before', 'is-drop-after');
    this.#drag = null;
  }

  #insertUnit(unitId, boundary) {
    if (this.#locked) return false;
    const { spec, renderModel } = this.#current;
    if (spec.typeId !== 'T-SEQUENCE') return false;
    const ordered = [...this.#events]
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((event) => event.unitId);
    const next = insertUnit(ordered, unitId, boundary, renderModel.slots.length);
    if (!next) return false;
    this.#events = next.map((id, index) => ({
      kind: 'drag-unit',
      unitId: id,
      slotIndex: index,
    }));
    this.#sound.drop();
    this.#afterSelectionChange();
    this.#scheduleAutoSubmit();
    return true;
  }

  #onReorderTap(index) {
    if (this.#locked) return;
    this.#speakGrapheme(this.#reorderOrder[index]);
    if (this.#reorderSelected === null) {
      this.#reorderSelected = index;
      this.#sound.tap();
      this.#afterSelectionChange();
      return;
    }
    if (this.#reorderSelected === index) {
      this.#reorderSelected = null;
      this.#sound.cancel();
      this.#afterSelectionChange();
      return;
    }
    const from = this.#reorderSelected;
    const to = index;
    [this.#reorderOrder[from], this.#reorderOrder[to]] = [this.#reorderOrder[to], this.#reorderOrder[from]];
    this.#events.push({ kind: 'reorder', fromIndex: from, toIndex: to });
    this.#reorderSelected = null;
    this.#sound.tap();
    this.#afterSelectionChange();
    this.#scheduleAutoSubmit();
  }

  #toggleMatch(unitId) {
    if (this.#locked || !unitId) return;
    const at = this.#events.findIndex(
      (event) => event.kind === 'tap-unit' && event.unitId === unitId,
    );
    if (at >= 0) this.#events.splice(at, 1);
    else this.#events.push({ kind: 'tap-unit', unitId });
    this.#sound.tap();
    this.#afterSelectionChange();
    this.#scheduleAutoSubmit();
  }

  #toggleGap(gapIndex) {
    if (this.#locked) return;
    const at = this.#events.findIndex(
      (event) => event.kind === 'tap-gap' && event.gapIndex === gapIndex,
    );
    if (at >= 0) this.#events.splice(at, 1);
    else this.#events.push({ kind: 'tap-gap', gapIndex });
    this.#sound.tap();
    this.#afterSelectionChange();
    this.#scheduleAutoSubmit();
  }

  #activateTile(unitId) {
    if (this.#locked || !unitId) return;
    if (this.#events.some((event) => event.unitId === unitId)) return;
    this.#speakGrapheme(unitId);
    const { spec } = this.#current;

    if (spec.typeId === 'T-SEQUENCE') {
      if (this.#events.length >= this.#current.renderModel.slots.length) return;
      this.#sound.tap();
      this.#events.push({
        kind: 'tap-unit',
        unitId,
        slotIndex: this.#events.length,
      });
      this.#afterSelectionChange();
      this.#scheduleAutoSubmit();
      return;
    }

    if (spec.typeId === 'T-FILL') {
      const blankIndexes = this.#blankIndexes();
      const nextBlank = blankIndexes.find((index) => !this.#eventForSlot(index));
      if (nextBlank === undefined) return;
      this.#sound.tap();
      this.#events = [...this.#events, { kind: 'tap-unit', unitId, slotIndex: nextBlank }];
      // T-FILL 填完直接聚焦刚填的空格：答错时按 Enter 即可清空重选。
      this.#pendingFocusKey = `fill:${nextBlank}`;
      this.#afterSelectionChange();
      this.#scheduleAutoSubmit();
    }
  }

  #blankIndexes() {
    const params = this.#current.spec.params ?? {};
    if (params.vowelSplit) return params.vowelSplit.letters.map((_, index) => index);
    if (Array.isArray(params.blankUnitIndices) && params.blankUnitIndices.length > 0) {
      return [...new Set(params.blankUnitIndices)];
    }
    return [Number(params.blankUnitIndex)];
  }

  #clearSlot(slotIndex) {
    if (this.#locked) return;
    this.#sound.cancel();
    this.#clearTimers();
    const ordered = this.#events
      .filter((event) => event.slotIndex !== slotIndex)
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((event) => event.unitId);
    this.#events = this.#current.spec.typeId === 'T-FILL'
      ? this.#events.filter((event) => event.slotIndex !== slotIndex)
      : ordered.map((id, index) => ({
        kind: 'tap-unit',
        unitId: id,
        slotIndex: index,
      }));
    this.#afterSelectionChange();
  }

  #afterSelectionChange() {
    this.#resetVoiceQuestionState();
    const focusKey = this.#pendingFocusKey
      ?? /** @type {HTMLElement|null} */ (document.activeElement)?.dataset?.focusKey
      ?? null;
    this.#pendingFocusKey = null;
    this.#clearTimers();
    // 同一题内的选择更新不重播入场动画；否则整题每点一次都上移/淡入，看起来在抖动。
    this.#root.innerHTML = this.#questionTemplate({ animate: false });
    this.#bindQuestion();
    this.#bindSoundToggle();
    this.#bindProgressButton();
    // 如果 bind 已经把焦点放进输入框，不要抢回。
    if (!this.#root.contains(document.activeElement)) this.#restoreFocus(focusKey);
  }

  #restoreFocus(focusKey) {
    const controls = [...this.#root.querySelectorAll('[data-focus-key]')];
    const keyOf = (element) => String(/** @type {HTMLElement} */ (element).dataset.focusKey ?? '');
    const keys = controls.map(keyOf);
    const usable = controls
      .filter((element) => !(/** @type {HTMLButtonElement} */ (element).disabled) && /** @type {HTMLElement} */ (element).tabIndex !== -1)
      .map(keyOf);
    const nextKey = restoreFocusKey({ keys, currentKey: focusKey, usable });
    if (!nextKey) return;
    const target = controls.find((element) => keyOf(element) === nextKey);
    /** @type {HTMLElement|undefined} */ (target)?.focus?.({ preventScroll: true });
  }

  #focusQuestionStart() {
    if (this.#root.contains(document.activeElement)) return;
    const stage = this.#root.querySelector('.sw-practice__stage');
    if (!stage) return;
    // 优先输入框和待选字母块，避免 T-FILL 首焦点落在按 Enter 无动作的空槽上。
    const target = stage.querySelector('input:not(:disabled)')
      ?? stage.querySelector('[data-unit-id]:not(:disabled)')
      ?? stage.querySelector('[data-focus-key]:not([tabindex="-1"]):not(:disabled)');
    target?.focus?.({ preventScroll: true });
  }

  /**
   * document 级方向键入口：焦点在答案控件、操作按钮或 body 上都走这里。
   * @param {KeyboardEvent} event
   */
  #onGlobalArrow(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.isComposing || event.keyCode === 229) return;
    if (!this.#root.isConnected) return;
    if (!this.#root.querySelector('.sw-practice__stage')) return;
    const active = document.activeElement;
    // 输入框里的 ←/→ 属于光标移动，不抢。
    if (active instanceof Element && active.closest('input, textarea, [contenteditable="true"]')) return;
    event.preventDefault();
    event.stopPropagation();
    this.#moveFocus(event.key === 'ArrowRight' ? 1 : -1);
  }

  /**
   * 方向键移动焦点。没有焦点控件时先落到第一个/最后一个答案控件，
   * 保证「点过屏幕但焦点丢了」或「Safari 点击按钮不聚焦」时仍然可用。
   * @param {1|-1} delta
   */
  #moveFocus(delta) {
    const controls = [...this.#root.querySelectorAll('[data-focus-key]')]
      .filter((item) => !(/** @type {HTMLButtonElement} */ (item).disabled) && item.tabIndex !== -1);
    const active = document.activeElement;
    const current = active instanceof Element ? active.closest('[data-focus-key]') : null;
    const currentKey = /** @type {HTMLElement|null} */ (current)?.dataset?.focusKey ?? null;
    const keys = controls.map((item) => String(/** @type {HTMLElement} */ (item).dataset.focusKey ?? ''));
    const nextKey = nextFocusKey({ keys, currentKey, delta });
    if (!nextKey) {
      // 只剩 tabindex=-1 的控件（例如全空槽位）时，仍然允许落到它们。
      const fallback = [...this.#root.querySelectorAll('[data-focus-key]')]
        .filter((item) => !(/** @type {HTMLButtonElement} */ (item).disabled));
      const nextFallback = nextFocusKey({
        keys: fallback.map((item) => String(/** @type {HTMLElement} */ (item).dataset.focusKey ?? '')),
        currentKey,
        delta,
      });
      fallback.find((item) => String(/** @type {HTMLElement} */ (item).dataset.focusKey ?? '') === nextFallback)
        ?.focus?.({ preventScroll: true });
      return;
    }
    controls.find((item) => String(/** @type {HTMLElement} */ (item).dataset.focusKey ?? '') === nextKey)
      ?.focus?.({ preventScroll: true });
  }

  async #autoSpeakWord() {
    const word = String(this.#current?.bundle?.word?.text ?? '');
    this.#speech.preloadWord?.(word, { foreground: true });
    this.#speech.preloadSpellingWord?.(word);
    const nextSpec = this.#session?.specs?.[this.#session?.currentIndex + 1];
    if (nextSpec) {
      const nextWord = this.#session.getWordText(nextSpec.target.id);
      if (nextWord) this.#speech.preloadWord?.(nextWord);
    }
    if (!this.#speech.supported) {
      this.#setQuestionReading(false);
      if (!this.#locked) this.#setVoiceInputPaused(false);
      return false;
    }
    this.#setVoiceInputPaused(true);
    this.#setQuestionReading(true);
    const specId = this.#current?.spec?.specId;
    // 首轮 voice 列表可能还没就绪；等待 voiceschanged，避免先用默认音色。
    await this.#speech.ready();
    if (!this.#current || this.#current.spec.specId !== specId || this.#locked) {
      this.#setQuestionReading(false);
      if (!this.#locked) this.#setVoiceInputPaused(false);
      return false;
    }
    const started = this.#speakWord();
    if (!started) {
      this.#setQuestionReading(false);
      if (!this.#locked) this.#setVoiceInputPaused(false);
    }
    return started;
  }

  #speakGrapheme(unitId) {
    // 语音输入开启时，语音驱动的落块不应再触发 TTS，否则会打断正在进行的识别。
    // 关闭语音后的手动点击仍按原行为朗读字母/选项。
    if (this.#voice.enabled) return false;
    const text = this.#unitText(unitId) || String(unitId ?? '').replace(/^g\./, '');
    return this.#speech.speakGrapheme(text);
  }

  #speakWord() {
    return this.#speech.speakWord(String(this.#current?.bundle?.word?.text ?? ''));
  }

  #speakCorrectWord(onDone) {
    const word = String(this.#current?.bundle?.word?.text ?? '');
    if (!word) {
      onDone?.();
      return false;
    }
    if (typeof this.#speech.speakSpellingWord === 'function') {
      return this.#speech.speakSpellingWord(word, { onDone });
    }
    onDone?.();
    return false;
  }

  #speakSentence() {
    const sentence = this.#current?.bundle?.sentences?.[0]?.text;
    const started = sentence ? this.#speech.speakSentence(String(sentence)) : false;
    const button = this.#root.querySelector('[data-action="speak-sentence"]');
    if (button) button.classList.toggle('is-speaking', Boolean(started));
    return started;
  }

  #bindFeedbackSpeech(container) {
    this.#ensureTopSentenceButton();
    this.#bindVoiceToggle();
    this.#updateSpeechButtons();
  }

  /** 反馈时把可复用的 Hear sentence 放进题目上方同一操作行，不在反馈区新建行。 */
  #ensureTopSentenceButton() {
    if (!this.#speech.supported) return;
    const sentence = this.#current?.bundle?.sentences?.[0]?.text;
    const actions = this.#root.querySelector('.sw-speech-actions');
    if (!sentence || !actions || actions.querySelector('[data-action="speak-sentence"]')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sw-speech-button sw-speech-button--secondary';
    button.dataset.action = 'speak-sentence';
    button.setAttribute('aria-label', 'Hear sentence');
    button.innerHTML = `${SPEAKER_ICON}<span>Hear sentence</span>`;
    button.addEventListener('click', () => {
      sharedAudioSession.unlock();
      this.#speakSentence();
    });
    actions.appendChild(button);
  }

  #scheduleRepair(result, spec) {
    if (!this.#buildRepairSpec || this.#repairWords.has(result.wordId)) return;
    this.#repairWords.add(result.wordId);
    Promise.resolve(this.#buildRepairSpec({
      wordId: result.wordId,
      originalType: spec.typeId,
      errorType: result.firstError?.type,
      firstError: result.firstError ?? null,
      seed: `${spec.seed}|in-session|${result.wordId}`,
    })).then((repair) => {
      if (!repair) return;
      this.#session.insertRepair(repair);
    }).catch((error) => {
      this.#repairWords.delete(result.wordId);
      console.error('[SpellWell] failed to insert repair', error);
    });
  }

  #currentAnswerEvents() {
    const { spec } = this.#current;
    let inputText = '';
    if (spec.typeId === 'T-TYPE') {
      inputText = this.#root.querySelector('[data-role="type-input"]')?.value ?? '';
    } else if (spec.typeId === 'T-CLOZE') {
      inputText = this.#root.querySelector('[data-role="cloze-input"]')?.value ?? '';
    } else if (spec.typeId === 'T-EDIT') {
      inputText = this.#root.querySelector('[data-role="edit-input"]')?.value ?? '';
    } else if (spec.typeId === 'T-JUDGE-FIX') {
      inputText = this.#root.querySelector('[data-role="judge-input"]')?.value ?? '';
    }
    return buildAnswerEvents({
      spec,
      events: this.#events,
      judgeDecision: this.#judgeDecision,
      inputText,
    });
  }

  async #submit({ auto = false, giveUp = false } = {}) {
    if (this.#locked || this.#session.isComplete) return;
    const { spec } = this.#current;
    const events = giveUp ? buildGiveUpEvents(this.#current) : this.#currentAnswerEvents();
    if (!events) return;
    if (auto && !shouldAutoConfirm(this.#session, events)) return;

    this.#locked = true;
    this.#setVoiceInputPaused(true);
    this.#clearVoiceWrongLetter();
    this.#clearTimers();
    this.#clearDrag();
    const record = this.#session.results.length === this.#session.currentIndex;
    const result = this.#session.submit(events, { record });
    if (record && !result.wordCorrect && this.#variant !== 'exam') this.#scheduleRepair(result, spec);
    this.#updateDebug(result);
    // 在 await 之前调用，确保移动端仍处于用户手势上下文。
    if (result.wordCorrect) {
      const specId = spec.specId;
      let advanced = false;
      let fallbackTimer = null;
      const advance = () => {
        if (advanced) return;
        if (!this.#current || this.#current.spec.specId !== specId) return;
        advanced = true;
        if (fallbackTimer !== null) {
          clearTimeout(fallbackTimer);
          this.#timers.delete(fallbackTimer);
          fallbackTimer = null;
        }
        this.#schedule(() => {
          if (!this.#current || this.#current.spec.specId !== specId) return;
          this.#session.advance();
          this.#renderCurrent();
        }, 250);
      };
      const wordLength = [...String(this.#current?.bundle?.word?.text ?? '')].length;
      fallbackTimer = this.#schedule(advance, Math.max(3500, wordLength * 750 + 2800));
      this.#speakCorrectWord(advance);
    } else {
      this.#speakWord();
    }
    if (record && this.#onResult) {
      try {
        await this.#onResult(result);
      } catch (error) {
        console.error('[SpellWell] failed to record attempt', error);
      }
    }

    const stage = this.#root.querySelector('.sw-practice__stage');
    const feedback = this.#root.querySelector('[data-role="feedback"]');
    const answer = escapeHtml(this.#current.bundle.word.text);

    if (result.wordCorrect) {
      this.#sound.correct();
      stage?.classList.add('is-correct');
      if (feedback) feedback.innerHTML = `<strong>Yes! ${answer}.</strong>`;
      this.#bindFeedbackSpeech(feedback);
      for (const button of this.#root.querySelectorAll('button, input')) {
        const action = /** @type {HTMLElement} */ (button).dataset.action;
        if (action?.startsWith('speak') || action === 'voice' || action === 'voice-status') continue;
        /** @type {HTMLButtonElement|HTMLInputElement} */ (button).disabled = true;
      }
      return;
    }

    // Wrong: do not advance. Show the answer and let the child try again.
    this.#sound.wrong();
    stage?.classList.add('is-wrong');
    if (feedback) {
      feedback.classList.add('is-wrong-feedback');
      const focusText = escapeHtml(spec.params?.focusText ?? '');
      feedback.innerHTML = spec.typeId === 'T-MATCH'
        ? `
          <span class="sw-feedback__title">Not quite.</span>
          <span class="sw-feedback__answer">Select <strong>every</strong> word with <strong>${focusText}</strong>.</span>
          <button type="button" class="sw-text-button" data-action="retry">Try again</button>
        `
        : `
          <span class="sw-feedback__title">Not quite.</span>
          <span class="sw-feedback__answer">The word is <strong>${answer}</strong>.</span>
          <button type="button" class="sw-text-button" data-action="retry">Try again</button>
        `;
      this.#bindFeedbackSpeech(feedback);
      if (this.#variant === 'exam') {
        // 考试不给第二次机会：只需看到正确答案。
        feedback.querySelector('[data-action="retry"]')?.remove();
        for (const control of this.#root.querySelectorAll('button, input')) {
          const action = control.dataset.action;
          if (action?.startsWith('speak') || action === 'voice' || action === 'voice-status') continue;
          control.disabled = true;
        }
      } else {
        const retry = feedback.querySelector('[data-action="retry"]');
        retry?.addEventListener('click', () => {
          this.#renderCurrent({ animate: false });
        });
        retry?.focus();
      }
    }
    if (this.#variant === 'exam') {
      this.#schedule(() => {
        this.#session.advance();
        this.#renderCurrent();
      }, 2000);
      return;
    }
    this.#session.retry();
    this.#locked = false;
    this.#setVoiceInputPaused(false);
  }

  #updateDebug(result) {
    if (!this.#debug) return;
    const debug = this.#root.querySelector('[data-role="debug"]');
    if (!debug) return;
    debug.textContent = JSON.stringify({
      specId: this.#current?.spec.specId,
      typeId: this.#current?.spec.typeId,
      result,
    }, null, 2);
  }

  #bindProgressButton() {
    this.#root.querySelector('[data-action="progress"]')?.addEventListener('click', () => {
      this.#openProgress();
    });
  }

  async #openProgress() {
    this.#clearTimers();
    this.#clearDrag();
    this.#voice.suspend();
    this.#root.innerHTML = `
      <div class="sw-practice sw-practice--progress">
        ${this.#headerTemplate('Progress', { showStats: false })}
        <main class="sw-practice__stage"><p class="sw-practice__hint">Loading progress…</p></main>
      </div>
    `;
    this.#bindSoundToggle();
    let report;
    try {
      report = this.#loadReport ? await this.#loadReport() : { attempts: [], wordStates: [], graphemeStates: [] };
    } catch (error) {
      console.error('[SpellWell] failed to load progress', error);
      report = { attempts: [], wordStates: [], graphemeStates: [] };
    }
    this.#renderProgress(buildReport(report));
  }

  #renderProgress(report) {
    const session = summarizeSession(this.#session.results);
    const errorTypes = Object.entries(report.attempts.errors)
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => `<li><span>${escapeHtml(type)}</span><strong>${count}</strong></li>`)
      .join('') || '<li>No errors yet.</li>';
    const days = report.days.slice(0, 5).map((day) => `<li><span>${day.date}</span><strong>${day.accuracy}%</strong><small>${day.correct}/${day.total}</small></li>`).join('') || '<li>No history yet.</li>';
    const recent = report.recent.slice(0, 10).map((attempt) => `
      <li>
        <span>${escapeHtml(String(attempt.wordId).replace(/^w\./, ''))}</span>
        <strong>${attempt.wordCorrect ? '✓' : '•'}</strong>
        <small>${attempt.wordCorrect ? 'correct' : escapeHtml(attempt.firstError?.type ?? 'wrong')}</small>
      </li>
    `).join('') || '<li>No answers yet.</li>';
    const states = Object.entries(report.states).map(([status, count]) => `<li><span>${status}</span><strong>${count}</strong></li>`).join('');

    this.#root.innerHTML = `
      <div class="sw-practice sw-practice--progress" data-type="progress">
        ${this.#headerTemplate('Progress', { showStats: false })}
        <main class="sw-practice__stage sw-report">
          <p class="sw-eyebrow">YOUR PROGRESS</p>
          <h1 class="sw-done__title">Practice report</h1>
          <section class="sw-report__block">
            <h2>This session</h2>
            ${session.total === 0
              ? '<p>No answers in this session yet.</p>'
              : `<p><strong>${session.correct} / ${session.total}</strong> correct · ${session.accuracy}%</p><p>${session.topError ? `Most frequent: ${escapeHtml(session.topError)}` : 'No errors in this session.'}</p>`}
          </section>
          <section class="sw-report__block">
            <h2>All attempts</h2>
            <p><strong>${report.attempts.total}</strong> answers · ${report.attempts.accuracy}% correct</p>
            <ul class="sw-report__list">${errorTypes}</ul>
          </section>
          <section class="sw-report__block">
            <h2>Recent days</h2>
            <ul class="sw-report__list">${days}</ul>
          </section>
          <section class="sw-report__block">
            <h2>Word states</h2>
            <ul class="sw-report__list">${states}</ul>
            <p class="sw-practice__hint">${report.graphemeProbe} sound${report.graphemeProbe === 1 ? '' : 's'} in probe</p>
          </section>
          <section class="sw-report__block">
            <h2>Recent answers</h2>
            <ul class="sw-report__list">${recent}</ul>
          </section>
          <button type="button" class="sw-check" data-action="back">Back</button>
        </main>
      </div>
    `;
    this.#bindSoundToggle();
    this.#bindProgressButton();
    const back = this.#root.querySelector('[data-action="back"]');
    back?.addEventListener('click', () => {
      this.#renderCurrent({ animate: false });
      this.#voice.resume();
    });
    back?.focus?.({ preventScroll: true });
  }

  #renderDone() {
    this.#clearDrag();
    this.#speech.stop();
    this.#voice.suspend();
    this.#stopClock();
    const elapsedMs = Math.max(0, Date.now() - (this.#startedAt ?? Date.now()));
    const questions = Math.max(1, this.#session.size);
    const record = {
      at: Date.now(),
      elapsedMs,
      questions,
      secondsPerQuestion: elapsedMs / 1000 / questions,
    };
    if (!this.#speedRecorded && this.#variant !== 'exam') {
      this.#speedRecorded = true;
      this.#speedHistory = addSpeedRecord(this.#speedHistory, record);
      try {
        Promise.resolve(this.#onSpeedRecord?.(record)).catch((error) => {
          console.error('[SpellWell] failed to record speed', error);
        });
      } catch (error) {
        console.error('[SpellWell] failed to record speed', error);
      }
    }
    const best = bestSpeed(this.#speedHistory);
    const speedHtml = `<section class="sw-done__speed"><strong>${formatElapsed(elapsedMs)}</strong><span>${formatPace(record.secondsPerQuestion)}</span><p>${best ? `Best ${formatPace(best)}` : 'First timed practice.'}</p></section>`;
    const summary = buildCompletionSummary(
      this.#session.results,
      (wordId) => this.#session.getWordText(wordId),
    );
    const wrongWords = summary.wrongWords;
    const encouragement = summary.encouragement;

    if (this.#variant === 'exam') {
      const wrongResults = this.#session.results.filter((result) => !result.wordCorrect);
      const wrongIds = [...new Set(wrongResults.map((result) => String(result.wordId)))];
      const wrongRows = wrongResults.map((result) => {
        const text = this.#session.getWordText(result.wordId);
        const typed = String(result.firstError?.actual ?? '');
        return `<li class="sw-done__wrong-item"><strong>${escapeHtml(text)}</strong>${typed ? `<small>you wrote “${escapeHtml(typed)}”</small>` : ''}</li>`;
      }).join('');
      this.#root.innerHTML = `
        <div class="sw-practice sw-practice--done" data-type="done" data-variant="exam">
          ${this.#headerTemplate(`${this.#session.size} / ${this.#session.size}`)}
          <main class="sw-practice__stage sw-done">
            <p class="sw-eyebrow">EXAM COMPLETE</p>
            <h1 class="sw-done__title">${escapeHtml(encouragement)}</h1>
            <div class="sw-done__accuracy">
              <strong>${summary.accuracy}%</strong>
              <span>${summary.correct} / ${summary.total} correct</span>
            </div>
            <p class="sw-done__time">${formatElapsed(elapsedMs)}</p>
            <section class="sw-done__wrong">
              <h2>Words to retest</h2>
              ${wrongRows ? `<ul class="sw-done__wrong-list">${wrongRows}</ul>` : '<p class="sw-done__all-right">Every word correct.</p>'}
              <p class="sw-practice__hint">Exams do not change your daily practice plan.</p>
            </section>
            <div class="sw-done__actions">
              ${wrongIds.length > 0 && this.#onRetestWrong
                ? `<button type="button" class="sw-check" data-action="retest">Retest these ${wrongIds.length}</button>`
                : ''}
              <button type="button" class="sw-text-button" data-action="new-practice">Done</button>
            </div>
          </main>
        </div>
      `;
      const examTimer = this.#root.querySelector('[data-role="timer"]');
      if (examTimer) examTimer.textContent = formatElapsed(elapsedMs);
      this.#root.querySelector('[data-action="retest"]')?.addEventListener('click', () => {
        this.#stopClock();
        this.#onRetestWrong?.(wrongIds);
      });
      this.#root.querySelector('[data-action="new-practice"]')?.addEventListener('click', () => {
        this.#stopClock();
        this.#onNewPractice?.();
      });
      this.#bindSoundToggle();
      this.#sound.complete();
      return;
    }
    const wrongHtml = wrongWords.length > 0
      ? `<ul class="sw-done__wrong-list">${wrongWords.map((word) => `<li>${escapeHtml(word)}</li>`).join('')}</ul>`
      : '<p class="sw-done__all-right">No wrong words this time.</p>';
    this.#root.innerHTML = `
      <div class="sw-practice sw-practice--done" data-type="done">
        ${this.#headerTemplate(`${this.#session.size} / ${this.#session.size}`)}
        <main class="sw-practice__stage sw-done">
          <p class="sw-eyebrow">SESSION COMPLETE</p>
          <h1 class="sw-done__title">${escapeHtml(encouragement)}</h1>
          <div class="sw-done__accuracy">
            <strong>${summary.accuracy}%</strong>
            <span>${summary.firstTryLabel}</span>
          </div>
          ${speedHtml}
          <section class="sw-done__wrong">
            <h2>Words to practice</h2>
            ${wrongHtml}
            <p class="sw-practice__hint">${wrongWords.length > 0 ? 'These words will come back in your next practice.' : 'You spelled every word correctly.'}</p>
          </section>
          <div class="sw-done__actions">
            <button type="button" class="sw-check" data-action="again">Again</button>
            ${this.#onNewPractice ? '<button type="button" class="sw-text-button" data-action="new-practice">New practice</button>' : ''}
          </div>
        </main>
      </div>
    `;
    const doneTimer = this.#root.querySelector('[data-role="timer"]');
    if (doneTimer) doneTimer.textContent = formatElapsed(elapsedMs);
    this.#root.querySelector('[data-action="again"]')?.addEventListener('click', () => {
      this.#session.restart();
      this.#startedAt = Date.now();
      this.#speedRecorded = false;
      this.#renderCurrent();
      this.#startClock();
      this.#voice.resume();
    });
    this.#root.querySelector('[data-action="new-practice"]')?.addEventListener('click', () => {
      this.#stopClock();
      this.#onNewPractice?.();
    });
    this.#root.querySelector('[data-action="again"]')?.focus?.({ preventScroll: true });
    this.#bindSoundToggle();
    this.#bindProgressButton();
    this.#sound.complete();
  }
}
