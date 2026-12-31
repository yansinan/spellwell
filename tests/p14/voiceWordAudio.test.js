/**
 * @layer tests
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSpeechService } from '../../src/ui/speech.js';
import { createAudioSession } from '../../src/input/audioSession.js';
import { assert, assertEqual, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');

class FakeUtterance {
  constructor(text) { this.text = text; this.listeners = new Map(); }
  addEventListener(type, fn) { this.listeners.set(type, fn); }
  emit(type, event = {}) { this.listeners.get(type)?.(event); }
}

class FakeSource {
  constructor() {
    this.buffer = null;
    this.connected = false;
    this.started = 0;
    this.startArgs = null;
    this.stopped = 0;
    this.onended = null;
  }
  connect() { this.connected = true; }
  disconnect() {}
  start(...args) { this.started += 1; this.startArgs = args; }
  stop() { this.stopped += 1; }
}

class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.sampleRate = 16000;
    this.destination = {};
    this.sources = [];
    this.resumeCount = 0;
  }
  async resume() { this.resumeCount += 1; this.state = 'running'; }
  async decodeAudioData(bytes) {
    const samples = new Float32Array(1600).fill(0.5);
    return { duration: 0.1, sampleRate: 16000, length: samples.length, numberOfChannels: 1, bytes: bytes.byteLength, getChannelData: () => samples };
  }
  createBufferSource() { const source = new FakeSource(); this.sources.push(source); return source; }
  createBuffer(seconds, length, rate) { return { seconds, length, rate }; }
  async close() { this.state = 'closed'; }
}

function makeSession(context) {
  return {
    ensureContext: () => context,
    getContext: () => context,
    resume: async () => { if (context.state !== 'running') await context.resume(); return context; },
    unlock: () => context,
    primeMicrophone: async () => true,
    close: () => {},
  };
}

function fakeSynth() {
  return {
    spoken: [],
    speaking: false,
    pending: false,
    getVoices() { return []; },
    speak(u) { this.spoken.push(u); },
    cancel() {},
    addEventListener() {},
  };
}

async function flush(times = 12) {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

test('voiceWordAudio：单词用共享 AudioContext 播放缓存 mp3，不走 HTMLAudioElement', async () => {
  const context = new FakeAudioContext();
  const synth = fakeSynth();
  const changes = [];
  const states = [];
  const fetched = [];
  const service = createSpeechService({
    synth,
    Utterance: FakeUtterance,
    storage: null,
    audioSession: makeSession(context),
    fetchImpl: (url, options) => {
      fetched.push({ url, options });
      return Promise.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
    },
    onChange: (speaking) => changes.push(speaking),
    onPlaybackStateChange: (state) => states.push(state),
  });
  service.preloadWord('desk', { foreground: true });
  assertEqual(fetched[0].url, '/tts/word?text=desk&v=1');
  assertEqual(fetched[0].options.cache, 'force-cache');
  await flush();
  assertEqual(service.speakWord('desk'), true);
  await flush();
  assertEqual(context.sources.length, 1);
  assertEqual(context.sources[0].started, 1);
  assertEqual(changes[0], true);
  assert(states.includes('loading'));
  assertEqual(states.at(-1), 'speaking');
  context.sources[0].onended();
  assertEqual(changes.at(-1), false);
  assertEqual(states.at(-1), 'idle');
  assertEqual(synth.spoken.length, 0);
  const speech = await readFile(path.join(root, 'src/ui/speech.js'), 'utf8');
  assert(!speech.includes('AudioCtor'), '不再使用 HTMLAudioElement 播放单词');
  assert(!speech.includes('new Audio'), '不再创建 Audio 元素');
});

test('voiceWordAudio：播放时裁掉首尾静音，按真实语音时长结束', async () => {
  class SilenceContext extends FakeAudioContext {
    async decodeAudioData() {
      const sampleRate = 1000;
      const samples = new Float32Array(10000);
      for (let index = 2000; index < 5000; index += 1) samples[index] = 0.5;
      return { duration: 10, sampleRate, length: samples.length, numberOfChannels: 1, getChannelData: () => samples };
    }
  }
  const context = new SilenceContext();
  const service = createSpeechService({
    synth: fakeSynth(),
    Utterance: FakeUtterance,
    storage: null,
    audioSession: makeSession(context),
    fetchImpl: () => Promise.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }),
  });
  assertEqual(service.speakWord('desk'), true);
  await flush();
  const args = context.sources[0].startArgs;
  assertEqual(args[0], 0);
  assert(Math.abs(args[1] - 1.96) < 0.001, '起点留 40ms 余量');
  assert(Math.abs(args[2] - 3.08) < 0.001, '终点留 40ms 余量');
});

test('voiceWordAudio：答对复述先逐字母再播放单词音频', async () => {
  const context = new FakeAudioContext();
  const synth = fakeSynth();
  const utterances = [];
  synth.speak = (utterance) => { utterances.push(utterance); synth.spoken.push(utterance); };
  const fetched = [];
  const service = createSpeechService({
    synth,
    Utterance: FakeUtterance,
    storage: null,
    audioSession: makeSession(context),
    fetchImpl: (url) => {
      fetched.push(url);
      return Promise.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
    },
  });
  let done = 0;
  assertEqual(service.speakSpellingWord('desk', { onDone: () => { done += 1; } }), true);
  await flush();
  assertEqual(fetched[0], '/tts/spell?word=desk&v=3');
  assertEqual(utterances.length, 0);
  assertEqual(context.sources.length, 1);
  assertEqual(context.sources[0].started, 1);
  assertEqual(done, 0);
  context.sources[0].onended();
  assertEqual(done, 1);
});

test('voiceWordAudio：AudioContext 未解锁时回退 SpeechSynthesis，不提前暂停语音', async () => {
  const context = new FakeAudioContext();
  context.state = 'suspended';
  const session = makeSession(context);
  session.resume = async () => context; // resume 无法恢复
  const synth = fakeSynth();
  const changes = [];
  const service = createSpeechService({
    synth,
    Utterance: FakeUtterance,
    storage: null,
    audioSession: session,
    fetchImpl: () => Promise.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }),
    onChange: (speaking) => changes.push(speaking),
  });
  assertEqual(service.speakWord('cat'), true);
  await flush();
  assertEqual(changes.length, 0);
  assertEqual(context.sources.length, 0);
  assertEqual(synth.spoken.length, 0);
});

test('voiceWordAudio：共享 AudioSession 在手势内解锁并预取麦克风权限', async () => {
  const contexts = [];
  class TrackedContext extends FakeAudioContext {
    constructor() { super(); contexts.push(this); }
  }
  let stopped = 0;
  const mediaDevices = {
    calls: 0,
    async getUserMedia() {
      this.calls += 1;
      return { getTracks: () => [{ stop() { stopped += 1; } }] };
    },
  };
  const session = createAudioSession({ AudioContextClass: TrackedContext, mediaDevices });
  const context = session.unlock();
  assertEqual(context, contexts[0]);
  assertEqual(context.state, 'running');
  assertEqual(context.sources.length, 1);
  assertEqual(context.sources[0].started, 1);
  assertEqual(await session.primeMicrophone(), true);
  assertEqual(mediaDevices.calls, 1);
  assertEqual(stopped, 1);
});

test('voiceWordAudio：服务端提供 /tts/word 缓存端点与长期浏览器缓存头', async () => {
  const serve = await readFile(path.join(root, 'tools/serve.mjs'), 'utf8');
  assert(serve.includes("pathname === '/tts/word'"));
  assert(serve.includes('cache-control'));
  assert(serve.includes('max-age=31536000'));
  assert(serve.includes('wordAudioCache'));
  assert(serve.includes('TTS_WORD_URL'));
  assert(serve.includes('TTS_SPELL_RATE'));
  assert(serve.includes('TTS_SPELL_RATE ?? -20'));
  assert(serve.includes("join(' ')") || serve.includes('join(\' \')'), '拼读字母用连续空格分隔');
  assert(serve.includes("pathname === '/tts/spell'"));
});
