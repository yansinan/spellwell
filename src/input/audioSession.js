/**
 * @layer input
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 *
 * 整场练习共享一个 AudioContext：麦克风采集（VoiceAdapter）和单词 TTS 播放
 * （speech.js）使用同一媒体上下文，避免 iOS 上 HTMLAudioElement/speechSynthesis
 * 来回切换导致音频会话/权限混乱。必须在用户手势的同步调用栈里调用 unlock()。
 */

export const AUDIO_CONSTRAINTS = {
  audio: {
    channelCount: { ideal: 1 },
    sampleRate: { ideal: 16000 },
    echoCancellation: true,
    noiseSuppression: true,
  },
  video: false,
};

/**
 * @param {{
 *   AudioContextClass?: any,
 *   mediaDevices?: any
 * }} [options]
 */
export function createAudioSession({
  AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null,
  mediaDevices = globalThis.navigator?.mediaDevices ?? null,
} = {}) {
  let context = null;

  const ensureContext = () => {
    if (context && context.state !== 'closed') return context;
    if (!AudioContextClass) return null;
    try {
      context = new AudioContextClass({ sampleRate: 16000, latencyHint: 'interactive' });
    } catch {
      try { context = new AudioContextClass(); } catch { context = null; }
    }
    return context;
  };

  /** Resume the shared context; caller should be inside/after a user gesture. */
  const resume = async () => {
    const ctx = ensureContext();
    if (!ctx) return null;
    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      try { await ctx.resume(); } catch { /* ignore */ }
    }
    return ctx;
  };

  /**
   * 同步解锁：创建/resume AudioContext，并播放一个 1 sample 静音 buffer。
   * iOS Safari 需要手势内真正启动一次音频源才会把 context 置为 running。
   */
  const unlock = () => {
    const ctx = ensureContext();
    if (!ctx) return null;
    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      try {
        const resumed = ctx.resume();
        if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
      } catch { /* ignore */ }
    }
    try {
      const buffer = ctx.createBuffer(1, 1, 8000);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch { /* ignore */ }
    return ctx;
  };

  /** Ask for microphone permission inside a gesture; release tracks immediately. */
  const primeMicrophone = async () => {
    if (!mediaDevices?.getUserMedia) return false;
    const stream = await mediaDevices.getUserMedia(AUDIO_CONSTRAINTS);
    try { stream?.getTracks?.().forEach((track) => track.stop()); } catch { /* ignore */ }
    return true;
  };

  const close = () => {
    const ctx = context;
    context = null;
    if (ctx && ctx.state !== 'closed' && typeof ctx.close === 'function') {
      try {
        const closing = ctx.close();
        if (closing && typeof closing.catch === 'function') closing.catch(() => {});
      } catch { /* ignore */ }
    }
  };

  return {
    ensureContext,
    getContext: () => context,
    resume,
    unlock,
    primeMicrophone,
    close,
  };
}

/** App-wide session used by PracticeScreen/SetupScreen (unlocked by user gestures). */
export const sharedAudioSession = createAudioSession();
