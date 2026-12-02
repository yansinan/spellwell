/**
 * @layer ui
 * @phase P13
 * @doc §2.1 孩子端（学习模块）
 *
 * 考试日入口：到期当天进主界面只给两个选择——现在测试 / 明天再考。
 * 跳过次数用完后只剩「现在测试」。
 */

import { syncBadgeMarkup } from './SyncStatus.js';

export class ExamDueScreen {
  #busy = false;

  /**
   * @param {{
   *   root: HTMLElement,
   *   workspace: Awaited<ReturnType<typeof import('./bootstrap.js').createPracticeWorkspace>>,
   *   cadence: {practiceDays: number, skips: number, canSkip: boolean, forced: boolean},
   *   onStart: () => void,
   *   onSkip: () => void,
   * }} input
   */
  constructor({ root, workspace, cadence, onStart, onSkip }) {
    this.root = root;
    this.workspace = workspace;
    this.cadence = cadence;
    this.onStart = onStart;
    this.onSkip = onSkip;
  }

  mount() {
    const { practiceDays, canSkip, forced } = this.cadence;
    const skipsLeft = Math.max(0, (this.workspace.examMaxSkips ?? 3) - (this.cadence.skips ?? 0));
    this.root.innerHTML = `
      <div class="sw-practice sw-due" data-exam-due>
        <header class="sw-practice__header">
          <span class="sw-brand">SpellWell</span>
          <div class="sw-practice__tools">${syncBadgeMarkup(this.workspace?.sync?.status ?? null)}</div>
        </header>
        <main class="sw-practice__stage sw-due__stage">
          <p class="sw-eyebrow">EXAM DAY</p>
          <h1 class="sw-due__title">今天该考试了</h1>
          <p class="sw-due__hint">已经练了 ${practiceDays} 天，用考试检查一下错词。</p>

          <div class="sw-due__actions">
            <button type="button" class="sw-check" data-exam-now>好的，现在测试</button>
            ${forced ? '' : `
              <button type="button" class="sw-text-button" data-exam-later>明天再考</button>
              <p class="sw-due__skip-note">今天跳过不扣分，还可以跳 ${skipsLeft} 次</p>
            `}
          </div>

          ${forced ? '<p class="sw-due__skip-note">已经跳过 3 次了，今天先考一次吧。</p>' : ''}
        </main>
      </div>
    `;
    this.#bind();
  }

  #bind() {
    this.root.querySelector('[data-exam-now]')?.addEventListener('click', () => {
      if (this.#busy) return;
      this.#busy = true;
      this.onStart?.();
    });
    this.root.querySelector('[data-exam-later]')?.addEventListener('click', () => {
      if (this.#busy) return;
      this.#busy = true;
      this.onSkip?.();
    });
  }
}
