import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Home,
  Target,
  BarChart3,
  FolderKanban,
  Layers,
  Bell,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  KeyRound,
  Cpu,
  Radio,
  Sparkles,
  Film,
  Code2,
  BookOpen,
  Wallet,
  Gamepad2,
  Sprout,
  TrendingUp,
  Inbox,
  X,
  History,
} from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import { ApprovalDrawer } from './ApprovalDrawer';
import { AiChatDrawer } from './AiChatDrawer';

const CATEGORY_ORDER = [
  '01_idea记录',
  '02_阅读计划',
  '03_视频制作',
  '04_游戏制作',
  '05_开发计划',
  '06_个人成长',
  '07_金融学习',
  '08_财富记录',
  '09_其他',
];

function categoryIcon(dir: string) {
  switch (dir) {
    case '01_idea记录':
      return <Inbox size={15} />;
    case '02_阅读计划':
      return <BookOpen size={15} />;
    case '03_视频制作':
      return <Film size={15} />;
    case '04_游戏制作':
      return <Gamepad2 size={15} />;
    case '05_开发计划':
      return <Code2 size={15} />;
    case '06_个人成长':
      return <Sprout size={15} />;
    case '07_金融学习':
      return <TrendingUp size={15} />;
    case '08_财富记录':
      return <Wallet size={15} />;
    default:
      return <FolderKanban size={15} />;
  }
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeView,
    activeCategoryDir,
    drawerOpen,
    drawerTab,
    sseConnected,
    activeJobBanner,
    authToken,
    toasts,
    navigateIncubator,
    navigateSessions,
    navigateToday,
    navigateCategory,
    navigateGoals,
    navigateReview,
    navigateAssets,
    navigateRuntime,
    setDrawerOpen,
    openDrawerTab,
    setAuthToken,
    dismissToast,
  } = useUiStore();

  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [tokenDraft, setTokenDraft] = useState(authToken);

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
    refetchInterval: 15000,
  });

  const { data: plugins = [] } = useQuery({
    queryKey: ['plugins'],
    queryFn: api.listPlugins,
  });

  const { data: pendingApprovals = [] } = useQuery({
    queryKey: ['approvals', 'pending'],
    queryFn: () => api.listApprovals('pending'),
  });

  const pluginByCategory = new Map(
    plugins.filter((p) => p.categoryDir).map((p) => [p.categoryDir!, p])
  );

  return (
    <div className="wp-shell">
      <header className="wp-topbar">
        <div className="wp-brand">
          <div className="wp-win-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="wp-brand-mark">W3</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 15, lineHeight: 1.2, letterSpacing: '-0.3px' }}>
              Memory Palace · WorkPlatform AI
            </div>
            <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
              Frosted Porcelain &amp; Agentic OS · {health?.version || 'connecting...'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {activeJobBanner ? (
            <div
              className="wp-badge wp-badge-ochre"
              style={{ padding: '4px 10px', gap: 8 }}
            >
              <Cpu size={13} />
              <span>
                {activeJobBanner.jobType} {activeJobBanner.progress}%
              </span>
            </div>
          ) : null}

          <span className={`wp-badge ${health?.ok ? 'wp-badge-pine' : 'wp-badge-danger'}`}>
            Core {health?.ok ? 'Online' : 'Offline'}
          </span>

          <span className={`wp-badge ${health?.workerOnline ? 'wp-badge-pine' : 'wp-badge-ochre'}`}>
            AI Worker {health?.workerOnline ? 'Ready' : 'Offline'}
          </span>

          <span className={`wp-badge ${sseConnected ? 'wp-badge-cobalt' : 'wp-badge-muted'}`}>
            <Radio size={11} />
            {sseConnected ? 'SSE 实时' : '重连中'}
          </span>

          <button
            className={`wp-btn wp-btn-sm ${pendingApprovals.length > 0 ? 'wp-btn-primary' : ''}`}
            onClick={() => openDrawerTab('approvals')}
          >
            <Bell size={13} />
            审批 {pendingApprovals.length > 0 ? `(${pendingApprovals.length})` : ''}
          </button>

          <button
            className="wp-btn wp-btn-sm"
            onClick={() => openDrawerTab('chat')}
          >
            <MessageSquare size={13} />
            AI 参谋
          </button>

          <button
            className="wp-btn wp-btn-sm"
            title="远程访问 Bearer Token 设置"
            onClick={() => {
              setTokenDraft(authToken);
              setTokenModalOpen(true);
            }}
          >
            <KeyRound size={13} />
          </button>

          <button
            className="wp-btn wp-btn-sm"
            title={drawerOpen ? '折叠右侧抽屉' : '展开右侧抽屉'}
            onClick={() => setDrawerOpen(!drawerOpen)}
          >
            {drawerOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          </button>
        </div>
      </header>

      <div className="wp-body">
        <aside className="wp-sidebar">
          <div className="wp-nav-section">灵感与核心中枢</div>
          <button
            className={`wp-nav-item ${activeView === 'incubator' ? 'active' : ''}`}
            onClick={navigateIncubator}
          >
            <span className="wp-nav-left">
              <Sparkles size={15} />
              <span className="wp-nav-label">灵感启迪画布</span>
            </span>
            <span className="wp-badge wp-badge-pine" style={{ fontSize: 10, padding: '1px 7px' }}>
              NEW
            </span>
          </button>

          <button
            className={`wp-nav-item ${activeView === 'sessions' ? 'active' : ''}`}
            onClick={navigateSessions}
          >
            <span className="wp-nav-left">
              <History size={15} />
              <span className="wp-nav-label">历史会话查询</span>
            </span>
          </button>

          <button
            className={`wp-nav-item ${activeView === 'today' ? 'active' : ''}`}
            onClick={navigateToday}
          >
            <span className="wp-nav-left">
              <Home size={15} />
              <span className="wp-nav-label">今日总控台 & 哨兵</span>
            </span>
          </button>

          <button
            className={`wp-nav-item ${activeView === 'goals' ? 'active' : ''}`}
            onClick={navigateGoals}
          >
            <span className="wp-nav-left">
              <Target size={15} />
              <span className="wp-nav-label">长期目标 & 确定性排期</span>
            </span>
          </button>

          <button
            className={`wp-nav-item ${activeView === 'review' ? 'active' : ''}`}
            onClick={navigateReview}
          >
            <span className="wp-nav-left">
              <BarChart3 size={15} />
              <span className="wp-nav-label">跨周期复盘 & 记忆库</span>
            </span>
          </button>

          <button
            className={`wp-nav-item ${activeView === 'runtime' ? 'active' : ''}`}
            onClick={navigateRuntime}
          >
            <span className="wp-nav-left">
              <Cpu size={15} />
              <span className="wp-nav-label">AI 运行时中心</span>
            </span>
            <span className="wp-badge wp-badge-cobalt" style={{ fontSize: 10, padding: '1px 6px' }}>
              OS
            </span>
          </button>

          <button
            className={`wp-nav-item ${activeView === 'assets' ? 'active' : ''}`}
            onClick={navigateAssets}
          >
            <span className="wp-nav-left">
              <Layers size={15} />
              <span className="wp-nav-label">素材中心 & 插件/切接</span>
            </span>
          </button>

          <div className="wp-nav-section">9 大业务分类（插件路由）</div>
          {CATEGORY_ORDER.map((dir) => {
            const label = health?.categories?.[dir]?.label || dir.replace(/^\d+_/, '');
            const plugin = pluginByCategory.get(dir);
            const active = activeView === 'category' && activeCategoryDir === dir;
            return (
              <button
                key={dir}
                className={`wp-nav-item ${active ? 'active' : ''}`}
                onClick={() => navigateCategory(dir)}
              >
                <span className="wp-nav-left">
                  {categoryIcon(dir)}
                  <span className="wp-nav-label">{label}</span>
                </span>
                {plugin ? (
                  <span
                    className="wp-badge wp-badge-terra"
                    style={{ fontSize: 10, padding: '1px 6px' }}
                    title={`v3 插件：${plugin.id}`}
                  >
                    v3
                  </span>
                ) : null}
              </button>
            );
          })}
        </aside>

        <main className="wp-main">
          <div className="wp-main-inner">{children}</div>
        </main>

        {drawerOpen ? (
          <aside className="wp-drawer">
            <div
              style={{
                padding: '10px 12px',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div className="wp-tabs">
                <button
                  className={`wp-tab ${drawerTab === 'approvals' ? 'active' : ''}`}
                  onClick={() => openDrawerTab('approvals')}
                >
                  审批 ({pendingApprovals.length})
                </button>
                <button
                  className={`wp-tab ${drawerTab === 'chat' ? 'active' : ''}`}
                  onClick={() => openDrawerTab('chat')}
                >
                  <Sparkles size={12} style={{ marginRight: 4, verticalAlign: -1 }} />
                  弹性对话
                </button>
              </div>
              <button className="wp-btn wp-btn-sm" onClick={() => setDrawerOpen(false)}>
                <X size={13} />
              </button>
            </div>

            {drawerTab === 'approvals' ? <ApprovalDrawer /> : <AiChatDrawer />}
          </aside>
        ) : null}
      </div>

      {tokenModalOpen ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(31,30,28,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 90,
          }}
        >
          <div className="wp-card" style={{ width: 420, maxWidth: '92vw', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontWeight: 750, fontSize: 15 }}>远程鉴权 Token 设置</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-2)' }}>
              当 TS Core 开启 <code>WORKPLATFORM_AUTH_TOKEN</code>（Tailscale / Tunnel 远程接入）时，填入此 Token 将自动注入 <code>Authorization: Bearer</code> 与 SSE 查询参数。本地回环访问留空即可。
            </div>
            <input
              type="password"
              placeholder="输入 WORKPLATFORM_AUTH_TOKEN（留空清除）"
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="wp-btn" onClick={() => setTokenModalOpen(false)}>
                取消
              </button>
              <button
                className="wp-btn wp-btn-primary"
                onClick={() => {
                  setAuthToken(tokenDraft);
                  setTokenModalOpen(false);
                  window.location.reload();
                }}
              >
                保存并重连 SSE
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toasts.length > 0 ? (
        <div className="wp-toast-stack">
          {toasts.map((t) => (
            <div key={t.id} className={`wp-toast ${t.tone || 'terra'}`}>
              <div>
                <div style={{ fontWeight: 700 }}>{t.title}</div>
                {t.body ? <div style={{ fontSize: 11.5, opacity: 0.85, marginTop: 2 }}>{t.body}</div> : null}
              </div>
              <button onClick={() => dismissToast(t.id)} style={{ opacity: 0.7 }}>
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
