/**
 * @layer app
 * @phase P9
 * @doc §5.1 目录结构
 *
 * 组合根：只负责装配与启动。
 * - `/`        → 练习设计页 → 学习端
 * - `/?dev=1`  → P0 骨架自检页
 * - `/?debug=1`→ 学习端 + 开发调试面板
 * - `/?zoom=1` → 关闭儿童端视口锁（家长/无障碍放大用，ADR-0058）
 */

import { mountApp } from './src/ui/App.js';
import { createPracticeWorkspace } from './src/ui/bootstrap.js';
import { PracticeScreen } from './src/ui/PracticeScreen.js';
import { PracticeSetupScreen } from './src/ui/PracticeSetupScreen.js';
import { ExamSetupScreen } from './src/ui/ExamSetupScreen.js';
import { ExamDueScreen } from './src/ui/ExamDueScreen.js';
import { installViewportLock, unlockViewport } from './src/ui/viewportLock.js';
import { openSyncPanel } from './src/admin/SyncAdmin.js';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');

const params = new URLSearchParams(window.location.search);
let showSetup = null;
let currentView = 'setup';
let activePracticeScreen = null;

// 儿童学习端：挡住捏合/双击/触控板缩放与整页拖动（ADR-0058）。
// 家长需要放大页面时用 `?zoom=1`，恢复浏览器默认行为。
if (params.get('zoom') === '1') unlockViewport();
else installViewportLock();

async function boot() {
  if (params.get('dev') === '1') {
    document.documentElement.lang = 'zh-CN';
    document.title = 'SpellWell 拼写小屋 · P0';
    await mountApp(root);
    return;
  }

  document.documentElement.lang = 'en';
  const workspace = await createPracticeWorkspace();
  const disposePracticeScreen = () => {
    activePracticeScreen?.destroy?.();
    activePracticeScreen = null;
  };

  // 右上角同步图标：点击弹出完整同步小面板（配对/状态/配对码/解除绑定，ADR-0059）。
  // 同步图标会在各屏重绘，用 document 级委托，只装一次。
  document.addEventListener('click', (event) => {
    const target = event.target;
    const badge = target && typeof target.closest === 'function' ? target.closest('[data-sync-badge]') : null;
    if (!badge) return;
    event.preventDefault();
    openSyncPanel({ manager: workspace.sync, adapter: workspace.adapter, deviceName: '浏览器' });
  });

  const mountPractice = ({ session, scheduler, loadReport, speedHistory, recordSpeed }) => {
    disposePracticeScreen();
    if (params.get('debug') === '1') {
      window.__SPELLWELL_DEBUG__ = {
        session,
        adapter: workspace.adapter,
        scheduler,
        storage: workspace.storage,
        contentSeeded: workspace.contentSeeded,
        units: workspace.units,
        settings: workspace.settings,
        loadReport,
      };
    }
    currentView = 'practice';
    activePracticeScreen = new PracticeScreen({
      root,
      session,
      sync: workspace.sync,
      debug: params.get('debug') === '1',
      onResult: async (result) => {
        await scheduler.recordAttempt(result);
        workspace.sync?.requestSync();
      },
      loadReport,
      speedHistory,
      onSpeedRecord: recordSpeed,
      buildRepairSpec: (input) => scheduler.buildRepairSpec(input),
      onNewPractice: showSetup,
      onChangePractice: showSetup,
    });
    activePracticeScreen.mount();
  };

  showSetup = async () => {
    disposePracticeScreen();
    currentView = 'setup';
    await workspace.refresh();
    const cadence = await workspace.examStatus();
    // 考试日：主界面只留考试入口（现在测试 / 明天再考）。
    if (cadence.due) {
      await showExamGate(cadence);
      return;
    }
    new PracticeSetupScreen({
      root,
      workspace,
      onStart: ({ session, scheduler, loadReport, speedHistory, recordSpeed }) => mountPractice({ session, scheduler, loadReport, speedHistory, recordSpeed }),
      onExam: () => { void showExamSetup(); },
    }).mount();
  };

  const mountExam = async ({ scope, units = null, wordIds = null, termUnits = null }) => {
    disposePracticeScreen();
    currentView = 'exam';
    // 开考即视为履行了这次考试：跳过计数归零。
    await workspace.resetExamCadence();
    let started;
    try {
      started = await workspace.startExam({
        // 整学期在 UI 上是一个选项，落到调度层就是"这些单元"。
        scope: scope === 'term' ? 'units' : scope,
        units: scope === 'units' ? units : termUnits,
        wordIds,
      });
    } catch (error) {
      console.error('[SpellWell] failed to start exam', error);
      await showExamSetup(String(error?.message ?? error));
      return;
    }
    activePracticeScreen = new PracticeScreen({
      root,
      session: started.session,
      sync: workspace.sync,
      variant: 'exam',
      onResult: async (result) => {
        await started.scheduler.recordAttempt(
          { ...result, sessionId: started.sessionId, sessionKind: 'exam', examScope: scope },
          { updateState: false },
        );
        workspace.sync?.requestSync();
      },
      onRetestWrong: (ids) => { void mountExam({ scope: 'words', wordIds: ids }); },
      onNewPractice: () => { void showSetup(); },
      loadReport: started.loadReport,
      speedHistory: workspace.speedHistory,
      onSpeedRecord: null,
      buildRepairSpec: null,
      onChangePractice: null,
    });
    activePracticeScreen.mount();
  };

  const showExamGate = async (cadence) => {
    disposePracticeScreen();
    currentView = 'exam-due';
    new ExamDueScreen({
      root,
      workspace,
      cadence,
      onStart: () => { void mountExam({ scope: 'mistakes' }); },
      onSkip: async () => {
        await workspace.skipExamToday();
        await showSetup();
      },
    }).mount();
  };

  const showExamSetup = async (message = '', { autoStart = false } = {}) => {
    disposePracticeScreen();
    currentView = 'exam-setup';
    await workspace.refresh();
    new ExamSetupScreen({
      root,
      workspace,
      autoStart,
      onStart: (request) => { void mountExam(request); },
      onBack: () => { void showSetup(); },
    }).mount().then(() => {
      if (message) {
        const hint = root.querySelector('.sw-practice__hint');
        if (hint) hint.textContent = message;
      }
    });
  };

  // 同步把远端改动落到本地后：只在设计页时重绘，避免打断正在做的题。
  // 用户正点在某个控件上时不重绘，等下一轮。
  workspace.onSyncApplied(() => {
    if (currentView !== 'setup') return;
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.closest === 'function' && active.closest('.sw-setup')) return;
    void showSetup();
  });

  // 保留练习设计页；默认按记忆周期自动勾选单元，由孩子点 Start。
  // `/?exam=1` 直接进考试设置。
  if (params.get('exam') === '1') await showExamSetup();
  else await showSetup();
}

function showContentBanner() {
  if (document.getElementById('content-update-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'content-update-banner';
  banner.className = 'sw-content-banner';
  banner.innerHTML = '<span>Content updated.</span><button type="button">New practice</button><button type="button" aria-label="Dismiss">×</button>';
  const buttons = banner.querySelectorAll('button');
  buttons[0].addEventListener('click', async () => {
    banner.remove();
    if (showSetup) await showSetup();
  });
  buttons[1].addEventListener('click', () => banner.remove());
  document.body.append(banner);
}

if (typeof BroadcastChannel === 'function') {
  const channel = new BroadcastChannel('spellwell-content');
  channel.addEventListener('message', (event) => {
    if (event.data?.type === 'content-updated') showContentBanner();
  });
}

boot().catch((error) => {
  console.error('[SpellWell] boot failed', error);
  root.innerHTML = `
    <div class="sw-practice">
      <header class="sw-practice__header"><span class="sw-brand">SpellWell</span></header>
      <main class="sw-practice__stage">
        <p class="sw-eyebrow">LOAD FAILED</p>
        <h1 class="sw-done__title">Could not start.</h1>
        <p class="sw-practice__hint">Run the local server and try again.</p>
        <p class="sw-practice__hint"><code>node tools/serve.mjs</code></p>
      </main>
    </div>
  `;
});
