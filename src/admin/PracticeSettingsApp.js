/**
 * @layer admin
 * @phase P9
 * @doc §2.3 内容后台
 *
 * 练习设置：题量由后台决定，前台不选。只写 meta.practiceSettings。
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
  // 练习设置也是本机数据：保存后立即请求一次同步，不等 30 秒轮询。
  const syncManager = new SyncManager({ adapter });
  let settings;
  try {
    settings = await readPracticeSettings(adapter);
  } catch {
    settings = normalizePracticeSettings({});
  }
  let message = '';

  const render = () => {
    root.innerHTML = `
      <nav class="sw-admin__breadcrumb" aria-label="Breadcrumb">
        <a href="/admin">内容库</a><span>/</span><strong>学习设置</strong>
      </nav>
      <section class="sw-panel">
        <h2>学习设置</h2>
        <p class="sw-admin__muted">练习与考试的节奏都在这里：前台不选题量，也不决定什么时候考试。</p>
        <form class="sw-admin__settings" data-settings-form>
          <h3>练习</h3>
          <label>每次练习题目数
            <input type="number" name="questions" min="${MIN_PRACTICE_QUESTIONS}" max="${MAX_PRACTICE_QUESTIONS}" value="${settings.questionsPerPractice}" required />
            <small>范围 ${MIN_PRACTICE_QUESTIONS}—${MAX_PRACTICE_QUESTIONS}，默认 20</small>
          </label>
          <label>默认模式
            <select name="mode">
              <option value="review" ${settings.defaultMode === 'review' ? 'selected' : ''}>复习（Review）</option>
              <option value="effort" ${settings.defaultMode === 'effort' ? 'selected' : ''}>努力（Effort）</option>
            </select>
          </label>
          <h3>考试</h3>
          <label class="sw-admin__switch">
            <input type="checkbox" name="examCadence" ${settings.examCadenceEnabled ? 'checked' : ''} />
            练习满 3 天时，自动进入考试
            <small>关掉后只能从首页「考试 · 错题回顾」手动进入考试。</small>
          </label>
          <button type="submit" class="sw-check">保存设置</button>
        </form>
        ${message ? `<p class="sw-admin__notice">${escape(message)}</p>` : ''}
      </section>
    `;
    root.querySelector('[data-settings-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      try {
        const data = new FormData(form);
        const next = normalizePracticeSettings({
          questionsPerPractice: Number(data.get('questions')),
          defaultMode: String(data.get('mode')),
          examCadenceEnabled: data.get('examCadence') !== null,
        });
        settings = await savePracticeSettings(adapter, next);
        syncManager.requestSync();
        if (typeof BroadcastChannel === 'function') {
          const channel = new BroadcastChannel('spellwell-content');
          channel.postMessage({ type: 'content-updated', settings: true });
          channel.close();
        }
        message = '已保存；下一次练习生效。';
      } catch (error) {
        message = `保存失败：${String(error.message ?? error)}`;
      }
      render();
    });
  };

  render();
}
