/**
 * @layer sync
 * @phase P12
 * @doc §5.3 存储层平移策略
 *
 * 浏览器端快照同步管理器。只使用 StorageAdapter 的 exportAll/importAll；
 * 不参与调度和判定。连接失败时保持离线，不阻塞练习。
 */

import { createSyncClient, SyncHttpError } from './client.js';
import { mergeSnapshots } from './mergeSnapshots.js';
import { SYNC_BASE_URL } from './config.js';

export const SYNC_STORAGE_KEYS = Object.freeze({
  BASE_URL: 'spellwell.sync.baseUrl',
  TOKEN: 'spellwell.sync.deviceToken',
  PROJECT: 'spellwell.sync.projectId',
  DEVICE: 'spellwell.sync.deviceName',
  FIRST_BIND: 'spellwell.sync.firstBind',
  LAST_REVISION: 'spellwell.sync.lastRevision',
  LAST_SYNC_AT: 'spellwell.sync.lastSyncAt',
  PENDING: 'spellwell.sync.pending',
  SESSION: 'spellwell.sync.session',
});

const DEFAULT_BASE_URL = SYNC_BASE_URL;
const MAX_CONFLICT_RETRIES = 3;

function safeStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function withTimeout(fetchImpl, timeoutMs) {
  return async (url, options = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * 读和写用不同的超时。
 * 一次 PUT 是整库快照（约 0.7 MB），手机上 2.5 秒传不完，
 * 结果就是 nginx 日志里的 499（客户端先断开）——同步永远失败。
 */
function withMethodTimeouts(fetchImpl, readTimeoutMs, writeTimeoutMs) {
  const read = withTimeout(fetchImpl, readTimeoutMs);
  const write = withTimeout(fetchImpl, writeTimeoutMs);
  return (url, options = {}) => {
    const method = String(options.method ?? 'GET').toUpperCase();
    return method === 'GET' || method === 'HEAD' ? read(url, options) : write(url, options);
  };
}

export class SyncManager {
  /**
   * @param {{
   *   adapter: import('../storage/StorageAdapter.js').StorageAdapter,
   *   storage?: Storage|null,
   *   baseUrl?: string,
   *   fetchImpl?: typeof fetch,
   *   timeoutMs?: number,
   *   uploadTimeoutMs?: number,
   *   onChange?: ((status: {state: string, lastSyncAt: number|null, error: string|null}) => void)|null,
   *   onApplied?: ((result: {state: string, revision: number|null, changed?: boolean}) => void)|null
   * }} input
   */
  constructor({ adapter, storage = null, baseUrl = null, fetchImpl = globalThis.fetch, timeoutMs = 8000, uploadTimeoutMs = 30000, onChange = null, onApplied = null }) {
    if (!adapter) throw new TypeError('SyncManager needs a StorageAdapter');
    this.adapter = adapter;
    this.storage = safeStorage(storage);
    this.baseUrl = baseUrl ?? this.storage?.getItem(SYNC_STORAGE_KEYS.BASE_URL) ?? DEFAULT_BASE_URL;
    this.fetchImpl = withMethodTimeouts(fetchImpl, timeoutMs, uploadTimeoutMs);
    // 会话探测只打 /v1/me（几百字节），不值得等满读超时：
    // 没网时尽快显示 Offline，而不是挂 10 秒的 Syncing。
    this.detectFetch = withTimeout(fetchImpl, Math.min(timeoutMs, 3000));
    this.onChange = onChange;
    this.onApplied = onApplied;
    this.syncing = false;
    this.interval = null;
    this.retryTimer = null;
    this.onlineHandler = null;
    this.visibilityHandler = null;
    this.pageHideHandler = null;
    this.status = { state: 'idle', lastSyncAt: null, error: null };
    // 同步期间又有写入（答题/记录速度）时用来判断是否需要再跑一轮。
    this.pendingSeq = 0;
    this.detectBlockedUntil = 0;
    this.detectTimer = null;
  }

  /** 有 device token，或已确认使用 cookie 会话时才算已配置。 */
  get configured() {
    if (this.storage?.getItem(SYNC_STORAGE_KEYS.TOKEN)) return true;
    return this.storage?.getItem(SYNC_STORAGE_KEYS.SESSION) === 'cookie';
  }

  get lastRevision() {
    return Number(this.storage?.getItem(SYNC_STORAGE_KEYS.LAST_REVISION) ?? 0) || 0;
  }

  get lastSyncAt() {
    return Number(this.storage?.getItem(SYNC_STORAGE_KEYS.LAST_SYNC_AT) ?? 0) || 0;
  }

  get pending() {
    return this.storage?.getItem(SYNC_STORAGE_KEYS.PENDING) === '1';
  }

  markPending() {
    this.pendingSeq += 1;
    this.storage?.setItem(SYNC_STORAGE_KEYS.PENDING, '1');
  }

  #touchSynced() {
    this.storage?.setItem(SYNC_STORAGE_KEYS.LAST_SYNC_AT, String(Date.now()));
  }

  #markSynced(revision) {
    this.storage?.setItem(SYNC_STORAGE_KEYS.LAST_REVISION, String(revision));
    this.storage?.setItem(SYNC_STORAGE_KEYS.LAST_SYNC_AT, String(Date.now()));
    this.storage?.removeItem(SYNC_STORAGE_KEYS.PENDING);
  }

  get firstBind() {
    return this.storage?.getItem(SYNC_STORAGE_KEYS.FIRST_BIND) === '1';
  }

  markFirstBind() {
    this.storage?.setItem(SYNC_STORAGE_KEYS.FIRST_BIND, '1');
  }

  clearFirstBind() {
    this.storage?.removeItem(SYNC_STORAGE_KEYS.FIRST_BIND);
  }

  get deviceToken() {
    return this.storage?.getItem(SYNC_STORAGE_KEYS.TOKEN) ?? null;
  }

  /**
   * 会话模式：
   * - `cookie`：服务端已下发 HttpOnly 会话 cookie，本机没有 token 也能同步；
   * - `bearer`：本机保存了 device token，按 Bearer 认证。
   */
  get sessionMode() {
    return this.storage?.getItem(SYNC_STORAGE_KEYS.SESSION) === 'cookie' ? 'cookie' : 'bearer';
  }

  markCookieSession() {
    this.storage?.setItem(SYNC_STORAGE_KEYS.SESSION, 'cookie');
  }

  #client() {
    return createSyncClient({
      baseUrl: this.baseUrl,
      deviceToken: this.deviceToken,
      fetchImpl: this.fetchImpl,
      credentials: 'same-origin',
    });
  }

  #setStatus(state, error = null) {
    this.status = { ...this.status, state, error };
    if (state === 'synced') this.status.lastSyncAt = Date.now();
    try { this.onChange?.(this.status); } catch (err) { console.error('[SpellWell] sync status listener failed', err); }
  }

  /** @param {{bootstrapCode?: string, projectId?: string, pairingCode?: string, userName?: string, deviceName?: string}} input */
  async enroll(input) {
    const client = createSyncClient({
      baseUrl: this.baseUrl,
      fetchImpl: this.fetchImpl,
      credentials: 'same-origin',
    });
    const result = await client.enroll(input);
    this.storage?.setItem(SYNC_STORAGE_KEYS.BASE_URL, this.baseUrl);
    this.storage?.setItem(SYNC_STORAGE_KEYS.TOKEN, result.deviceToken);
    this.storage?.setItem(SYNC_STORAGE_KEYS.PROJECT, result.projectId);
    this.storage?.setItem(SYNC_STORAGE_KEYS.DEVICE, result.device?.name ?? '');
    this.storage?.removeItem(SYNC_STORAGE_KEYS.PENDING);
    if (input.pairingCode) this.markFirstBind();
    else this.clearFirstBind();
    this.#setStatus('idle');
    return result;
  }

  /**
   * 拉取、合并、导入、推送。冲突时重新拉取，最多重试 3 次。
   * @returns {Promise<{state: string, revision: number|null}>}
   */
  async syncOnce() {
    if (!this.configured && !(await this.#detectCookieSession())) {
      this.#setStatus('unconfigured');
      return { state: 'unconfigured', revision: null, changed: false };
    }
    if (this.syncing) return { state: 'busy', revision: null };
    this.syncing = true;
    const seqAtStart = this.pendingSeq;
    this.#setStatus('syncing');
    try {
      const client = this.#client();
      let lastError = null;
      for (let attempt = 0; attempt <= MAX_CONFLICT_RETRIES; attempt += 1) {
        try {
          const remote = await client.pull();
          const remoteRevision = remote?.revision ?? 0;
          // 远端没变、本地也没有待推改动时，不再整库导出/导入/推送：
          // 既省掉每 30 秒一次的全量写库，也缩小覆盖并发写入的窗口。
          if (remoteRevision === this.lastRevision && remoteRevision > 0
              && !this.pending && this.pendingSeq === seqAtStart && !this.firstBind) {
            this.#touchSynced();
            this.#setStatus('synced');
            return { state: 'synced', revision: remoteRevision, changed: false };
          }
          const hadLocalChanges = this.pending;
          const remoteChanged = remoteRevision !== this.lastRevision;
          const local = await this.adapter.exportAll();
          const merged = mergeSnapshots(local, remote?.snapshot ?? null, { preferRemote: this.firstBind });
          await this.adapter.importAll(merged);
          const pushed = await client.push({
            baseRevision: remoteRevision,
            snapshot: merged,
          });
          this.clearFirstBind();
          this.#markSynced(pushed.revision);
          // 同步过程中孩子又答了题：不要把那一次写入留在 pending 里等 30 秒。
          if (this.pendingSeq !== seqAtStart) this.requestSync(0);
          this.#setStatus('synced');
          const applied = {
            state: 'synced',
            revision: pushed.revision,
            changed: hadLocalChanges || remoteChanged,
          };
          try { this.onApplied?.(applied); } catch (err) { console.error('[SpellWell] sync applied listener failed', err); }
          return applied;
        } catch (error) {
          lastError = error;
          if (error instanceof SyncHttpError && error.status === 409 && attempt < MAX_CONFLICT_RETRIES) {
            continue;
          }
          throw error;
        }
      }
      throw lastError ?? new Error('sync failed');
    } catch (error) {
      // 连接失败/服务端不可用：保持本地可用，下一次定时或手动再试。
      this.#setStatus('offline', String(error?.message ?? error));
      return { state: 'offline', revision: null };
    } finally {
      this.syncing = false;
    }
  }

  /**
   * 探测本机是否已有服务端下发的 HttpOnly 会话 cookie。
   * 没有 device token 时调用：成功则切到 cookie 会话模式，之后不再依赖本机 token。
   * @returns {Promise<boolean>}
   */
  async detectSession() {
    return this.#detectCookieSession();
  }

  /**
   * 本机没有 device token 时，试一次 `/v1/me`：
   * 服务端若下发了 HttpOnly 会话 cookie，这里能成功并切到 cookie 会话模式，
   * 从此不再依赖本机保存的 token。失败返回 false（不抛错）。
   * @returns {Promise<boolean>}
   */
  async #detectCookieSession() {
    if (this.storage?.getItem(SYNC_STORAGE_KEYS.SESSION) === 'cookie') return true;
    if (this.deviceToken) return false;
    // 探测失败后 60 秒内不再重试，避免未绑定设备的定时同步反复打 /v1/me。
    if (Date.now() < this.detectBlockedUntil) return false;
    try {
      const client = createSyncClient({
        baseUrl: this.baseUrl,
        fetchImpl: this.detectFetch,
        credentials: 'same-origin',
      });
      await client.me();
      this.markCookieSession();
      this.detectBlockedUntil = 0;
      return true;
    } catch {
      this.detectBlockedUntil = Date.now() + 60000;
      return false;
    }
  }

  /** 防抖请求一次同步；失败不抛出。 */
  requestSync(delayMs = 800) {
    // 未配置时也记 pending：cookie 会话可能在本轮稍后才探测成功，
    // 早期直接 return 会让「页面开着但一直不同步」。
    this.markPending();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.syncOnce();
    }, Math.max(0, delayMs));
  }

  /**
   * 启动同步：定时轮询 + 网络恢复/页面隐藏时补一次。
   * 没配置时不再直接退出——先小步重试探测 cookie 会话，
   * 否则一次探测失败会让整个页面会话都不同步。
   */
  start({ intervalMs = 30000 } = {}) {
    this.stop();
    this.intervalMs = Math.max(5000, intervalMs);
    this.#attachLifecycle();
    if (this.configured) this.#ensureInterval();
    else this.#retryDetect();
  }

  #attachLifecycle() {
    if (typeof globalThis.addEventListener !== 'function') return;
    this.onlineHandler = () => { void this.syncOnce(); };
    globalThis.addEventListener('online', this.onlineHandler);
    // 页面被切走或关闭前，把待同步的改动刷一次，避免最后一题没上传。
    this.visibilityHandler = () => {
      if (globalThis.document?.visibilityState === 'hidden') this.flush();
    };
    this.pageHideHandler = () => this.flush();
    globalThis.document?.addEventListener('visibilitychange', this.visibilityHandler);
    globalThis.addEventListener('pagehide', this.pageHideHandler);
  }

  #ensureInterval() {
    if (this.interval || !this.configured) return;
    this.interval = setInterval(() => { void this.syncOnce(); }, this.intervalMs ?? 30000);
  }

  /** 未配置时的探测重试：8 秒一轮，最多 4 次；一旦成功接管为定时同步。 */
  #retryDetect(attempt = 0) {
    const MAX_ATTEMPTS = 4;
    if (typeof setTimeout !== 'function') return;
    if (this.detectTimer) clearTimeout(this.detectTimer);
    this.detectTimer = setTimeout(async () => {
      this.detectTimer = null;
      if (this.configured) { this.#ensureInterval(); return; }
      const ok = await this.#detectCookieSession();
      if (ok) {
        this.#ensureInterval();
        void this.syncOnce();
        return;
      }
      if (attempt + 1 < MAX_ATTEMPTS) this.#retryDetect(attempt + 1);
    }, 8000);
  }

  /**
   * 立即把待同步的改动刷一次，不等防抖。
   * 页面隐藏/关闭时调用；没有待同步内容时直接跳过。
   */
  flush() {
    if (!this.configured) return false;
    if (!this.pending) return false;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    void this.syncOnce();
    return true;
  }

  stop() {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    if (this.detectTimer) clearTimeout(this.detectTimer);
    this.detectTimer = null;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.onlineHandler && typeof globalThis.removeEventListener === 'function') {
      globalThis.removeEventListener('online', this.onlineHandler);
    }
    this.onlineHandler = null;
    if (this.visibilityHandler && typeof globalThis.document?.removeEventListener === 'function') {
      globalThis.document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    this.visibilityHandler = null;
    if (this.pageHideHandler && typeof globalThis.removeEventListener === 'function') {
      globalThis.removeEventListener('pagehide', this.pageHideHandler);
    }
    this.pageHideHandler = null;
  }
}
