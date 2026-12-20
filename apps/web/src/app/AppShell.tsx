import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { startSseBridge } from '../api/sse-bridge';
import {
  applyAppearance,
  CopilotPanel,
  QuickCaptureDialog,
  ToastRegion,
  type QuickCaptureDraft,
} from '../design-system';
import { TimeRecordsDialog } from '../components/TimeRecordsDialog';
import { errorMessage, formatTodayFull } from '../lib/format';
import { fileToBase64, MAX_ATTACHMENT_BYTES } from '../lib/files';
import { AuthTokenDialog } from './AuthTokenDialog';
import { CommandPalette } from './CommandPalette';
import { CopilotChat } from './CopilotChat';
import { CustomCursor } from './CustomCursor';
import { PointerField } from './PointerField';
import { PointerTrail } from './PointerTrail';
import { TooltipLayer } from './TooltipLayer';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import {
  HUB_ROUTE_META,
  locationToHash,
  parseHash,
  type AppLocation,
} from './routes';
import { ExplorePage } from '../pages/ExplorePage';
import { ExecutePage } from '../pages/ExecutePage';
import { GoalsPage } from '../pages/GoalsPage';
import { MemoryPage } from '../pages/MemoryPage';
import { MotionAtlasPage } from '../pages/MotionAtlasPage';
import { ReviewPage } from '../pages/ReviewPage';
import { SchedulePage } from '../pages/SchedulePage';
import { TodayPage } from '../pages/TodayPage';
import { SpokePlaceholder } from '../pages/SpokePlaceholder';
import { SystemStatusPage } from '../pages/SystemStatusPage';
import { useUiStore } from '../stores/ui-store';
import './app-shell.css';
import '../pages/shell-pages.css';

const DIALOG_SELECTOR =
  '[role="dialog"], .loop-copilot, .loop-menu, .loop-toast-region, .loop-dialog-overlay, .tfp-layer, .qc-layer, .dd-menu.is-open';

const FULL_PAGE_ROUTES = new Set([
  'explore',
  'goals',
  'schedule',
  'execute',
  'review',
  'memory',
  'motion',
]);

function renderPage(location: AppLocation) {
  if (location.kind !== 'hub') {
    return <SpokePlaceholder pluginId={location.spaceId} />;
  }
  switch (location.route) {
    case 'today':
      return <TodayPage />;
    case 'explore':
      return <ExplorePage />;
    case 'goals':
      return <GoalsPage />;
    case 'schedule':
      return <SchedulePage />;
    case 'execute':
      return <ExecutePage />;
    case 'review':
      return <ReviewPage />;
    case 'memory':
      return <MemoryPage />;
    case 'motion':
      return <MotionAtlasPage />;
    case 'system':
      return <SystemStatusPage />;
    default:
      return null;
  }
}

export function AppShell() {
  const location = useUiStore((state) => state.location);
  const theme = useUiStore((state) => state.theme);
  const motion = useUiStore((state) => state.motion);
  const authToken = useUiStore((state) => state.authToken);
  const paletteOpen = useUiStore((state) => state.paletteOpen);
  const quickCaptureOpen = useUiStore((state) => state.quickCaptureOpen);
  const timeRecordsOpen = useUiStore((state) => state.timeRecordsOpen);
  const copilotOpen = useUiStore((state) => state.copilotOpen);
  const toasts = useUiStore((state) => state.toasts);
  const dismissToast = useUiStore((state) => state.dismissToast);
  const pushToast = useUiStore((state) => state.pushToast);
  const syncLocation = useUiStore((state) => state.syncLocation);
  const togglePalette = useUiStore((state) => state.togglePalette);
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const setQuickCaptureOpen = useUiStore((state) => state.setQuickCaptureOpen);
  const setTimeRecordsOpen = useUiStore((state) => state.setTimeRecordsOpen);
  const setCopilotOpen = useUiStore((state) => state.setCopilotOpen);
  const queryClient = useQueryClient();
  const viewRef = useRef<HTMLElement>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches
  );

  const { data: plugins = [] } = useQuery({
    queryKey: ['plugins'],
    queryFn: api.listPlugins,
    staleTime: 30_000,
  });

  const currentPlugin =
    location.kind === 'hub'
      ? null
      : plugins.find((plugin) => plugin.id === location.spaceId);
  const hubMeta = location.kind === 'hub' ? HUB_ROUTE_META[location.route] : null;
  const routeLabel = hubMeta ? hubMeta.label : '工坊概览';
  const hue = hubMeta ? hubMeta.hue : 'var(--accent)';
  const subtitle =
    location.kind === 'hub'
      ? location.route === 'today'
        ? formatTodayFull()
        : hubMeta?.description ?? ''
      : currentPlugin?.description ?? 'Spoke · 专业工坊';

  useEffect(() => {
    applyAppearance(theme, motion);
  }, [theme, motion]);

  useEffect(() => {
    document.title = `${routeLabel} · Loop`;
  }, [routeLabel]);

  useEffect(() => startSseBridge(queryClient), [authToken, queryClient]);

  useEffect(() => {
    const sync = () => {
      syncLocation();
      const next = parseHash(window.location.hash);
      const canonical = locationToHash(next);
      if (window.location.hash !== canonical) {
        window.history.replaceState(null, '', canonical);
      }
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [syncLocation]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)');
    const onChange = () => {
      setIsMobile(media.matches);
      if (!media.matches) setNavOpen(false);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    setNavOpen(false);
  }, [location]);

  useEffect(() => {
    document.body.classList.toggle('loop-nav-open', navOpen && isMobile);
    return () => document.body.classList.remove('loop-nav-open');
  }, [isMobile, navOpen]);

  useEffect(() => {
    const root = document.documentElement;
    let idleTimer: number | undefined;
    const wake = () => {
      root.classList.remove('loop-idle');
      if (idleTimer !== undefined) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => root.classList.add('loop-idle'), 2000);
    };
    const options: AddEventListenerOptions = { passive: true };
    window.addEventListener('pointermove', wake, options);
    window.addEventListener('pointerdown', wake, options);
    window.addEventListener('keydown', wake, options);
    window.addEventListener('wheel', wake, options);
    window.addEventListener('touchstart', wake, options);
    wake();
    return () => {
      if (idleTimer !== undefined) window.clearTimeout(idleTimer);
      root.classList.remove('loop-idle');
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
      window.removeEventListener('wheel', wake);
      window.removeEventListener('touchstart', wake);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const modifier = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (modifier && key === 'k') {
        event.preventDefault();
        togglePalette();
        return;
      }
      if (modifier && key === 'j') {
        event.preventDefault();
        setCopilotOpen(!useUiStore.getState().copilotOpen);
        return;
      }
      if (event.key === 'Escape' && navOpen) {
        setNavOpen(false);
        return;
      }
      if (event.key === 'Escape') return;
      if (key === 'n' && event.altKey && !modifier && !target?.closest(DIALOG_SELECTOR)) {
        event.preventDefault();
        setQuickCaptureOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navOpen, setCopilotOpen, setQuickCaptureOpen, togglePalette]);

  useEffect(() => {
    viewRef.current?.scrollTo({ top: 0 });
  }, [location]);

  const submitQuickCapture = async (draft: QuickCaptureDraft) => {
    try {
      const session = await api.createSession({ agentProfile: 'quick_capture' });
      const attachments: Array<{
        vaultPath: string;
        fileName: string;
        mimeType?: string;
        sizeBytes?: number;
      }> = [];
      for (const file of draft.files) {
        if (file.size > MAX_ATTACHMENT_BYTES) {
          throw new Error(`附件过大（上限 20MB）：${file.name}`);
        }
        const base64Data = await fileToBase64(file);
        const uploaded = await api.uploadSessionAttachment(session.id, {
          fileName: file.name,
          mimeType: file.type || undefined,
          base64Data,
        });
        attachments.push({
          vaultPath: uploaded.vaultPath,
          fileName: uploaded.fileName,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
        });
      }
      const content = [draft.title, draft.note].filter(Boolean).join('\n');
      const result = await api.sendMessage(session.id, {
        content: content || '上传了新的资料，请解析并帮我梳理。',
        attachments: attachments.length > 0 ? attachments : undefined,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['session-history'] }),
        queryClient.invalidateQueries({ queryKey: ['parse-jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['global-search'] }),
      ]);
      useUiStore.getState().setActiveSessionId(session.id);
      useUiStore.getState().navigateHub('explore');
      pushToast({
        title: '已记入探索与设计',
        body:
          result.mode === 'parse_task'
            ? '已创建真实解析任务，解析完成后会在会话里通知你。'
            : '已创建课题会话，可以继续流式对话或确认立项。',
        tone: 'ok',
      });
    } catch (error) {
      throw new Error(`记录失败：${errorMessage(error)}`);
    }
  };

  return (
    <div className={`loop-shell ${navOpen ? 'is-nav-open' : ''}`}>
      <PointerField />
      <PointerTrail />
      <CustomCursor />
      <TooltipLayer />
      <Sidebar onNavigate={() => setNavOpen(false)} inert={isMobile && !navOpen} />
      <button
        type="button"
        className="loop-sidebar-backdrop"
        aria-label="关闭导航"
        onClick={() => setNavOpen(false)}
      />

      <div className="loop-main">
        <Topbar
          routeLabel={routeLabel}
          subtitle={subtitle}
          hue={hue}
          navOpen={navOpen}
          onOpenNav={() => setNavOpen(true)}
        />
        <main className="loop-view" ref={viewRef} id="view">
          <div
            key={`${location.spaceId}:${location.route}`}
            className={`loop-page loop-page-transition ${
              location.kind === 'hub' ? `route-${location.route}` : 'route-spoke'
            } ${location.kind === 'hub' && FULL_PAGE_ROUTES.has(location.route) ? 'loop-page--full' : ''}`}
          >
            {renderPage(location)}
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AuthTokenDialog />
      <QuickCaptureDialog
        open={quickCaptureOpen}
        onClose={() => setQuickCaptureOpen(false)}
        onSubmit={submitQuickCapture}
      />
      <TimeRecordsDialog
        open={timeRecordsOpen}
        onClose={() => setTimeRecordsOpen(false)}
      />
      <CopilotPanel open={copilotOpen} onClose={() => setCopilotOpen(false)}>
        <CopilotChat />
      </CopilotPanel>
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
