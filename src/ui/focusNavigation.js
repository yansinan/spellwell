/**
 * @layer ui
 * @phase P12
 * @doc §2.1 孩子端（学习模块）
 *
 * ← → 在答案控件组内循环移动的纯逻辑。
 * 不碰 DOM，便于在 Node 里测试；题型与流程都不感知键盘。
 */

/**
 * 取控件 key 的组前缀，例如 `tile:g.sh` → `tile`。
 * @param {string} key
 * @returns {string}
 */
export function focusGroupOf(key) {
  return String(key ?? '').split(':')[0] ?? '';
}

/**
 * 计算方向键应该落到的下一个控件 key。
 *
 * 规则：
 * 1. 没有当前控件时：→ 落到第一个可用控件，← 落到最后一个；
 * 2. 有当前控件时：只在同一组内循环；
 * 3. 同组可用控件不足 2 个时，退化为在全部可用控件里循环，
 *    避免 T-FILL 之类「空格 + 字母块」两组各只剩一个时方向键死住。
 *
 * @param {{keys: string[], currentKey?: string|null, delta: 1|-1}} input
 * @returns {string|null}
 */
export function nextFocusKey({ keys, currentKey = null, delta }) {
  const usable = (Array.isArray(keys) ? keys : []).filter((key) => typeof key === 'string' && key.length > 0);
  if (usable.length === 0) return null;
  const step = delta < 0 ? -1 : 1;
  if (!currentKey) return step > 0 ? usable[0] : usable[usable.length - 1];

  const group = focusGroupOf(currentKey);
  const sameGroup = usable.filter((key) => focusGroupOf(key) === group);
  const list = sameGroup.length > 1 ? sameGroup : usable;
  const index = list.indexOf(currentKey);
  const base = index < 0 ? (step > 0 ? -1 : 0) : index;
  return list[(base + step + list.length) % list.length];
}
