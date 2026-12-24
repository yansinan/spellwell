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
  // 操作按钮（Clear / Don't know）不是答案组：方向键必须回到第一个/最后一个答案控件，
  // 不能被两个操作按钮互相困住（ADR-0043 补充）。
  if (group === 'action') {
    const answers = usable.filter((key) => focusGroupOf(key) !== 'action');
    const pool = answers.length > 0 ? answers : usable;
    return step > 0 ? pool[0] : pool[pool.length - 1];
  }
  const sameGroup = usable.filter((key) => focusGroupOf(key) === group);
  // 单控件组退化为在全部答案控件间循环（不把方向键送进 Clear / Don't know）。
  const answers = usable.filter((key) => focusGroupOf(key) !== 'action');
  const list = sameGroup.length > 1 ? sameGroup : (answers.length > 0 ? answers : usable);
  const index = list.indexOf(currentKey);
  const base = index < 0 ? (step > 0 ? -1 : 0) : index;
  return list[(base + step + list.length) % list.length];
}

/**
 * 重绘后焦点恢复到哪个控件（ADR-0060）。
 * 1. 原控件仍可用：留在原控件；
 * 2. 原控件被禁用/移除（如选过的字母块）：在同组内按 DOM 顺序找下一个可用控件，循环；
 * 3. 同组没有可用控件：落到第一个可用答案控件；不会自动落到操作按钮或 Don't know。
 *
 * @param {{keys: string[], currentKey?: string|null, usable?: string[]}} input
 *   keys 为渲染后 DOM 顺序的全部焦点 key；usable 为当前可聚焦的 key 子集。
 * @returns {string|null}
 */
export function restoreFocusKey({ keys, currentKey = null, usable = null }) {
  const all = (Array.isArray(keys) ? keys : []).filter((key) => typeof key === 'string' && key.length > 0);
  if (all.length === 0) return null;
  const canUse = new Set(
    Array.isArray(usable) ? usable.filter((key) => typeof key === 'string' && key.length > 0) : all,
  );
  if (currentKey && canUse.has(currentKey)) return currentKey;

  const index = currentKey ? all.indexOf(currentKey) : -1;
  if (index >= 0) {
    const group = focusGroupOf(currentKey);
    const groupIndexes = [];
    all.forEach((key, at) => {
      if (focusGroupOf(key) === group) groupIndexes.push(at);
    });
    const start = groupIndexes.indexOf(index);
    for (let step = 1; step < groupIndexes.length; step += 1) {
      const candidate = all[groupIndexes[(start + step) % groupIndexes.length]];
      if (canUse.has(candidate)) return candidate;
    }
  }

  const answer = all.find((key) => focusGroupOf(key) !== 'action' && canUse.has(key));
  return answer ?? null;
}
