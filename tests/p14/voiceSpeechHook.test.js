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
    getVoices() { return []; },
    speak(utterance) { this.spoken.push(utterance); },
    cancel() { this.cancelled += 1; },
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
  synth.spoken[0].emit('end');
  service.speakWord('dog');
  service.stop();
  assertDeepEqual(changes, [true, false, true, false]);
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
  assertDeepEqual(changes, [true]);
  const timer = timers.find((item) => !item.cancelled);
  assert(timer);
  timer.fn();
  assertDeepEqual(changes, [true, false]);
});
