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
import { nextFocusKey } from './focusNavigation.js';
import { insertUnit, insertionIndexForPoint, previewInsertUnit } from './sequenceOrder.js';
import { createSoundPlayer } from './sound.js';
import { buildReport, summarizeSession } from './analytics.js';
import { buildCompletionSummary } from './completionSummary.js';
import { selectPrompt, selectRecallPrompt } from './promptSelector.js';
import { createSpeechService } from './speech.js';
import { addSpeedRecord, bestSpeed, formatElapsed, formatPace } from './speedStats.js';
import { syncBadgeMarkup } from './SyncStatus.js';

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
  'T-MATCH': { title: 'Find the sound', hint: 'Select every word with the target sound, then Check.' },
  'T-JUDGE-FIX': { title: 'Judge the spelling', hint: '' },
  'T-CLOZE': { title: 'Finish the sentence', hint: '' },
});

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
  #speech = createSpeechService();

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
    this.#root.addEventListener('pointerdown', () => this.#sound.unlock(), { once: true, capture: true });
    this.#root.addEventListener('keydown', () => this.#sound.unlock(), { once: true, capture: true });
    this.#root.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
      const target = /** @type {HTMLElement} */ (event.target);
      if (target instanceof Element && target.closest('button, a, input, textarea, select, [contenteditable="true"], [role="button"]')) return;
      const retry = this.#root.querySelector('[data-action="retry"]');
      if (retry) {
        event.preventDefault();
        retry.click();
        return;
      }
      const check = /** @type {HTMLButtonElement|null} */ (this.#root.querySelector('[data-action="check"]'));
      if (check && !check.disabled) {
        event.preventDefault();
        check.click();
      }
    });
    // 答案控件的 Enter/Space 由我们统一激活，避免浏览器差异或全局 Enter 抢走。
    this.#root.addEventListener('keydown', (event) => {
      if ((event.key !== 'Enter' && event.key !== ' ') || event.isComposing || event.keyCode === 229) return;
      const target = /** @type {HTMLElement} */ (event.target);
      const control = target instanceof Element ? target.closest('[data-focus-key]') : null;
      if (!control || /** @type {HTMLButtonElement} */ (control).disabled) return;
      event.preventDefault();
      /** @type {HTMLButtonElement} */ (control).click();
    });
    // ← → 由 document 级入口统一处理（见 #onGlobalArrow），这里不再重复挂载。
    this.#renderCurrent();
    this.#startClock();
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
      this.#submit();
    }, delay);
  }

  #typedMatchesWord(input) {
    return input.value.trim().toLowerCase() === this.#current.bundle.word.text.toLowerCase();
  }

  #bindTypingAutoCheck(input, button, { focus = false } = {}) {
    const sync = () => {
      if (button) button.disabled = input.value.trim().length === 0;
      if (this.#typedMatchesWord(input)) this.#scheduleAutoSubmit();
      else this.#clearAutoTimer();
    };
    input.addEventListener('input', sync);
    input.addEventListener('compositionstart', () => { this.#composing = true; this.#clearAutoTimer(); });
    input.addEventListener('compositionend', () => { this.#composing = false; sync(); });
    input.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        this.#submit();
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

  #renderCurrent() {
    this.#clearTimers();
    this.#clearDrag();
    this.#speech.stop();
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
    this.#root.innerHTML = this.#questionTemplate();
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

  #allSlotsFilled() {
    const slots = this.#current?.renderModel.slots ?? [];
    return slots.length > 0 && slots.every((slot) => Boolean(this.#eventForSlot(slot.index)));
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
          <button type="button" class="sw-sound" data-action="sound" aria-pressed="${muted}" aria-label="Sound effects">${muted ? 'Muted' : 'Sound'}</button>
        </div>
      </header>
    `;
  }

  #questionTemplate() {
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
    const promptHtml = prompt
      ? `<p class="sw-practice__prompt is-${prompt.kind}" aria-label="${escapeHtml(prompt.label)} clue">${escapeHtml(prompt.text)}${secondary}</p>`
      : '';
    const hint = copy.hint;
    const hintHtml = hint ? `<p class="sw-practice__hint">${escapeHtml(hint)}</p>` : '';
    // 所有题型都显示播放入口；朗读作为拼写提示，不承担中英文对照考察。
    const speechButton = this.#speech.supported
      ? `<div class="sw-speech-actions"><button type="button" class="sw-speech-button" data-action="speak-word" aria-label="Hear word">${SPEAKER_ICON}<span>Hear word</span></button></div>`
      : `<div class="sw-speech-actions"><button type="button" class="sw-speech-button" disabled aria-disabled="true" title="Speech is not available in this browser" aria-label="Hear word unavailable">${SPEAKER_ICON}<span>Voice unavailable</span></button></div>`;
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
      : `<button type="button" class="sw-text-button" data-action="clear" ${this.#events.length === 0 ? 'disabled' : ''}>Clear</button>`;
    const showCheck = ['T-TYPE', 'T-EDIT', 'T-SEQUENCE', 'T-REORDER', 'T-SEGMENT', 'T-MATCH', 'T-JUDGE-FIX', 'T-CLOZE'].includes(spec.typeId);
    const checkDisabled = spec.typeId === 'T-TYPE'
      || spec.typeId === 'T-CLOZE'
      || (spec.typeId === 'T-JUDGE-FIX' && !this.#judgeDecision)
      || (spec.typeId === 'T-SEQUENCE' && !this.#allSlotsFilled());
    const check = showCheck
      ? `<button type="button" class="sw-check" data-action="check" ${checkDisabled ? 'disabled' : ''}>Check</button>`
      : '';

    return `
      <div class="sw-practice" data-type="${escapeHtml(spec.typeId)}" data-word-id="${escapeHtml(bundle.word.id)}">
        ${this.#headerTemplate(progress)}

        <main class="sw-practice__stage">
          <p class="sw-practice__kind">${copy.title}</p>
          ${this.#mix ? `<p class="sw-practice__mix" aria-label="Question mix">${this.#mix}</p>` : ''}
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
            ${check}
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
                return `<button type="button" class="sw-slot sw-slot--blank ${selected ? 'is-filled' : ''}" data-slot-index="${slotIndex}" data-focus-key="fill:${slotIndex}" aria-label="Missing letter">${escapeHtml(selected)}</button>`;
              }).join('');
            }
            if (!split && blankIndexes.includes(index)) {
              const event = this.#eventForSlot(index);
              const selected = event ? this.#unitText(event.unitId) : '';
              return `<button type="button" class="sw-slot sw-slot--blank ${selected ? 'is-filled' : ''}" data-slot-index="${index}" data-focus-key="fill:${index}" aria-label="Missing sound">${escapeHtml(selected)}</button>`;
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
        <p class="sw-match__help">Use ← → to move, Enter/Space to choose, then Tab to Check.</p>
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
        ${this.#current.spec.params?.sentenceTranslation ? `<p class="sw-cloze__translation">${escapeHtml(this.#current.spec.params.sentenceTranslation)}</p>` : ''}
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

  #bindQuestion() {
    const spec = this.#current.spec;
    for (const button of this.#root.querySelectorAll('[data-unit-id]')) {
      if (/** @type {HTMLButtonElement} */ (button).disabled) continue;
      const unitId = /** @type {HTMLElement} */ (button).dataset.unitId ?? '';
      button.addEventListener('click', (event) => {
        // 鼠标/触摸由 pointerup 处理；detail=0 是键盘触发的 click。
        if (spec.typeId === 'T-SEQUENCE') {
          if (this.#suppressClick) return;
          if (/** @type {MouseEvent} */ (event).detail !== 0) return;
        }
        this.#activateTile(unitId);
      });
      if (spec.typeId === 'T-SEQUENCE') this.#bindDrag(/** @type {HTMLElement} */ (button), unitId, { sourceKind: 'tile' });
    }

    if (spec.typeId === 'T-SEQUENCE') {
      for (const slot of this.#root.querySelectorAll('[data-slot-index]')) {
        const index = Number(/** @type {HTMLElement} */ (slot).dataset.slotIndex);
        const slotEvent = this.#eventForSlot(index);
        slot.addEventListener('click', () => {
          if (this.#locked || this.#suppressClick) return;
          if (!this.#eventForSlot(index)) return;
          this.#clearSlot(index);
        });
        if (slotEvent) {
          this.#bindDrag(/** @type {HTMLElement} */ (slot), slotEvent.unitId, {
            sourceKind: 'slot',
            sourceSlotIndex: index,
          });
        }
      }
    }

    if (spec.typeId === 'T-REORDER') {
      for (const button of this.#root.querySelectorAll('[data-reorder-index]')) {
        button.addEventListener('click', () => {
          this.#onReorderTap(Number(/** @type {HTMLElement} */ (button).dataset.reorderIndex));
        });
      }
    }

    if (spec.typeId === 'T-SEGMENT') {
      for (const gap of this.#root.querySelectorAll('[data-gap-index]')) {
        gap.addEventListener('click', () => {
          this.#toggleGap(Number(/** @type {HTMLElement} */ (gap).dataset.gapIndex));
        });
      }
    }

    if (spec.typeId === 'T-MATCH') {
      for (const button of this.#root.querySelectorAll('[data-match-id]')) {
        button.addEventListener('click', () => {
          this.#toggleMatch(/** @type {HTMLElement} */ (button).dataset.matchId ?? '');
        });
      }
    }

    const editInput = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="edit-input"]'));
    if (editInput) {
      this.#bindTypingAutoCheck(
        editInput,
        /** @type {HTMLButtonElement|null} */ (this.#root.querySelector('[data-action="check"]')),
        { focus: true },
      );
    }

    if (spec.typeId === 'T-JUDGE-FIX') {
      for (const button of this.#root.querySelectorAll('[data-judge]')) {
        button.addEventListener('click', () => {
          this.#judgeDecision = /** @type {HTMLElement} */ (button).dataset.judge ?? null;
          this.#sound.tap();
          this.#afterSelectionChange();
          if (this.#judgeDecision === 'correct') this.#scheduleAutoSubmit(180);
        });
      }
      const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="judge-input"]'));
      const check = /** @type {HTMLButtonElement|null} */ (this.#root.querySelector('[data-action="check"]'));
      if (input && check) {
        this.#bindTypingAutoCheck(input, check, { focus: true });
      }
    }

    if (spec.typeId === 'T-CLOZE') {
      const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="cloze-input"]'));
      const check = /** @type {HTMLButtonElement|null} */ (this.#root.querySelector('[data-action="check"]'));
      if (input && check) this.#bindTypingAutoCheck(input, check, { focus: true });
    }

    const clear = this.#root.querySelector('[data-action="clear"]');
    clear?.addEventListener('click', () => {
      if (this.#locked) return;
      this.#clearTimers();
      this.#clearDrag();
      if (this.#events.length > 0) this.#sound.cancel();
      this.#events = [];
      this.#renderCurrent();
    });

    const check = this.#root.querySelector('[data-action="check"]');
    check?.addEventListener('click', () => this.#submit());
    this.#root.querySelector('[data-action="units"]')?.addEventListener('click', () => {
      this.#onChangePractice?.();
    });
    this.#root.querySelector('[data-action="speak-word"]')?.addEventListener('click', () => {
      this.#speakWord();
    });

    const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="type-input"]'));
    if (input) {
      this.#bindTypingAutoCheck(
        input,
        /** @type {HTMLButtonElement|null} */ (this.#root.querySelector('[data-action="check"]')),
        { focus: true },
      );
    }
  }

  #bindSoundToggle() {
    const button = this.#root.querySelector('[data-action="sound"]');
    if (!button) return;
    button.addEventListener('click', () => {
      this.#sound.unlock();
      const muted = this.#sound.toggleMuted();
      button.textContent = muted ? 'Muted' : 'Sound';
      button.setAttribute('aria-pressed', String(muted));
      if (!muted) this.#sound.tap();
    });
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
    if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8) return;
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
    if (this.#reorderOrder.map((id) => this.#unitText(id)).join('') === this.#current.bundle.word.text) {
      this.#scheduleAutoSubmit();
    }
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
    const options = this.#current.spec.params?.options ?? [];
    const correct = new Set(options.filter((option) => option.correct === true).map((option) => option.wordId));
    const selected = new Set(this.#events.filter((event) => event.kind === 'tap-unit').map((event) => event.unitId));
    if (correct.size === selected.size && [...correct].every((id) => selected.has(id))) {
      this.#scheduleAutoSubmit();
    }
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
    const target = [];
    let cursor = 0;
    for (let index = 0; index < this.#current.bundle.word.units.length - 1; index += 1) {
      const unit = this.#current.bundle.word.units[index];
      cursor += (unit.letters ?? unit.text).length;
      target.push(cursor);
    }
    const selected = this.#events.filter((event) => event.kind === 'tap-gap').map((event) => event.gapIndex).sort((a, b) => a - b);
    if (JSON.stringify(target) === JSON.stringify(selected)) this.#scheduleAutoSubmit();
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
      if (this.#allSlotsFilled()) this.#scheduleAutoSubmit();
      return;
    }

    if (spec.typeId === 'T-FILL') {
      const blankIndexes = this.#blankIndexes();
      const nextBlank = blankIndexes.find((index) => !this.#eventForSlot(index));
      if (nextBlank === undefined) return;
      this.#sound.tap();
      this.#events = [...this.#events, { kind: 'tap-unit', unitId, slotIndex: nextBlank }];
      this.#afterSelectionChange();
      if (this.#allFillBlanksFilled()) {
        this.#scheduleAutoSubmit(320);
      }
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

  #allFillBlanksFilled() {
    return this.#blankIndexes().every((index) => Boolean(this.#eventForSlot(index)));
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
    const focusKey = /** @type {HTMLElement|null} */ (document.activeElement)?.dataset?.focusKey ?? null;
    this.#clearTimers();
    this.#root.innerHTML = this.#questionTemplate();
    this.#bindQuestion();
    this.#bindSoundToggle();
    this.#bindProgressButton();
    // 如果 bind 已经把焦点放进输入框，不要抢回。
    if (!this.#root.contains(document.activeElement)) this.#restoreFocus(focusKey);
  }

  #restoreFocus(focusKey) {
    let target = null;
    if (focusKey) {
      target = this.#root.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);
    }
    if (focusKey?.startsWith('tile:') || !target || /** @type {HTMLButtonElement} */ (target).disabled) {
      target = this.#root.querySelector('[data-focus-key^="tile:"]:not(:disabled)')
        ?? this.#root.querySelector('[data-action="check"]:not(:disabled)')
        ?? this.#root.querySelector('[data-focus-key]:not(:disabled)');
    }
    target?.focus?.({ preventScroll: true });
  }

  #focusQuestionStart() {
    if (this.#root.contains(document.activeElement)) return;
    const target = this.#root.querySelector('.sw-practice__stage [data-focus-key]:not([tabindex="-1"]):not(:disabled), .sw-practice__stage input:not(:disabled)');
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
    if (!this.#speech.supported) return false;
    const specId = this.#current?.spec?.specId;
    // 首轮 voice 列表可能还没就绪；等待 voiceschanged，避免先用默认音色。
    await this.#speech.ready();
    if (!this.#current || this.#current.spec.specId !== specId || this.#locked) return false;
    return this.#speakWord();
  }

  #speakGrapheme(unitId) {
    const text = this.#unitText(unitId) || String(unitId ?? '').replace(/^g\./, '');
    return this.#speech.speakGrapheme(text);
  }

  #speakWord() {
    return this.#speech.speakWord(String(this.#current?.bundle?.word?.text ?? ''));
  }

  #speakSentence() {
    const sentence = this.#current?.bundle?.sentences?.[0]?.text;
    return sentence ? this.#speech.speakSentence(String(sentence)) : false;
  }

  #feedbackSpeechHtml() {
    if (!this.#speech.supported) return '';
    const sentence = this.#current?.bundle?.sentences?.[0]?.text;
    return `
      <div class="sw-feedback__speech">
        <button type="button" class="sw-speech-button" data-action="speak-word" aria-label="Hear word">${SPEAKER_ICON}<span>Hear word</span></button>
        ${sentence ? `<button type="button" class="sw-speech-button sw-speech-button--secondary" data-action="speak-sentence" aria-label="Hear sentence">${SPEAKER_ICON}<span>Hear sentence</span></button>` : ''}
      </div>
    `;
  }

  #bindFeedbackSpeech(container) {
    container?.querySelector('[data-action="speak-word"]')?.addEventListener('click', () => {
      this.#speakWord();
    });
    container?.querySelector('[data-action="speak-sentence"]')?.addEventListener('click', () => {
      this.#speakSentence();
    });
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

  async #submit() {
    if (this.#locked || this.#session.isComplete) return;
    const { spec } = this.#current;
    let events = this.#events;

    if (spec.typeId === 'T-TYPE') {
      const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="type-input"]'));
      const text = input?.value ?? '';
      if (text.trim().length === 0) return;
      events = [{ kind: 'key-text', text }];
    } else if (spec.typeId === 'T-JUDGE-FIX') {
      if (!this.#judgeDecision) return;
      events = [{ kind: 'tap-unit', unitId: `judge:${this.#judgeDecision}` }];
      if (this.#judgeDecision === 'wrong') {
        const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="judge-input"]'));
        const text = input?.value ?? '';
        if (text.trim().length === 0) return;
        events.push({ kind: 'edit', text });
      }
    } else if (spec.typeId === 'T-CLOZE') {
      const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="cloze-input"]'));
      const text = input?.value ?? '';
      if (text.trim().length === 0) return;
      events = [{ kind: 'key-text', text }];
    } else if (spec.typeId === 'T-EDIT') {
      const input = /** @type {HTMLInputElement|null} */ (this.#root.querySelector('[data-role="edit-input"]'));
      const text = input?.value ?? '';
      if (text.trim().length === 0) return;
      events = [{ kind: 'edit', text }];
    } else if (spec.typeId === 'T-FILL' && !this.#allFillBlanksFilled()) {
      return;
    } else if (spec.typeId === 'T-SEQUENCE' && !this.#allSlotsFilled()) {
      return;
    }

    this.#locked = true;
    this.#clearTimers();
    this.#clearDrag();
    const record = this.#session.results.length === this.#session.currentIndex;
    const result = this.#session.submit(events, { record });
    if (record && !result.wordCorrect && this.#variant !== 'exam') this.#scheduleRepair(result, spec);
    this.#updateDebug(result);
    // 在 await 之前调用，确保移动端仍处于用户手势上下文。
    this.#speakWord();
    this.#root.querySelector('.sw-speech-actions')?.remove();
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
      if (feedback) feedback.innerHTML = `<strong>Yes! ${answer}.</strong>${this.#feedbackSpeechHtml()}`;
      this.#bindFeedbackSpeech(feedback);
      for (const button of this.#root.querySelectorAll('button, input')) {
        if (/** @type {HTMLElement} */ (button).dataset.action?.startsWith('speak')) continue;
        /** @type {HTMLButtonElement|HTMLInputElement} */ (button).disabled = true;
      }
      this.#schedule(() => {
        this.#session.advance();
        this.#renderCurrent();
      }, 1500);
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
          ${this.#feedbackSpeechHtml()}
          <button type="button" class="sw-text-button" data-action="retry">Try again</button>
        `
        : `
          <span class="sw-feedback__title">Not quite.</span>
          <span class="sw-feedback__answer">The word is <strong>${answer}</strong>.</span>
          ${this.#feedbackSpeechHtml()}
          <button type="button" class="sw-text-button" data-action="retry">Try again</button>
        `;
      this.#bindFeedbackSpeech(feedback);
      if (this.#variant === 'exam') {
        // 考试不给第二次机会：只需看到正确答案。
        feedback.querySelector('[data-action="retry"]')?.remove();
        for (const control of this.#root.querySelectorAll('button, input')) {
          if (control.dataset.action?.startsWith('speak')) continue;
          control.disabled = true;
        }
      } else {
        const retry = feedback.querySelector('[data-action="retry"]');
        retry?.addEventListener('click', () => {
          this.#renderCurrent();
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
    back?.addEventListener('click', () => this.#renderCurrent());
    back?.focus?.({ preventScroll: true });
  }

  #renderDone() {
    this.#clearDrag();
    this.#speech.stop();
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
