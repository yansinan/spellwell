/**
 * @layer ui
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 *
 * 语音开关状态机：连接、聆听、识别结束、重试、错误、缓存与提示音。
 * 只协调语音 VoiceAdapter 与 UI；不解析答案、不判定、不写学习状态。
 */

import { VoiceAdapter } from '../input/VoiceAdapter.js';

export const VOICE_STORAGE_KEY = 'spellwell.voice.enabled';
export const VOICE_HEARD_MS = 700;
// 朗读结束后继续屏蔽 ASR，丢弃扬声器尾音/音频管线延迟与在途结果。
export const VOICE_SPEECH_GUARD_MS = 300;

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
 *   createAdapter?: ((handlers: Record<string, Function>) => any)|null,
 *   onTranscript?: ((text: string, event?: any) => void)|null,
 *   onPartial?: ((text: string, event?: {source?: string}) => void)|null,
 *   onStateChange?: ((state: {status: string, enabled: boolean, label: string, supported: boolean}) => void)|null,
 *   onLevel?: ((level: number) => void)|null,
 *   documentRef?: { visibilityState?: string, addEventListener?: Function, removeEventListener?: Function }|null,
 *   windowRef?: { addEventListener?: Function, removeEventListener?: Function }|null,
 *   storageKey?: string,
 *   setTimeoutImpl?: typeof setTimeout,
 *   clearTimeoutImpl?: typeof clearTimeout,
 *   logger?: {info?: Function, warn?: Function, error?: Function}|null,
 *   backend?: 'vosk'|'moonshine'|'ensemble',
 *   audioSession?: any
 * }} [options]
 */
export function createVoiceController({
  storage = defaultStorage(),
  sound = null,
  createAdapter = null,
  onTranscript = null,
  onPartial = null,
  onStateChange = null,
  onLevel = null,
  documentRef = typeof document !== 'undefined' ? document : null,
  windowRef = typeof window !== 'undefined' ? window : null,
  storageKey = VOICE_STORAGE_KEY,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  logger = globalThis.console ?? null,
  backend = 'ensemble',
  audioSession = null,
} = {}) {
  let adapter = null;
  let status = 'off';
  let enabled = false;
  let supported = true;
  let serviceAvailable = true;
  let disposed = false;
  let speechActive = false;
  let speechGuard = false;
  let speechGuardTimer = null;
  let inputPaused = false;
  let heardTimer = null;
  let lifecycleAttached = false;
  let lastError = null;
  let grammarWords = [];
  let lastLevel = 0;

  const log = (...args) => {
    try {
      logger?.info?.('[SpellWell voice]', ...args);
    } catch {
      // 日志失败不影响语音控制。
    }
  };

  const ensureAdapter = () => {
    if (adapter) return adapter;
    const handlers = {
      onState: (state) => handleAdapterState(state),
      onFinal: (event) => handleFinal(event),
      onInterim: (text, event) => handleInterim(text, event),
      onError: (code, message) => {
        lastError = { code, message };
        if (code === 'network' || code === 'server') updateAvailability(false);
      },
      onLevel: (level) => {
        lastLevel = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
        try { onLevel?.(lastLevel); } catch { /* ignore */ }
      },
    };
    adapter = typeof createAdapter === 'function'
      ? createAdapter(handlers)
      : new VoiceAdapter({ ...handlers, logger, backend, audioSession });
    if (typeof adapter?.isSupported === 'function') supported = Boolean(adapter.isSupported());
    return adapter;
  };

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
        available: serviceAvailable,
      });
    } catch (error) {
      console.warn('[SpellWell] voice state handler failed', error);
    }
  };

  const updateAvailability = (ok) => {
    const next = Boolean(ok);
    if (serviceAvailable === next) return;
    serviceAvailable = next;
    log('availability', serviceAvailable);
    notify();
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

  const clearSpeechGuard = () => {
    if (speechGuardTimer !== null) clearTimeoutImpl(speechGuardTimer);
    speechGuardTimer = null;
    speechGuard = false;
  };

  const armSpeechGuard = () => {
    if (speechGuardTimer !== null) clearTimeoutImpl(speechGuardTimer);
    speechGuard = true;
    speechGuardTimer = setTimeoutImpl(() => {
      speechGuardTimer = null;
      speechGuard = false;
      applyInputGate();
    }, VOICE_SPEECH_GUARD_MS);
  };

  const handleAdapterState = (next) => {
    if (disposed) return;
    if (next === 'connecting') {
      setStatus('connecting');
      return;
    }
    if (next === 'listening') {
      updateAvailability(true);
      if (speechActive || speechGuard || inputPaused) adapter?.pause?.();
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

  const handleInterim = (text, event) => {
    if (disposed || speechActive || speechGuard || inputPaused) return;
    log('interim', text);
    try {
      onPartial?.(text, event);
    } catch (error) {
      console.error('[SpellWell] voice partial handler failed', error);
    }
  };

  const handleFinal = (event) => {
    if (disposed || speechActive || speechGuard || inputPaused) return;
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
    const current = ensureAdapter();
    if (current.active) return;
    clearHeardTimer();
    setStatus('connecting');
    try {
      const health = typeof current.health === 'function' ? await current.health() : { ok: true };
      log('health', health);
      updateAvailability(Boolean(health?.ok));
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
      if (speechActive || speechGuard || inputPaused) current.pause?.();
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
    ensureAdapter().primeAudio?.();
    enabled = true;
    writePreference(true);
    await begin();
  };

  const disable = async () => {
    if (disposed) return;
    enabled = false;
    writePreference(false);
    clearHeardTimer();
    clearSpeechGuard();
    if (status !== 'off') setStatus('off');
    if (adapter?.active) {
      try {
        await adapter.stop();
      } catch {
        // 停止失败时下一次 init/start 会重新建立会话。
      }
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
    clearSpeechGuard();
    if (adapter?.active) adapter.abort?.();
    if (status !== 'off') setStatus('off');
  };

  const resume = () => {
    if (disposed || !enabled || !supported) return;
    if (adapter?.active) return;
    void begin();
  };

  const applyInputGate = () => {
    if (!adapter) return;
    if (speechActive || speechGuard || inputPaused) adapter.pause?.();
    else if (adapter.active && !adapter.stopping) adapter.resume?.();
  };

  const handleSpeechSpeaking = (speaking) => {
    speechActive = Boolean(speaking);
    if (speechActive) clearSpeechGuard();
    else armSpeechGuard();
    applyInputGate();
  };

  /** Explicitly mute microphone input while keeping connection alive. */
  const setInputPaused = (paused) => {
    inputPaused = Boolean(paused);
    applyInputGate();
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
      serviceAvailable = false;
      setStatus('unavailable');
      return;
    }
    if (enabled) void begin();
    else {
      notify();
      void checkAvailability();
    }
  };

  const checkAvailability = async () => {
    if (disposed) return serviceAvailable;
    if (!supported) {
      updateAvailability(false);
      return false;
    }
    const current = ensureAdapter();
    let ok = false;
    try {
      const health = typeof current?.health === 'function' ? await current.health() : { ok: true };
      ok = Boolean(health?.ok);
    } catch {
      ok = false;
    }
    if (disposed) return serviceAvailable;
    log('availability-check', ok);
    updateAvailability(ok);
    return ok;
  };

  const destroy = () => {
    if (disposed) return;
    disposed = true;
    clearHeardTimer();
    clearSpeechGuard();
    detachLifecycle();
    const current = adapter;
    adapter = null;
    if (current?.active) {
      try { current.abort?.(); } catch { /* ignore */ }
    } else {
      try { current?.releaseAudio?.(); } catch { /* ignore */ }
    }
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
    handleSpeechSpeaking,
    setInputPaused,
    checkAvailability,
    setGrammar,
    get status() { return status; },
    get enabled() { return enabled; },
    get supported() { return supported; },
    get available() { return serviceAvailable; },
    get label() { return voiceStatusLabel(status); },
    get level() { return lastLevel; },
    get lastError() { return lastError; },
  };
}
