/**
 * @layer ui
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 考试设置：错题回顾（默认）/ 指定单元 / 整学期。
 * 范围上限 50 词：超过就不可选，选中的词全考，不设题量。
 */

import { EXAM_MAX_WORDS } from '../core/practiceLimits.js';
import { syncBadgeMarkup } from './SyncStatus.js';

function escape(value) {
  return String(value)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export class ExamSetupScreen {
  /**
   * @param {{
   *   root: HTMLElement,
   *   workspace: Awaited<ReturnType<typeof import('./bootstrap.js').createPracticeWorkspace>>,
   *   onStart: (request: {scope: string, units?: string[]|null, wordIds?: string[]|null}) => void,
   *   onBack: () => void
   * }} input
   */
  constructor({ root, workspace, onStart, onBack }) {
    this.root = root;
    this.workspace = workspace;
    this.onStart = onStart;
    this.onBack = onBack;
    this.scope = 'mistakes';
    this.selectedUnits = new Set();
    this.selectedTerm = null;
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
  }

  #unitCount() {
    let total = 0;
    for (const unit of this.workspace.units) {
      if (this.selectedUnits.has(unit.id)) total += Number(unit.count ?? 0);
    }
    return total;
  }

  #termOf(id) {
    return this.workspace.terms.find((term) => term.id === id) ?? null;
  }

  #termCount(term) {
    return (term?.units ?? []).reduce((sum, unit) => sum + Number(unit.count ?? 0), 0);
  }

  #questionCount() {
    if (this.scope === 'mistakes') return this.summary?.planSize ?? 0;
    if (this.scope === 'units') return this.#unitCount();
    const term = this.#termOf(this.selectedTerm);
    return this.#termCount(term);
  }

  #canStart() {
    const count = this.#questionCount();
    return !this.loading && count > 0 && count <= EXAM_MAX_WORDS;
  }

  render(message = '') {
    const summary = this.summary ?? { mistakes: 0, retest: 0, ready: 0, planSize: 0 };
    const units = this.workspace.units.filter((unit) => Number(unit.count ?? 0) > 0);
    const terms = this.workspace.terms
      .map((term) => ({ ...term, units: term.units.filter((unit) => Number(unit.count ?? 0) > 0) }))
      .filter((term) => term.units.length > 0);
    const count = this.#questionCount();

    const scopeCard = (id, title, hint, disabled = false) => `
      <button type="button" class="sw-exam__scope ${this.scope === id ? 'is-selected' : ''}"
        data-exam-scope="${id}" ${disabled ? 'disabled' : ''}>
        <strong>${title}</strong>
        <span>${hint}</span>
      </button>
    `;

    const unitRows = units.map((unit) => {
      const over = Number(unit.count) > EXAM_MAX_WORDS;
      const checked = this.selectedUnits.has(unit.id);
      return `
        <label class="sw-setup__unit ${over ? 'is-disabled' : ''}">
          <input type="checkbox" data-exam-unit="${escape(unit.id)}"
            ${checked ? 'checked' : ''} ${over ? 'disabled' : ''} />
          <span>${escape(unit.label)}</span>
          <small>${over ? `${unit.count} 词 · 超过 ${EXAM_MAX_WORDS}` : `${unit.count} 词`}</small>
        </label>
      `;
    }).join('');

    const termRows = terms.map((term) => {
      const total = this.#termCount(term);
      const over = total > EXAM_MAX_WORDS;
      return `
        <label class="sw-setup__unit ${over ? 'is-disabled' : ''}">
          <input type="radio" name="exam-term" data-exam-term="${escape(term.id)}"
            ${this.selectedTerm === term.id ? 'checked' : ''} ${over ? 'disabled' : ''} />
          <span>${escape(term.label)}</span>
          <small>${over ? `${total} 词 · 超过 ${EXAM_MAX_WORDS}` : `${total} 词`}</small>
        </label>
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
              ${scopeCard('units', '指定单元', '选 1 个或多个单元')}
              ${scopeCard('term', '整学期', '按学期整体考')}
            </div>
          </section>

          ${this.scope === 'units' ? `
            <section class="sw-setup__section">
              <h2>选择单元</h2>
              <div class="sw-exam__units">${unitRows || '<p class="sw-practice__hint">没有可考的单元。</p>'}</div>
              <p class="sw-practice__hint">已选 ${this.selectedUnits.size} 个 · ${this.#unitCount()} 词</p>
            </section>
          ` : ''}

          ${this.scope === 'term' ? `
            <section class="sw-setup__section">
              <h2>选择学期</h2>
              <div class="sw-exam__units">${termRows || '<p class="sw-practice__hint">没有可考的学期。</p>'}</div>
            </section>
          ` : ''}

          ${message ? `<p class="sw-setup__error">${escape(message)}</p>` : ''}

          <button type="button" class="sw-check" data-exam-start ${this.#canStart() ? '' : 'disabled'}>
            ${this.loading ? '准备中…' : `开始考试${count > 0 ? `（${Math.min(count, EXAM_MAX_WORDS)} 题）` : ''}`}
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

    for (const input of this.root.querySelectorAll('[data-exam-unit]')) {
      input.addEventListener('change', () => {
        const unitId = input.dataset.examUnit;
        if (!input.checked) {
          this.selectedUnits.delete(unitId);
          this.render();
          return;
        }
        const unit = this.workspace.units.find((item) => item.id === unitId);
        const next = this.#unitCount() + Number(unit?.count ?? 0);
        if (next > EXAM_MAX_WORDS) {
          input.checked = false;
          this.render(`再选就超过 ${EXAM_MAX_WORDS} 词了`);
          return;
        }
        this.selectedUnits.add(unitId);
        this.render();
      });
    }

    for (const input of this.root.querySelectorAll('[data-exam-term]')) {
      input.addEventListener('change', () => {
        this.selectedTerm = input.dataset.examTerm;
        this.render();
      });
    }

    this.root.querySelector('[data-exam-start]')?.addEventListener('click', () => {
      if (!this.#canStart()) return;
      this.loading = true;
      this.render();
      this.onStart({
        scope: this.scope,
        units: this.scope === 'units' ? [...this.selectedUnits] : null,
        wordIds: null,
        termUnits: this.scope === 'term'
          ? (this.#termOf(this.selectedTerm)?.units ?? []).map((unit) => unit.id)
          : null,
      });
    });

    this.root.querySelector('[data-exam-back]')?.addEventListener('click', () => this.onBack?.());
  }
}
