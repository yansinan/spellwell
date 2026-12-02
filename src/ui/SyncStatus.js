/**
 * @layer ui
 * @phase P12
 * @doc §2.1 孩子端（学习模块）
 *
 * 页眉同步状态：只读 SyncManager 的 status，不参与同步逻辑。
 * 学习端不出现中文，状态用短英文词 + 颜色区分。
 */

const TEXT = Object.freeze({
  syncing: 'Syncing',
  synced: 'Synced',
  offline: 'Offline',
  unconfigured: 'Local',
  idle: 'Sync',
});

function clock(at) {
  const value = Number(at ?? 0);
  if (!value) return '';
  const date = new Date(value);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * @param {{state?: string, lastSyncAt?: number|null, error?: string|null}|null} status
 * @returns {{state: string, text: string, at: string, title: string}}
 */
export function syncBadgeView(status) {
  const state = status?.state ?? 'idle';
  const at = clock(status?.lastSyncAt);
  if (state === 'syncing') return { state, text: TEXT.syncing, at: '', title: 'Uploading your practice' };
  if (state === 'synced') {
    return { state, text: TEXT.synced, at, title: at ? `Last synced at ${at}` : 'Synced' };
  }
  if (state === 'offline') {
    return { state, text: TEXT.offline, at: '', title: status?.error ? `Offline: ${status.error}` : 'Offline, will retry' };
  }
  if (state === 'unconfigured') return { state, text: TEXT.unconfigured, at: '', title: 'Not linked to a sync account' };
  return { state: 'idle', text: at ? TEXT.synced : TEXT.idle, at, title: at ? `Last synced at ${at}` : 'Sync idle' };
}

/**
 * @param {{state?: string, lastSyncAt?: number|null, error?: string|null}|null} [status]
 * @returns {string}
 */
export function syncBadgeMarkup(status = null) {
  const view = syncBadgeView(status);
  const at = view.at ? `<span class="sw-sync__at">${view.at}</span>` : '';
  return `<span class="sw-sync" data-sync-badge data-state="${view.state}" title="${escapeAttr(view.title)}" aria-label="Sync status: ${escapeAttr(`${view.text} ${view.at}`.trim())}">${view.text}${at}</span>`;
}

/** 状态变化时就地更新所有已挂载的徽标，不重绘整页。 */
export function updateSyncBadges(status) {
  if (typeof document === 'undefined') return;
  const view = syncBadgeView(status);
  for (const node of document.querySelectorAll('[data-sync-badge]')) {
    node.dataset.state = view.state;
    node.textContent = view.text;
    if (view.at) {
      const at = document.createElement('span');
      at.className = 'sw-sync__at';
      at.textContent = view.at;
      node.append(at);
    }
    node.setAttribute('title', view.title);
    node.setAttribute('aria-label', `Sync status: ${`${view.text} ${view.at}`.trim()}`);
  }
}

function escapeAttr(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}
