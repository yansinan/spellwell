/**
 * @layer tests
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 *
 * Vosk + Moonshine 聚合 sidecar 守卫：同一份音频 fanout、事件合并、
 * 前端默认 ensemble；?voice=vosk / ?voice=moonshine 可单独对照。
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertIncludes, assertMatch, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');
async function read(relativePath) {
  return readFile(path.join(root, relativePath), 'utf8');
}

const compose = await read('docker-compose.yml');
const server = await read('tools/ensemble/app/server.py');
const serve = await read('tools/serve.mjs');
const screen = await read('src/ui/PracticeScreen.js');
const adapter = await read('src/input/VoiceAdapter.js');

test('ensembleSidecar：Compose 聚合服务与同源代理已接线', () => {
  assertIncludes(compose, 'ensemble:');
  assertIncludes(compose, 'container_name: spellwell-ensemble');
  assertIncludes(compose, './tools/ensemble/app:/app/ensemble:ro');
  assertIncludes(compose, 'ASR_ENSEMBLE_URL=ws://ensemble:8769/ensemble/asr');
  assertIncludes(compose, 'VOSK_ASR_URL=ws://vosk:8767/vosk/asr');
  assertIncludes(compose, 'MOONSHINE_ASR_URL=ws://moonshine:8768/moonshine/asr');
  assertIncludes(serve, 'ASR_ENSEMBLE_URL');
  assertIncludes(serve, "pathname === '/ensemble/asr'");
  assertIncludes(serve, "pathname === '/ensemble/health'");
});

test('ensembleSidecar：同一音频同时发两个上游并合并事件', () => {
  assertIncludes(server, 'class AggregateSession');
  assertIncludes(server, 'forward_audio');
  assertIncludes(server, 'asyncio.gather');
  assertIncludes(server, 'BACKENDS = {"vosk": VOSK_ASR_URL, "moonshine": MOONSHINE_ASR_URL}');
  assertIncludes(server, '"type": "started"');
  assertIncludes(server, '"type": "partial"');
  assertIncludes(server, '"type": "final"');
  assertIncludes(server, '"type": "stopped"');
  assertIncludes(server, '"/ensemble/health"');
  assertIncludes(server, '"/ensemble/asr"');
  assertMatch(server, /status": "ok" if ok else "degraded"/);
});

test('ensembleSidecar：前端默认聚合，可单独回退 Vosk/Moonshine', () => {
  assertIncludes(screen, "if (voice === 'vosk') return 'vosk'");
  assertIncludes(screen, "if (voice === 'moonshine') return 'moonshine'");
  assertIncludes(screen, "return 'ensemble'");
  assertIncludes(adapter, "ensemble: '/ensemble/asr'");
  assertIncludes(adapter, "'/ensemble/health'");
});
