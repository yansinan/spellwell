/**
 * @layer ui
 * @phase P9
 * @doc §2.1 孩子端（学习模块）
 *
 * 练习设计：只保留孩子需要理解的两个选择——单元（多选）和复习/努力。
 * 题量由后台设置决定，前台不选。
 */

import { visibleUnitProgress } from './unitProgress.js';
import { syncBadgeMarkup } from './SyncStatus.js';
import { newWordsPerPractice } from '../core/practiceLimits.js';

function escape(value) {
  return String(value)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export class PracticeSetupScreen {
  /**
   * @param {{
   *   root: HTMLElement,
   *   workspace: Awaited<ReturnType<typeof import('./bootstrap.js').createPracticeWorkspace>>,
   *   onStart: (result: any) => void
   * }} input
   */
  constructor({ root, workspace, onStart, onExam = null }) {
    this.root = root;
    this.workspace = workspace;
    this.onStart = onStart;
    this.onExam = typeof onExam === 'function' ? onExam : null;
    const progress = visibleUnitProgress(workspace.units);
    const auto = workspace.autoSelection(workspace.settings.questionsPerPractice);
    this.auto = auto;
    this.reviewUnitIds = new Set(
      workspace.units
        .filter((unit) => (unit.practiced ?? 0) > 0 && !unit.mastered)
        .map((unit) => unit.id),
    );
    this.visibleUnits = [
      ...workspace.units.filter((unit) => this.reviewUnitIds.has(unit.id)),
      ...progress.nextNews.filter((unit) => !this.reviewUnitIds.has(unit.id)),
    ];
    this.completedUnits = progress.completed;
    this.currentUnit = progress.nextNews[0] ?? null;
    this.selectedUnits = new Set(
      auto.selected.length > 0
        ? auto.selected.map((unit) => unit.id)
        : progress.nextNews.map((unit) => unit.id),
    );
    for (const unitId of this.reviewUnitIds) this.selectedUnits.add(unitId);
    this.mode = workspace.settings.defaultMode;
    this.loading = false;
    const currentTermIds = workspace.terms
      .filter((term) => term.units.some((unit) => progress.nextNews.some((next) => next.id === unit.id)))
      .map((term) => term.id);
    const reviewTermIds = workspace.terms
      .filter((term) => term.units.some((unit) => this.reviewUnitIds.has(unit.id)))
      .map((term) => term.id);
    this.expandedTerms = new Set([...reviewTermIds, ...currentTermIds]);
  }

  /**
   * 本轮预计题量：到期词 + 新词 + 可补足的已学词。
   * 补足会跨单元借词，所以不能只用所选单元的词数估算。
   * @returns {number}
   */
  #expectedQuestions() {
    const auto = this.auto;
    if (!auto) return 0;
    const learned = this.workspace.units
      .filter((unit) => (unit.practiced ?? 0) > 0 && !unit.mastered)
      .reduce((sum, unit) => sum + Number(unit.count ?? 0), 0);
    return Number(auto.dueWords ?? 0) + Number(auto.newSlots ?? 0) + learned;
  }

  mount() {
    this.render();
  }

  render(message = '') {
    const visibleIds = new Set(this.visibleUnits.map((unit) => unit.id));
    const terms = this.workspace.terms
      .map((term) => ({ ...term, units: term.units.filter((unit) => visibleIds.has(unit.id)) }))
      .filter((term) => term.units.length > 0);
    const units = this.visibleUnits;
    const available = units
      .filter((unit) => this.selectedUnits.has(unit.id))
      .reduce((sum, unit) => sum + unit.count, 0);
    const questions = Math.min(this.workspace.settings.questionsPerPractice, Math.max(available, this.#expectedQuestions()));
    const simpleCap = newWordsPerPractice('review', this.workspace.settings);
    const effortCap = newWordsPerPractice('effort', this.workspace.settings);
    const reviewQuestions = Math.min(questions, Number(this.auto?.dueWords ?? 0));
    const newQuestions = Math.min(questions - reviewQuestions, Number(this.auto?.newSlots ?? 0));
    const practiceQuestions = Math.max(0, questions - reviewQuestions - newQuestions);
    this.root.innerHTML = `
      <div class="sw-practice sw-setup">
        <header class="sw-practice__header">
          <span class="sw-brand">SpellWell</span>
          <div class="sw-practice__tools">
            ${syncBadgeMarkup(this.workspace?.sync?.status ?? null)}
          </div>
        </header>
        <main class="sw-practice__stage sw-setup__stage">
          <h1 class="sw-setup__title">准备好拼写了吗？</h1>


          <section class="sw-setup__plan" aria-label="本次练习">
            <div class="sw-setup__plan-head">
              <span>本次练习</span>
              <strong>${questions} 题</strong>
            </div>
            <div class="sw-setup__plan-stats">
              <div class="sw-setup__stat" data-stat="review" data-empty="${reviewQuestions === 0}"><strong>${reviewQuestions}</strong><span>复习</span></div>
              <div class="sw-setup__stat" data-stat="new" data-empty="${newQuestions === 0}"><strong>${newQuestions}</strong><span>新词</span></div>
              <div class="sw-setup__stat" data-stat="practice" data-empty="${practiceQuestions === 0}"><strong>${practiceQuestions}</strong><span>巩固</span></div>
            </div>
          </section>

          ${units.some((unit) => this.reviewUnitIds.has(unit.id)) ? `
            <p class="sw-setup__auto-note">复习单元会自动加入，下一个新单元可选。</p>
          ` : ''}

          <section class="sw-setup__section">
            <h2>年级 / 单元</h2>
            <div class="sw-setup__terms">
              ${terms.map((term) => {
                const selectableUnits = term.units.filter((unit) => !this.reviewUnitIds.has(unit.id));
                const selectedCount = selectableUnits.filter((unit) => this.selectedUnits.has(unit.id)).length;
                const allSelected = selectableUnits.length > 0 && selectedCount === selectableUnits.length;
                return `
                  <details class="sw-setup__term" ${this.expandedTerms.has(term.id) ? 'open' : ''}>
                    <summary>
                      ${term.units.some((unit) => !this.reviewUnitIds.has(unit.id)) ? `
                        <label class="sw-setup__term-check" data-term-label>
                          <input type="checkbox" data-setup-term="${escape(term.id)}" ${allSelected ? 'checked' : ''} />
                        </label>
                      ` : ''}
                      <span>${escape(term.label)}</span>
                      <small>${term.units.length === 0 ? '暂无内容' : term.units.every((unit) => this.reviewUnitIds.has(unit.id)) ? '自动复习' : `${selectedCount}/${selectableUnits.length} 个新单元`}</small>
                    </summary>
                    <div class="sw-setup__units">
                      ${term.units.map((unit) => {
                        const review = this.reviewUnitIds.has(unit.id);
                        if (review) {
                          return `
                            <div class="sw-setup__unit is-review" style="--unit-progress:${unit.percent ?? 0}%">
                              <span class="sw-setup__unit-fill" aria-hidden="true"></span>
                              <span>${escape(unit.label)}</span>
                              <small>自动复习 · ${unit.percent ?? 0}%</small>
                            </div>
                          `;
                        }
                        return `
                        <label class="sw-setup__unit ${this.selectedUnits.has(unit.id) ? 'is-selected' : ''} is-current" style="--unit-progress:${unit.percent ?? 0}%">
                          <span class="sw-setup__unit-fill" aria-hidden="true"></span>
                          <input type="checkbox" data-setup-unit="${escape(unit.id)}" ${this.selectedUnits.has(unit.id) ? 'checked' : ''} />
                          <span>${escape(unit.label)}</span>
                          <small>${unit.percent ?? 0}% · ${unit.practiced ?? 0}/${unit.count}</small>
                        </label>
                      `;
                      }).join('')}
                    </div>
                  </details>
                `;
              }).join('')}
            </div>
          </section>

          <section class="sw-setup__section">
            <h2>模式</h2>
            <div class="sw-setup__modes">
              <button type="button" class="sw-setup__mode ${this.mode === 'review' ? 'is-selected' : ''}"
                data-setup-mode="review" title="日常最多 ${simpleCap} 个新词；第一次练新单元时按题量出题">
                <strong>简单</strong>
                <span>少推新词</span>
              </button>
              <button type="button" class="sw-setup__mode ${this.mode === 'effort' ? 'is-selected' : ''}"
                data-setup-mode="effort" title="日常最多 ${effortCap} 个新词；第一次练新单元时按题量出题">
                <strong>挑战</strong>
                <span>多推新词</span>
              </button>
            </div>
          </section>

          <button type="button" class="sw-check" data-setup-start ${this.selectedUnits.size === 0 || this.loading ? 'disabled' : ''}>
            ${this.loading ? '准备中…' : '开始练习'}
          </button>

          <div class="sw-setup__links">
            ${this.onExam ? '<button type="button" class="sw-text-button" data-setup-exam>考试 · 错题回顾</button>' : ''}
            <a class="sw-text-button" href="./analytics.html">学习进度</a>
          </div>
          ${message ? `<p class="sw-setup__error">${escape(message)}</p>` : ''}
        </main>
      </div>
    `;

    for (const details of this.root.querySelectorAll('.sw-setup__term')) {
      const term = this.workspace.terms.find((item) => item.units.some((unit) => details.querySelector(`[data-setup-unit="${unit.id}"]`)));
      details.addEventListener('toggle', () => {
        if (!term) return;
        if (details.open) this.expandedTerms.add(term.id);
        else this.expandedTerms.delete(term.id);
      });
    }
    for (const input of this.root.querySelectorAll('[data-setup-term]')) {
      const term = this.workspace.terms.find((item) => item.id === input.dataset.setupTerm);
      if (term) {
        const selected = term.units.filter((unit) => this.selectedUnits.has(unit.id)).length;
        input.indeterminate = selected > 0 && selected < term.units.length;
      }
    }
    for (const label of this.root.querySelectorAll('[data-term-label]')) {
      label.addEventListener('click', (event) => event.stopPropagation());
    }
    for (const input of this.root.querySelectorAll('[data-setup-term]')) {
      input.addEventListener('change', () => {
        const term = this.workspace.terms.find((item) => item.id === input.dataset.setupTerm);
        if (!term) return;
        for (const unit of term.units.filter((item) => !this.reviewUnitIds.has(item.id))) {
          if (input.checked) this.selectedUnits.add(unit.id);
          else this.selectedUnits.delete(unit.id);
        }
        this.render();
      });
    }
    for (const input of this.root.querySelectorAll('[data-setup-unit]')) {
      input.addEventListener('change', () => {
        if (input.checked) this.selectedUnits.add(input.dataset.setupUnit);
        else this.selectedUnits.delete(input.dataset.setupUnit);
        this.render();
      });
    }
    for (const button of this.root.querySelectorAll('[data-setup-mode]')) {
      button.addEventListener('click', () => {
        this.mode = button.dataset.setupMode;
        this.render();
      });
    }
    this.root.querySelector('[data-setup-exam]')?.addEventListener('click', () => this.onExam?.());
    this.root.querySelector('[data-setup-start]')?.addEventListener('click', async () => {
      if (this.loading || this.selectedUnits.size === 0) return;
      this.loading = true;
      this.render();
      try {
        const result = await this.workspace.startPractice({
          units: [...this.selectedUnits],
          mode: this.mode,
        });
        this.onStart(result);
      } catch (error) {
        this.loading = false;
        this.render(`开始失败：${String(error.message ?? error)}`);
      }
    });
  }
}
