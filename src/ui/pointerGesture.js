/**
 * @layer ui
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 *
 * 点击优先的指针手势判定（ADR-0060）。
 * 孩子手抖或触控笔漂移时，按点到抬起的位移在阈值内仍算点击；
 * 超过阈值才视为滚动或拖拽，避免轻微抖动触发拖拽预览与字母重排。
 */

/** 点击容差（px）：按下到抬起的位移不超过它仍算点击。 */
export const TAP_SLOP = 18;

/**
 * 位移是否仍在点击容差内。
 * @param {number} dx
 * @param {number} dy
 * @param {number} [slop]
 * @returns {boolean}
 */
export function isTapMovement(dx, dy, slop = TAP_SLOP) {
  const x = Number.isFinite(dx) ? dx : 0;
  const y = Number.isFinite(dy) ? dy : 0;
  const limit = Number.isFinite(slop) && slop >= 0 ? slop : TAP_SLOP;
  return Math.hypot(x, y) <= limit;
}
