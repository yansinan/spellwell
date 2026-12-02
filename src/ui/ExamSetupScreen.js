/**
 * @layer ui
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 考试设置：错题回顾（默认）/ 指定单元（按学期折叠，学期可整选）。
 * 第一个选择不限词数（一个学期可能超过 50），叠加选择时累计不超过 50。
 */

import { EXAM_MAX_WORDS } from '../core/practiceLimits.js';
import { syncBadgeMarkup } from './SyncStatus.js';

function escape(value) {
  return String(value)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

/**
 * 选择规则：还没有任何选择时，第一个单元/学期不限量；
 * 已经有选择时，累计不超过上限。
 * @param {{selectedWords: number, selectedCount: number, unitWords: number, maxWords?: number}} input
 * @returns {boolean}
 */
export function canAddUnit({ selectedWords, selectedCount, unitWords, maxWords = EXAM_MAX_WORDS }) {
  if (selectedCount === 0) return true;
  return selectedWords + unitWords <= maxWords;
}

export class ExamSetupScreen {
  /**
   * @param {{
   *   root: HTMLElement,
   *   workspace: Awaited<ReturnType<typeof import('./bootstrap.js').createPracticeWorkspace>>,
   *   onStart: (request: {scope: string, units?: string[]|null, wordIds?: string[]|null}) => void,
   *   onBack: () => void,
   *   autoStart?: boolean
   * }} input
   */
  constructor({ root, workspace, onStart, onBack, autoStart = false }) {
    this.root = root;
    this.workspace = workspace;
    this.onStart = onStart;
    this.onBack = onBack;
    this.autoStart = autoStart === true;
    this.scope = 'mistakes';
    this.selectedUnits = new Set();
    this.summary = null;
    this.loading = false;
    this.expandedTerms = new Set();
  }

  async mount() {
    this.root.innerHTML = `
      <div class="sw-practice sw-setup">
        <header class="sw-practice__header">
          <span class="sw-brand">SpellWell</span>
          <div class="sw-practice__tools">${syncBadgeMarkup(this.workspace?.sync?.status ?? null)}</div>
        </header>
        <main class="sw-practice__stage sw-setup__stage">
          <p class="sw-practice__hint">正在统计错题…</p>
        </main>
      </div>
    `;
    try {
      this.summary = await this.workspace.examSummary();
    } catch (error) {
      console.error('[SpellWell] failed to summarize exam', error);
      this.summary = { mistakes: 0, retest: 0, ready: 0, planSize: 0 };
    }
    this.render();
    if (this.autoStart && this.scope === 'mistakes' && this.#canStart()) {
      this.#start();
    }
  }

  #start() {
    if (!this.#canStart()) return;
    this.loading = true;
    this.render();
    this.onStart({
      scope: this.scope,
      units: this.scope === 'units' ? [...this.selectedUnits] : null,
      wordIds: null,
    });
  }

  #unitCount() {
    let total = 0;
    for (const unit of this.workspace.units) {
      if (this.selectedUnits.has(unit.id)) total += Number(unit.count ?? 0);
    }
    return total;
  }

  #termCount(term) {
    return (term?.units ?? []).reduce((sum, unit) => sum + Number(unit.count ?? 0), 0);
  }

  #questionCount() {
    return this.scope === 'mistakes' ? (this.summary?.planSize ?? 0) : this.#unitCount();
  }

  #canStart() {
    const count = this.#questionCount();
    if (this.loading || count <= 0) return false;
    if (this.scope === 'units' && this.selectedUnits.size > 1) {
      return count <= EXAM_MAX_WORDS;
    }
    return true;
  }

  render(message = '') {
    const summary = this.summary ?? { mistakes: 0, retest: 0, ready: 0, planSize: 0 };
    const terms = this.workspace.terms
      .map((term) => ({ ...term, units: term.units.filter((unit) => Number(unit.count ?? 0) > 0) }))
      .filter((term) => term.units.length > 0);
    const count = this.#questionCount();
    const selectedWords = this.#unitCount();

    const scopeCard = (id, title, hint, disabled = false) => `
      <button type="button" class="sw-exam__scope ${this.scope === id ? 'is-selected' : ''}"
        data-exam-scope="${id}" ${disabled ? 'disabled' : ''}>
        <strong>${title}</strong>
        <span>${hint}</span>
      </button>
    `;

    const unitGroups = terms.map((term) => {
      const termTotal = this.#termCount(term);
      const chosenUnits = term.units.filter((unit) => this.selectedUnits.has(unit.id));
      const chosen = chosenUnits.length;
      const allChecked = chosen > 0 && chosen === term.units.length;
      const chosenWords = chosenUnits.reduce((sum, unit) => sum + Number(unit.count ?? 0), 0);
      const termBlocked = !allChecked && !canAddUnit({
        selectedWords,
        selectedCount: this.selectedUnits.size,
        unitWords: termTotal - chosenWords,
      });

      return `
        <details class="sw-setup__term" data-exam-term-group="${escape(term.id)}" ${this.expandedTerms.has(term.id) ? 'open' : ''}>
          <summary>
            <label class="sw-setup__term-check" data-exam-term-label>
              <input type="checkbox" data-exam-term-all="${escape(term.id)}"
                ${allChecked ? 'checked' : ''} ${termBlocked ? 'disabled' : ''} />
            </label>
            <span>${escape(term.label)}</span>
            <small>${termTotal} 词${chosen ? ` · 已选 ${chosen}` : ''}</small>
          </summary>
          <div class="sw-setup__units sw-exam__unit-list">
            ${term.units.map((unit) => {
              const checked = this.selectedUnits.has(unit.id);
              const blocked = !checked && !canAddUnit({
                selectedWords,
                selectedCount: this.selectedUnits.size,
                unitWords: Number(unit.count ?? 0),
              });
              return `
                <label class="sw-setup__unit ${checked ? 'is-selected' : ''} ${blocked ? 'is-disabled' : ''}">
                  <input type="checkbox" data-exam-unit="${escape(unit.id)}"
                    ${checked ? 'checked' : ''} ${blocked ? 'disabled' : ''} />
                  <span>${escape(unit.label)}</span>
                  <small>${unit.count} 词</small>
                </label>
              `;
            }).join('')}
          </div>
        </details>
      `;
    }).join('');

    const noMistakes = summary.mistakes === 0;

    this.root.innerHTML = `
      <div class="sw-practice sw-setup" data-exam>
        <header class="sw-practice__header">
          <span class="sw-brand">SpellWell</span>
          <div class="sw-practice__tools">${syncBadgeMarkup(this.workspace?.sync?.status ?? null)}</div>
        </header>
        <main class="sw-practice__stage sw-setup__stage">
          <h1 class="sw-setup__title">考试</h1>
          <button type="button" class="sw-text-button sw-exam__back" data-exam-back>← 返回练习</button>

          <section class="sw-setup__section">
            <h2>范围</h2>
            <div class="sw-exam__scopes">
              ${scopeCard('mistakes', '错题回顾',
                noMistakes
                  ? '还没有错题，先完成一次练习'
                  : `共 ${summary.mistakes} 个错题 · 其中待补考 ${summary.retest} 个`,
                noMistakes)}
              ${scopeCard('units', '指定单元 / 学期', '勾学期就是整学期')}
            </div>
          </section>

          ${this.scope === 'units' ? `
            <section class="sw-setup__section">
              <h2>选择单元或学期</h2>
              <div class="sw-setup__terms">${unitGroups || '<p class="sw-practice__hint">没有可考的单元。</p>'}</div>
              <p class="sw-practice__hint">已选 ${this.selectedUnits.size} 个 · ${selectedWords} 词${
                this.selectedUnits.size > 1 ? `（多选上限 ${EXAM_MAX_WORDS}）` : '（单选不限词数）'
              }</p>
            </section>
          ` : ''}

          ${message ? `<p class="sw-setup__error">${escape(message)}</p>` : ''}

          <button type="button" class="sw-check" data-exam-start ${this.#canStart() ? '' : 'disabled'}>
            ${this.loading ? '准备中…' : `开始考试${count > 0 ? `（${count} 题）` : ''}`}
          </button>
        </main>
      </div>
    `;
    this.#bind();
  }

  #bind() {
    for (const button of this.root.querySelectorAll('[data-exam-scope]')) {
      button.addEventListener('click', () => {
        this.scope = button.dataset.examScope;
        this.render();
      });
    }

    for (const details of this.root.querySelectorAll('[data-exam-term-group]')) {
      details.addEventListener('toggle', () => {
        const termId = details.dataset.examTermGroup;
        if (!termId) return;
        if (details.open) this.expandedTerms.add(termId);
        else this.expandedTerms.delete(termId);
      });
    }

    // 学期复选框在 summary 里：点它不要顺带展开/收起
    for (const label of this.root.querySelectorAll('[data-exam-term-label]')) {
      label.addEventListener('click', (event) => event.stopPropagation());
    }

    for (const input of this.root.querySelectorAll('[data-exam-term-all]')) {
      input.addEventListener('change', () => {
        const termId = input.dataset.examTermAll;
        const term = this.workspace.terms.find((item) => item.id === termId);
        if (!term) return;
        const units = term.units.filter((unit) => Number(unit.count ?? 0) > 0);

        if (input.checked) {
          const delta = units.reduce((sum, unit) => sum + Number(unit.count ?? 0), 0)
            - units.filter((unit) => this.selectedUnits.has(unit.id))
              .reduce((sum, unit) => sum + Number(unit.count ?? 0), 0);
          if (!canAddUnit({
            selectedWords: this.#unitCount(),
            selectedCount: this.selectedUnits.size,
            unitWords: delta,
          })) {
            input.checked = false;
            this.render(`再选就超过 ${EXAM_MAX_WORDS} 词了，可以只选这一个学期`);
            return;
          }
          for (const unit of units) this.selectedUnits.add(unit.id);
          this.expandedTerms.add(termId);
        } else {
          for (const unit of units) this.selectedUnits.delete(unit.id);
        }
        this.render();
      });
    }

    for (const input of this.root.querySelectorAll('[data-exam-unit]')) {
      input.addEventListener('change', () => {
        const unitId = input.dataset.examUnit;
        if (!input.checked) {
          this.selectedUnits.delete(unitId);
          this.render();
          return;
        }
        const unit = this.workspace.units.find((item) => item.id === unitId);
        if (!canAddUnit({
          selectedWords: this.#unitCount(),
          selectedCount: this.selectedUnits.size,
          unitWords: Number(unit?.count ?? 0),
        })) {
          input.checked = false;
          this.render(`再选就超过 ${EXAM_MAX_WORDS} 词了，可以只选一个大的单元或学期`);
          return;
        }
        this.selectedUnits.add(unitId);
        this.render();
      });
    }

    this.root.querySelector('[data-exam-start]')?.addEventListener('click', () => this.#start());
    this.root.querySelector('[data-exam-back]')?.addEventListener('click', () => this.onBack?.());
  }
}
