/**
 * @layer tests
 * @phase P14
 * @doc §3.2 三层解耦架构
 */

import {
  VoiceAdapter,
  checkVoiceHealth,
  encodePcm16Le,
} from '../../src/input/VoiceAdapter.js';
import { assert, assertEqual, assertRejects, test } from '../harness.js';

class FakeTrack {
  constructor() { this.stopCount = 0; }
  stop() { this.stopCount += 1; }
}

class FakeStream {
  constructor() { this.tracks = [new FakeTrack()]; }
  getTracks() { return this.tracks; }
}

class FakeMediaDevices {
  constructor() {
    this.calls = 0;
    this.constraints = null;
    this.stream = new FakeStream();
  }
  async getUserMedia(constraints) {
    this.calls += 1;
    this.constraints = constraints;
    return this.stream;
  }
}

class FakeProcessor {
  constructor() { this.onaudioprocess = null; }
  connect() {}
  disconnect() {}
}

class FakeNode {
  constructor() { this.connected = false; }
  connect() { this.connected = true; }
  disconnect() { this.connected = false; }
}

class FakeGain extends FakeNode {
  constructor() {
    super();
    this.gain = { value: 1 };
  }
}

class FakeAudioContext {
  constructor() {
    this.sampleRate = 16000;
    this.state = 'running';
    this.destination = {};
    this.closed = false;
    this.processor = null;
  }
  async resume() { this.state = 'running'; }
  createMediaStreamSource() { return new FakeNode(); }
  createScriptProcessor() {
    this.processor = new FakeProcessor();
    return this.processor;
  }
  createGain() { return new FakeGain(); }
  async close() {
    this.closed = true;
    this.state = 'closed';
  }
}

function makeFakes() {
  const createdSockets = [];
  class FakeWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this.onclose = null;
      createdSockets.push(this);
      queueMicrotask(() => {
        if (this.autoOpen === false || this.readyState !== 0) return;
        this.readyState = 1;
        this.onopen?.({});
      });
    }
    send(data) {
      if (this.readyState !== 1) throw new Error('socket is not open');
      this.sent.push(data);
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      const handler = this.onclose;
      this.onclose = null;
      handler?.({});
    }
    serverClose() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      const handler = this.onclose;
      this.onclose = null;
      handler?.({});
    }
    serverMessage(event) {
      this.onmessage?.({ data: JSON.stringify(event) });
    }
    serverError() {
      this.onerror?.({});
    }
  }
  const timers = [];
  const mediaDevices = new FakeMediaDevices();
  const contexts = [];
  class TrackedAudioContext extends FakeAudioContext {
    constructor() {
      super();
      contexts.push(this);
    }
  }
  const setTimeoutImpl = (fn, ms) => {
    const timer = { fn, ms, cancelled: false };
    timers.push(timer);
    return timer;
  };
  const clearTimeoutImpl = (timer) => {
    if (timer) timer.cancelled = true;
  };
  const runTimer = (ms) => {
    const timer = timers.find((item) => item.ms === ms && !item.cancelled);
    if (!timer) throw new Error(`no active timer for ${ms}ms`);
    timer.cancelled = true;
    timer.fn();
  };
  return {
    FakeWebSocket,
    TrackedAudioContext,
    mediaDevices,
    contexts,
    createdSockets,
    timers,
    setTimeoutImpl,
    clearTimeoutImpl,
    runTimer,
  };
}

async function flush(times = 6) {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

function createAdapter(fakes, handlers = {}, extra = {}) {
  return new VoiceAdapter({
    url: 'wss://example.test/vosk/asr',
    mediaDevices: fakes.mediaDevices,
    AudioContextClass: fakes.TrackedAudioContext,
    WebSocketClass: fakes.FakeWebSocket,
    location: { protocol: 'https:', host: 'example.test' },
    setTimeoutImpl: fakes.setTimeoutImpl,
    clearTimeoutImpl: fakes.clearTimeoutImpl,
    ...handlers,
    ...extra,
  });
}

test('VoiceAdapter：编码 PCM16LE 且检查浏览器支持', () => {
  const buffer = encodePcm16Le(new Float32Array([0, 0.5, -0.5, 1, -1]));
  const view = new DataView(buffer);
  assertEqual(buffer.byteLength, 10);
  assertEqual(view.getInt16(0, true), 0);
  assertEqual(view.getInt16(2, true), 16383);
  assertEqual(view.getInt16(4, true), -16384);
  assertEqual(view.getInt16(6, true), 32767);
  assertEqual(view.getInt16(8, true), -32768);

  const fakes = makeFakes();
  assertEqual(createAdapter(fakes).isSupported(), true);
  assertEqual(new VoiceAdapter({ mediaDevices: null, AudioContextClass: null, WebSocketClass: null }).isSupported(), false);
});

test('VoiceAdapter：backend=moonshine 使用 /moonshine/asr 与 /moonshine/health', async () => {
  const fakes = makeFakes();
  const adapter = createAdapter(fakes, {}, {
    url: undefined,
    backend: 'moonshine',
    location: { protocol: 'https:', host: 'example.test' },
  });
  assertEqual(adapter.socketUrl(), 'wss://example.test/moonshine/asr');

  const healthUrls = [];
  const moonshineHealth = createAdapter(fakes, {}, {
    url: undefined,
    backend: 'moonshine',
    fetchImpl: async (url) => {
      healthUrls.push(url);
      return { ok: true, json: async () => ({ status: 'ok' }) };
    },
  });
  const health = await moonshineHealth.health();
  assertEqual(health.ok, true);
  assertEqual(healthUrls[0], '/moonshine/health');
});

test('VoiceAdapter：未指定 backend 时默认聚合 backend', () => {
  const fakes = makeFakes();
  const adapter = createAdapter(fakes, {}, {
    url: undefined,
    location: { protocol: 'https:', host: 'example.test' },
  });
  assertEqual(adapter.socketUrl(), 'wss://example.test/ensemble/asr');
});

test('VoiceAdapter：backend=ensemble 使用 /ensemble/asr 与 /ensemble/health', async () => {
  const fakes = makeFakes();
  const adapter = createAdapter(fakes, {}, {
    url: undefined,
    backend: 'ensemble',
    location: { protocol: 'https:', host: 'example.test' },
  });
  assertEqual(adapter.socketUrl(), 'wss://example.test/ensemble/asr');
  const urls = [];
  const healthAdapter = createAdapter(fakes, {}, {
    url: undefined,
    backend: 'ensemble',
    fetchImpl: async (url) => {
      urls.push(url);
      return { ok: true, json: async () => ({ status: 'ok' }) };
    },
  });
  const health = await healthAdapter.health();
  assertEqual(health.ok, true);
  assertEqual(urls[0], '/ensemble/health');
});

test('VoiceAdapter：点击时先解锁 AudioContext，start 复用且麦克风约束用 ideal', async () => {
  const fakes = makeFakes();
  const adapter = createAdapter(fakes);
  adapter.primeAudio();
  assertEqual(fakes.contexts.length, 1);
  assertEqual(fakes.contexts[0].state, 'running');
  const startPromise = adapter.start();
  await flush();
  fakes.createdSockets[0].serverMessage({ type: 'started' });
  await startPromise;
  assertEqual(fakes.contexts.length, 1);
  assertEqual(fakes.mediaDevices.constraints.audio.channelCount.ideal, 1);
  assertEqual(fakes.mediaDevices.constraints.audio.sampleRate.ideal, 16000);
  adapter.abort();
});

test('VoiceAdapter：识别事件、partial 文本与 logger', async () => {
  const fakes = makeFakes();
  const logs = [];
  const interims = [];
  const adapter = createAdapter(fakes, {
    onInterim: (text) => interims.push(text),
  }, {
    url: 'wss://example.test/vosk/asr',
    grammar: ['pencil', 'pencil'],
    logger: { info: (...args) => logs.push(args) },
  });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  const start = JSON.parse(socket.sent[0]);
  assertEqual(start.type, 'start');
  assertEqual(start.grammar[0], 'pencil');
  socket.serverMessage({ type: 'started', stream_id: adapter.streamId });
  await startPromise;
  socket.serverMessage({ type: 'partial', text: 'p e' });
  assertEqual(interims[0], 'p e');
  assert(logs.some((args) => args.includes('interim') && args.includes('p e')));
  assert(logs.some((args) => args[2]?.type === 'partial'));
  adapter.abort();
});

test('VoiceAdapter：ensemble 的 partial/final source 透传给前端', async () => {
  const fakes = makeFakes();
  const interims = [];
  const finals = [];
  const adapter = createAdapter(fakes, {
    onInterim: (text, event) => interims.push({ text, event }),
    onFinal: (event) => finals.push(event),
  });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  socket.serverMessage({ type: 'started', stream_id: adapter.streamId });
  await startPromise;
  socket.serverMessage({ type: 'partial', text: 'f', source: 'vosk' });
  socket.serverMessage({ type: 'final', text: 'f', source: 'moonshine' });
  assertEqual(interims[0].text, 'f');
  assertEqual(interims[0].event.source, 'vosk');
  assertEqual(finals[0].source, 'moonshine');
  adapter.abort();
});

test('VoiceAdapter：Vosk 协议发送 grammar、partial/final 与 stop/stopped', async () => {
  const fakes = makeFakes();
  const states = [];
  const finals = [];
  const adapter = createAdapter(fakes, {
    onState: (state) => states.push(state),
    onFinal: (event) => finals.push(event.text),
  }, {
    url: 'wss://example.test/vosk/asr',
  });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  assertEqual(socket.url, 'wss://example.test/vosk/asr');
  socket.serverMessage({ type: 'started', stream_id: adapter.streamId });
  await startPromise;
  assertEqual(states.at(-1), 'listening');
  adapter.setGrammar(['pencil']);
  assertEqual(JSON.parse(socket.sent.at(-1)).type, 'set_grammar');
  socket.serverMessage({ type: 'final', text: 'pencil' });
  assertEqual(finals[0], 'pencil');
  const stopped = adapter.stop();
  assertEqual(JSON.parse(socket.sent.at(-1)).type, 'stop');
  socket.serverMessage({ type: 'stopped' });
  await stopped;
  assertEqual(adapter.active, false);
  assertEqual(states.at(-1), 'off');
});

test('VoiceAdapter：Vosk 音频发送受 pause/resume 控制，stop 释放麦克风', async () => {
  const fakes = makeFakes();
  const states = [];
  const levels = [];
  const adapter = createAdapter(fakes, {
    onState: (state) => states.push(state),
    onLevel: (level) => levels.push(level),
  });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  socket.serverMessage({ type: 'started' });
  await startPromise;
  const context = fakes.contexts[0];
  const stream = fakes.mediaDevices.stream;
  const send = () => context.processor.onaudioprocess({
    inputBuffer: { getChannelData: () => new Float32Array([0.25, -0.25]) },
  });
  send();
  const afterSend = socket.sent.length;
  assert(socket.sent.at(-1) instanceof ArrayBuffer);
  assert(levels.length > 0, '正常聆听时音频回调会更新音量');

  adapter.pause();
  const afterPauseLevels = levels.length;
  send();
  assertEqual(socket.sent.length, afterSend);
  assertEqual(levels.length, afterPauseLevels, '朗读暂停期间不再处理音频');
  adapter.resume();
  send();
  assertEqual(socket.sent.length, afterSend + 1);
  assert(levels.length > afterPauseLevels, '恢复后重新处理音频');

  const stopPromise = adapter.stop();
  assertEqual(JSON.parse(socket.sent.at(-1)).type, 'stop');
  assertEqual(stream.tracks[0].stopCount > 0, true);
  assertEqual(context.closed, true);
  assertEqual(states.includes('stopping'), true);
  socket.serverMessage({ type: 'stopped' });
  await stopPromise;
  assertEqual(states.at(-1), 'off');
  assertEqual(adapter.active, false);
});

test('VoiceAdapter：连接完成前的开头音频会缓存并在 started 后补发', async () => {
  const fakes = makeFakes();
  const adapter = createAdapter(fakes, {}, {
    url: undefined,
    backend: 'ensemble',
    location: { protocol: 'https:', host: 'example.test' },
  });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  const context = fakes.contexts[0];
  const send = () => context.processor.onaudioprocess({
    inputBuffer: { getChannelData: () => new Float32Array([0.25, -0.25]) },
  });
  // 连接尚未 started 时先采集到开头音频；不应立刻丢，也不应提前发。
  send();
  send();
  assertEqual(socket.sent.length, 1);
  assertEqual(JSON.parse(socket.sent[0]).type, 'start');
  assertEqual(adapter.prebuffer.length, 2);

  socket.serverMessage({ type: 'started', stream_id: adapter.streamId });
  await startPromise;
  assertEqual(adapter.prebuffer.length, 0);
  assertEqual(socket.sent.length, 3);
  assert(socket.sent[1] instanceof ArrayBuffer);
  assert(socket.sent[2] instanceof ArrayBuffer);
  adapter.abort();
});

test('VoiceAdapter：TTS 暂停丢弃开头缓存，恢复时唤醒 suspended AudioContext', async () => {
  const fakes = makeFakes();
  const adapter = createAdapter(fakes, {}, {
    url: undefined,
    backend: 'ensemble',
    location: { protocol: 'https:', host: 'example.test' },
  });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  const context = fakes.contexts[0];
  context.processor.onaudioprocess({
    inputBuffer: { getChannelData: () => new Float32Array([0.25, -0.25]) },
  });
  assert(adapter.prebuffer.length > 0);
  adapter.pause();
  assertEqual(adapter.prebuffer.length, 0);
  context.state = 'suspended';
  adapter.resume();
  await flush();
  assertEqual(context.state, 'running');
  socket.serverMessage({ type: 'started', stream_id: adapter.streamId });
  await startPromise;
  adapter.abort();
});

test('VoiceAdapter：TTS 后恢复只打开发送门控，不重新请求麦克风也不断连接', async () => {
  const fakes = makeFakes();
  const adapter = createAdapter(fakes, {}, {
    navigator: {
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
      platform: 'iPad',
      maxTouchPoints: 5,
    },
  });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  socket.serverMessage({ type: 'started', stream_id: adapter.streamId });
  await startPromise;
  assertEqual(fakes.mediaDevices.calls, 1);
  assertEqual(fakes.mediaDevices.stream.tracks[0].stopCount, 0);
  adapter.pause();
  adapter.resume();
  await flush(12);
  assertEqual(fakes.mediaDevices.calls, 1);
  assertEqual(fakes.mediaDevices.stream.tracks[0].stopCount, 0);
  assertEqual(fakes.contexts.length, 1);
  assertEqual(adapter.active, true);
  assertEqual(socket.readyState, socket.constructor.OPEN);
  adapter.abort();
});

test('VoiceAdapter：掉线后保留媒体并退避重连，重连使用新 streamId', async () => {
  const fakes = makeFakes();
  const states = [];
  const errors = [];
  const adapter = createAdapter(fakes, {
    onState: (state) => states.push(state),
    onError: (code) => errors.push(code),
  });
  const startPromise = adapter.start();
  await flush();
  const first = fakes.createdSockets[0];
  first.serverMessage({ type: 'started' });
  await startPromise;
  const firstTurn = adapter.streamId;
  assertEqual(fakes.mediaDevices.calls, 1);

  first.serverClose();
  assertEqual(states.at(-1), 'retrying');
  assert(errors.includes('network'));
  const retryTimer = fakes.timers.find((timer) => !timer.cancelled && timer.ms === 1000);
  assert(retryTimer);
  retryTimer.cancelled = true;
  retryTimer.fn();
  await flush();
  const second = fakes.createdSockets[1];
  assert(second);
  assertEqual(fakes.mediaDevices.calls, 1);
  assertEqual(fakes.contexts.length, 1);
  const secondStart = JSON.parse(second.sent[0]);
  assert(secondStart.stream_id !== firstTurn);
  second.serverMessage({ type: 'started' });
  await flush();
  assertEqual(states.at(-1), 'listening');
  adapter.abort();
});

test('VoiceAdapter：致命服务错误进入 error 并释放麦克风', async () => {
  const fakes = makeFakes();
  const states = [];
  const errors = [];
  const adapter = createAdapter(fakes, {
    onState: (state) => states.push(state),
    onError: (code, message) => errors.push({ code, message }),
  });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  socket.serverMessage({ type: 'started' });
  await startPromise;
  socket.serverMessage({ type: 'error', message: 'bad request' });
  assertEqual(errors.at(-1).code, 'server');
  assertEqual(states.at(-1), 'error');
  assertEqual(adapter.active, false);
  assertEqual(fakes.mediaDevices.stream.tracks[0].stopCount > 0, true);

  const unsupported = createAdapter(makeFakes(), { mediaDevices: null });
  await assertRejects(() => unsupported.start(), /voice input is not supported/);
});

test('VoiceAdapter：健康检查识别可用与不可用', async () => {
  const ok = await checkVoiceHealth({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ status: 'ok', sessions: 0, max_sessions: 8 }),
    }),
    setTimeoutImpl: (fn) => ({ fn }),
    clearTimeoutImpl: () => {},
  });
  assertEqual(ok.ok, true);
  assertEqual(ok.maxSessions, 8);

  const down = await checkVoiceHealth({
    fetchImpl: async () => { throw new Error('network'); },
    setTimeoutImpl: (fn) => ({ fn }),
    clearTimeoutImpl: () => {},
  });
  assertEqual(down.ok, false);
  assertEqual(down.code, 'network');
});
