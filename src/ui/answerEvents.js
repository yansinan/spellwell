/**
 * @layer ui
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 *
 * 把当前 UI 答案状态转换成提交/预览共用的 InputEvent。
 * 自动确认与最终提交必须使用同一份事件，避免两套判定入口漂移。
 */

/**
 * @param {{
 *   spec: import('../core/contracts.js').QuestionSpec,
 *   events: import('../core/contracts.js').InputEvent[],
 *   judgeDecision?: string|null,
 *   inputText?: string
 * }} input
 * @returns {import('../core/contracts.js').InputEvent[]|null} 答案不完整时返回 null
 */
export function buildAnswerEvents({ spec, events, judgeDecision = null, inputText = '' }) {
  switch (spec.typeId) {
    case 'T-TYPE':
    case 'T-CLOZE':
      return inputText.trim().length > 0 ? [{ kind: 'key-text', text: inputText }] : null;

    case 'T-EDIT':
      return inputText.trim().length > 0 ? [{ kind: 'edit', text: inputText }] : null;

    case 'T-JUDGE-FIX': {
      if (judgeDecision !== 'correct' && judgeDecision !== 'wrong') return null;
      const result = [{ kind: 'tap-unit', unitId: `judge:${judgeDecision}` }];
      if (judgeDecision === 'wrong') {
        if (inputText.trim().length === 0) return null;
        result.push({ kind: 'edit', text: inputText });
      }
      return result;
    }

    default:
      return events;
  }
}
