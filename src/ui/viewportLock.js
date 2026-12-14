/**
 * @layer ui
 * @phase P10
 * @doc §6.2 视觉与交互规范
 *
 * 儿童学习端视口锁（ADR-0058）：孩子会误触双指/双击缩放，缩放后又能拖动整页，
 * 界面就“跑”了。这里挡的是浏览器手势，不是页面自己的纵向滚动：
 * - iOS Safari 的 gesturestart/gesturechange（viewport meta 管不到它）；
 * - 双指 touchstart/touchmove（旧版 Chromium/WebView 可能忽略 touch-action）；
 * - 双击缩放的第二击（先记录上一击的位置与时间）；
 * - 桌面触控板的 Ctrl+滚轮（等于捏合缩放）。
 * 键盘缩放与浏览器菜单缩放不拦，家长仍可放大页面；`?zoom=1` 会整体解锁。
 */

const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_SLOP = 28;

/**
 * 第二次轻点是否会被浏览器当成“双击缩放”。
 * @param {{x: number, y: number, time: number}|null} previous 上一次轻点
 * @param {{x: number, y: number, time: number}} current 本次轻点
 * @returns {boolean}
 */
export function isDoubleTapZoom(previous, current) {
  if (!previous) return false;
  const elapsed = current.time - previous.time;
  if (elapsed < 0 || elapsed > DOUBLE_TAP_MS) return false;
  return Math.hypot(current.x - previous.x, current.y - previous.y) <= DOUBLE_TAP_SLOP;
}

/**
 * 是否多指触摸（捏合/双指拖动）。
 * @param {{length: number}|null|undefined} touches
 * @returns {boolean}
 */
export function isPinchTouch(touches) {
  return (touches?.length ?? 0) > 1;
}

/**
 * 安装视口锁。返回卸载函数，便于测试和“切回普通网页”的逃生口。
 * @param {{target?: EventTarget, view?: EventTarget}} [options]
 * @returns {() => void}
 */
export function installViewportLock({ target = document, view = window } = {}) {
  /** @type {{x: number, y: number, time: number}|null} */
  let lastTap = null;
  /** @type {[EventTarget, string, EventListener, AddEventListenerOptions][]} */
  const installed = [];

  /**
   * @param {EventTarget} owner
   * @param {string} type
   * @param {(event: any) => void} handler
   */
  const listen = (owner, type, handler) => {
    // 这些事件必须非 passive，否则 preventDefault 不生效。
    const options = { passive: false };
    owner.addEventListener(type, handler, options);
    installed.push([owner, type, handler, options]);
  };

  /** @param {any} event */
  const onTouchStart = (event) => {
    lastTap = null;
    if (isPinchTouch(event.touches)) event.preventDefault();
  };

  /** @param {any} event */
  const onTouchMove = (event) => {
    if (isPinchTouch(event.touches)) event.preventDefault();
  };

  /** @param {any} event */
  const onTouchEnd = (event) => {
    if ((event.touches?.length ?? 0) > 0) return;
    const touch = event.changedTouches?.[0];
    if (!touch) return;
    const tap = { x: touch.clientX, y: touch.clientY, time: event.timeStamp };
    if (isDoubleTapZoom(lastTap, tap)) {
      event.preventDefault();
      // 一次双击只挡一次，避免第三击又被当成新的“第二击”。
      lastTap = null;
      return;
    }
    lastTap = tap;
  };

  /** @param {any} event */
  const block = (event) => {
    event.preventDefault();
  };

  /** @param {any} event */
  const onWheel = (event) => {
    if (event.ctrlKey) event.preventDefault();
  };

  listen(target, 'touchstart', onTouchStart);
  listen(target, 'touchmove', onTouchMove);
  listen(target, 'touchend', onTouchEnd);
  listen(target, 'gesturestart', block);
  listen(target, 'gesturechange', block);
  listen(target, 'gestureend', block);
  listen(target, 'dblclick', block);
  listen(view, 'wheel', onWheel);

  return () => {
    for (const [owner, type, handler, options] of installed) {
      owner.removeEventListener(type, handler, options);
    }
    installed.length = 0;
  };
}

/**
 * `?zoom=1` 逃生口：恢复普通网页的缩放能力（家长/无障碍放大用）。
 * @param {{querySelector?: (selector: string) => any, documentElement?: any, body?: any}} [doc]
 */
export function unlockViewport(doc = document) {
  doc.querySelector?.('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1');
  doc.documentElement?.classList?.remove('sw-kiosk');
  doc.body?.classList?.remove('sw-kiosk');
}