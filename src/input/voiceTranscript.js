/**
 * @layer input
 * @phase P14
 * @doc §3.2 三层解耦架构
 *
 * 语音 ASR 文本 → 规范拼写字符（a-z / - / '）的纯解析器。
 * 不做 DOM、不查库、不判定对错；ASR 输出与用户输入都先经过白名单。
 */

const NON_VOICE = /[^a-z' -]+/g;
const SPACES = /\s+/g;
const WORD_TOKEN = /^[a-z'-]+$/;

/** 允许进入拼写输入的字符；服务端字母模式使用同一白名单。 */
export const VOICE_CHARACTERS = "abcdefghijklmnopqrstuvwxyz-'";

const SYMBOL_WORDS = new Map([
  ['dash', '-'],
  ['hyphen', '-'],
  ['minus', '-'],
  ['hyphenminus', '-'],
]);

/**
 * 字母名及其常见同音写法。单字母 token 在 mapLetterName 中单独处理。
 * 只包含字母名，不包含普通英文单词；带歧义的词（如 see/you）按字母名优先。
 */
const LETTER_WORDS = new Map([
  ['ay', 'a'],
  ['bee', 'b'],
  ['be', 'b'],
  ['see', 'c'],
  ['sea', 'c'],
  ['dee', 'd'],
  ['ee', 'e'],
  ['ef', 'f'],
  ['eff', 'f'],
  ['gee', 'g'],
  ['jee', 'g'],
  ['aitch', 'h'],
  ['haitch', 'h'],
  ['eye', 'i'],
  ['jay', 'j'],
  ['jy', 'j'],
  ['kay', 'k'],
  ['el', 'l'],
  ['ell', 'l'],
  ['em', 'm'],
  ['en', 'n'],
  ['in', 'n'],
  ['oh', 'o'],
  ['pee', 'p'],
  ['pea', 'p'],
  ['cue', 'q'],
  ['queue', 'q'],
  ['que', 'q'],
  ['are', 'r'],
  ['ar', 'r'],
  ['ess', 's'],
  ['es', 's'],
  ['tee', 't'],
  ['tea', 't'],
  ['you', 'u'],
  ['vee', 'v'],
  ['double-u', 'w'],
  ['doubleu', 'w'],
  ['doubleyou', 'w'],
  ['ex', 'x'],
  ['why', 'y'],
  ['zee', 'z'],
  ['zed', 'z'],
]);

/**
 * 把 ASR 文本折叠成规范的小写文本：保留 a-z、'、- 与 token 间空格，
 * 其余字符（中文、数字、标点等）变成分隔空格。
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeVoiceText(raw) {
  return String(raw ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘‛`´]/g, "'")
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(NON_VOICE, ' ')
    .replace(SPACES, ' ')
    .trim();
}

/**
 * 把 ASR 文本变成不含空格的规范拼写串，用于目标词/选项比较。
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeVoiceSpelling(raw) {
  return normalizeVoiceText(raw).replace(SPACES, '');
}

/**
 * 把 Vosk/Moonshine 的过程文本拆成单字符输入流。
 *
 * 只展开字母名/单字母/NATO/符号词；普通多字母 token（如 `desk`）不展开，
 * 避免把整词当成识别结果。目标词必须逐字母拼出，撇号/连字符由字母名或符号词
 * token 显式产生（如 `apostrophe s`、`dash`）。
 * @param {unknown} raw
 * @returns {string[]}
 */
export function extractVoiceLetters(raw) {
  const text = String(raw ?? '').replace(/\[unk\]/gi, ' ');
  const letters = [];
  for (const token of parseVoiceTokens(text)) {
    if (token.kind !== 'letters') continue;
    for (const char of token.text) {
      if ((char >= 'a' && char <= 'z') || char === "'" || char === '-') {
        letters.push(char);
      }
    }
  }
  return letters;
}

/**
 * 单个识别字母的流式校验：只有正好等于目标词当前期待位置的字母才接受。
 * 当前输入不是目标前缀时不接受（避免把语音误识写成错字）。
 * @param {string} targetWord
 * @param {string} currentInput
 * @param {string} letter
 * @returns {{text: string, accepted: boolean}}
 */
export function advanceVoiceLetter(targetWord, currentInput, letter) {
  const target = normalizeVoiceSpelling(targetWord);
  const current = normalizeVoiceSpelling(currentInput);
  const next = normalizeVoiceSpelling(letter);
  const unchanged = { text: String(currentInput ?? ''), accepted: false };
  if (!target || next.length !== 1) return unchanged;
  if (!target.startsWith(current) || current.length >= target.length) return unchanged;
  if (next !== target[current.length]) return unchanged;
  return { text: target.slice(0, current.length + 1), accepted: true };
}

/**
 * @param {string} token
 * @returns {string|null}
 */
function letterFromToken(token) {
  if (token.length === 1 && token >= 'a' && token <= 'z') return token;
  return LETTER_WORDS.get(token) ?? null;
}

/**
 * 把一段 ASR 文本分成两类 token：
 * - `letters`：已知字母名、单字母或符号词，text 是规范字符（可含 `'s`）；
 * - `word`：多字母连续串（如 `ch`、`cat`），是否展开需由目标词/选项上下文决定。
 * 其余中文、标点、未知 token 被丢弃。
 * @param {unknown} raw
 * @returns {Array<{kind: 'letters'|'word', text: string}>}
 */
export function parseVoiceTokens(raw) {
  const tokens = normalizeVoiceText(raw).split(' ').filter(Boolean);
  /** @type {Array<{kind: 'letters'|'word', text: string}>} */
  const result = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const next = tokens[index + 1];

    if (token === 'single' && next === 'quote') {
      result.push({ kind: 'letters', text: "'" });
      index += 1;
      continue;
    }
    if (token === 'apostrophe' && next === 's') {
      result.push({ kind: 'letters', text: "'s" });
      index += 1;
      continue;
    }
    if (token === 'apostrophe' && next === 'yes') {
      // "apostrophe s" 常被英文 ASR 转成 "apostrophe yes"。
      result.push({ kind: 'letters', text: "'s" });
      index += 1;
      continue;
    }
    if (token === 'apostrophe') {
      result.push({ kind: 'letters', text: "'" });
      continue;
    }
    if (token === 'double' && (next === 'u' || next === 'you')) {
      result.push({ kind: 'letters', text: 'w' });
      index += 1;
      continue;
    }
    if (SYMBOL_WORDS.has(token)) {
      result.push({ kind: 'letters', text: SYMBOL_WORDS.get(token) });
      continue;
    }
    const letter = letterFromToken(token);
    if (letter) {
      result.push({ kind: 'letters', text: letter });
      continue;
    }
    // 单独的标点/连字符 token 只当分隔符，不当作输入符号。
    if (WORD_TOKEN.test(token) && token.length > 1) {
      result.push({ kind: 'word', text: token });
    }
  }
  return result;
}

/**
 * 将一段已确认的 ASR 文本应用到文本输入题型。
 *
 * @param {unknown} raw
 * @param {{
 *   targetWord?: string,
 *   currentInput?: string,
 *   initialText?: string,
 *   allowWholeWord?: boolean
 * }} [options]
 * @returns {{
 *   text: string,
 *   appended: string,
 *   recognized: string,
 *   resetPrefill: boolean,
 *   matchedWholeTarget: boolean
 * }}
 */
export function applyVoiceToText(raw, {
  targetWord = '',
  currentInput = '',
  initialText = '',
  allowWholeWord = true,
} = {}) {
  const target = normalizeVoiceSpelling(targetWord);
  const current = String(currentInput ?? '');
  const unchanged = {
    text: current,
    appended: '',
    recognized: '',
    resetPrefill: false,
    matchedWholeTarget: false,
  };
  const rawSpelling = normalizeVoiceSpelling(raw);
  if (!rawSpelling) return unchanged;

  // 整词/整段字母串与目标一致：直接作为完整答案（替换当前输入）。
  if (allowWholeWord && target && rawSpelling === target) {
    return {
      text: target,
      appended: target,
      recognized: target,
      resetPrefill: false,
      matchedWholeTarget: true,
    };
  }

  const tokens = parseVoiceTokens(raw);
  if (tokens.length === 0) return unchanged;

  // 未手动修改的预填（T-EDIT / T-JUDGE-FIX）在首次语音输入时清空重拼；
  // 否则按当前输入继续追加。
  const prefillUnmodified = Boolean(initialText) && current === initialText;
  const baseText = prefillUnmodified ? '' : current;
  const baseMatch = prefillUnmodified ? '' : normalizeVoiceSpelling(current);
  let appended = '';
  for (const token of tokens) {
    if (token.kind === 'letters') {
      appended += token.text;
      continue;
    }
    const candidate = `${baseMatch}${appended}${token.text}`;
    // 多字母 token 只有在能构成目标词前缀时才展开，防止 ASR 普通词变成额外输入。
    if (target && target.startsWith(candidate)) appended += token.text;
  }
  if (!appended) return unchanged;
  return {
    text: `${baseText}${appended}`,
    appended,
    recognized: appended,
    resetPrefill: prefillUnmodified,
    matchedWholeTarget: false,
  };
}

/**
 * 把整词/连续字母串匹配到目标词的单位序列（可选从已选中的前缀之后开始）。
 * 只有完整覆盖目标单位时才返回索引，避免把 "P, E, N C I L." 当成单个选项。
 * @param {unknown} raw
 * @param {Array<string|{text: string}>} units
 * @param {{ startIndex?: number }} [options]
 * @returns {{ indices: number[], consumed: number }}
 */
export function matchVoiceTargetSequence(raw, units, { startIndex = 0 } = {}) {
  const rawSpelling = normalizeVoiceSpelling(raw);
  const texts = (Array.isArray(units) ? units : [])
    .map((unit) => normalizeVoiceSpelling(typeof unit === 'string' ? unit : unit?.text))
    .filter(Boolean);
  const start = Math.max(0, Math.min(texts.length, Number.isInteger(startIndex) ? startIndex : 0));
  if (!rawSpelling || start >= texts.length) return { indices: [], consumed: 0 };
  const remaining = texts.slice(start).join('');
  if (!remaining.startsWith(rawSpelling)) return { indices: [], consumed: 0 };
  let consumed = 0;
  const indices = [];
  for (let index = start; index < texts.length; index += 1) {
    const length = texts[index].length;
    if (consumed + length > rawSpelling.length) break;
    if (rawSpelling.slice(consumed, consumed + length) !== texts[index]) break;
    indices.push(index);
    consumed += length;
  }
  if (consumed !== rawSpelling.length) return { indices: [], consumed: 0 };
  return { indices, consumed };
}

/**
 * @typedef {{ id?: string|number, text: string, disabled?: boolean }} VoiceOptionInput
 * @typedef {{ index: number, id: string|number, text: string, disabled: boolean }} VoiceOptionEntry
 * @typedef {{
 *   buffer: string,
 *   selectedIndex: number|null,
 *   selectedId: string|number|null,
 *   selectedText: string|null,
 *   pending: boolean
 * }} VoiceOptionResult
 */

/**
 * @param {Array<VoiceOptionInput|string>} options
 * @returns {VoiceOptionEntry[]}
 */
function normalizeOptions(options) {
  const list = Array.isArray(options) ? options : [];
  const result = [];
  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    const source = typeof item === 'string' ? { text: item } : (item ?? {});
    const text = normalizeVoiceSpelling(source.text ?? '');
    if (!text) continue;
    result.push({
      index,
      id: source.id ?? index,
      text,
      disabled: Boolean(source.disabled),
    });
  }
  return result;
}

/**
 * @param {VoiceOptionEntry} entry
 * @param {string} buffer
 * @returns {VoiceOptionResult}
 */
function selectionResult(entry, buffer) {
  return {
    buffer,
    selectedIndex: entry.index,
    selectedId: entry.id,
    selectedText: entry.text,
    pending: false,
  };
}

/**
 * @param {VoiceOptionEntry[]} entries
 * @param {string} candidate
 * @returns {VoiceOptionResult|null}
 */
function matchCandidate(entries, candidate) {
  if (!candidate) return null;
  const enabled = entries.filter((entry) => !entry.disabled);
  const exact = enabled.filter((entry) => entry.text === candidate);
  const longer = enabled.filter((entry) => entry.text.startsWith(candidate) && entry.text.length > candidate.length);
  if (exact.length > 0 && longer.length === 0) {
    return selectionResult(exact[0], '');
  }
  if (exact.length > 0 || longer.length > 0) {
    // 既可能是短选项本身，也可能是更长选项的前缀：等待下一片段或超时。
    return {
      buffer: candidate,
      selectedIndex: null,
      selectedId: null,
      selectedText: null,
      pending: true,
    };
  }
  return null;
}

/**
 * 处理选项/字母块题型的一段已确认 ASR 文本。
 * 只有完整拼出可用选项才选中；前缀会留在 buffer 等待后续片段。
 *
 * @param {unknown} raw
 * @param {{
 *   options?: Array<VoiceOptionInput|string>,
 *   buffer?: string,
 *   flush?: boolean
 * }} [options]
 * @returns {VoiceOptionResult}
 */
export function resolveVoiceOption(raw, {
  options = [],
  buffer = '',
  flush = false,
} = {}) {
  const entries = normalizeOptions(options);
  const currentBuffer = normalizeVoiceSpelling(buffer);
  if (flush) return flushVoiceOption(currentBuffer, options);

  const tokens = parseVoiceTokens(raw);
  const sequence = tokens
    .map((token) => (token.kind === 'letters' ? token.text : token.text))
    .join('');
  if (!sequence) {
    return {
      buffer: currentBuffer,
      selectedIndex: null,
      selectedId: null,
      selectedText: null,
      pending: currentBuffer.length > 0,
    };
  }
  const candidate = `${currentBuffer}${sequence}`;
  const matched = matchCandidate(entries, candidate);
  if (matched) return matched;
  // 当前 buffer 可能被噪声污染：尝试只用本次片段重新同步。
  if (currentBuffer) {
    const resynced = matchCandidate(entries, sequence);
    if (resynced) return resynced;
  }
  return {
    buffer: '',
    selectedIndex: null,
    selectedId: null,
    selectedText: null,
    pending: false,
  };
}

/**
 * 超时/换题前结算候选缓冲：缓冲恰好是某个短选项时才选中，否则清空。
 * @param {string} buffer
 * @param {Array<VoiceOptionInput|string>} [options]
 * @returns {VoiceOptionResult}
 */
export function flushVoiceOption(buffer, options = []) {
  const entries = normalizeOptions(options);
  const candidate = normalizeVoiceSpelling(buffer);
  const exact = entries.filter((entry) => !entry.disabled && entry.text === candidate);
  if (candidate && exact.length > 0) return selectionResult(exact[0], '');
  return {
    buffer: '',
    selectedIndex: null,
    selectedId: null,
    selectedText: null,
    pending: false,
  };
}
