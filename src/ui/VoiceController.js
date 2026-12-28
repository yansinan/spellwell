/**
 * @layer ui
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 *
 * 语音开关状态机：连接、聆听、识别结束、重试、错误、缓存与提示音。
 * 只协调 VoiceAdapter 与 UI；不解析答案、不判定、不写学习状态。
 */

import { VoiceAdapter } from '../input/VoiceAdapter.js';

export const VOICE_STORAGE_KEY = 'spellwell.voice.enabled';
export const VOICE_HEARD_MS = 700;

const VOICE_LABELS = Object.freeze({
  off: 'Voice off',
  connecting: 'Connecting',
  listening: 'Listening',
  heard: 'Heard',
  retrying: 'Retry',
  error: 'Voice error',
  unavailable: 'Voice off',
});

/**
 * @param {string} status
 * @returns {string}
 */
export function voiceStatusLabel(status) {
  return VOICE_LABELS[status] ?? VOICE_LABELS.off;
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * @param {{
 *   storage?: Storage|null,
 *   sound?: { listenStart?: () => void, listenEnd?: () => void }|null,
 *   protocol?: 'legacy'|'v2'|'vosk',
 *   fallbackProtocol?: 'legacy'|'v2'|'vosk'|null,
 *   language?: string,
 *   createAdapter?: ((handlers: Record<string, Function>) => any)|null,
 *   onTranscript?: ((text: string, event?: any) => void)|null,
 *   onStateChange?: ((state: {status: string, enabled: boolean, label: string, supported: boolean}) => void)|null,
 *   documentRef?: { visibilityState?: string, addEventListener?: Function, removeEventListener?: Function }|null,
 *   windowRef?: { addEventListener?: Function, removeEventListener?: Function }|null,
 *   storageKey?: string,
 *   setTimeoutImpl?: typeof setTimeout,
 *   clearTimeoutImpl?: typeof clearTimeout,
 *   logger?: {info?: Function, warn?: Function, error?: Function}|null
 * }} [options]
 */
export function createVoiceController({
  storage = defaultStorage(),
  sound = null,
  protocol = 'vosk',
  fallbackProtocol = 'legacy',
  language = 'en',
  createAdapter = null,
  onTranscript = null,
  onStateChange = null,
  documentRef = typeof document !== 'undefined' ? document : null,
  windowRef = typeof window !== 'undefined' ? window : null,
  storageKey = VOICE_STORAGE_KEY,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  logger = globalThis.console ?? null,
} = {}) {
  let adapter = null;
  let activeProtocol = protocol;
  const adapterPool = new Map();
  let status = 'off';
  let enabled = false;
  let supported = true;
  let disposed = false;
  let speechActive = false;
  let heardTimer = null;
  let lifecycleAttached = false;
  let lastError = null;

  const log = (...args) => {
    try {
      logger?.info?.('[SpellWell voice]', ...args);
    } catch {
      // 日志失败不影响语音控制。
    }
  };

  const buildAdapter = (protocolName) => {
    if (typeof createAdapter === 'function') {
      return createAdapter({
        onState: (state) => handleAdapterState(state),
        onFinal: (event) => handleFinal(event),
        onInterim: (text) => handleInterim(text),
        onError: (code, message) => { lastError = { code, message }; },
      }, protocolName);
    }
    const useLegacy = protocolName === 'legacy';
    const useVosk = protocolName === 'vosk';
    return new VoiceAdapter({
      protocol: useVosk ? 'vosk' : useLegacy ? 'legacy' : 'v2',
      language,
      healthUrl: useVosk ? '/vosk/health' : useLegacy ? '/health' : '/v2/health',
      logger,
      onState: (state) => handleAdapterState(state),
      onFinal: (event) => handleFinal(event),
      onInterim: (text) => handleInterim(text),
      onError: (code, message) => { lastError = { code, message }; },
    });
  };

  const adapterFor = (protocolName) => {
    let next = adapterPool.get(protocolName);
    if (!next) {
      next = buildAdapter(protocolName);
      adapterPool.set(protocolName, next);
      if (typeof next?.isSupported === 'function') supported = Boolean(next.isSupported());
    }
    return next;
  };

  const activateAdapter = (protocolName) => {
    const next = adapterFor(protocolName);
    if (adapter && adapter !== next) {
      if (adapter.active) {
        try { adapter.abort?.(); } catch { /* ignore */ }
      } else {
        try { adapter.releaseAudio?.(); } catch { /* ignore */ }
      }
    }
    adapter = next;
    activeProtocol = protocolName;
    return adapter;
  };

  const ensureAdapter = () => adapter ?? activateAdapter(activeProtocol);

  let grammarWords = [];
  const setGrammar = (words) => {
    const next = Array.isArray(words)
      ? words
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => item.trim().toLowerCase())
        .slice(0, 96)
      : [];
    if (JSON.stringify(next) === JSON.stringify(grammarWords)) return;
    grammarWords = next;
    adapter?.setGrammar?.(grammarWords);
  };

  const readPreference = () => {
    try {
      return storage?.getItem?.(storageKey) === '1';
    } catch {
      return false;
    }
  };

  const writePreference = (value) => {
    try {
      storage?.setItem?.(storageKey, value ? '1' : '0');
    } catch {
      // 隐私模式/配额失败时只在本次会话内使用内存状态。
    }
  };

  const notify = () => {
    if (disposed) return;
    try {
      onStateChange?.({
        status,
        enabled,
        label: voiceStatusLabel(status),
        supported,
      });
    } catch (error) {
      console.warn('[SpellWell] voice state handler failed', error);
    }
  };

  const setStatus = (next) => {
    if (status === next) return;
    status = next;
    log('state', status, { enabled, supported });
    notify();
  };

  const clearHeardTimer = () => {
    if (heardTimer) clearTimeoutImpl(heardTimer);
    heardTimer = null;
  };

  const handleAdapterState = (next) => {
    if (disposed) return;
    if (next === 'connecting') {
      setStatus('connecting');
      return;
    }
    if (next === 'listening') {
      if (speechActive) adapter?.pause?.();
      setStatus('listening');
      sound?.listenStart?.();
      return;
    }
    if (next === 'retrying') {
      setStatus('retrying');
      return;
    }
    if (next === 'error') {
      setStatus('error');
      return;
    }
    if (next === 'off') {
      if (status !== 'off') setStatus('off');
    }
  };

  const handleInterim = (text) => {
    if (disposed) return;
    log('interim', text);
  };

  const handleFinal = (event) => {
    if (disposed) return;
    const text = typeof event?.text === 'string' ? event.text : '';
    if (text) {
      log('final', text, { active: adapter?.active, ready: adapter?.ready });
      try {
        onTranscript?.(text, event);
      } catch (error) {
        console.error('[SpellWell] voice transcript handler failed', error);
      }
    }
    const active = status === 'listening' || status === 'heard' || status === 'connecting';
    if (!active || !enabled) return;
    sound?.listenEnd?.();
    setStatus('heard');
    clearHeardTimer();
    heardTimer = setTimeoutImpl(() => {
      heardTimer = null;
      if (disposed || status !== 'heard') return;
      if (!adapter?.active) {
        setStatus('off');
        return;
      }
      setStatus(adapter.ready ? 'listening' : 'connecting');
    }, VOICE_HEARD_MS);
  };

  const begin = async () => {
    if (disposed || !enabled || !supported) return;
    let current = ensureAdapter();
    if (current.active) return;
    clearHeardTimer();
    setStatus('connecting');
    try {
      let health = typeof current.health === 'function' ? await current.health() : { ok: true };
      log('health', activeProtocol, health);
      if (!health?.ok && fallbackProtocol && activeProtocol !== fallbackProtocol) {
        log('fallback', activeProtocol, '->', fallbackProtocol);
        current = activateAdapter(fallbackProtocol);
        health = typeof current.health === 'function' ? await current.health() : { ok: true };
        log('health', fallbackProtocol, health);
      }
      if (disposed || !enabled) {
        if (!enabled) setStatus('off');
        return;
      }
      if (!health?.ok) {
        setStatus('error');
        return;
      }
      current.setGrammar?.(grammarWords);
      await current.start();
    } catch {
      if (!enabled) {
        setStatus('off');
        return;
      }
      if (status !== 'error' && status !== 'off') setStatus('error');
    }
  };

  const enable = async () => {
    if (disposed) return;
    if (!supported) {
      setStatus('unavailable');
      return;
    }
    // 必须在 await 之前调用：iOS/Safari 要求 AudioContext 在点击手势内解锁。
    adapterFor(protocol).primeAudio?.();
    if (fallbackProtocol && fallbackProtocol !== protocol) {
      adapterFor(fallbackProtocol).primeAudio?.();
    }
    enabled = true;
    writePreference(true);
    await begin();
  };

  const disable = async () => {
    if (disposed) return;
    enabled = false;
    writePreference(false);
    clearHeardTimer();
    if (status !== 'off') setStatus('off');
    const current = adapter;
    if (current?.active) {
      try {
        await current.stop();
      } catch {
        // 停止失败时下一次 init/start 会重新建立会话。
      }
    }
    // 下一次开启重新优先尝试主协议（例如 Vosk），不要永久停留在 fallback。
    if (protocol !== activeProtocol) {
      const primary = adapterFor(protocol);
      adapter = primary;
      activeProtocol = protocol;
    }
  };

  const toggle = async () => {
    if (disposed) return;
    if (!supported) {
      setStatus('unavailable');
      return;
    }
    if (enabled) await disable();
    else await enable();
  };

  const suspend = () => {
    clearHeardTimer();
    if (adapter?.active) adapter.abort?.();
    if (status !== 'off') setStatus('off');
  };

  const resume = () => {
    if (disposed || !enabled || !supported) return;
    if (adapter?.active) return;
    void begin();
  };

  const handleSpeechSpeaking = (speaking) => {
    speechActive = Boolean(speaking);
    if (!adapter) return;
    if (speechActive) adapter.pause?.();
    else if (adapter.active && !adapter.stopping) adapter.resume?.();
  };

  const onVisibilityChange = () => {
    if (!documentRef) return;
    if (documentRef.visibilityState === 'hidden') suspend();
    else if (documentRef.visibilityState === 'visible') resume();
  };
  const onPageHide = () => suspend();
  const onPageShow = () => resume();

  const attachLifecycle = () => {
    if (lifecycleAttached) return;
    lifecycleAttached = true;
    try { documentRef?.addEventListener?.('visibilitychange', onVisibilityChange); } catch { /* ignore */ }
    try { windowRef?.addEventListener?.('pagehide', onPageHide); } catch { /* ignore */ }
    try { windowRef?.addEventListener?.('pageshow', onPageShow); } catch { /* ignore */ }
  };

  const detachLifecycle = () => {
    if (!lifecycleAttached) return;
    lifecycleAttached = false;
    try { documentRef?.removeEventListener?.('visibilitychange', onVisibilityChange); } catch { /* ignore */ }
    try { windowRef?.removeEventListener?.('pagehide', onPageHide); } catch { /* ignore */ }
    try { windowRef?.removeEventListener?.('pageshow', onPageShow); } catch { /* ignore */ }
  };

  const init = () => {
    if (disposed) return;
    const current = ensureAdapter();
    if (typeof current?.isSupported === 'function') supported = Boolean(current.isSupported());
    attachLifecycle();
    enabled = readPreference();
    if (!supported) {
      setStatus('unavailable');
      return;
    }
    if (enabled) void begin();
    else notify();
  };

  const destroy = () => {
    if (disposed) return;
    disposed = true;
    clearHeardTimer();
    detachLifecycle();
    for (const current of adapterPool.values()) {
      if (current?.active) {
        try { current.abort?.(); } catch { /* ignore */ }
      } else {
        try { current.releaseAudio?.(); } catch { /* ignore */ }
      }
    }
    adapterPool.clear();
    adapter = null;
    activeProtocol = protocol;
    status = 'off';
  };

  return {
    init,
    toggle,
    enable,
    disable,
    suspend,
    resume,
    destroy,
    setGrammar,
    handleSpeechSpeaking,
    get status() { return status; },
    get enabled() { return enabled; },
    get supported() { return supported; },
    get label() { return voiceStatusLabel(status); },
    get lastError() { return lastError; },
  };
}
