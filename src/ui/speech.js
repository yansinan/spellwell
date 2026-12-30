/**
 * @layer ui
 * @phase P12
 * @doc §2.1 孩子端（学习模块）
 *
 * 单词优先用共享 AudioContext 播放缓存 mp3（/tts/word，Web Audio decode +
 * AudioBufferSourceNode）；失败时回退原生 Web Speech API。句子/字母用原生
 * speechSynthesis。使用共享 AudioContext 避免 HTMLAudioElement 与麦克风
 * 采集切换 iOS 媒体会话/权限。
 */

const VOICE_KEY = 'spellwell.speech.voice';
const WORD_RATE = 0.86;
const SENTENCE_RATE = 0.94;
const NATURAL_VOICE = /(natural|neural|aria|jenny|samantha|google us english|microsoft.*(aria|jenny))/i;

function preferredVoice(storage, voices) {
  const wanted = storage?.getItem?.(VOICE_KEY);
  if (wanted) {
    const exact = voices.find((voice) => voice.voiceURI === wanted || voice.name === wanted);
    if (exact) return exact;
  }
  const score = (voice) => {
    const lang = String(voice.lang ?? '').replace('_', '-');
    let value = 0;
    if (lang === 'en-US') value += 5;
    else if (lang === 'en-GB') value += 4;
    else if (lang.startsWith('en')) value += 2;
    // 本地 voice 优先：在线自然语音在部分网络/区域会静默失败。
    if (voice.localService) value += 10;
    if (NATURAL_VOICE.test(String(voice.name ?? ''))) value += 3;
    return value;
  };
  return [...voices].sort((a, b) => score(b) - score(a))[0] ?? null;
}

/**
 * @param {{
 *   synth?: SpeechSynthesis|null,
 *   Utterance?: typeof SpeechSynthesisUtterance|null,
 *   storage?: Storage|null,
 *   onChange?: ((speaking: boolean) => void)|null,
 *   setTimeoutImpl?: typeof setTimeout,
 *   clearTimeoutImpl?: typeof clearTimeout,
 *   audioSession?: any,
 *   fetchImpl?: typeof fetch|null,
 *   wordAudioUrl?: (text: string) => string
 * }} [options]
 */
export function createSpeechService({
  synth = globalThis.speechSynthesis ?? null,
  Utterance = globalThis.SpeechSynthesisUtterance ?? null,
  storage = (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })(),
  onChange = null,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  audioSession = null,
  fetchImpl = globalThis.fetch ?? null,
  onPlaybackIdle = null,
  onPlaybackStateChange = null,
  onLevelChange = null,
  wordAudioUrl = (text) => `/tts/word?text=${encodeURIComponent(String(text ?? '').toLowerCase())}&v=1`,
  spellAudioUrl = (text) => `/tts/spell?word=${encodeURIComponent(String(text ?? '').toLowerCase())}&v=1`,
} = {}) {
  const supported = Boolean(synth && Utterance && typeof synth.speak === 'function');
  let voices = [];
  let voice = null;
  let activeUtterance = null;
  let activeTimer = null;
  let pollTimer = null;
  let wordPlaybackToken = 0;
  let activeWordSource = null;
  let wordTimer = null;
  let playbackState = 'idle';
  let pendingWordPlayback = false;
  let levelRaf = null;
  let currentLevel = 0;
  const wordBytesCache = new Map();
  const wordBufferCache = new Map();
  const readyWordUrls = new Set();
  let speaking = false;
  const clearActiveTimer = () => {
    if (activeTimer !== null) {
      clearTimeoutImpl(activeTimer);
      activeTimer = null;
    }
    if (pollTimer !== null) {
      clearTimeoutImpl(pollTimer);
      pollTimer = null;
    }
  };
  const setSpeaking = (value) => {
    if (speaking === value) return;
    speaking = value;
    try { onChange?.(value); } catch { /* ignore */ }
  };
  const notifyPlaybackIdle = () => {
    try { onPlaybackIdle?.(); } catch { /* ignore */ }
  };
  const setPlaybackState = (next) => {
    if (playbackState === next) return;
    playbackState = next;
    try { onPlaybackStateChange?.(next); } catch { /* ignore */ }
  };
  const setLevel = (level) => {
    const next = Math.max(0, Math.min(1, Number(level) || 0));
    if (Math.abs(next - currentLevel) < 0.01) return;
    currentLevel = next;
    try { onLevelChange?.(next); } catch { /* ignore */ }
  };
  const stopLevelMeter = () => {
    if (levelRaf !== null && typeof globalThis.cancelAnimationFrame === 'function') {
      try { globalThis.cancelAnimationFrame(levelRaf); } catch { /* ignore */ }
    }
    levelRaf = null;
    setLevel(0);
  };
  const startLevelMeter = (analyser, token) => {
    const raf = typeof globalThis.requestAnimationFrame === 'function'
      ? globalThis.requestAnimationFrame.bind(globalThis)
      : null;
    if (!analyser || typeof raf !== 'function' || typeof analyser.getByteTimeDomainData !== 'function') return;
    const data = new Uint8Array(Number(analyser.fftSize) || 32);
    const tick = () => {
      if (token !== wordPlaybackToken || !activeWordSource) return;
      try {
        analyser.getByteTimeDomainData(data);
        let sumSquares = 0;
        for (let index = 0; index < data.length; index += 1) {
          const value = (data[index] - 128) / 128;
          sumSquares += value * value;
        }
        setLevel(Math.sqrt(sumSquares / data.length) * 4);
      } catch {
        setLevel(0);
        return;
      }
      levelRaf = raf(tick);
    };
    levelRaf = raf(tick);
  };
  const clearWordTimer = () => {
    if (wordTimer === null) return;
    clearTimeoutImpl(wordTimer);
    wordTimer = null;
  };
  const stopWordSource = () => {
    const source = activeWordSource;
    activeWordSource = null;
    if (source) {
      source.onended = null;
      try { source.stop(); } catch { /* ignore */ }
      try { source.disconnect(); } catch { /* ignore */ }
    }
  };
  const finishWordPlayback = () => {
    clearWordTimer();
    stopWordSource();
    stopLevelMeter();
    pendingWordPlayback = false;
    setSpeaking(false);
    setPlaybackState('idle');
    notifyPlaybackIdle();
  };
  let voicesReadySettled = false;
  let resolveVoicesReady;
  const voicesReady = new Promise((resolve) => { resolveVoicesReady = resolve; });
  const markVoicesReady = () => {
    if (voicesReadySettled) return;
    voicesReadySettled = true;
    resolveVoicesReady?.();
  };

  const refresh = () => {
    if (!supported) return;
    try {
      voices = (synth.getVoices?.() ?? []).filter((item) => /^en(?:[-_]|$)/i.test(String(item.lang ?? '')));
      voice = preferredVoice(storage, voices);
      if (voices.length > 0) markVoicesReady();
    } catch {
      voices = [];
      voice = null;
    }
  };

  if (supported) {
    refresh();
    if (voices.length > 0) markVoicesReady();
    synth.addEventListener?.('voiceschanged', refresh);
    // Safari 首次可能只返回空列表；超时后允许用默认语音兜底。
    setTimeout(() => {
      refresh();
      markVoicesReady();
    }, 800);
  } else {
    markVoicesReady();
  }

  const makeUtterance = (text, rate, selectedVoice) => {
    const utterance = new Utterance(text);
    utterance.lang = selectedVoice?.lang ?? 'en-US';
    utterance.rate = rate;
    utterance.pitch = 1;
    utterance.volume = 1;
    if (selectedVoice) utterance.voice = selectedVoice;
    return utterance;
  };

  const speak = (text, rate, selectedVoice = voice, allowFallback = true, prepause = false, onFinish = null) => {
    if (!supported || typeof text !== 'string' || text.trim().length === 0) return false;
    if (activeWordSource) finishWordPlayback();
    let utterance = null;
    try {
      // 只取消正在播放的内容；部分浏览器在没有 active speech 时 cancel 会吞掉首个 utterance。
      if (synth.speaking || synth.pending) synth.cancel();
      if (synth.paused) synth.resume();
      utterance = makeUtterance(text, rate, selectedVoice);
      activeUtterance = utterance;
      clearActiveTimer();
      const finish = (skipOnFinish = false) => {
        if (activeUtterance !== utterance) return;
        activeUtterance = null;
        clearActiveTimer();
        setSpeaking(false);
        setPlaybackState('idle');
        notifyPlaybackIdle();
        if (!skipOnFinish) {
          try { onFinish?.(); } catch { /* ignore */ }
        }
      };
      utterance.addEventListener?.('end', () => {
        finish();
      });
      utterance.addEventListener?.('error', (event) => {
        if (event.error === 'canceled' || event.error === 'interrupted') {
          finish();
          return;
        }
        console.warn('[SpellWell] speech failed', event.error ?? event);
        // 在线 voice 失败时自动退回本地 voice / 默认语音。
        if (allowFallback && selectedVoice && !selectedVoice.localService) {
          const fallback = voices.find((item) => item.localService) ?? null;
          if (fallback) {
            finish(true);
            speak(text, rate, fallback, false, false, onFinish);
            return;
          }
        }
        finish();
      });
      utterance.addEventListener?.('start', () => {
        if (activeUtterance === utterance) {
          setSpeaking(true);
          setPlaybackState('speaking');
        }
      });
      if (prepause) setSpeaking(true);
      synth.speak(utterance);
      // 部分移动端/后台标签不会触发 end/error；看门狗避免语音一直被 TTS 暂停。
      const estimate = Math.min(20000, Math.max(2000, text.length * 180 + 1200));
      activeTimer = setTimeoutImpl(() => {
        if (activeUtterance === utterance) finish();
      }, estimate);
      if (activeTimer && typeof activeTimer.unref === 'function') activeTimer.unref();
      // 部分浏览器/语音包不触发 utterance 的 end（尤其被系统打断或后台标签），
      // 额外轮询 synth 状态；连续两次确认不再说话就复位，避免麦克风永久暂停。
      let silentPolls = 0;
      let sawSpeaking = false;
      const poll = () => {
        if (activeUtterance !== utterance) return;
        const active = Boolean(synth.speaking || synth.pending);
        if (active) {
          if (activeUtterance === utterance) setSpeaking(true);
          sawSpeaking = true;
          silentPolls = 0;
        } else if (sawSpeaking) {
          silentPolls += 1;
          if (silentPolls >= 2) {
            finish();
            return;
          }
        }
        pollTimer = setTimeoutImpl(poll, 250);
        if (pollTimer && typeof pollTimer.unref === 'function') pollTimer.unref();
      };
      pollTimer = setTimeoutImpl(poll, 250);
      if (pollTimer && typeof pollTimer.unref === 'function') pollTimer.unref();
      return true;
    } catch (error) {
      console.warn('[SpellWell] speech unavailable', error);
      if (utterance && activeUtterance === utterance) {
        activeUtterance = null;
        clearActiveTimer();
        setSpeaking(false);
        setPlaybackState('idle');
        notifyPlaybackIdle();
      }
      return false;
    }
  };

  const getAudioBytes = (url) => {
    if (!url) return Promise.reject(new Error('invalid word audio url'));
    if (wordBytesCache.has(url)) return wordBytesCache.get(url);
    if (!fetchImpl) return Promise.reject(new Error('fetch unavailable'));
    const promise = Promise.resolve(fetchImpl(url, { cache: 'force-cache' })).then((response) => {
      if (!response || response.ok === false) throw new Error(`word audio ${response?.status ?? 'failed'}`);
      return response.arrayBuffer();
    });
    wordBytesCache.set(url, promise);
    promise.catch(() => wordBytesCache.delete(url));
    return promise;
  };

  const getWordBytes = (text) => getAudioBytes(wordAudioUrl(text));

  /**
   * Edge TTS mp3 常带约 1s 尾部静音；按振幅裁掉首尾静音并留 40ms 余量，
   * 让播放状态在真正说完时结束，而不是等整段静音播完。
   */
  const trimSilenceBounds = (buffer, { threshold = 0.006, padMs = 40 } = {}) => {
    const length = Number(buffer?.length ?? 0);
    if (!length) return { start: 0, end: 1 };
    const channelCount = Math.max(1, Number(buffer.numberOfChannels ?? 1));
    const channels = [];
    for (let channel = 0; channel < channelCount; channel += 1) {
      channels.push(buffer.getChannelData(channel));
    }
    let first = length;
    let last = -1;
    for (let index = 0; index < length; index += 1) {
      let peak = 0;
      for (const data of channels) peak = Math.max(peak, Math.abs(data[index] ?? 0));
      if (peak > threshold) {
        if (first === length) first = index;
        last = index;
      }
    }
    if (last < first) return { start: 0, end: length };
    const rate = Number(buffer.sampleRate ?? 16000);
    const pad = Math.max(0, Math.floor(rate * (padMs / 1000)));
    const start = Math.max(0, first - pad);
    const end = Math.min(length, last + 1 + pad);
    return { start, end: Math.max(start + 1, end) };
  };

  const getAudioBuffer = (url) => {
    if (wordBufferCache.has(url)) return wordBufferCache.get(url);
    const promise = (async () => {
      const bytes = await getAudioBytes(url);
      const context = audioSession?.ensureContext?.() ?? audioSession?.getContext?.() ?? null;
      if (!context?.decodeAudioData) throw new Error('decodeAudioData unavailable');
      // decodeAudioData detaches its input; keep the cached bytes reusable.
      const buffer = await context.decodeAudioData(bytes.slice(0));
      const bounds = trimSilenceBounds(buffer);
      const sampleRate = Number(buffer.sampleRate ?? context.sampleRate ?? 16000);
      return {
        buffer,
        offset: bounds.start / sampleRate,
        duration: Math.max(0.02, (bounds.end - bounds.start) / sampleRate),
      };
    })();
    wordBufferCache.set(url, promise);
    promise.catch(() => wordBufferCache.delete(url));
    return promise;
  };

  const getWordBuffer = (text) => getAudioBuffer(wordAudioUrl(text));

  const playWordAudio = (text, { onEnd = null, url = null, fallbackText = null, timeoutMs = null } = {}) => {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean || !audioSession) return false;
    const audioUrl = url ?? wordAudioUrl(clean);
    if (!audioUrl) return false;
    const context = audioSession.ensureContext?.() ?? audioSession.getContext?.() ?? null;
    if (!context || typeof context.decodeAudioData !== 'function' || typeof context.createBufferSource !== 'function') return false;
    const token = ++wordPlaybackToken;
    let ended = false;
    const notifyEnd = () => {
      if (ended) return;
      ended = true;
      try { onEnd?.(); } catch { /* ignore */ }
    };
    pendingWordPlayback = true;
    setPlaybackState('loading');
    clearWordTimer();
    stopLevelMeter();
    stopWordSource();
    if (activeUtterance) {
      activeUtterance = null;
      clearActiveTimer();
      try { synth.cancel(); } catch { /* ignore */ }
    }
    void (async () => {
      try {
        if (context.state !== 'running') {
          if (typeof audioSession.resume === 'function') await audioSession.resume();
          else if (typeof context.resume === 'function') await context.resume();
        }
        if (token !== wordPlaybackToken) return;
        if (context.state !== 'running') throw new Error('audio context is suspended');
        const decoded = await getAudioBuffer(audioUrl);
        if (token !== wordPlaybackToken) return;
        readyWordUrls.add(audioUrl);
        const source = context.createBufferSource();
        source.buffer = decoded.buffer;
        source.connect(context.destination);
        let analyser = null;
        if (typeof context.createAnalyser === 'function') {
          try {
            analyser = context.createAnalyser();
            analyser.fftSize = 32;
            source.connect(analyser);
          } catch {
            analyser = null;
          }
        }
        activeWordSource = source;
        source.onended = () => {
          if (activeWordSource !== source) return;
          activeWordSource = null;
          clearWordTimer();
          setSpeaking(false);
          pendingWordPlayback = false;
          setPlaybackState('idle');
          stopLevelMeter();
          notifyEnd();
        };
        pendingWordPlayback = false;
        setPlaybackState('speaking');
        setSpeaking(true);
        source.start(0, decoded.offset, decoded.duration);
        startLevelMeter(analyser, token);
        wordTimer = setTimeoutImpl(() => {
          if (token === wordPlaybackToken) {
            finishWordPlayback();
            notifyEnd();
          }
        }, timeoutMs ?? Math.min(20000, Math.max(3000, (Number(decoded.duration) + 2) * 1000)));
        if (wordTimer && typeof wordTimer.unref === 'function') wordTimer.unref();
      } catch (error) {
        if (token !== wordPlaybackToken) return;
        finishWordPlayback();
        if (error?.name === 'NotAllowedError' || /suspended/i.test(String(error?.message ?? ''))) {
          notifyEnd();
          return;
        }
        // 只有解码/网络失败才回退 speechSynthesis；回退前同步暂停语音，避免识别到朗读。
        speak(fallbackText ?? clean, WORD_RATE, voice, true, true, notifyEnd);
      }
    })();
    return true;
  };

  const preloadWord = (text, { foreground = false } = {}) => {
    if (!fetchImpl || typeof text !== 'string' || !text.trim()) return;
    const url = wordAudioUrl(text.trim());
    if (!url) return;
    try {
      const context = audioSession?.ensureContext?.() ?? audioSession?.getContext?.() ?? null;
      const loading = context?.decodeAudioData
        ? getWordBuffer(text.trim())
        : getWordBytes(text.trim());
      if (foreground && !readyWordUrls.has(url)) {
        setPlaybackState('loading');
        Promise.resolve(loading).then(() => {
          readyWordUrls.add(url);
          if (!pendingWordPlayback && playbackState === 'loading') setPlaybackState('idle');
        }, () => {
          if (!pendingWordPlayback && playbackState === 'loading') setPlaybackState('idle');
        });
      }
      loading.catch(() => {});
    } catch { /* ignore preload failure */ }
  };

  const preloadSpellingWord = (text) => {
    if (!fetchImpl || typeof text !== 'string' || !text.trim()) return;
    const url = spellAudioUrl(text.trim());
    if (!url) return;
    try {
      const context = audioSession?.ensureContext?.() ?? audioSession?.getContext?.() ?? null;
      const loading = context?.decodeAudioData ? getAudioBuffer(url) : getAudioBytes(url);
      loading.catch(() => {});
    } catch { /* ignore preload failure */ }
  };

  /**
   * 答对后的复述：由 /tts/spell 生成单条 TTS（例如 "D, E, S, K, desk"），
   * 用同一 AudioContext 一次播放；失败时回退单条 speechSynthesis utterance。
   * @param {string} text
   * @param {{ onDone?: (() => void)|null }} [options]
   */
  const speakSpellingWord = (text, { onDone = null } = {}) => {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean) return false;
    const letters = [...clean].filter((char) => /[a-z]/i.test(char)).map((char) => char.toUpperCase());
    const phrase = letters.length > 0 ? `${letters.join(', ')}, ${clean}` : clean;
    let completed = false;
    const done = () => {
      if (completed) return;
      completed = true;
      try { onDone?.(); } catch { /* ignore */ }
    };
    if (playWordAudio(clean, {
      onEnd: done,
      url: spellAudioUrl(clean),
      fallbackText: phrase,
      timeoutMs: Math.max(5000, clean.length * 700 + 3000),
    })) return true;
    refresh();
    if (!speak(phrase, 0.82, voice, true, true, done)) {
      done();
      return false;
    }
    return true;
  };

  return {
    supported,
    ready() { return voicesReady; },
    get voice() { return voice; },
    get voices() { return [...voices]; },
    get playbackState() { return playbackState; },
    speakWord(text) {
      refresh();
      return playWordAudio(text) || speak(text, WORD_RATE);
    },
    speakSpellingWord,
    preloadSpellingWord,
    speakSentence(text) { refresh(); return speak(text, SENTENCE_RATE); },
    speakGrapheme(text) { refresh(); return speak(text, 0.8); },
    preloadWord,
    stop() {
      wordPlaybackToken += 1;
      finishWordPlayback();
      setPlaybackState('idle');
      if (!supported) return;
      try { synth.cancel(); } catch { /* ignore */ }
      activeUtterance = null;
      clearActiveTimer();
      setSpeaking(false);
    },
  };
}
