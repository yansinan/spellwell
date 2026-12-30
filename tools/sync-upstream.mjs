/**
 * @layer tools
 * @phase P12
 * @doc §5.3 存储层平移策略
 *
 * 把浏览器同源的 /sync/* 请求解析为同步服务上游地址。
 *
 * 三种上游写法（见 docs/SYNC.md）：
 *   https://sync.z-core.cn/sync  推荐：路径自带 /sync
 *   https://sync.z-core.cn       + SYNC_KEEP_PREFIX=1（旧配置，保留 /sync 前缀）
 *   http://100.66.66.210:4010    直连：去掉 /sync 前缀
 */

/**
 * @param {{
 *   syncServer: string,
 *   keepPrefix?: boolean,
 *   pathname?: string,
 *   search?: string
 * }} input
 * @returns {{ protocol: string, hostname: string, port: string, path: string, host: string }}
 */
export function resolveSyncUpstream({
  syncServer,
  keepPrefix = false,
  pathname = '/sync',
  search = '',
}) {
  if (typeof syncServer !== 'string' || syncServer.length === 0) {
    throw new TypeError('syncServer is required');
  }
  if (pathname !== '/sync' && !pathname.startsWith('/sync/')) {
    throw new RangeError(`not a /sync path: ${pathname}`);
  }
  const target = new URL(syncServer);
  const suffix = pathname.slice('/sync'.length);
  let basePath = target.pathname.replace(/\/+$/, '');
  if (keepPrefix && !basePath.endsWith('/sync')) basePath += '/sync';
  const upstream = new URL(target.origin);
  upstream.pathname = `${basePath}${suffix === '' ? '/' : suffix}`;
  upstream.search = search;
  return {
    protocol: upstream.protocol,
    hostname: upstream.hostname,
    port: upstream.port || (upstream.protocol === 'https:' ? '443' : '80'),
    path: `${upstream.pathname}${upstream.search}`,
    host: target.host,
  };
}
