/**
 * @layer admin
 * @phase P13
 * @doc §2.3 内容后台
 *
 * 后台顶栏：内容库 / 学习设置 / 做题分析 / 同步。
 * 做题分析是独立页面（根目录 analytics.html），后台与学习端共用同一份实现。
 */

const ITEMS = Object.freeze([
  { id: 'analytics', label: '做题分析', adminHref: '../../analytics.html?from=admin', rootHref: 'analytics.html' },
  { id: 'settings', label: '学习设置', adminHref: './settings.html', rootHref: 'src/admin/settings.html' },
  { id: 'library', label: '内容库', adminHref: './library.html', rootHref: 'src/admin/library.html' },
  { id: 'sync', label: '同步', adminHref: './sync.html', rootHref: 'src/admin/sync.html' },
]);

// 离开后台、回到学习端；单独一列靠右，和页签区分开。
const BACK_ITEM = Object.freeze({
  label: '返回练习',
  adminHref: '../../',
  rootHref: './',
});

/**
 * @param {'library'|'settings'|'analytics'|'sync'} active
 * @param {{fromRoot?: boolean}} [options] 从根目录页面（analytics.html）渲染时用 rootHref
 * @returns {string}
 */
export function adminNavMarkup(active, { fromRoot = false } = {}) {
  const links = ITEMS.map((item) => {
    const href = fromRoot ? item.rootHref : item.adminHref;
    const cls = item.id === active ? 'sw-admin__nav-link is-active' : 'sw-admin__nav-link';
    return `<a class="${cls}" href="${href}"${item.id === active ? ' aria-current="page"' : ''}>${item.label}</a>`;
  }).join('');
  const backHref = fromRoot ? BACK_ITEM.rootHref : BACK_ITEM.adminHref;
  // 页签单独一层可横向滚动；返回按钮永远贴在右边，手机上不会被挤到第二行。
  return `<nav class="sw-admin__nav" aria-label="后台导航">
      <div class="sw-admin__nav-tabs">${links}</div>
      <a class="sw-admin__nav-back" href="${backHref}"><span class="sw-admin__nav-back-arrow" aria-hidden="true">←</span>${BACK_ITEM.label}</a>
    </nav>`;
}
