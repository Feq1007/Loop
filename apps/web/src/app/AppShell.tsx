import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { startSseBridge } from '../api/sse-bridge';
import {
  applyAppearance,
  ToastRegion,
} from '../design-system';
import { AuthTokenDialog } from './AuthTokenDialog';
import { CommandPalette } from './CommandPalette';
import { PointerField } from './PointerField';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import {
  HUB_ROUTE_META,
  locationToHash,
  parseHash,
  type AppLocation,
} from './routes';
import { ModulePlaceholder } from '../pages/ModulePlaceholder';
import { OverviewPage } from '../pages/OverviewPage';
import { SpokePlaceholder } from '../pages/SpokePlaceholder';
import { SystemStatusPage } from '../pages/SystemStatusPage';
import { useUiStore } from '../stores/ui-store';
import './app-shell.css';
import '../pages/shell-pages.css';

function renderPage(location: AppLocation) {
  if (location.kind !== 'hub') {
    return <SpokePlaceholder pluginId={location.spaceId} />;
  }
  switch (location.route) {
    case 'today':
      return <OverviewPage />;
    case 'explore':
    case 'goals':
    case 'schedule':
    case 'execute':
    case 'review':
    case 'memory':
      return <ModulePlaceholder route={location.route} />;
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
  const toasts = useUiStore((state) => state.toasts);
  const dismissToast = useUiStore((state) => state.dismissToast);
  const syncLocation = useUiStore((state) => state.syncLocation);
  const togglePalette = useUiStore((state) => state.togglePalette);
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const queryClient = useQueryClient();
  const viewRef = useRef<HTMLElement>(null);

  const { data: plugins = [] } = useQuery({
    queryKey: ['plugins'],
    queryFn: api.listPlugins,
    staleTime: 30_000,
  });

  const currentPlugin =
    location.kind === 'hub'
      ? null
      : plugins.find((plugin) => plugin.id === location.spaceId);
  const spaceName =
    location.kind === 'hub' ? '个人主控台' : currentPlugin?.name ?? location.spaceId;
  const hubMeta = location.kind === 'hub' ? HUB_ROUTE_META[location.route] : null;
  const routeLabel = hubMeta ? hubMeta.label : '工坊概览';
  const hue = hubMeta ? hubMeta.hue : 'var(--accent)';

  useEffect(() => {
    applyAppearance(theme, motion);
  }, [theme, motion]);

  useEffect(() => {
    document.title = `${routeLabel} · ${spaceName} · Loop`;
  }, [routeLabel, spaceName]);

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
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        togglePalette();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePalette]);

  useEffect(() => {
    viewRef.current?.scrollTo({ top: 0 });
  }, [location]);

  return (
    <div className="loop-shell">
      <PointerField />
      <Sidebar />
      <div className="loop-main">
        <Topbar spaceName={spaceName} routeLabel={routeLabel} hue={hue} />
        <main className="loop-view" ref={viewRef} id="view">
          <div
            key={`${location.spaceId}:${location.route}`}
            className="loop-page loop-page-transition"
          >
            {renderPage(location)}
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AuthTokenDialog />
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
