/**
 * @layer ui
 * @phase P9
 * @doc §2.1 孩子端（学习模块）
 *
 * 内容快照 + 练习设计：一开始只加载共享 IndexedDB 内容；
 * 孩子选单元/模式后才生成计划。下一次练习重新读取内容。
 */

import { MemoryAdapter } from '../storage/MemoryAdapter.js';
import { IndexedDBAdapter } from '../storage/IndexedDBAdapter.js';
import { CONTENT_VERSION, importContent, readContentVersion } from '../storage/contentImport.js';
import { readPracticeSettings } from '../storage/practiceSettings.js';
import { DEFAULT_TEXTBOOK, readActiveTextbook } from '../storage/textbooks.js';
import { WordRepository } from '../repositories/WordRepository.js';
import { StateRepository } from '../repositories/StateRepository.js';
import { AttemptRepository } from '../repositories/AttemptRepository.js';
import { Scheduler } from '../scheduler/Scheduler.js';
import { PracticeSession } from './PracticeSession.js';
import { selectAutoUnits } from './unitProgress.js';
import { hashSeed } from '../core/seedRandom.js';
import { EXAM_MAX_WORDS, newWordsPerPractice } from '../core/practiceLimits.js';
import { EXAM_MAX_SKIPS, examCadence } from '../core/examCadence.js';
import { EXAM_TIER, buildExamIndex, examTier } from '../scheduler/ExamPlanBuilder.js';
import { toDayKey } from '../core/time.js';
import { unitProgress as computeUnitProgress } from './masteryProgress.js';
import { addSpeedRecord, normalizeSpeedHistory } from './speedStats.js';
import { SyncManager } from '../sync/SyncManager.js';
import { updateSyncBadges } from './SyncStatus.js';

export const P1_WORD_IDS = Object.freeze(['w.fish', 'w.ship', 'w.night']);

const TERM_DEFINITIONS = Object.freeze([1, 2, 3, 4, 5, 6].flatMap((grade) => ([
  { id: `g${grade}-s1`, grade, term: '上', label: `${['一', '二', '三', '四', '五', '六'][grade - 1]}年级上` },
  { id: `g${grade}-s2`, grade, term: '下', label: `${['一', '二', '三', '四', '五', '六'][grade - 1]}年级下` },
])));

async function fetchJson(relativePath) {
  const response = await fetch(new URL(relativePath, import.meta.url));
  if (!response.ok) throw new Error(`failed to load ${relativePath}: HTTP ${response.status}`);
  return response.json();
}

async function createAdapter() {
  try {
    const adapter = new IndexedDBAdapter();
    await adapter.init();
    return { adapter, storage: 'indexeddb' };
  } catch (error) {
    console.warn('[SpellWell] IndexedDB unavailable, falling back to memory', error);
  }
  const adapter = new MemoryAdapter();
  await adapter.init();
  return { adapter, storage: 'memory' };
}

async function ensureContent(adapter) {
  const current = await readContentVersion(adapter);
  if (current === CONTENT_VERSION) return { seeded: false, version: CONTENT_VERSION };
  // 用户选择“新静态内容覆盖旧内容”：版本不匹配时直接导入工程内静态词库。
  const [words, graphemes, sentences, confusables] = await Promise.all([
    fetchJson('../content/words.json'),
    fetchJson('../content/graphemes.json'),
    fetchJson('../content/sentences.json'),
    fetchJson('../content/confusables.json'),
  ]);
  return importContent(adapter, { words, graphemes, sentences, confusables, version: CONTENT_VERSION });
}

async function readContent(adapter) {
  const [words, graphemes, sentences, wordStates, attempts] = await Promise.all([
    adapter.query('words', {}),
    adapter.query('graphemes', {}),
    adapter.query('sentences', {}),
    adapter.query('wordStates', {}),
    adapter.query('attempts', {}),
  ]);
  const settings = await readPracticeSettings(adapter);
  const speedRecord = await adapter.get('meta', 'speedHistory');
  const activeTextbook = await readActiveTextbook(adapter);
  const revisionRecord = await adapter.get('meta', 'contentRevision');
  const graphemeMap = Object.fromEntries(graphemes.map((item) => [item.id, item]));
  const sentenceByWord = Object.fromEntries(sentences.map((item) => [String(item.wordId), item]));
  const activeWords = words.filter((word) =>
    (word.textbook ?? DEFAULT_TEXTBOOK) === activeTextbook && word.reviewStatus !== 'retired',
  );
  const stateByWord = new Map(
    wordStates
      .filter((state) => state.status !== 'unstarted')
      .map((state) => [String(state.wordId), state]),
  );
  const unitMap = new Map();
  for (const word of activeWords) {
    const id = String(word.unitId ?? `level-${word.level ?? 1}`);
    const label = String(word.unitLabel ?? `Level ${word.level ?? 1}`);
    if (!unitMap.has(id)) {
      unitMap.set(id, {
        id,
        label,
        grade: Number(word.grade ?? word.level ?? 1),
        term: String(word.term ?? '下'),
        unit: Number(word.unit ?? 1),
        count: 0,
        practiced: 0,
        masteredCount: 0,
        completed: false,
        mastered: false,
      });
    }
    const unit = unitMap.get(id);
    unit.count += 1;
    const wordState = stateByWord.get(String(word.id));
    if (wordState) unit.practiced += 1;
    if (wordState?.status === 'mastered' && (wordState.errorProfile?.length ?? 0) === 0) unit.masteredCount += 1;
    unit.completed = unit.practiced === unit.count;
    unit.mastered = unit.masteredCount === unit.count;
  }
  const units = [...unitMap.values()].sort((a, b) => a.id.localeCompare(b.id));
  const today = toDayKey(new Date());
  for (const unit of units) {
    const wordsInUnit = activeWords.filter((word) => String(word.unitId ?? `level-${word.level ?? 1}`) === unit.id);
    const progress = computeUnitProgress(wordStates, wordsInUnit, attempts);
    unit.progress = progress.progress;
    unit.percent = progress.percent;
    unit.practiced = progress.practiced;
    unit.masteredCount = progress.mastered;
    unit.completed = unit.practiced === unit.count;
    unit.mastered = unit.masteredCount === unit.count;
    // 今天真正能出的复习题量：已到期且未掌握。
    unit.dueCount = wordsInUnit.filter((word) => {
      const state = stateByWord.get(String(word.id));
      if (!state || state.status === 'mastered') return false;
      return typeof state.dueDate === 'string' && state.dueDate <= today;
    }).length;
  }
  const terms = TERM_DEFINITIONS.map((definition) => ({
    ...definition,
    units: units.filter((unit) => unit.grade === definition.grade && unit.term === definition.term),
  }));
  return {
    words,
    activeWords,
    graphemes,
    graphemeMap,
    sentences,
    sentenceByWord,
    settings,
    activeTextbook,
    revision: Number(revisionRecord?.value ?? 0),
    speedHistory: normalizeSpeedHistory(speedRecord?.value),
    units,
    terms,
  };
}

function buildBundles(words, graphemeMap, sentenceByWord) {
  return words.map((word) => {
    if (!word || typeof word.id !== 'string' || !Array.isArray(word.units)) {
      throw new Error('invalid word content');
    }
    for (const unit of word.units) {
      if (!graphemeMap[unit.graphemeId]) {
        throw new Error(`${word.id} references missing grapheme ${unit.graphemeId}`);
      }
    }
    const sentence = sentenceByWord[String(word.id)];
    return { word, graphemes: graphemeMap, sentences: sentence ? [sentence] : [] };
  });
}

/**
 * @returns {Promise<{
 *   adapter: MemoryAdapter|IndexedDBAdapter,
 *   storage: 'indexeddb'|'memory',
 *   contentSeeded: boolean,
 *   units: {id: string, label: string, count: number}[],
 *   settings: {questionsPerPractice: number, defaultMode: 'review'|'effort'},
 *   refresh: () => Promise<void>,
 *   startPractice: (request: {units?: string[]|null, mode?: 'review'|'effort'}) => Promise<{
 *     session: PracticeSession,
 *     scheduler: Scheduler,
 *     loadReport: () => Promise<any>
 *   }>
 * }>}
 */
export async function createPracticeWorkspace() {
  const { adapter, storage } = await createAdapter();
  const content = await ensureContent(adapter);
  let snapshot = await readContent(adapter);

  const refresh = async () => {
    snapshot = await readContent(adapter);
  };
  const syncListeners = new Set();
  const notifySyncApplied = (result) => {
    for (const listener of [...syncListeners]) {
      try { listener(result); } catch (error) { console.error('[SpellWell] sync applied listener failed', error); }
    }
  };
  const sync = new SyncManager({
    adapter,
    timeoutMs: 10000,
    uploadTimeoutMs: 45000,
    onChange: (status) => updateSyncBadges(status),
    onApplied: (result) => {
      // 先刷新内存快照，再通知页面：屏幕需要重新读一遍才能看到新进度。
      void refresh().then(() => notifySyncApplied(result));
    },
  });
  // 首次同步不阻塞首屏：网络慢时先把练习设计页渲染出来，同步在后台跑。
  void sync.syncOnce().catch((error) => {
    console.warn('[SpellWell] initial sync failed; continuing offline', error);
  });
  // 本机没有 device token 时，start() 里会重试探测 cookie 会话。
  sync.start();

  /**
   * 按「单元 + 模式」构建真实队列。
   * 开始练习与设置页预览共用这一份逻辑，预览上的数字就是真正开始的题。
   */
  const buildQueueFor = async ({ units = null, mode = null } = {}) => {
    const selectedUnits = Array.isArray(units) && units.length > 0 ? new Set(units.map(String)) : null;
    const words = snapshot.activeWords.filter(
      (word) => !selectedUnits || selectedUnits.has(String(word.unitId ?? `level-${word.level ?? 1}`)),
    );
    if (words.length === 0) throw new Error('no words in selected units');
    // 调度器拿全量词：单元过滤由 buildDailyQueue 负责，补足阶段才能跨到其它已学单元。
    const allWords = snapshot.activeWords;
    const selectedMode = mode ?? snapshot.settings.defaultMode;
    const attempts = await adapter.query('attempts', {});
    const sessionSeed = hashSeed(`session|${attempts.length}|${toDayKey(new Date())}|${[...selectedUnits ?? []].sort().join(',')}|${selectedMode}`);
    const bundles = buildBundles(allWords, snapshot.graphemeMap, snapshot.sentenceByWord);
    const wordRepository = new WordRepository(adapter);
    const stateRepository = new StateRepository(adapter);
    const attemptRepository = new AttemptRepository(adapter);
    const scheduler = new Scheduler({
      wordRepository: {
        all: async () => allWords,
        get: async (id) => allWords.find((word) => String(word.id) === String(id)),
      },
      stateRepository,
      attemptRepository,
      graphemeMap: snapshot.graphemeMap,
      distractorPool: snapshot.graphemes.map((item) => ({ id: item.id, text: item.text })),
      sentences: snapshot.sentenceByWord,
      seed: sessionSeed,
      size: snapshot.settings.questionsPerPractice,
    });
    const specs = await scheduler.buildDailyQueue({
      size: snapshot.settings.questionsPerPractice,
      units: selectedUnits ? [...selectedUnits] : null,
      mode: selectedMode,
      newWordLimit: newWordsPerPractice(selectedMode, snapshot.settings),
    });
    return { specs, scheduler, sessionSeed, bundles, attemptRepository, stateRepository };
  };

  const startPractice = async ({ units = null, mode = null } = {}) => {
    // 下一轮练习开始前重新读内容；当前会话不会因为后台编辑而重建。
    snapshot = await readContent(adapter);
    const { specs, scheduler, sessionSeed, bundles, attemptRepository, stateRepository } = await buildQueueFor({ units, mode });
    const session = new PracticeSession({
      bundles,
      distractorPool: snapshot.graphemes.map((item) => ({ id: item.id, text: item.text })),
      seed: sessionSeed,
      specs,
    });
    const loadReport = async () => ({
      attempts: await attemptRepository.recent(200),
      wordStates: await stateRepository.listWordStates(),
      graphemeStates: await adapter.query('graphemeStates', {}),
    });
    return {
      session,
      scheduler,
      loadReport,
      speedHistory: snapshot.speedHistory,
      recordSpeed: async (record) => {
        const history = addSpeedRecord(snapshot.speedHistory, record);
        await adapter.put('meta', { key: 'speedHistory', value: { version: 1, items: history } });
        sync.requestSync();
        snapshot = { ...snapshot, speedHistory: history };
        return history;
      },
    };
  };

  /**
   * 考试：范围由 ExamPlanBuilder 决定，题型与练习共用 Scheduler。
   * 不写学习状态（updateState:false 由调用方传入），只记 attempts。
   */
  const startExam = async ({ scope = 'mistakes', units = null, wordIds = null } = {}) => {
    snapshot = await readContent(adapter);
    const allWords = snapshot.activeWords;
    const attempts = await adapter.query('attempts', {});
    // 只用来做 id，不参与出题随机（出题随机走 seed + mulberry32）。
    const sessionId = `exm-${Date.now()}-${attempts.length}`;
    const sessionSeed = hashSeed(`exam|${sessionId}`);
    const bundles = buildBundles(allWords, snapshot.graphemeMap, snapshot.sentenceByWord);
    const wordRepository = new WordRepository(adapter);
    const stateRepository = new StateRepository(adapter);
    const attemptRepository = new AttemptRepository(adapter);
    const scheduler = new Scheduler({
      wordRepository: {
        all: async () => allWords,
        get: async (id) => allWords.find((word) => String(word.id) === String(id)),
      },
      stateRepository,
      attemptRepository,
      graphemeMap: snapshot.graphemeMap,
      distractorPool: snapshot.graphemes.map((item) => ({ id: item.id, text: item.text })),
      sentences: snapshot.sentenceByWord,
      seed: sessionSeed,
      size: snapshot.settings.questionsPerPractice,
    });
    const specs = await scheduler.buildExamQueue({ scope, units, wordIds, seed: sessionSeed });
    const session = new PracticeSession({
      bundles,
      distractorPool: snapshot.graphemes.map((item) => ({ id: item.id, text: item.text })),
      seed: sessionSeed,
      specs,
      allowRetry: false,
    });
    const loadReport = async () => ({
      attempts: await attemptRepository.recent(200),
      wordStates: await stateRepository.listWordStates(),
      graphemeStates: await adapter.query('graphemeStates', {}),
    });
    return {
      session,
      scheduler,
      loadReport,
      sessionId,
      scope,
      speedHistory: snapshot.speedHistory,
      recordSpeed: async () => snapshot.speedHistory,
    };
  };

  /** 考试节奏：练满 3 个练习日提醒一次；跳过次数存 meta。 */
  const readExamMeta = async () => {
    const record = await adapter.get('meta', 'examCadence');
    const value = record?.value ?? {};
    return { skips: Math.max(0, Number(value.skips) || 0), skippedOn: value.skippedOn ?? null };
  };
  const writeExamMeta = async (value) => adapter.put('meta', { key: 'examCadence', value });

  const examStatus = async (now = Date.now()) => {
    const [attempts, meta] = await Promise.all([adapter.query('attempts', {}), readExamMeta()]);
    const status = examCadence({ attempts, now, ...meta });
    // 后台可以关掉自动考试：关掉后只保留手动入口。
    if (snapshot.settings.examCadenceEnabled === false) {
      return { ...status, enabled: false, due: false, canSkip: false, forced: false };
    }
    return { ...status, enabled: true };
  };

  const skipExamToday = async (now = Date.now()) => {
    const status = await examStatus(now);
    if (!status.canSkip) return status;
    await writeExamMeta({ skips: status.skips + 1, skippedOn: status.today });
    return examStatus(now);
  };

  const resetExamCadence = async () => writeExamMeta({ skips: 0, skippedOn: null });

  /**
   * 考试设置页要用的计数：错题总数、待补考数、本次会出多少题。
   * 只读，不写任何状态。
   */
  const examSummary = async (now = Date.now()) => {
    const allWords = snapshot.activeWords;
    const attempts = await adapter.query('attempts', {});
    const index = buildExamIndex(attempts);
    let mistakes = 0;
    let retest = 0;
    let ready = 0;
    for (const word of allWords) {
      const entry = index.get(String(word.id));
      if (!entry || entry.wrong === 0) continue;
      mistakes += 1;
      const tier = examTier(entry, { now });
      if (tier === EXAM_TIER.COOLING) continue;
      ready += 1;
      if (tier === EXAM_TIER.RETEST) retest += 1;
    }
    return {
      mistakes,
      retest,
      ready,
      planSize: Math.min(EXAM_MAX_WORDS, ready),
    };
  }

  /**
   * 设置页预览：返回这一轮真实的题目构成。
   * 和 startPractice 共用 buildQueueFor，所以预览数字就是开始后的题数。
   */
  const previewPractice = async ({ units = null, mode = null } = {}) => {
    // 一个单元都没选：这一轮不会开始，预览按 0 显示。
    if (Array.isArray(units) && units.length === 0) {
      return { review: 0, new: 0, practice: 0, total: 0 };
    }
    try {
      const { specs } = await buildQueueFor({ units, mode });
      const counts = { review: 0, new: 0, practice: 0, total: specs.length };
      for (const spec of specs) {
        // plan.reason 取值见 Scheduler：#resolvedReason
        // ('new-word' / 'due-review' / 'due-error:*' / 'probe' / 'filler' / 'padding')
        const reason = String(spec?.params?.plan?.reason ?? '');
        if (reason === 'new-word') counts.new += 1;
        else if (reason === 'due-review' || reason === 'probe' || reason.startsWith('due-error')) counts.review += 1;
        else counts.practice += 1;
      }
      return counts;
    } catch {
      return { review: 0, new: 0, practice: 0, total: 0 };
    }
  };

  return {
    adapter,
    storage,
    contentSeeded: content.seeded,
    get revision() { return snapshot.revision; },
    get textbook() { return snapshot.activeTextbook; },
    get units() { return snapshot.units; },
    get terms() { return snapshot.terms; },
    autoSelection(target = snapshot.settings.questionsPerPractice, mode = snapshot.settings.defaultMode) {
      return selectAutoUnits(snapshot.units, target, {
        newWordLimit: newWordsPerPractice(mode, snapshot.settings),
      });
    },
    previewPractice,
    get settings() { return snapshot.settings; },
    get speedHistory() { return snapshot.speedHistory; },
    sync,
    async recordSpeed(record) {
      const history = addSpeedRecord(snapshot.speedHistory, record);
      await adapter.put('meta', { key: 'speedHistory', value: { version: 1, items: history } });
      sync.requestSync();
      snapshot = { ...snapshot, speedHistory: history };
      return history;
    },
    refresh,
    /** 订阅「同步把远端改动落到本地」的事件；返回取消订阅函数。 */
    onSyncApplied(listener) {
      if (typeof listener !== 'function') return () => {};
      syncListeners.add(listener);
      return () => syncListeners.delete(listener);
    },
    startPractice,
    startExam,
    examSummary,
    examStatus,
    skipExamToday,
    resetExamCadence,
    examMaxSkips: EXAM_MAX_SKIPS,
    // 兼容旧调试引用：默认全单元、后台默认模式
    loadReport: async () => ({
      attempts: await new AttemptRepository(adapter).recent(200),
      wordStates: await new StateRepository(adapter).listWordStates(),
      graphemeStates: await adapter.query('graphemeStates', {}),
    }),
  };
}
