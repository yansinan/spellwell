/**
 * @layer ui
 * @phase P12
 * @doc §2.1 孩子端（学习模块）
 *
 * 页眉同步状态：只读 SyncManager 的 status，不参与同步逻辑。
 * 手机页眉空间紧张，所以只画图标；文案留给 title / aria-label。
 */

const TEXT = Object.freeze({
  syncing: 'Syncing',
  synced: 'Synced',
  offline: 'Offline',
  unconfigured: 'Local',
  idle: 'Sync',
});

// 标准闭合云：外轮廓一气画完，底部收在一条横线上，小尺寸下不会看成弧线。
const CLOUD = 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z';
const ICONS = Object.freeze({
  // 云 + 勾：已同步
  synced: `<path d="${CLOUD}"/><path d="M9.6 13.4l2 2 3.6-3.8"/>`,
  // 循环箭头：同步中（CSS 负责旋转）
  syncing: '<path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1"/><path d="M20.8 3.2V9h-5.6"/>',
  // 云 + 斜线：离线，等下次重试
  offline: `<path d="${CLOUD}"/><path d="M3.2 3.2l17.6 17.6"/>`,
  // 手机：只在本机，还没绑定同步账户
  unconfigured: '<rect x="7" y="3" width="10" height="18" rx="2.2"/><path d="M11 18.2h2"/>',
  // 云：空闲但有历史同步时间
  idle: `<path d="${CLOUD}"/>`,
});

function clock(at) {
  const value = Number(at ?? 0);
  if (!value) return '';
  const date = new Date(value);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function iconSvg(state) {
  const paths = ICONS[state] ?? ICONS.idle;
  return '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"'
    + ' fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
    + paths + '</svg>';
}

/**
 * @param {{state?: string, lastSyncAt?: number|null, error?: string|null}|null} status
 * @returns {{state: string, text: string, at: string, title: string}}
 */
export function syncBadgeView(status) {
  const state = status?.state ?? 'idle';
  const at = clock(status?.lastSyncAt);
  if (state === 'syncing') return { state, text: TEXT.syncing, at: '', title: 'Syncing…' };
  if (state === 'synced') {
    return { state, text: TEXT.synced, at, title: at ? `Synced at ${at}` : 'Synced' };
  }
  if (state === 'offline') {
    return { state, text: TEXT.offline, at: '', title: status?.error ? `Offline: ${status.error}` : 'Offline, will retry' };
  }
  if (state === 'unconfigured') return { state, text: TEXT.unconfigured, at: '', title: 'Not linked to a sync account' };
  // 空闲但有历史同步时间：按「已同步」显示，避免空云与云+勾两种图标混淆。
  if (at) return { state: 'synced', text: TEXT.synced, at, title: `Last synced at ${at}` };
  return { state: 'idle', text: TEXT.idle, at: '', title: 'Sync idle' };
}

/**
 * @param {{state?: string, lastSyncAt?: number|null, error?: string|null}|null} [status]
 * @returns {string}
 */
export function syncBadgeMarkup(status = null) {
  const view = syncBadgeView(status);
  const label = `${view.text}${view.at ? ` ${view.at}` : ''}`;
  return `<button type="button" class="sw-sync" data-sync-badge data-sync-action="open-panel"`
    + ` data-state="${view.state}" aria-haspopup="dialog"`
    + ` title="${escapeAttr(view.title)}" aria-label="${escapeAttr(`Sync: ${label}`)}">`
    + `${iconSvg(view.state)}<span class="sw-sync__label">${escapeAttr(label)}</span></button>`;
}

/** 状态变化时就地更新所有已挂载的徽标，不重绘整页。 */
export function updateSyncBadges(status) {
  if (typeof document === 'undefined') return;
  const view = syncBadgeView(status);
  const label = `${view.text}${view.at ? ` ${view.at}` : ''}`;
  for (const node of document.querySelectorAll('[data-sync-badge]')) {
    node.dataset.state = view.state;
    node.innerHTML = `${iconSvg(view.state)}<span class="sw-sync__label">${escapeAttr(label)}</span>`;
    node.setAttribute('title', view.title);
    node.setAttribute('aria-label', `Sync: ${label}`);
  }
}

function escapeAttr(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}
