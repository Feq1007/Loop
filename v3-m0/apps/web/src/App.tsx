import React, { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { startSseBridge } from './api/sse-bridge';
import { useUiStore } from './stores/ui-store';
import { AppShell } from './components/AppShell';
import { IdeaIncubatorPage } from './pages/IdeaIncubatorPage';
import { SessionHistoryPage } from './pages/SessionHistoryPage';
import { TodayDashboard } from './pages/TodayDashboard';
import { CategoryBoard } from './pages/CategoryBoard';
import { TaskWorkspace } from './pages/TaskWorkspace';
import { GoalsSchedulePage } from './pages/GoalsSchedulePage';
import { ReviewMemoryPage } from './pages/ReviewMemoryPage';
import { AssetsPluginsPage } from './pages/AssetsPluginsPage';
import { AiRuntimePage } from './pages/AiRuntimePage';

export function App() {
  const queryClient = useQueryClient();
  const activeView = useUiStore((s) => s.activeView);
  const authToken = useUiStore((s) => s.authToken);

  useEffect(() => {
    return startSseBridge(queryClient);
  }, [queryClient, authToken]);

  return (
    <AppShell>
      {activeView === 'incubator' ? <IdeaIncubatorPage /> : null}
      {activeView === 'sessions' ? <SessionHistoryPage /> : null}
      {activeView === 'today' ? <TodayDashboard /> : null}
      {activeView === 'category' ? <CategoryBoard /> : null}
      {activeView === 'task' ? <TaskWorkspace /> : null}
      {activeView === 'goals' ? <GoalsSchedulePage /> : null}
      {activeView === 'review' ? <ReviewMemoryPage /> : null}
      {activeView === 'assets' ? <AssetsPluginsPage /> : null}
      {activeView === 'runtime' ? <AiRuntimePage /> : null}
    </AppShell>
  );
}

export default App;
