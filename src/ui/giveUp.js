/**
 * @layer ui
 * @phase P1
 * @doc §2.1 孩子端（学习模块）
 *
 * “Don't know”是显式放弃，不是一次普通作答：
 * 构造一组必定被题型 judge 判错的语义事件，让错误反馈、记录与重试沿用现有流程。
 * 这里只生成事件，不判定；最终结果仍由题型层 judge 产生。
 */

/**
 * @param {{
 *   spec: import('../core/contracts.js').QuestionSpec,
 *   renderModel: import('../core/contracts.js').RenderModel,
 *   bundle: import('../questionTypes/QuestionType.js').ResourceBundle
 * }} input
 * @returns {import('../core/contracts.js').InputEvent[]}
 */
export function buildGiveUpEvents({ spec, renderModel, bundle }) {
  const word = bundle?.word;
  if (!word) throw new Error('buildGiveUpEvents needs bundle.word');

  switch (spec.typeId) {
    case 'T-TYPE':
    case 'T-CLOZE':
      return [{ kind: 'key-text', text: '' }];

    case 'T-EDIT':
      return [{ kind: 'edit', text: '' }];

    // 空选择/空输入对这些题型就是“漏写”，judge 会给出 OMISSION。
    case 'T-FILL':
    case 'T-SEQUENCE':
      return [];

    // T-REORDER 从 renderModel 的初始顺序起算；build 已保证多单位词的初始顺序不是答案。
    case 'T-REORDER':
      return [];

    // T-SEGMENT 从事件里收集切分点；空集合对多单位词就是切分不足。
    case 'T-SEGMENT':
      return [];

    case 'T-MATCH': {
      const options = Array.isArray(spec.params?.options) ? spec.params.options : [];
      const hasCorrect = options.some((option) => option.correct === true);
      if (hasCorrect) return [];
      const first = options[0];
      return first ? [{ kind: 'tap-unit', unitId: first.wordId }] : [];
    }

    case 'T-JUDGE-FIX': {
      const claim = String(renderModel.fixedText ?? word.text);
      // 选择与 claim 相反的决定：claim 正确时判 Wrong，claim 错误时判 Correct。
      return [{
        kind: 'tap-unit',
        unitId: claim === word.text ? 'judge:wrong' : 'judge:correct',
      }];
    }

    default:
      return [];
  }
}
