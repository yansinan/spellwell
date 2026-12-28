/**
 * @layer input
 * @phase P14
 * @doc §3.2 三层解耦架构
 *
 * 麦克风 → 16kHz 单声道 PCM16LE → 同源 /v2/asr（FunASR 2pass）适配器。
 * 只负责采集、协议、重连与资源释放；不解析字母、不判定对错、不碰 DOM 渲染。
 */

export const VOICE_SAMPLE_RATE = 16000;

const FINALIZE_TIMEOUT_MS = 10000;
const CONNECT_TIMEOUT_MS = 10000;
// FunASR Runtime 冷启动/重启可能需要几十秒；窗口覆盖一次完整重载。
export const VOICE_RECONNECT_DELAYS_MS = Object.freeze([
  1000, 2000, 4000, 8000, 8000, 8000, 8000, 8000, 8000,
]);
const TRANSIENT_ERROR = /runtime backend unavailable|maximum runtime sessions reached/i;
const LEGACY_TRANSIENT_ERROR = /maximum active sessions reached|FunASR engine is not loaded/i;

let turnCounter = 0;

/**
 * @returns {string}
 */
function createTurnId() {
  const random = globalThis.crypto?.randomUUID?.();
  if (random) return random;
  turnCounter += 1;
  return `voice-${Date.now().toString(36)}-${turnCounter.toString(36)}`;
}

/**
 * Float32 样本（-1..1）编码为小端 PCM16。
 * @param {ArrayLike<number>} input
 * @returns {ArrayBuffer}
 */
export function encodePcm16Le(input) {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let index = 0; index < input.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, Number(input[index]) || 0));
    view.setInt16(index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return buffer;
}

/**
 * 同源健康检查；不请求麦克风。
 * @param {{
 *   fetchImpl?: typeof fetch|null,
 *   url?: string,
 *   timeoutMs?: number,
 *   setTimeoutImpl?: typeof setTimeout,
 *   clearTimeoutImpl?: typeof clearTimeout
 * }} [options]
 * @returns {Promise<{ok: boolean, code?: string, status?: string|null, sessions?: number|null, maxSessions?: number|null}>}
 */
export async function checkVoiceHealth({
  fetchImpl = globalThis.fetch ?? null,
  url = '/v2/health',
  timeoutMs = 2500,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
} = {}) {
  if (typeof fetchImpl !== 'function') return { ok: false, code: 'unsupported' };
  const controller = typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null;
  const timer = setTimeoutImpl(() => controller?.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!response?.ok) return { ok: false, code: 'http' };
    const data = await response.json();
    return {
      ok: data?.runtime_available !== false && data?.status === 'ok',
      status: typeof data?.status === 'string' ? data.status : null,
      sessions: Number.isFinite(data?.sessions) ? data.sessions : null,
      maxSessions: Number.isFinite(data?.max_sessions) ? data.max_sessions : null,
    };
  } catch {
    return { ok: false, code: 'network' };
  } finally {
    clearTimeoutImpl(timer);
  }
}

/**
 * @param {unknown} error
 * @returns {'not-allowed'|'audio-capture'|'network'|'unknown'}
 */
function classifyMediaError(error) {
  const name = /** @type {{name?: string}} */ (error)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'not-allowed';
  if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'OverconstrainedError') return 'audio-capture';
  return 'unknown';
}

/**
 * @typedef {{
 *   onState?: (state: string, detail?: Record<string, unknown>) => void,
 *   onFinal?: (event: {text: string, final: boolean, streamId: string}) => void,
 *   onInterim?: (text: string) => void,
 *   onError?: (code: string, message?: string) => void,
 *   mediaDevices?: { getUserMedia?: Function }|null,
 *   AudioContextClass?: any,
 *   WebSocketClass?: any,
 *   location?: {protocol?: string, host?: string}|null,
 *   url?: string|null,
 *   protocol?: 'v2'|'legacy'|'vosk',
 *   language?: string,
 *   grammar?: string[],
 *   fetchImpl?: typeof fetch|null,
 *   setTimeoutImpl?: typeof setTimeout,
 *   clearTimeoutImpl?: typeof clearTimeout,
 *   logger?: {info?: Function, warn?: Function, error?: Function}|null
 * }} VoiceAdapterOptions
 */

export class VoiceAdapter {
  /**
   * @param {VoiceAdapterOptions} [options]
   */
  constructor(options = {}) {
    this.options = options;
    this.mediaDevices = options.mediaDevices ?? globalThis.navigator?.mediaDevices ?? null;
    this.AudioContextClass = options.AudioContextClass
      ?? globalThis.AudioContext
      ?? globalThis.webkitAudioContext
      ?? null;
    this.WebSocketClass = options.WebSocketClass ?? globalThis.WebSocket ?? null;
    this.location = options.location ?? globalThis.location ?? null;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch ?? null;
    this.logger = options.logger ?? null;
    this.protocol = options.protocol === 'legacy'
      ? 'legacy'
      : options.protocol === 'vosk'
        ? 'vosk'
        : 'v2';
    this.language = typeof options.language === 'string' && options.language ? options.language : 'en';
    this.grammar = Array.isArray(options.grammar)
      ? options.grammar.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim().toLowerCase()).slice(0, 96)
      : [];
    this.grammarKey = JSON.stringify(this.grammar);
    // 不直接保存 window.setTimeout 引用：以对象方法调用在部分浏览器会抛 Illegal invocation。
    this.setTimeoutImpl = options.setTimeoutImpl ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
    this.clearTimeoutImpl = options.clearTimeoutImpl ?? ((id) => globalThis.clearTimeout(id));
    this.onState = options.onState ?? null;
    this.onFinal = options.onFinal ?? null;
    this.onInterim = options.onInterim ?? null;
    this.onError = options.onError ?? null;

    this.active = false;
    this.generation = 0;
    this.stopping = false;
    this.stopRequested = false;
    this.streaming = false;
    this.ready = false;
    this.streamId = null;
    this.stream = null;
    this.context = null;
    this.source = null;
    this.processor = null;
    this.mute = null;
    this.socket = null;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.finalizeTimer = null;
    this.stopResolve = null;
    this.stopPromise = null;
    this.pendingConnectReject = null;
    this.pendingConnectResolve = null;
    this.pendingConnectTimeout = null;
    this.legacyStarted = false;
    this.sentAudioBytes = 0;
    this.lastOfflineText = '';
    this.interimText = '';
    this.resamplePosition = 0;
    this.resampleTail = 0;
  }

  /** @param {...unknown} args */
  log(...args) {
    try {
      this.logger?.info?.('[SpellWell voice:adapter]', ...args);
    } catch {
      // 日志不是语音主链路。
    }
  }

  /** @returns {boolean} */
  isSupported() {
    return Boolean(
      this.mediaDevices?.getUserMedia
      && this.AudioContextClass
      && this.WebSocketClass,
    );
  }

  /**
   * 在用户手势内尽早创建/恢复 AudioContext；iOS/Safari 在权限弹窗后可能
   * 拒绝恢复晚创建的音频上下文，因此 WebAudio 需要先由点击“解锁”。
   * @returns {any|null}
   */
  ensureAudioContext() {
    if (this.context && this.context.state !== 'closed') return this.context;
    const Context = this.AudioContextClass;
    if (!Context) return null;
    try {
      this.context = new Context({ sampleRate: VOICE_SAMPLE_RATE, latencyHint: 'interactive' });
    } catch {
      try { this.context = new Context(); } catch { this.context = null; }
    }
    return this.context;
  }

  primeAudio() {
    const context = this.ensureAudioContext();
    if (!context) return;
    if (context.state === 'suspended' && typeof context.resume === 'function') {
      try {
        const resumed = context.resume();
        if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
      } catch {
        // 真正开始采集时 setupAudio 会再次尝试并报告错误。
      }
    }
  }

  /** @returns {string} */
  socketUrl() {
    if (this.options.url) return this.options.url;
    const scheme = this.location?.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = this.location?.host || 'localhost';
    if (this.protocol === 'vosk') return `${scheme}//${host}/vosk/asr`;
    if (this.protocol === 'legacy') {
      return `${scheme}//${host}/asr?language=${encodeURIComponent(this.language)}`;
    }
    return `${scheme}//${host}/v2/asr`;
  }

  /** @param {string} state @param {Record<string, unknown>} [detail] */
  emitState(state, detail = {}) {
    try {
      this.onState?.(state, detail);
    } catch (error) {
      console.warn('[SpellWell] voice state handler failed', error);
    }
  }

  /** @param {string} code @param {string} [message] */
  emitError(code, message) {
    try {
      this.onError?.(code, message);
    } catch (error) {
      console.warn('[SpellWell] voice error handler failed', error);
    }
  }

  /** @param {{text: string, final: boolean, streamId: string}} event */
  emitFinal(event) {
    try {
      this.onFinal?.(event);
    } catch (error) {
      console.warn('[SpellWell] voice final handler failed', error);
    }
  }

  /**
   * 查询同源健康检查。
   * @returns {Promise<{ok: boolean, code?: string}>}
   */
  async health() {
    return checkVoiceHealth({
      fetchImpl: this.fetchImpl,
      url: this.options.healthUrl ?? (this.protocol === 'vosk'
        ? '/vosk/health'
        : this.protocol === 'legacy'
          ? '/health'
          : '/v2/health'),
      setTimeoutImpl: this.setTimeoutImpl,
      clearTimeoutImpl: this.clearTimeoutImpl,
    });
  }

  /**
   * 设置当前题目的 Vosk 受限词表；服务端会始终加入 26 个字母与 [unk]。
   * @param {string[]} grammar
   */
  setGrammar(grammar) {
    const next = Array.isArray(grammar)
      ? grammar
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => item.trim().toLowerCase())
        .slice(0, 96)
      : [];
    const key = JSON.stringify(next);
    if (key === this.grammarKey) return;
    this.grammar = next;
    this.grammarKey = key;
    this.log('grammar', next);
    if (this.protocol === 'vosk' && this.ready && this.socket?.readyState === this.WebSocketClass.OPEN) {
      try {
        this.socket.send(JSON.stringify({ type: 'set_grammar', grammar: next }));
      } catch {
        // 发送失败交给 socket 重连，重连会带上最新 grammar。
      }
    }
  }

  /**
   * 请求麦克风、建立 WebSocket 并开始发送音频。
   * @returns {Promise<void>}
   */
  async start() {
    if (this.active) return;
    if (!this.isSupported()) {
      this.emitError('unsupported', 'microphone capture is not supported');
      throw new Error('voice input is not supported');
    }
    const generation = ++this.generation;
    this.active = true;
    this.stopping = false;
    this.stopRequested = false;
    this.streaming = true;
    this.ready = false;
    this.reconnectAttempts = 0;
    this.sentAudioBytes = 0;
    this.streamId = null;
    this.legacyStarted = false;
    this.lastOfflineText = '';
    this.interimText = '';
    this.emitState('connecting');
    try {
      this.stream = await this.mediaDevices.getUserMedia({
        audio: {
          channelCount: { ideal: 1 },
          sampleRate: { ideal: VOICE_SAMPLE_RATE },
          echoCancellation: true,
          noiseSuppression: true,
        },
        video: false,
      });
      if (generation !== this.generation || !this.active) {
        this.releaseMediaStream();
        return;
      }
      await this.setupAudio(generation);
      if (generation !== this.generation || !this.active) {
        this.releaseAudio();
        return;
      }
      await this.connectSocket(generation, { reconnect: false });
    } catch (error) {
      if (generation !== this.generation) return;
      const code = classifyMediaError(error);
      this.cleanup({ state: 'error', code });
      this.emitError(code, String(error?.message ?? error));
      throw error;
    }
  }

  /**
   * @param {number} generation
   */
  async setupAudio(generation) {
    const context = this.ensureAudioContext();
    if (!context) throw new Error('audio context is not supported');
    if (this.context?.state === 'suspended' && typeof this.context.resume === 'function') {
      try { await this.context.resume(); } catch { /* 用户手势不足时由后续状态处理 */ }
    }
    if (generation !== this.generation || !this.active) return;
    this.resamplePosition = 0;
    this.resampleTail = 0;
    this.source = this.context.createMediaStreamSource(this.stream);
    this.processor = this.context.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (event) => this.handleAudio(event, generation);
    this.source.connect(this.processor);
    this.mute = this.context.createGain();
    this.mute.gain.value = 0;
    this.processor.connect(this.mute);
    this.mute.connect(this.context.destination);
  }

  /**
   * @param {any} event
   * @param {number} generation
   */
  handleAudio(event, generation) {
    if (!this.active || !this.streaming || generation !== this.generation) return;
    if (!this.ready) return;
    if (this.socket?.readyState !== this.WebSocketClass.OPEN) return;
    const input = event?.inputBuffer?.getChannelData?.(0);
    if (!input || input.length === 0) return;
    const sourceRate = Number(this.context?.sampleRate) || VOICE_SAMPLE_RATE;
    const ratio = sourceRate / VOICE_SAMPLE_RATE;
    const output = [];
    let position = this.resamplePosition;
    const sample = (index) => (index < 0 ? this.resampleTail : input[index]);
    while (position < input.length) {
      const index = Math.floor(position);
      const fraction = position - index;
      output.push(
        sample(index) * (1 - fraction)
        + sample(Math.min(index + 1, input.length - 1)) * fraction,
      );
      position += ratio;
    }
    this.resamplePosition = position - input.length;
    this.resampleTail = input[input.length - 1] ?? this.resampleTail;
    if (output.length === 0) return;
    const pcm = encodePcm16Le(output);
    this.sentAudioBytes += pcm.byteLength;
    try {
      this.socket.send(pcm);
    } catch {
      // 发送失败交给 socket close/error 处理重连。
    }
  }

  /**
   * @param {string} streamId
   */
  sendConfig(streamId) {
    if (this.socket?.readyState !== this.WebSocketClass.OPEN) return;
    this.socket.send(JSON.stringify({
      mode: '2pass',
      wav_name: streamId,
      wav_format: 'pcm',
      is_speaking: true,
      audio_fs: VOICE_SAMPLE_RATE,
      chunk_size: [5, 10, 5],
      itn: false,
    }));
  }

  /**
   * @param {number} generation
   * @param {{reconnect?: boolean}} [options]
   * @returns {Promise<void>}
   */
  connectSocket(generation, { reconnect = false } = {}) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (fn, value) => {
        if (settled) return;
        settled = true;
        if (this.pendingConnectReject === rejectPending) this.pendingConnectReject = null;
        if (this.pendingConnectResolve === resolvePending) this.pendingConnectResolve = null;
        if (this.pendingConnectTimeout) {
          this.clearTimeoutImpl(this.pendingConnectTimeout);
          this.pendingConnectTimeout = null;
        }
        fn(value);
      };
      const rejectPending = (error) => settle(reject, error);
      const resolvePending = () => settle(resolve);
      this.pendingConnectReject = rejectPending;
      this.pendingConnectResolve = resolvePending;
      let socket;
      try {
        socket = new this.WebSocketClass(this.socketUrl());
      } catch (error) {
        settle(reject, error);
        this.handleSocketLoss(generation, null, reconnect);
        return;
      }
      this.socket = socket;
      const timeout = this.setTimeoutImpl(() => {
        if (generation !== this.generation || this.socket !== socket) return;
        try { socket.close(); } catch { /* ignore */ }
        this.handleSocketLoss(generation, socket, reconnect);
        settle(reject, new Error('voice connection timeout'));
      }, CONNECT_TIMEOUT_MS);
      this.pendingConnectTimeout = timeout;

      socket.onopen = () => {
        if (generation !== this.generation || this.socket !== socket) return;
        if (reconnect) {
          this.streamId = createTurnId();
          this.lastOfflineText = '';
          this.interimText = '';
        } else if (!this.streamId) {
          this.streamId = createTurnId();
        }
        if (this.protocol === 'legacy' || this.protocol === 'vosk') {
          // 旧 /asr 协议：连接后先发 start，收到 started 前不发送音频。
          this.ready = false;
          this.legacyStarted = false;
          try {
            socket.send(JSON.stringify(this.protocol === 'vosk'
              ? { type: 'start', stream_id: this.streamId, grammar: this.grammar }
              : { type: 'start', stream_id: this.streamId }));
          } catch (error) {
            console.warn('[SpellWell] voice start message failed', error);
            settle(reject, error);
            this.handleSocketLoss(generation, socket, reconnect);
          }
          return;
        }
        this.clearTimeoutImpl(timeout);
        this.ready = true;
        this.reconnectAttempts = 0;
        this.sendConfig(this.streamId);
        this.emitState('listening');
        resolvePending();
      };
      socket.onmessage = (message) => this.handleSocketMessage(generation, socket, message);
      socket.onerror = () => {
        this.clearTimeoutImpl(timeout);
        this.handleSocketLoss(generation, socket, reconnect);
        settle(reject, new Error('voice connection failed'));
      };
      socket.onclose = () => {
        this.clearTimeoutImpl(timeout);
        this.handleSocketLoss(generation, socket, reconnect);
        settle(reject, new Error('voice connection closed'));
      };
    });
  }

  /**
   * @param {number} generation
   * @param {any} socket
   * @param {any} message
   */
  handleSocketMessage(generation, socket, message) {
    if (generation !== this.generation || this.socket !== socket) return;
    let event;
    try {
      event = JSON.parse(message.data);
    } catch {
      return;
    }
    if (!event || typeof event !== 'object') return;
    const summary = { type: event.type, mode: event.mode };
    if (typeof event.text === 'string') summary.text = event.text;
    if (event.is_final === true || event.is_end === true) summary.is_final = true;
    if (typeof event.start_ms === 'number') summary.start_ms = event.start_ms;
    if (typeof event.end_ms === 'number') summary.end_ms = event.end_ms;
    this.log('recv', summary);
    if (event.type === 'error') {
      const text = String(event.message ?? 'voice recognition failed');
      this.log('error', text);
      const transient = TRANSIENT_ERROR.test(text)
        || (this.protocol === 'legacy' && LEGACY_TRANSIENT_ERROR.test(text))
        || (this.protocol === 'vosk' && /maximum active sessions reached|vosk model is not loaded/i.test(text));
      if (transient) {
        try { socket.close(); } catch { /* ignore */ }
        return;
      }
      this.fail('server', text);
      return;
    }
    if (this.protocol === 'legacy') {
      this.handleLegacyMessage(event);
      return;
    }
    if (this.protocol === 'vosk') {
      this.handleVoskMessage(event);
      return;
    }
    if (event.wav_name && this.streamId && event.wav_name !== this.streamId) return;
    const mode = String(event.mode ?? '');
    const text = typeof event.text === 'string' ? event.text : '';
    const isFinal = event.is_final === true || event.is_end === true;

    if (mode.endsWith('online') || mode === 'online') {
      if (!text) return;
      this.interimText = `${this.interimText}${text}`.slice(-600);
      this.log('interim', this.interimText);
      try { this.onInterim?.(this.interimText); } catch { /* ignore */ }
      return;
    }
    if (mode.endsWith('offline') || mode === 'offline') {
      this.interimText = '';
      if (text) {
        if (isFinal && text === this.lastOfflineText) {
          // 输入结束后对最后一句的重复修正不重复提交。
        } else {
          this.lastOfflineText = text;
          this.log('final', text, isFinal);
          this.emitFinal({ text, final: isFinal, streamId: this.streamId ?? '' });
        }
      }
      if (isFinal) this.handleRuntimeFinal();
      return;
    }
    if (isFinal) {
      this.interimText = '';
      if (text) {
        this.log('final', text, true);
        this.emitFinal({ text, final: true, streamId: this.streamId ?? '' });
      }
      this.handleRuntimeFinal();
    }
  }

  /**
   * 旧 /asr 协议：ready → started → 音频 → final* → stopped。
   * @param {Record<string, any>} event
   */
  handleLegacyMessage(event) {
    const type = String(event.type ?? '');
    if (type === 'started') {
      this.legacyStarted = true;
      this.ready = true;
      this.reconnectAttempts = 0;
      this.log('started', this.streamId);
      this.emitState('listening');
      this.pendingConnectResolve?.();
      return;
    }
    if (type === 'final') {
      const text = typeof event.text === 'string' ? event.text : '';
      if (!text) return;
      this.lastOfflineText = text;
      this.log('final', text, true);
      this.emitFinal({ text, final: true, streamId: this.streamId ?? '' });
      return;
    }
    if (type === 'stopped') {
      if (this.stopping) this.finishStop('stopped');
      return;
    }
    // ready / vad-start / vad-end / reset / pong 由状态/日志层使用，适配器无需处理。
  }

  /**
   * Vosk 受限词表协议：ready → start(grammar) → started → partial* → final* → stopped。
   * partial 是流式过程文本，final 是一次 VAD 结束后的稳定结果。
   * @param {Record<string, any>} event
   */
  handleVoskMessage(event) {
    const type = String(event.type ?? '');
    if (type === 'started') {
      this.legacyStarted = true;
      this.ready = true;
      this.reconnectAttempts = 0;
      this.log('started', this.streamId, { grammarWords: this.grammar.length });
      this.emitState('listening');
      this.pendingConnectResolve?.();
      return;
    }
    if (type === 'partial') {
      const text = typeof event.text === 'string' ? event.text : '';
      if (!text) return;
      this.interimText = text;
      this.log('interim', text);
      try { this.onInterim?.(text); } catch { /* ignore */ }
      return;
    }
    if (type === 'final') {
      const text = typeof event.text === 'string' ? event.text : '';
      if (!text) return;
      this.lastOfflineText = text;
      this.interimText = '';
      this.log('final', text, true);
      this.emitFinal({ text, final: true, streamId: this.streamId ?? '' });
      return;
    }
    if (type === 'stopped') {
      if (this.stopping) this.finishStop('stopped');
      return;
    }
    // ready / grammar / pong 无需处理。
  }

  handleRuntimeFinal() {
    if (this.stopping) this.finishStop('final');
  }

  /**
   * @param {number} generation
   * @param {any} socket
   * @param {boolean} reconnect
   */
  handleSocketLoss(generation, socket, reconnect) {
    if (generation !== this.generation) return;
    if (socket !== null && this.socket !== socket) return;
    this.socket = null;
    if (this.stopRequested || this.stopping) {
      this.finishStop('closed');
      return;
    }
    if (!this.active) return;
    // 初次连接失败由 start() 的 catch 统一清理并抛出；这里只处理已连接后的掉线。
    if (!reconnect && !this.ready) return;
    this.ready = false;
    this.scheduleReconnect(generation);
  }

  /**
   * @param {number} generation
   */
  scheduleReconnect(generation) {
    if (this.reconnectTimer) return;
    if (!this.active || this.stopRequested) return;
    if (this.reconnectAttempts >= VOICE_RECONNECT_DELAYS_MS.length) {
      this.fail('network', 'voice service unavailable');
      return;
    }
    const delay = VOICE_RECONNECT_DELAYS_MS[this.reconnectAttempts];
    this.reconnectAttempts += 1;
    this.emitState('retrying', { attempt: this.reconnectAttempts, delay });
    this.emitError('network', 'voice connection lost');
    this.reconnectTimer = this.setTimeoutImpl(() => {
      this.reconnectTimer = null;
      if (!this.active || this.stopRequested || generation !== this.generation) return;
      this.connectSocket(generation, { reconnect: true }).catch(() => {});
    }, delay);
  }

  /** 暂停发送音频（朗读/TTS 期间），保留连接。 */
  pause() {
    this.streaming = false;
  }

  /** 恢复发送音频。 */
  resume() {
    if (this.active && !this.stopRequested) this.streaming = true;
  }

  /**
   * 停止采集并等待最后的结果；最多 10 秒后强制释放。
   * @returns {Promise<void>}
   */
  stop() {
    if (!this.active) return Promise.resolve();
    if (this.stopPromise) return this.stopPromise;
    this.stopRequested = true;
    this.streaming = false;
    this.releaseAudio();
    this.stopPromise = new Promise((resolve) => {
      this.stopResolve = resolve;
    });
    const socket = this.socket;
    const open = socket?.readyState === this.WebSocketClass.OPEN;
    const canWait = this.protocol === 'legacy' || this.protocol === 'vosk'
      ? open && this.legacyStarted && !this.stopping
      : open && this.sentAudioBytes > 0 && !this.stopping;
    if (!canWait) {
      this.finishStop('stopped');
      return this.stopPromise;
    }
    this.stopping = true;
    this.emitState('stopping');
    try {
      if (this.protocol === 'legacy' || this.protocol === 'vosk') {
        socket.send(JSON.stringify({ type: 'stop', stream_id: this.streamId }));
      } else {
        socket.send(JSON.stringify({ is_speaking: false, is_end: true }));
      }
    } catch {
      this.finishStop('send-failed');
      return this.stopPromise;
    }
    this.finalizeTimer = this.setTimeoutImpl(() => this.finishStop('timeout'), FINALIZE_TIMEOUT_MS);
    return this.stopPromise;
  }

  /**
   * @param {string} reason
   */
  finishStop(reason) {
    if (!this.active) {
      this.resolveStop();
      return;
    }
    this.clearTimeoutImpl(this.finalizeTimer);
    this.finalizeTimer = null;
    this.cleanup({ state: 'off', reason });
    this.resolveStop();
  }

  resolveStop() {
    const resolve = this.stopResolve;
    this.stopResolve = null;
    this.stopPromise = null;
    resolve?.();
  }

  /** 立即中止（不等待最终识别结果）。 */
  abort() {
    if (!this.active) return;
    this.stopRequested = true;
    this.cleanup({ state: 'off', reason: 'aborted' });
    this.resolveStop();
  }

  /**
   * @param {string} code
   * @param {string} [message]
   */
  fail(code, message) {
    if (!this.active) return;
    this.emitError(code, message);
    this.cleanup({ state: 'error', code });
    this.resolveStop();
  }

  /**
   * @param {{state?: string, code?: string, reason?: string}} [options]
   */
  cleanup({ state = 'off', code = undefined, reason = undefined } = {}) {
    this.generation += 1;
    this.active = false;
    this.ready = false;
    this.streaming = false;
    this.stopping = false;
    this.stopRequested = false;
    this.legacyStarted = false;
    this.interimText = '';
    this.reconnectAttempts = 0;
    this.clearTimeoutImpl(this.finalizeTimer);
    this.finalizeTimer = null;
    this.clearTimeoutImpl(this.reconnectTimer);
    this.reconnectTimer = null;
    this.pendingConnectReject?.(new Error('voice stopped'));
    this.pendingConnectReject = null;
    this.pendingConnectResolve = null;
    if (this.pendingConnectTimeout) {
      this.clearTimeoutImpl(this.pendingConnectTimeout);
      this.pendingConnectTimeout = null;
    }
    this.closeSocket();
    this.releaseAudio();
    this.emitState(state, { ...(code ? { code } : {}), ...(reason ? { reason } : {}) });
  }

  closeSocket() {
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    try { socket.close(); } catch { /* ignore */ }
  }

  releaseMediaStream() {
    try {
      this.stream?.getTracks?.().forEach((track) => track.stop());
    } catch { /* ignore */ }
    this.stream = null;
  }

  releaseAudio() {
    this.releaseMediaStream();
    if (this.processor) this.processor.onaudioprocess = null;
    try { this.source?.disconnect?.(); } catch { /* ignore */ }
    try { this.processor?.disconnect?.(); } catch { /* ignore */ }
    try { this.mute?.disconnect?.(); } catch { /* ignore */ }
    const context = this.context;
    this.context = null;
    if (context && context.state !== 'closed' && typeof context.close === 'function') {
      try {
        const closing = context.close();
        if (closing && typeof closing.catch === 'function') closing.catch(() => {});
      } catch { /* ignore */ }
    }
    this.source = null;
    this.processor = null;
    this.mute = null;
  }
}
