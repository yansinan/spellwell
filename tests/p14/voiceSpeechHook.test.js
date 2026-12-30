/**
 * @layer tests
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 */

import { createSpeechService } from '../../src/ui/speech.js';
import { assert, assertDeepEqual, test } from '../harness.js';

class FakeUtterance {
  constructor(text) {
    this.text = text;
    this.listeners = new Map();
  }
  addEventListener(type, fn) {
    this.listeners.set(type, fn);
  }
  emit(type, event = {}) {
    this.listeners.get(type)?.(event);
  }
}

function makeSynth() {
  return {
    spoken: [],
    cancelled: 0,
    speaking: false,
    pending: false,
    getVoices() { return []; },
    speak(utterance) { this.spoken.push(utterance); this.speaking = true; },
    cancel() { this.cancelled += 1; this.speaking = false; },
    addEventListener() {},
  };
}

test('朗读：开始/结束通过 onChange 通知，stop 也会复位', () => {
  const synth = makeSynth();
  const changes = [];
  const service = createSpeechService({
    synth,
    Utterance: FakeUtterance,
    storage: null,
    onChange: (speaking) => changes.push(speaking),
  });
  service.speakWord('cat');
  synth.spoken[0].emit('start');
  synth.spoken[0].emit('end');
  service.speakWord('dog');
  synth.spoken[1].emit('start');
  service.stop();
  assertDeepEqual(changes, [true, false, true, false]);
});

test('朗读：TTS 未真正开始（自动播放被阻止）时不会通知暂停语音', () => {
  const synth = { spoken: [], cancelled: 0, speaking: false, pending: false, getVoices() { return []; }, speak(u) { this.spoken.push(u); }, cancel() { this.cancelled += 1; }, addEventListener() {} };
  const changes = [];
  const service = createSpeechService({ synth, Utterance: FakeUtterance, storage: null, onChange: (speaking) => changes.push(speaking) });
  service.speakWord('book');
  assertDeepEqual(changes, []);
});

test('朗读：移动端不触发 end 时看门狗仍会复位，避免语音永久暂停', () => {
  const synth = makeSynth();
  const changes = [];
  const timers = [];
  const service = createSpeechService({
    synth,
    Utterance: FakeUtterance,
    storage: null,
    onChange: (speaking) => changes.push(speaking),
    setTimeoutImpl: (fn, ms) => {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return timer;
    },
    clearTimeoutImpl: (timer) => {
      if (timer) timer.cancelled = true;
    },
  });
  service.speakWord('book');
  synth.spoken[0].emit('start');
  assertDeepEqual(changes, [true]);
  const timer = timers.find((item) => !item.cancelled);
  assert(timer);
  timer.fn();
  assertDeepEqual(changes, [true, false]);
});

test('朗读：end 丢失但 synth 已停止时，状态轮询会在约 0.5 秒内复位', () => {
  const synth = makeSynth();
  const changes = [];
  const timers = [];
  const service = createSpeechService({
    synth,
    Utterance: FakeUtterance,
    storage: null,
    onChange: (speaking) => changes.push(speaking),
    setTimeoutImpl: (fn, ms) => {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return timer;
    },
    clearTimeoutImpl: (timer) => {
      if (timer) timer.cancelled = true;
    },
  });
  service.speakWord('book');
  assert(synth.speaking === true);
  // 先确认轮询确实观察到 speaking=true；再模拟停止且 end 丢失。
  const firstPoll = timers.filter((item) => item.ms === 250 && !item.cancelled).at(-1);
  assert(firstPoll);
  firstPoll.fn();
  synth.speaking = false;
  synth.pending = false;
  const secondPoll = timers.filter((item) => item.ms === 250 && !item.cancelled).at(-1);
  assert(secondPoll);
  secondPoll.fn();
  assertDeepEqual(changes, [true]);
  const thirdPoll = timers.filter((item) => item.ms === 250 && !item.cancelled).at(-1);
  assert(thirdPoll);
  thirdPoll.fn();
  assertDeepEqual(changes, [true, false]);
});
