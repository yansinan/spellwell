/**
 * @layer tests
 * @phase P14
 * @doc §6.2 UI 风格参考：多邻国
 */

import { createSoundPlayer } from '../../src/ui/sound.js';
import { assertEqual, test } from '../harness.js';

function makeAudioContextClass() {
  const started = [];
  class FakeAudioContext {
    constructor() {
      this.currentTime = 0;
      this.state = 'running';
      this.destination = {};
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start(at) { started.push(at); },
        stop() {},
      };
    }
    createGain() {
      return {
        gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    }
    createDynamicsCompressor() {
      return {
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
        connect() {},
      };
    }
    resume() { return Promise.resolve(); }
  }
  return { FakeAudioContext, started };
}

test('音效：语音提示音不跟随静音开关，普通音效仍受静音控制', () => {
  const { FakeAudioContext, started } = makeAudioContextClass();
  const player = createSoundPlayer({ AudioContextClass: FakeAudioContext });
  player.toggleMuted();
  assertEqual(player.isMuted(), true);

  player.tap();
  assertEqual(started.length, 0);
  player.listenStart();
  assertEqual(started.length, 1);
  player.listenEnd();
  assertEqual(started.length, 2);

  player.toggleMuted();
  assertEqual(player.isMuted(), false);
  player.tap();
  assertEqual(started.length, 3);
});

