/**
 * @layer tests
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSpeechService } from '../../src/ui/speech.js';
import { assert, assertEqual, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');

class FakeUtterance {
  constructor(text) { this.text = text; this.listeners = new Map(); }
  addEventListener(type, fn) { this.listeners.set(type, fn); }
  emit(type, event = {}) { this.listeners.get(type)?.(event); }
}

class FakeAudio {
  constructor() {
    this.src = '';
    this.played = 0;
    this.paused = 0;
    this.listeners = new Map();
    this.currentTime = 0;
  }
  addEventListener(type, fn) { this.listeners.set(type, fn); }
  emit(type, event = {}) { this.listeners.get(type)?.(event); }
  play() { this.played += 1; return Promise.resolve(); }
  pause() { this.paused += 1; }
}

function fakeSynth() {
  return {
    spoken: [],
    speaking: false,
    pending: false,
    getVoices() { return []; },
    speak(u) { this.spoken.push(u); this.speaking = true; },
    cancel() { this.speaking = false; },
    addEventListener() {},
  };
}

test('voiceWordAudio：单词优先走 /tts/word 音频，playing/ended 驱动语音暂停门控', async () => {
  const synth = fakeSynth();
  const changes = [];
  const audios = [];
  class TrackedAudio extends FakeAudio {
    constructor() { super(); audios.push(this); }
  }
  const fetched = [];
  const service = createSpeechService({
    synth,
    Utterance: FakeUtterance,
    storage: null,
    AudioCtor: TrackedAudio,
    fetchImpl: (url, options) => { fetched.push({ url, options }); return Promise.resolve(); },
    onChange: (speaking) => changes.push(speaking),
  });
  service.preloadWord('desk');
  assertEqual(fetched[0].url, '/tts/word?text=desk&v=1');
  assertEqual(fetched[0].options.cache, 'force-cache');
  assertEqual(service.speakWord('desk'), true);
  assertEqual(audios[0].src, '/tts/word?text=desk&v=1');
  assertEqual(audios[0].played, 1);
  assertEqual(changes.length, 0);
  audios[0].emit('playing');
  assertEqual(changes[0], true);
  audios[0].emit('ended');
  assertEqual(changes.at(-1), false);
  assertEqual(synth.spoken.length, 0);
});

test('voiceWordAudio：Audio.play 被自动播放策略拒绝时不暂停语音、不回退 SpeechSynthesis', async () => {
  class BlockedAudio extends FakeAudio {
    play() { this.played += 1; return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })); }
  }
  const synth = fakeSynth();
  const changes = [];
  const service = createSpeechService({
    synth,
    Utterance: FakeUtterance,
    storage: null,
    AudioCtor: BlockedAudio,
    fetchImpl: null,
    onChange: (speaking) => changes.push(speaking),
  });
  assertEqual(service.speakWord('cat'), true);
  await Promise.resolve();
  await Promise.resolve();
  assertEqual(changes.length, 0);
  assertEqual(synth.spoken.length, 0);
});

test('voiceWordAudio：服务端提供 /tts/word 缓存端点与长期浏览器缓存头', async () => {
  const serve = await readFile(path.join(root, 'tools/serve.mjs'), 'utf8');
  assert(serve.includes("pathname === '/tts/word'"));
  assert(serve.includes('cache-control'));
  assert(serve.includes('max-age=31536000'));
  assert(serve.includes('wordAudioCache'));
  assert(serve.includes('TTS_WORD_URL'));
});
