/**
 * @layer ui
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 *
 * 自动确认策略：只有 judge 预览为正确时才允许自动提交。
 * 答案错误、未填满或判定异常时不自动判错，留给孩子修改或点 Don't know 放弃。
 */

/**
 * @param {{ preview: (events: import('../core/contracts.js').InputEvent[]) => import('../core/contracts.js').AttemptResult }} session
 * @param {import('../core/contracts.js').InputEvent[]} events
 * @returns {boolean}
 */
export function shouldAutoConfirm(session, events) {
  try {
    return session.preview(events)?.wordCorrect === true;
  } catch {
    return false;
  }
}
