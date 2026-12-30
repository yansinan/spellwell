/**
 * @layer ui
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 *
 * 错误识别字母的显示节流：第一个错误保留一小段时间，期间忽略后续错误，
 * 避免 Vosk/Moonshine 连续 partial 导致错误提示不断跳动。
 */

export const VOICE_WRONG_HOLD_MS = 600;

/**
 * @param {{
 *   holdMs?: number,
 *   setTimeoutImpl?: (fn: () => void, ms: number) => any,
 *   clearTimeoutImpl?: (timer: any) => void
 * }} [options]
 */
export function createVoiceWrongGate({
  holdMs = VOICE_WRONG_HOLD_MS,
  setTimeoutImpl = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeoutImpl = (timer) => globalThis.clearTimeout(timer),
} = {}) {
  let timer = null;
  let held = false;
  const reset = () => {
    if (timer !== null) {
      clearTimeoutImpl(timer);
      timer = null;
    }
    held = false;
  };
  return {
    canShow() {
      return !held;
    },
    markShown() {
      if (timer !== null) clearTimeoutImpl(timer);
      held = true;
      timer = setTimeoutImpl(() => {
        timer = null;
        held = false;
      }, Math.max(0, Number(holdMs) || 0));
    },
    reset,
    dispose: reset,
  };
}
