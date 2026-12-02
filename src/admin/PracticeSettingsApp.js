/**
 * @layer admin
 * @phase P9
 * @doc §2.3 内容后台
 *
 * 学习设置：题量、默认模式、考试节奏。改动即时保存（无保存按钮）。
 * 只写 meta.practiceSettings；保存后立刻请求一次同步。
 */

import { IndexedDBAdapter } from '../storage/IndexedDBAdapter.js';
import {
  MAX_PRACTICE_QUESTIONS,
  MIN_PRACTICE_QUESTIONS,
  normalizePracticeSettings,
  readPracticeSettings,
  savePracticeSettings,
} from '../storage/practiceSettings.js';
import { SyncManager } from '../sync/SyncManager.js';

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/**
 * @param {HTMLElement} root
 */
export async function mountPracticeSettings(root) {
  const adapter = new IndexedDBAdapter();
  await adapter.init();
  const syncManager = new SyncManager({ adapter });
  let settings;
  try {
    settings = await readPracticeSettings(adapter);
  } catch {
    settings = normalizePracticeSettings({});
  }

  const setStatus = (text, kind = '') => {
    const node = root.querySelector('[data-save-state]');
    if (!node) return;
    node.textContent = text;
    node.dataset.kind = kind;
  };

  const save = async (patch) => {
    setStatus('保存中…', 'saving');
    try {
      const next = normalizePracticeSettings({ ...settings, ...patch });
      settings = await savePracticeSettings(adapter, next);
      syncManager.requestSync();
      if (typeof BroadcastChannel === 'function') {
        const channel = new BroadcastChannel('spellwell-content');
        channel.postMessage({ type: 'content-updated', settings: true });
        channel.close();
      }
      setStatus('已保存', 'ok');
      return true;
    } catch (error) {
      const text = error?.code === 'PRACTICE_SETTINGS_INVALID'
        ? `题量需要在 ${MIN_PRACTICE_QUESTIONS}—${MAX_PRACTICE_QUESTIONS} 之间`
        : `保存失败：${String(error.message ?? error)}`;
      setStatus(text, 'error');
      return false;
    }
  };

  const render = () => {
    root.innerHTML = `
      <section class="sw-panel">
        <h2>练习与考试</h2>
        <p class="sw-admin__muted">改动即时保存；学习端不提供这些选项。</p>
        <div class="sw-admin__settings">
          <fieldset class="sw-admin__fieldset">
            <legend>练习</legend>
            <div class="sw-admin__field">
              <div class="sw-admin__field-text">
                <strong>每次练习题目数</strong>
                <small>范围 ${MIN_PRACTICE_QUESTIONS}—${MAX_PRACTICE_QUESTIONS}，默认 20</small>
              </div>
              <div class="sw-admin__field-control">
                <input type="number" name="questions" min="${MIN_PRACTICE_QUESTIONS}" max="${MAX_PRACTICE_QUESTIONS}" value="${settings.questionsPerPractice}" />
              </div>
            </div>
            <div class="sw-admin__field">
              <div class="sw-admin__field-text">
                <strong>默认模式</strong>
                <small>简单少推新词，挑战多推新词</small>
              </div>
              <div class="sw-admin__field-control">
                <select name="mode">
                  <option value="review" ${settings.defaultMode === 'review' ? 'selected' : ''}>简单</option>
                  <option value="effort" ${settings.defaultMode === 'effort' ? 'selected' : ''}>挑战</option>
                </select>
              </div>
            </div>
          </fieldset>

          <fieldset class="sw-admin__fieldset">
            <legend>考试</legend>
            <div class="sw-admin__field sw-admin__field--switch">
              <div class="sw-admin__field-text">
                <strong>练习满 3 天自动进入考试</strong>
                <small>到期当天只考错题，最多跳 3 次；关闭后只能手动进入。</small>
              </div>
              <div class="sw-admin__field-control">
                <label class="sw-switch">
                  <input type="checkbox" name="examCadence" ${settings.examCadenceEnabled ? 'checked' : ''} />
                  <span class="sw-switch__track" aria-hidden="true"></span>
                </label>
                <span class="sw-admin__state" data-switch-state>${settings.examCadenceEnabled ? '已开启' : '已关闭'}</span>
              </div>
            </div>
          </fieldset>
        </div>
        <p class="sw-admin__save" data-save-state aria-live="polite">改动会自动保存，下一轮练习生效</p>
      </section>
    `;

    const questions = root.querySelector('[name="questions"]');
    questions?.addEventListener('change', async () => {
      const value = Number(questions.value);
      const ok = await save({ questionsPerPractice: value });
      if (!ok) questions.value = settings.questionsPerPractice;
    });

    root.querySelector('[name="mode"]')?.addEventListener('change', (event) => {
      void save({ defaultMode: event.currentTarget.value });
    });

    const cadenceBox = root.querySelector('[name="examCadence"]');
    cadenceBox?.addEventListener('change', () => {
      const state = root.querySelector('[data-switch-state]');
      if (state) state.textContent = cadenceBox.checked ? '已开启' : '已关闭';
      void save({ examCadenceEnabled: cadenceBox.checked });
    });
  };

  render();
}
