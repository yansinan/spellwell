/**
 * @layer tests
 * @phase P14
 * @doc §2.1 孩子端（学习模块）
 *
 * Moonshine 字母口述实验后端守卫：镜像只含依赖，server.py/模型只读挂载；
 * 同源代理与前端后端切换（默认聚合，?voice=moonshine 单独使用）。
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, assertIncludes, assertMatch, test } from '../harness.js';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testsDir, '..', '..');
async function read(relativePath) {
  return readFile(path.join(root, relativePath), 'utf8');
}

const compose = await read('docker-compose.yml');
const dockerfile = await read('tools/moonshine/Dockerfile');
const server = await read('tools/moonshine/app/server.py');
const serve = await read('tools/serve.mjs');
const screen = await read('src/ui/PracticeScreen.js');

test('moonshineSidecar：镜像只含依赖，server.py/模型由 Compose 只读挂载', () => {
  assertIncludes(compose, 'moonshine:');
  assertIncludes(compose, './tools/moonshine/app:/app/src:ro');
  assertIncludes(compose, './tools/moonshine/models:/app/models:ro');
  assertIncludes(compose, 'ASR_MOONSHINE_URL=ws://moonshine:8768/moonshine/asr');
  assertMatch(dockerfile, /FROM python:3\.11-slim/);
  assertMatch(dockerfile, /COPY wheels\/ \/tmp\/wheels\//);
  assert(!dockerfile.includes('COPY app'), '业务代码不能打进镜像');
  assert(!dockerfile.includes('models'), '模型不能打进镜像');
  assertIncludes(server, 'MOONSHINE_FLAG_SPELLING_MODE');
  assertIncludes(server, 'LetterLineListener');
  assertIncludes(server, 'classify_sequence');
  assert(!server.includes('cleaned = re.sub'), 'Moonshine 不能把整词拆成字母');
  assertIncludes(server, 'LineTextChanged');
  assertIncludes(server, 'transcription_interval');
  assertIncludes(server, 'vad_threshold');
  assertIncludes(server, 'return_audio_data');
  assertIncludes(server, '"/moonshine/health"');
  assertIncludes(server, '"/moonshine/asr"');
});

test('moonshineSidecar：服务端提供 Vosk 兼容协议与 letter/final 事件', () => {
  assertIncludes(server, 'command.get("type") == "start"');
  assertIncludes(server, 'command.get("type") == "stop"');
  assertIncludes(server, '"type": "started"');
  assertIncludes(server, '"type": "final"');
  assertIncludes(server, '"type": "letter"');
  assertIncludes(server, 'def decode_pcm16le');
});

test('moonshineSidecar：同源代理与前端后端切换', () => {
  assertIncludes(serve, 'ASR_MOONSHINE_URL');
  assertIncludes(serve, "pathname === '/moonshine/asr'");
  assertIncludes(serve, "pathname === '/moonshine/health'");
  assertIncludes(screen, 'voiceBackendFromLocation');
  assertIncludes(screen, "if (voice === 'vosk') return 'vosk'");
  assertIncludes(screen, "if (voice === 'moonshine') return 'moonshine'");
  assertIncludes(screen, "return 'ensemble'");
  assertIncludes(screen, '#voiceBackend = voiceBackendFromLocation()');
  assertIncludes(screen, 'backend: this.#voiceBackend');
});

test('moonshineSidecar：依赖 wheel 由宿主脚本准备且不提交', async () => {
  const ignore = await read('.gitignore');
  assertIncludes(ignore, 'tools/moonshine/models/');
  assertIncludes(ignore, 'tools/moonshine/wheels/');
});
