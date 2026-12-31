/**
 * @layer tests
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 */

import {
  VOICE_STORAGE_KEY,
  VOICE_SPEECH_GUARD_MS,
  createVoiceController,
  voiceStatusLabel,
} from '../../src/ui/VoiceController.js';
import { assert, assertEqual, test } from '../harness.js';

class MemoryStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
  }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
}

function makeHarness({ supported = true, healthOk = true, startRejects = false } = {}) {
  const calls = {
    health: 0, start: 0, stop: 0, abort: 0, pause: 0, resume: 0, prime: 0,
  };
  let handlers = null;
  let latest = null;
  const createAdapter = (nextHandlers) => {
    handlers = nextHandlers;
    const adapter = {
      active: false,
      ready: false,
      stopping: false,
      isSupported: () => supported,
      async health() {
        calls.health += 1;
        return { ok: healthOk };
      },
      async start() {
        calls.start += 1;
        if (startRejects) throw new Error('start failed');
        this.active = true;
        this.ready = true;
        handlers.onState?.('connecting');
        handlers.onState?.('listening');
      },
      async stop() {
        calls.stop += 1;
        this.active = false;
        this.ready = false;
        handlers.onState?.('off');
      },
      abort() {
        calls.abort += 1;
        this.active = false;
        this.ready = false;
        handlers.onState?.('off');
      },
      pause() { calls.pause += 1; },
      resume() { calls.resume += 1; },
      primeAudio() { calls.prime += 1; },
      emitFinal(text) { handlers.onFinal?.({ text, final: true }); },
      emitPartial(text, event) { handlers.onInterim?.(text, event); },
      emitState(state) { handlers.onState?.(state); },
      emitError(code) { handlers.onError?.(code, code); },
    };
    latest = adapter;
    return adapter;
  };
  return { calls, createAdapter, getAdapter: () => latest };
}

function makeTimers() {
  const timers = [];
  return {
    timers,
    setTimeoutImpl(fn, ms) {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return timer;
    },
    clearTimeoutImpl(timer) {
      if (timer) timer.cancelled = true;
    },
  };
}

async function flush(times = 6) {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

function runSpeechGuard(timers) {
  const timer = timers.timers.filter((item) => item.ms === VOICE_SPEECH_GUARD_MS && !item.cancelled).at(-1);
  assert(timer, '应存在朗读结束后的 ASR 守卫定时器');
  timer.fn();
}

function makeController({
  storage = new MemoryStorage(),
  sound = null,
  harness = makeHarness(),
  timers = makeTimers(),
  onTranscript = null,
  onPartial = null,
  onStateChange = null,
  documentRef = null,
  windowRef = null,
  logger = null,
} = {}) {
  return {
    storage,
    harness,
    timers,
    controller: createVoiceController({
      storage,
      sound,
      createAdapter: harness.createAdapter,
      onTranscript,
      onPartial,
      onStateChange,
      documentRef,
      windowRef,
      logger,
      setTimeoutImpl: timers.setTimeoutImpl,
      clearTimeoutImpl: timers.clearTimeoutImpl,
    }),
  };
}

test('VoiceController：默认关闭，init 不请求麦克风；状态标签完整', () => {
  const { controller, harness } = makeController();
  controller.init();
  assertEqual(controller.enabled, false);
  assertEqual(controller.status, 'off');
  assertEqual(harness.calls.health, 1);
  assertEqual(harness.calls.start, 0);
  assertEqual(voiceStatusLabel('listening'), 'Listening');
  assertEqual(voiceStatusLabel('heard'), 'Heard');
  assertEqual(voiceStatusLabel('unknown'), 'Voice off');
});

test('VoiceController：朗读期间忽略在途 partial/final，避免 TTS 被识别成答案', async () => {
  const transcripts = [];
  const partials = [];
  const { controller, harness, timers } = makeController({
    onTranscript: (text) => transcripts.push(text),
    onPartial: (text) => partials.push(text),
  });
  controller.init();
  await controller.toggle();
  controller.handleSpeechSpeaking(true);
  harness.getAdapter().emitPartial('my', { source: 'moonshine' });
  harness.getAdapter().emitFinal('my');
  assertEqual(partials.length, 0);
  assertEqual(transcripts.length, 0);
  controller.handleSpeechSpeaking(false);
  harness.getAdapter().emitFinal('my');
  assertEqual(transcripts.length, 0);
  runSpeechGuard(timers);
  harness.getAdapter().emitFinal('my');
  assertEqual(transcripts[0], 'my');
  await controller.toggle();
});

test('VoiceController：inputPaused 状态在朗读结束后恢复（TTS 前关闭则保持关闭）', async () => {
  const { controller, harness, timers } = makeController();
  controller.init();
  await controller.toggle();
  const before = { pause: harness.calls.pause, resume: harness.calls.resume };
  controller.setInputPaused(true);
  assertEqual(harness.calls.pause, before.pause + 1);
  controller.handleSpeechSpeaking(true);
  assertEqual(harness.calls.pause, before.pause + 2);
  controller.handleSpeechSpeaking(false);
  assertEqual(harness.calls.resume, before.resume);
  runSpeechGuard(timers);
  assertEqual(harness.calls.resume, before.resume);
  controller.setInputPaused(false);
  assertEqual(harness.calls.resume, before.resume + 1);
  controller.handleSpeechSpeaking(true);
  controller.handleSpeechSpeaking(false);
  runSpeechGuard(timers);
  assertEqual(harness.calls.resume, before.resume + 2);
  await controller.toggle();
});

test('VoiceController：partial 回调透传 ensemble source', async () => {
  const partials = [];
  const { controller, harness } = makeController({ onPartial: (text, event) => partials.push({ text, event }) });
  controller.init();
  await controller.toggle();
  harness.getAdapter().emitPartial('f', { source: 'vosk' });
  assertEqual(partials[0].text, 'f');
  assertEqual(partials[0].event.source, 'vosk');
  await controller.toggle();
});

test('VoiceController：开关打开→聆听提示音→final→heard/提示音→回到聆听→关闭', async () => {
  const sound = { starts: 0, ends: 0, listenStart() { this.starts += 1; }, listenEnd() { this.ends += 1; } };
  const transcripts = [];
  const states = [];
  const { controller, harness, storage, timers } = makeController({
    sound,
    onTranscript: (text) => transcripts.push(text),
    onStateChange: (state) => states.push(state.status),
  });
  controller.init();
  await controller.toggle();
  assertEqual(controller.enabled, true);
  assertEqual(harness.calls.prime, 1);
  assertEqual(storage.getItem(VOICE_STORAGE_KEY), '1');
  assertEqual(harness.calls.health, 2);
  assertEqual(harness.calls.start, 1);
  assertEqual(controller.status, 'listening');
  assertEqual(sound.starts, 1);
  assertEqual(states.includes('connecting'), true);

  harness.getAdapter().emitFinal('B');
  assertEqual(transcripts[0], 'B');
  assertEqual(controller.status, 'heard');
  assertEqual(sound.ends, 1);
  const heardTimer = timers.timers.find((timer) => timer.ms === 700 && !timer.cancelled);
  assert(heardTimer);
  heardTimer.fn();
  assertEqual(controller.status, 'listening');

  await controller.toggle();
  assertEqual(controller.enabled, false);
  assertEqual(storage.getItem(VOICE_STORAGE_KEY), '0');
  assertEqual(harness.calls.stop, 1);
  assertEqual(controller.status, 'off');
});

test('VoiceController：缓存的启用状态在 init 时自动连接；健康检查失败不请求麦克风', async () => {
  const storage = new MemoryStorage({ [VOICE_STORAGE_KEY]: '1' });
  const { controller, harness } = makeController({ storage });
  controller.init();
  await flush();
  assertEqual(harness.calls.start, 1);
  assertEqual(controller.status, 'listening');

  const failed = makeController({ harness: makeHarness({ healthOk: false }) });
  failed.controller.init();
  await failed.controller.enable();
  assert(failed.harness.calls.health >= 1);
  assertEqual(failed.harness.calls.start, 0);
  assertEqual(failed.controller.status, 'error');
  assertEqual(failed.controller.available, false);
});

test('VoiceController：ASR 健康检查失败时 available=false，恢复后 available=true', async () => {
  const states = [];
  const { controller, harness } = makeController({
    harness: makeHarness({ healthOk: false }),
    onStateChange: (state) => states.push(state.available),
  });
  controller.init();
  await flush();
  assertEqual(harness.calls.health, 1);
  assertEqual(harness.calls.start, 0);
  assertEqual(controller.available, false);
  assertEqual(states.at(-1), false);

  harness.getAdapter().emitState('listening');
  assertEqual(controller.available, true);
  assertEqual(states.at(-1), true);
  harness.getAdapter().emitError('network');
  assertEqual(controller.available, false);
  assertEqual(states.at(-1), false);
  await controller.toggle();
});

test('VoiceController：浏览器不支持时禁用且不启动', () => {
  const { controller, harness } = makeController({ harness: makeHarness({ supported: false }) });
  controller.init();
  assertEqual(controller.supported, false);
  assertEqual(controller.status, 'unavailable');
  assertEqual(harness.calls.start, 0);
});

test('VoiceController：朗读期间暂停送音频，结束后恢复；重试/错误状态透传', async () => {
  const { controller, harness, timers } = makeController();
  controller.init();
  await controller.enable();
  const adapter = harness.getAdapter();
  controller.handleSpeechSpeaking(true);
  assertEqual(harness.calls.pause, 1);
  controller.handleSpeechSpeaking(false);
  assertEqual(harness.calls.resume, 0);
  runSpeechGuard(timers);
  assertEqual(harness.calls.resume, 1);

  adapter.emitState('retrying');
  assertEqual(controller.status, 'retrying');
  adapter.emitState('error');
  assertEqual(controller.status, 'error');
});

test('VoiceController：页面隐藏时释放麦克风并保留缓存，重新可见时恢复', async () => {
  const listeners = new Map();
  const documentRef = {
    visibilityState: 'visible',
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
  };
  const storage = new MemoryStorage({ [VOICE_STORAGE_KEY]: '1' });
  const { controller, harness } = makeController({ storage, documentRef });
  controller.init();
  await flush();
  assertEqual(controller.status, 'listening');
  documentRef.visibilityState = 'hidden';
  listeners.get('visibilitychange')();
  assertEqual(controller.status, 'off');
  assertEqual(harness.calls.abort, 1);
  assertEqual(storage.getItem(VOICE_STORAGE_KEY), '1');
  documentRef.visibilityState = 'visible';
  listeners.get('visibilitychange')();
  await flush();
  assertEqual(controller.status, 'listening');
  assertEqual(harness.calls.start, 2);

  controller.destroy();
  assertEqual(listeners.size, 0);
  assertEqual(harness.calls.abort >= 1, true);
});
