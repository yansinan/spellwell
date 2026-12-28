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
    url: 'wss://example.test/v2/asr',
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

test('VoiceAdapter：点击时先解锁 AudioContext，start 复用且麦克风约束用 ideal', async () => {
  const fakes = makeFakes();
  const adapter = createAdapter(fakes);
  adapter.primeAudio();
  assertEqual(fakes.contexts.length, 1);
  assertEqual(fakes.contexts[0].state, 'running');
  await adapter.start();
  assertEqual(fakes.contexts.length, 1);
  assertEqual(fakes.mediaDevices.constraints.audio.channelCount.ideal, 1);
  assertEqual(fakes.mediaDevices.constraints.audio.sampleRate.ideal, 16000);
  adapter.abort();
});

test('VoiceAdapter：识别事件、VAD 与 interim 文本写入注入 logger', async () => {
  const fakes = makeFakes();
  const logs = [];
  const adapter = createAdapter(fakes, {}, {
    logger: { info: (...args) => logs.push(args) },
  });
  await adapter.start();
  const socket = fakes.createdSockets[0];
  socket.serverMessage({ mode: '2pass-online', text: 'B', is_final: false });
  socket.serverMessage({ type: 'vad-start' });
  socket.serverMessage({ type: 'vad-end', start_ms: 0, end_ms: 300 });
  assert(logs.some((args) => args.includes('interim') && args.includes('B')));
  assert(logs.some((args) => args[2]?.type === 'vad-start'));
  assert(logs.some((args) => args[2]?.type === 'vad-end'));
  adapter.abort();
});

test('VoiceAdapter：Vosk 协议发送 grammar、接收 partial/final 并使用 stop/stopped', async () => {
  const fakes = makeFakes();
  const states = [];
  const finals = [];
  const interims = [];
  const adapter = createAdapter(fakes, {
    onState: (state) => states.push(state),
    onFinal: (event) => finals.push(event.text),
    onInterim: (text) => interims.push(text),
  }, {
    protocol: 'vosk',
    url: 'wss://example.test/vosk/asr',
  });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  assertEqual(socket.url, 'wss://example.test/vosk/asr');
  const start = JSON.parse(socket.sent[0]);
  assertEqual(start.type, 'start');
  assertEqual(Array.isArray(start.grammar), true);
  socket.serverMessage({ type: 'started', stream_id: adapter.streamId });
  await startPromise;
  assertEqual(states.at(-1), 'listening');
  adapter.setGrammar(['pencil']);
  assertEqual(JSON.parse(socket.sent.at(-1)).type, 'set_grammar');
  socket.serverMessage({ type: 'partial', text: 'p e' });
  socket.serverMessage({ type: 'final', text: 'pencil' });
  assertEqual(interims[0], 'p e');
  assertEqual(finals[0], 'pencil');
  const stopped = adapter.stop();
  assertEqual(JSON.parse(socket.sent.at(-1)).type, 'stop');
  socket.serverMessage({ type: 'stopped' });
  await stopped;
  assertEqual(adapter.active, false);
});

test('VoiceAdapter：连接发送 2pass 配置，接收离线结果并去重最终重复', async () => {
  const fakes = makeFakes();
  const states = [];
  const finals = [];
  const errors = [];
  const adapter = createAdapter(fakes, {
    onState: (state, detail) => states.push({ state, detail }),
    onFinal: (event) => finals.push(event),
    onError: (code, message) => errors.push({ code, message }),
  });
  await adapter.start();
  const socket = fakes.createdSockets[0];
  assertEqual(socket.url, 'wss://example.test/v2/asr');
  assertEqual(socket.sent.length, 1);
  const config = JSON.parse(socket.sent[0]);
  assertEqual(config.mode, '2pass');
  assertEqual(config.wav_format, 'pcm');
  assertEqual(config.is_speaking, true);
  assertEqual(config.audio_fs, 16000);
  assertEqual(config.itn, false);
  assertEqual(config.chunk_size[0], 5);
  assert(adapter.streamId);
  assertEqual(states.map((item) => item.state).includes('connecting'), true);
  assertEqual(states.at(-1).state, 'listening');

  const context = fakes.contexts[0];
  context.processor.onaudioprocess({
    inputBuffer: { getChannelData: () => new Float32Array([0, 0.5, -0.5, 1]) },
  });
  const binary = socket.sent.at(-1);
  assert(binary instanceof ArrayBuffer);
  assertEqual(binary.byteLength, 8);

  socket.serverMessage({
    mode: '2pass-offline',
    wav_name: config.wav_name,
    text: 'c a t',
    is_final: false,
  });
  assertEqual(finals.length, 1);
  assertEqual(finals[0].text, 'c a t');
  assertEqual(finals[0].final, false);

  // 输入结束后的最终修正与上一句相同：不重复提交。
  socket.serverMessage({
    mode: '2pass-offline',
    wav_name: config.wav_name,
    text: 'c a t',
    is_final: true,
  });
  assertEqual(finals.length, 1);
  assertEqual(errors.length, 0);
});

test('VoiceAdapter：暂停/恢复只控制音频发送，停止等待最终结果并释放资源', async () => {
  const fakes = makeFakes();
  const states = [];
  const finals = [];
  const adapter = createAdapter(fakes, {
    onState: (state) => states.push(state),
    onFinal: (event) => finals.push(event),
  });
  await adapter.start();
  const socket = fakes.createdSockets[0];
  const context = fakes.contexts[0];
  const stream = fakes.mediaDevices.stream;
  const send = () => context.processor.onaudioprocess({
    inputBuffer: { getChannelData: () => new Float32Array([0.25, -0.25]) },
  });
  send();
  const afterSend = socket.sent.length;

  adapter.pause();
  send();
  assertEqual(socket.sent.length, afterSend);
  adapter.resume();
  send();
  assertEqual(socket.sent.length, afterSend + 1);

  const stopPromise = adapter.stop();
  assertEqual(socket.sent.at(-1), JSON.stringify({ is_speaking: false, is_end: true }));
  assertEqual(stream.tracks[0].stopCount > 0, true);
  assertEqual(context.closed, true);
  assertEqual(states.includes('stopping'), true);

  socket.serverMessage({
    mode: '2pass-offline',
    wav_name: adapter.streamId,
    text: 'c',
    is_final: false,
  });
  socket.serverMessage({
    mode: '2pass-offline',
    wav_name: adapter.streamId,
    text: 'c',
    is_final: true,
  });
  await stopPromise;
  assertEqual(finals.length, 1);
  assertEqual(states.at(-1), 'off');
  assertEqual(adapter.active, false);
});

test('VoiceAdapter：掉线后保留媒体并退避重连，重连使用新 streamId', async () => {
  const fakes = makeFakes();
  const states = [];
  const errors = [];
  const adapter = createAdapter(fakes, {
    onState: (state) => states.push(state),
    onError: (code) => errors.push(code),
  });
  await adapter.start();
  const first = fakes.createdSockets[0];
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
  const secondConfig = JSON.parse(second.sent[0]);
  assert(secondConfig.wav_name !== firstTurn);
  assertEqual(states.at(-1), 'listening');
});

test('VoiceAdapter：致命服务错误进入 error 并释放麦克风', async () => {
  const fakes = makeFakes();
  const states = [];
  const errors = [];
  const adapter = createAdapter(fakes, {
    onState: (state) => states.push(state),
    onError: (code, message) => errors.push({ code, message }),
  });
  await adapter.start();
  const socket = fakes.createdSockets[0];
  socket.serverMessage({ type: 'error', message: 'bad request' });
  assertEqual(errors.at(-1).code, 'server');
  assertEqual(states.at(-1), 'error');
  assertEqual(adapter.active, false);
  assertEqual(fakes.mediaDevices.stream.tracks[0].stopCount > 0, true);

  const unsupported = createAdapter(makeFakes(), { mediaDevices: null });
  await assertRejects(() => unsupported.start(), /voice input is not supported/);
});

test('VoiceAdapter：旧 /asr 协议等待 started、收 final 并用 stop/stopped 收尾', async () => {
  const fakes = makeFakes();
  const states = [];
  const finals = [];
  const adapter = createAdapter(fakes, {
    onState: (state) => states.push(state),
    onFinal: (event) => finals.push(event),
  }, { url: null, protocol: 'legacy', language: 'en' });
  const startPromise = adapter.start();
  await flush();
  const socket = fakes.createdSockets[0];
  assertEqual(socket.url, 'wss://example.test/asr?language=en');
  const startMessage = JSON.parse(socket.sent[0]);
  assertEqual(startMessage.type, 'start');
  assert(startMessage.stream_id);
  assertEqual(states.includes('listening'), false);

  const context = fakes.contexts[0];
  const send = () => context.processor.onaudioprocess({
    inputBuffer: { getChannelData: () => new Float32Array([0.25, -0.25]) },
  });
  send();
  assertEqual(socket.sent.length, 1);
  assertEqual(context.processor.onaudioprocess !== null, true);

  socket.serverMessage({ type: 'started', stream_id: startMessage.stream_id });
  await startPromise;
  assertEqual(states.at(-1), 'listening');
  send();
  assert(socket.sent.at(-1) instanceof ArrayBuffer);

  socket.serverMessage({ type: 'final', text: 'B', stream_id: startMessage.stream_id });
  assertEqual(finals.at(-1).text, 'B');

  const stopPromise = adapter.stop();
  assertEqual(socket.sent.at(-1), JSON.stringify({ type: 'stop', stream_id: startMessage.stream_id }));
  socket.serverMessage({ type: 'stopped', stream_id: startMessage.stream_id });
  await stopPromise;
  assertEqual(states.at(-1), 'off');
  assertEqual(adapter.active, false);
});

test('VoiceAdapter：健康检查识别可用与不可用', async () => {
  const ok = await checkVoiceHealth({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ status: 'ok', runtime_available: true, sessions: 0, max_sessions: 8 }),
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

  const unsupported = await checkVoiceHealth({ fetchImpl: null });
  assertEqual(unsupported.ok, false);
  assertEqual(unsupported.code, 'unsupported');
});
