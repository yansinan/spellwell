/**
 * @layer tools
 * @phase P0
 * @doc §3.1 技术选型
 *
 * 零依赖静态服务器。ES Modules 不能通过 file:// 加载，开发时必须走 HTTP。
 * 用法：node tools/serve.mjs  （PORT=4173 可覆盖）
 */

import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSyncUpstream } from './sync-upstream.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT ?? 4173);
const host = process.env.HOST ?? '0.0.0.0';
// 上游默认是对外的同步入口（dewfor nginx，路径自带 /sync）。
// 覆写时可直接写全路径 https://sync.z-core.cn/sync；直连 IP:4010 则不带 /sync。
const syncServer = process.env.SYNC_SERVER_URL ?? 'https://sync.z-core.cn/sync';
// 兼容旧配置：上游为域名根（https://sync.z-core.cn）时用 1 保留 /sync 前缀。
const syncKeepPrefix = process.env.SYNC_KEEP_PREFIX === '1';
// Vosk 受限词表字母模式：本项目自带的 sidecar（tools/vosk），默认本机 8767。
const asrVoskUrl = process.env.ASR_VOSK_URL ?? 'ws://127.0.0.1:8767/vosk/asr';
const asrVoskHealthUrl = process.env.ASR_VOSK_HEALTH_URL ?? 'http://127.0.0.1:8767/vosk/health';
// 实验 Moonshine sidecar（tools/moonshine），默认本机 8768；?voice=moonshine 时使用。
const asrMoonshineUrl = process.env.ASR_MOONSHINE_URL ?? 'ws://127.0.0.1:8768/moonshine/asr';
const asrMoonshineHealthUrl = process.env.ASR_MOONSHINE_HEALTH_URL ?? 'http://127.0.0.1:8768/moonshine/health';
// Vosk + Moonshine 聚合 sidecar（tools/ensemble），默认本机 8769；前端默认使用。
const asrEnsembleUrl = process.env.ASR_ENSEMBLE_URL ?? 'ws://127.0.0.1:8769/ensemble/asr';
const asrEnsembleHealthUrl = process.env.ASR_ENSEMBLE_HEALTH_URL ?? 'http://127.0.0.1:8769/ensemble/health';
// 单词朗读音频缓存：上游是项目既有 Easy TTS（Edge TTS，内部 tailnet 服务）；
// 服务端内存缓存 + Easy TTS 自己的磁盘缓存 + 浏览器长期 HTTP 缓存。
const ttsWordUrl = process.env.TTS_WORD_URL ?? 'http://100.66.66.102:4011/api/tts';
const ttsWordVoice = process.env.TTS_WORD_VOICE ?? 'en-US-JennyNeural';
const ttsWordRate = Number(process.env.TTS_WORD_RATE ?? -10);
const ttsSpellRate = Number(process.env.TTS_SPELL_RATE ?? -10);
const ttsWordTimeoutMs = Number(process.env.TTS_WORD_TIMEOUT_MS ?? 20000);
const wordAudioCache = new Map();
const WORD_AUDIO_CACHE_LIMIT = 512;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

/**
 * @param {import('node:http').ServerResponse} response
 * @param {number} status
 * @param {string} message
 */
function sendText(response, status, message) {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  response.end(message);
}

/**
 * @param {import('node:http').ServerResponse} response
 * @param {string} url
 */
function forwardHealth(response, url) {
  const target = new URL(url);
  const transport = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const upstream = transport({
    protocol: target.protocol,
    hostname: target.hostname,
    port: target.port || (target.protocol === 'https:' ? 443 : 80),
    method: 'GET',
    path: `${target.pathname}${target.search}` || '/',
    headers: { accept: 'application/json' },
    timeout: 5000,
  }, (upstreamResponse) => {
    response.writeHead(upstreamResponse.statusCode ?? 502, {
      'content-type': upstreamResponse.headers['content-type'] ?? 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    upstreamResponse.pipe(response);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('asr health timeout')));
  upstream.on('error', (error) => {
    if (response.headersSent) {
      response.destroy();
      return;
    }
    response.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ status: 'unavailable', message: String(error.message ?? error) }));
  });
  upstream.end();
}

/**
 * 生成/读取单词朗读 mp3；按 word 缓存，浏览器与 Easy TTS 两侧也缓存。
 * spelling=true 时把整词拼写和单词合成一条 TTS（例如 "D, E, S, K, desk"）。
 * @param {import('node:http').IncomingMessage} request
 * @param {import('node:http').ServerResponse} response
 * @param {{ spelling?: boolean }} [options]
 */
async function handleWordTts(request, response, { spelling = false } = {}) {
  let word = '';
  try {
    const query = new URL(request.url ?? '/', 'http://localhost').searchParams;
    word = String(query.get(spelling ? 'word' : 'text') ?? '')
      .trim()
      .toLowerCase();
  } catch {
    sendText(response, 400, 'Bad Request');
    return;
  }
  if (!/^[a-z'-]{1,32}$/.test(word)) {
    sendText(response, 400, 'Invalid word');
    return;
  }
  const phrase = spelling
    ? `${[...word].map((letter) => letter.toUpperCase()).join(' ')}, ${word}`
    : word;
  const rate = spelling ? ttsSpellRate : ttsWordRate;
  const key = `${ttsWordVoice}|${rate}|${phrase}`;
  let audio = wordAudioCache.get(key);
  if (!audio) {
    try {
      const upstream = await fetch(ttsWordUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: phrase,
          provider: 'edge',
          voice: ttsWordVoice,
          rate,
        }),
        signal: AbortSignal.timeout(ttsWordTimeoutMs),
      });
      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => '');
        console.warn('[tts] upstream failed', upstream.status, detail.slice(0, 200));
        sendText(response, 502, `TTS upstream ${upstream.status}`);
        return;
      }
      const contentType = String(upstream.headers.get('content-type') ?? '');
      if (!contentType.includes('audio')) {
        sendText(response, 502, 'TTS upstream did not return audio');
        return;
      }
      audio = Buffer.from(await upstream.arrayBuffer());
      if (!audio.length) {
        sendText(response, 502, 'TTS upstream returned empty audio');
        return;
      }
      wordAudioCache.set(key, audio);
      while (wordAudioCache.size > WORD_AUDIO_CACHE_LIMIT) {
        wordAudioCache.delete(wordAudioCache.keys().next().value);
      }
    } catch (error) {
      console.warn('[tts] word request failed', error?.message ?? error);
      sendText(response, 502, 'TTS unavailable');
      return;
    }
  }
  response.writeHead(200, {
    'content-type': 'audio/mpeg',
    'content-length': audio.byteLength,
    'cache-control': 'public, max-age=31536000, immutable',
  });
  if (request.method === 'HEAD') response.end();
  else response.end(audio);
}

const server = createServer(async (request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    sendText(response, 400, 'Bad Request');
    return;
  }

  if (pathname === '/admin') pathname = '/src/admin/index.html';
  else if (pathname.startsWith('/admin/')) pathname = `/src/admin/${pathname.slice('/admin/'.length)}`;
  if (pathname === '/sync-setup' || pathname === '/sync-setup/') pathname = '/src/sync/setup.html';
  if (pathname === '/vosk/health') {
    forwardHealth(response, asrVoskHealthUrl);
    return;
  }
  if (pathname === '/moonshine/health') {
    forwardHealth(response, asrMoonshineHealthUrl);
    return;
  }
  if (pathname === '/ensemble/health') {
    forwardHealth(response, asrEnsembleHealthUrl);
    return;
  }
  if (pathname === '/tts/word') {
    await handleWordTts(request, response);
    return;
  }
  if (pathname === '/tts/spell') {
    await handleWordTts(request, response, { spelling: true });
    return;
  }
  if (pathname === '/sync' || pathname.startsWith('/sync/')) {
    const search = new URL(request.url ?? '/', 'http://localhost').search;
    let upstreamUrl;
    try {
      upstreamUrl = resolveSyncUpstream({ syncServer, keepPrefix: syncKeepPrefix, pathname, search });
    } catch (error) {
      sendText(response, 502, `Bad sync upstream: ${error.message ?? error}`);
      return;
    }
    const transport = upstreamUrl.protocol === 'https:' ? httpsRequest : httpRequest;
    const upstream = transport({
      protocol: upstreamUrl.protocol,
      hostname: upstreamUrl.hostname,
      port: upstreamUrl.port,
      method: request.method,
      path: upstreamUrl.path,
      headers: { ...request.headers, host: upstreamUrl.host },
      timeout: 10000,
    }, (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    });
    upstream.on('timeout', () => upstream.destroy(new Error('sync server timeout')));
    upstream.on('error', (error) => {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ error: 'sync_unavailable', message: String(error.message ?? error) }));
    });
    request.pipe(upstream);
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendText(response, 405, 'Method Not Allowed');
    return;
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const filePath = path.resolve(root, `.${pathname}`);

  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    sendText(response, 403, 'Forbidden');
    return;
  }

  try {
    const info = await stat(filePath);
    if (!info.isFile()) {
      sendText(response, 404, 'Not Found');
      return;
    }
    const body = await readFile(filePath);
    response.writeHead(200, {
      'content-type': MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-store',
      'content-length': body.byteLength,
    });
    if (request.method === 'HEAD') response.end();
    else response.end(body);
  } catch {
    sendText(response, 404, 'Not Found');
  }
});

server.listen(port, host, () => {
  console.log(`SpellWell dev server → http://${host}:${port}`);
  console.log(`Admin → http://${host}:${port}/admin`);
  console.log(`Sync proxy → ${syncServer}`);
  console.log(`Vosk ASR proxy → ${asrVoskUrl}`);
  console.log(`Moonshine ASR proxy → ${asrMoonshineUrl}`);
  console.log(`Ensemble ASR proxy → ${asrEnsembleUrl}`);
  console.log(`Word TTS cache → ${ttsWordUrl}`);
  console.log('Press Ctrl+C to stop.');
});

server.on('upgrade', (request, socket, head) => {
  let pathname;
  try {
    pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
  } catch {
    socket.destroy();
    return;
  }
  const upstreamUrl = pathname === '/vosk/asr'
    ? asrVoskUrl
    : pathname === '/moonshine/asr'
      ? asrMoonshineUrl
      : pathname === '/ensemble/asr'
        ? asrEnsembleUrl
        : null;
  if (!upstreamUrl) {
    socket.destroy();
    return;
  }
  let target;
  try {
    target = new URL(upstreamUrl);
  } catch {
    socket.destroy();
    return;
  }
  const secure = target.protocol === 'wss:';
  const transport = secure ? httpsRequest : httpRequest;
  const headers = { ...request.headers, host: target.host };
  const upstream = transport({
    protocol: secure ? 'https:' : 'http:',
    hostname: target.hostname,
    port: target.port || (secure ? 443 : 80),
    method: 'GET',
    path: `${target.pathname}${target.search}` || '/vosk/asr',
    headers,
  });
  upstream.on('upgrade', (upstreamResponse, upstreamSocket, upstreamHead) => {
    if (socket.destroyed) {
      upstreamSocket.destroy();
      return;
    }
    const responseHeaders = ['HTTP/1.1 101 Switching Protocols'];
    for (let index = 0; index < upstreamResponse.rawHeaders.length; index += 2) {
      responseHeaders.push(`${upstreamResponse.rawHeaders[index]}: ${upstreamResponse.rawHeaders[index + 1]}`);
    }
    socket.write(`${responseHeaders.join('\r\n')}\r\n\r\n`);
    if (upstreamHead?.length) socket.write(upstreamHead);
    if (head?.length) upstreamSocket.write(head);
    upstreamSocket.pipe(socket);
    socket.pipe(upstreamSocket);
    upstreamSocket.on('error', () => socket.destroy());
    socket.on('error', () => upstreamSocket.destroy());
  });
  upstream.on('response', (upstreamResponse) => {
    socket.write(`HTTP/1.1 ${upstreamResponse.statusCode ?? 502} ${upstreamResponse.statusMessage ?? ''}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  });
  upstream.on('timeout', () => {
    upstream.destroy(new Error('asr upgrade timeout'));
    socket.destroy();
  });
  upstream.on('error', () => socket.destroy());
  upstream.end();
});

server.on('error', (error) => {
  console.error(`[serve] ${error.message}`);
  process.exitCode = 1;
});
