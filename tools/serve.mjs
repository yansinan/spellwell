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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT ?? 4173);
const host = process.env.HOST ?? '0.0.0.0';
const syncServer = process.env.SYNC_SERVER_URL ?? 'http://127.0.0.1:4010';
// 直连服务(http://IP:4010) 需要去掉 /sync 前缀；
// 经 nginx 域名(https://sync.z-core.cn) 必须保留 /sync 前缀
const syncKeepPrefix = process.env.SYNC_KEEP_PREFIX === '1';
// FunASR 官方 2pass 接口；浏览器只连接本站 /v2/asr，由这里转发到内网服务。
const asrWsUrl = process.env.ASR_WS_URL ?? 'ws://100.66.66.249:8766/v2/asr';
const asrHealthUrl = process.env.ASR_HEALTH_URL ?? (() => {
  try {
    const target = new URL(asrWsUrl);
    target.protocol = target.protocol === 'wss:' ? 'https:' : 'http:';
    target.pathname = '/v2/health';
    target.search = '';
    return target.toString();
  } catch {
    return 'http://127.0.0.1:8766/v2/health';
  }
})();
// SpellWell 的字母模式走旧 /asr 的 SenseVoice 英文语言模式（V0 实测更稳定）。
const asrLegacyUrl = process.env.ASR_LEGACY_URL ?? 'ws://100.66.66.249:8766/asr?language=en';
const asrLegacyHealthUrl = process.env.ASR_LEGACY_HEALTH_URL ?? (() => {
  try {
    const target = new URL(asrLegacyUrl);
    target.protocol = target.protocol === 'wss:' ? 'https:' : 'http:';
    target.pathname = '/health';
    target.search = '';
    return target.toString();
  } catch {
    return 'http://127.0.0.1:8766/health';
  }
})();
// Vosk 受限词表字母模式；与 FunASR 共用网关时是 /vosk/asr，也可独立部署。
const asrVoskUrl = process.env.ASR_VOSK_URL ?? (() => {
  try {
    const target = new URL(asrWsUrl);
    target.pathname = '/vosk/asr';
    target.search = '';
    return target.toString();
  } catch {
    return 'ws://127.0.0.1:8766/vosk/asr';
  }
})();
const asrVoskHealthUrl = process.env.ASR_VOSK_HEALTH_URL ?? (() => {
  try {
    const target = new URL(asrVoskUrl);
    target.protocol = target.protocol === 'wss:' ? 'https:' : 'http:';
    target.pathname = '/vosk/health';
    target.search = '';
    return target.toString();
  } catch {
    return 'http://127.0.0.1:8766/vosk/health';
  }
})();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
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
  if (pathname === '/v2/health') {
    forwardHealth(response, asrHealthUrl);
    return;
  }
  if (pathname === '/health') {
    forwardHealth(response, asrLegacyHealthUrl);
    return;
  }
  if (pathname === '/vosk/health') {
    forwardHealth(response, asrVoskHealthUrl);
    return;
  }
  if (pathname === '/sync' || pathname.startsWith('/sync/')) {
    const search = new URL(request.url ?? '/', 'http://localhost').search;
    const target = new URL(syncServer);
    const targetPath = `${(syncKeepPrefix ? pathname : pathname.slice('/sync'.length)) || '/'}${search}`;
    const transport = target.protocol === 'https:' ? httpsRequest : httpRequest;
    const upstream = transport({
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      method: request.method,
      path: targetPath,
      headers: { ...request.headers, host: target.host },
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
  console.log(`ASR proxy → ${asrWsUrl}`);
  console.log(`ASR legacy proxy → ${asrLegacyUrl}`);
  console.log(`ASR Vosk proxy → ${asrVoskUrl}`);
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
  const upstreamUrl = pathname === '/asr'
    ? asrLegacyUrl
    : pathname === '/vosk/asr'
      ? asrVoskUrl
    : pathname === '/v2/asr'
      ? asrWsUrl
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
    path: `${target.pathname}${target.search}` || '/v2/asr',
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
