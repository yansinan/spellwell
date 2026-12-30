/**
 * @layer ui
 * @phase P12
 * @doc §2.1 孩子端（学习模块）
 *
 * 原生 Web Speech API 朗读：优先自然英语 voice，词用稍慢语速，句子保留标点。
 * 不支持时静默降级；不在题型层或调度层使用。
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
 *   AudioCtor?: typeof Audio|null,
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
  AudioCtor = globalThis.Audio ?? null,
  fetchImpl = globalThis.fetch ?? null,
  wordAudioUrl = (text) => `/tts/word?text=${encodeURIComponent(String(text ?? '').toLowerCase())}&v=1`,
} = {}) {
  const supported = Boolean(synth && Utterance && typeof synth.speak === 'function');
  let voices = [];
  let voice = null;
  let activeUtterance = null;
  let activeTimer = null;
  let pollTimer = null;
  let wordAudio = null;
  let activeWordAudio = null;
  let activeWordText = '';
  let wordAudioTimer = null;
  const preloadedWords = new Set();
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
  const clearWordAudioTimer = () => {
    if (wordAudioTimer === null) return;
    clearTimeoutImpl(wordAudioTimer);
    wordAudioTimer = null;
  };
  const finishWordAudio = ({ reset = false } = {}) => {
    clearWordAudioTimer();
    const audio = wordAudio;
    activeWordAudio = null;
    if (audio) {
      try { audio.pause(); } catch { /* ignore */ }
      if (reset) {
        try { audio.currentTime = 0; } catch { /* ignore */ }
      }
    }
    setSpeaking(false);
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

  const speak = (text, rate, selectedVoice = voice, allowFallback = true) => {
    if (!supported || typeof text !== 'string' || text.trim().length === 0) return false;
    if (activeWordAudio) finishWordAudio();
    let utterance = null;
    try {
      // 只取消正在播放的内容；部分浏览器在没有 active speech 时 cancel 会吞掉首个 utterance。
      if (synth.speaking || synth.pending) synth.cancel();
      if (synth.paused) synth.resume();
      utterance = makeUtterance(text, rate, selectedVoice);
      activeUtterance = utterance;
      clearActiveTimer();
      const finish = () => {
        if (activeUtterance !== utterance) return;
        activeUtterance = null;
        clearActiveTimer();
        setSpeaking(false);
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
            finish();
            speak(text, rate, fallback, false);
            return;
          }
        }
        finish();
      });
      utterance.addEventListener?.('start', () => {
        if (activeUtterance === utterance) setSpeaking(true);
      });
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
      }
      return false;
    }
  };

  const ensureWordAudio = () => {
    if (wordAudio) return wordAudio;
    if (!AudioCtor) return null;
    const audio = new AudioCtor();
    try { audio.preload = 'auto'; } catch { /* ignore */ }
    try { audio.playsInline = true; } catch { /* ignore */ }
    audio.addEventListener?.('playing', () => {
      if (activeWordAudio === audio) setSpeaking(true);
    });
    audio.addEventListener?.('ended', () => {
      if (activeWordAudio === audio) finishWordAudio();
    });
    audio.addEventListener?.('error', () => {
      if (activeWordAudio !== audio) return;
      const failedText = activeWordText;
      finishWordAudio();
      if (failedText) speak(failedText, WORD_RATE);
    });
    wordAudio = audio;
    return audio;
  };

  const playWordAudio = (text) => {
    if (!AudioCtor || typeof text !== 'string' || !text.trim()) return false;
    const audio = ensureWordAudio();
    if (!audio) return false;
    if (activeUtterance) {
      activeUtterance = null;
      clearActiveTimer();
      try { synth.cancel(); } catch { /* ignore */ }
    }
    activeWordAudio = audio;
    activeWordText = text.trim();
    clearWordAudioTimer();
    try { audio.src = wordAudioUrl(activeWordText); } catch { return false; }
    let playback = null;
    try {
      playback = audio.play();
    } catch {
      finishWordAudio();
      return false;
    }
    if (playback && typeof playback.then === 'function') {
      playback.then(() => {
        if (activeWordAudio === audio) setSpeaking(true);
      }).catch((error) => {
        if (activeWordAudio !== audio) return;
        if (error?.name === 'NotAllowedError') {
          finishWordAudio();
          return;
        }
        const failedText = activeWordText;
        finishWordAudio();
        if (failedText) speak(failedText, WORD_RATE);
      });
    }
    wordAudioTimer = setTimeoutImpl(() => {
      if (activeWordAudio === audio) finishWordAudio();
    }, Math.min(15000, Math.max(3000, activeWordText.length * 400 + 2000)));
    if (wordAudioTimer && typeof wordAudioTimer.unref === 'function') wordAudioTimer.unref();
    return true;
  };

  const preloadWord = (text) => {
    if (!fetchImpl || typeof text !== 'string' || !text.trim()) return;
    const url = wordAudioUrl(text.trim());
    if (!url || preloadedWords.has(url)) return;
    preloadedWords.add(url);
    try {
      const request = fetchImpl(url, { cache: 'force-cache' });
      if (request && typeof request.catch === 'function') {
        request.catch(() => { preloadedWords.delete(url); });
      }
    } catch {
      preloadedWords.delete(url);
    }
  };

  return {
    supported,
    ready() { return voicesReady; },
    get voice() { return voice; },
    get voices() { return [...voices]; },
    speakWord(text) {
      refresh();
      return playWordAudio(text) || speak(text, WORD_RATE);
    },
    speakSentence(text) { refresh(); return speak(text, SENTENCE_RATE); },
    speakGrapheme(text) { refresh(); return speak(text, 0.8); },
    preloadWord,
    stop() {
      if (!supported) {
        if (activeWordAudio) finishWordAudio({ reset: true });
        setSpeaking(false);
        return;
      }
      try { synth.cancel(); } catch { /* ignore */ }
      activeUtterance = null;
      clearActiveTimer();
      if (activeWordAudio) finishWordAudio({ reset: true });
      setSpeaking(false);
    },
  };
}
