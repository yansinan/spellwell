/**
 * @layer admin
 * @phase P13
 * @doc §2.3 内容后台
 *
 * 学习进度页（只读）：把孩子自己的答题分析单独做成一页，从学习端入口进入。
 * 复用 HistoryAnalytics 的统计与渲染，不写任何状态。
 */

import { IndexedDBAdapter } from '../storage/IndexedDBAdapter.js';
import { buildHistoryAnalytics, renderHistoryAnalytics } from './HistoryAnalytics.js';

/**
 * @param {HTMLElement} root
 */
export async function mountProgressPage(root) {
  const adapter = new IndexedDBAdapter();
  await adapter.init();
  const [attempts, states, words] = await Promise.all([
    adapter.query('attempts', {}),
    adapter.query('wordStates', {}),
    adapter.query('words', {}),
  ]);
  const analysis = buildHistoryAnalytics({ attempts, states, words });
  root.innerHTML = renderHistoryAnalytics(analysis);
}
