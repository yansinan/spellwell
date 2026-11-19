/**
 * @layer scheduler
 * @phase P12
 * @doc §3.4 9 个题型注册表
 *
 * 把一条真实错误回放成一个「孩子当时写出的错词」。
 * T-EDIT 的错词文本、T-JUDGE-FIX 的 claim 都只能来自这里或人工相似组合，
 * 不允许用词表里随手取的组合拼出 phiwso 这类无意义字符串。
 */

const LETTERS = /^[a-z]+$/i;
const MAX_EXTRA_LETTERS = 6;

/**
 * 按错误位置找到受影响的 unit 下标；拿不到位置时用 unitId/expected 兜底。
 * @param {{units: {text: string, graphemeId: string}[]}} word
 * @param {{position?: number, unitId?: string, expected?: string}} error
 * @returns {number}
 */
export function unitIndexForError(word, error) {
  const position = Number(error?.position);
  if (Number.isInteger(position) && position >= 0 && position <= word.units.length) return position;
  return word.units.findIndex(
    (unit) => (error?.unitId && unit.graphemeId === error.unitId) || unit.text === error?.expected,
  );
}

/**
 * @param {{word: {text: string, units: {text: string, graphemeId: string}[]}, error: any}} input
 * @returns {string|null} 回放出的错词；无法安全回放时返回 null
 */
export function replayWrongText({ word, error }) {
  if (!word || !Array.isArray(word.units) || word.units.length === 0) return null;
  const actual = String(error?.actual ?? '').trim();
  const index = unitIndexForError(word, error);
  if (index < 0) return null;
  const texts = word.units.map((unit) => unit.text);
  const type = String(error?.type ?? 'SUBSTITUTION').toUpperCase();
  let edited;
  if (type === 'OMISSION') {
    if (actual.length > 0) return null;
    edited = [...texts.slice(0, index), ...texts.slice(index + 1)];
  } else if (type === 'EXTRA') {
    if (!LETTERS.test(actual) || actual.length > MAX_EXTRA_LETTERS) return null;
    edited = [...texts.slice(0, index), actual, ...texts.slice(index)];
  } else if (type === 'TRANSPOSITION') {
    if (index + 1 >= texts.length) return null;
    edited = [...texts];
    [edited[index], edited[index + 1]] = [edited[index + 1], edited[index]];
  } else {
    if (!LETTERS.test(actual)) return null;
    edited = [...texts];
    edited[index] = actual;
  }
  const text = edited.join('');
  if (!LETTERS.test(text) || text === word.text) return null;
  if (text.length > word.text.length + MAX_EXTRA_LETTERS) return null;
  return text;
}
