import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource/bricolage-grotesque/latin-500.css';
import '@fontsource/bricolage-grotesque/latin-600.css';
import '@fontsource/bricolage-grotesque/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './design-system/tokens.css';
import './design-system/base.css';
import './design-system/motion.css';
import './design-system/components.css';
import './design-system/home.css';
// Phase 3 Hub 页面设计基线：与最新 Loop demo 对齐的页面/组件样式（已清洗硬编码色值）。
import './pages/hub-base.css';
import './pages/hub-components.css';
import './pages/hub-pages.css';
import './pages/hub-intent.css';
import './pages/hub-responsive.css';
import './pages/hub-extra.css';
// 动效图谱演示所需的 demo 样式（AI 建议 / 时间记录 / 时间字段 / 图标库，已清洗硬编码色值）。
import './pages/hub-ai-deck.css';
import './pages/hub-time-records.css';
import './pages/hub-time-fields.css';
import './pages/hub-icons.css';
import { applyAppearance, initialMotion, initialTheme } from './design-system';
import { App } from './App';

applyAppearance(initialTheme(), initialMotion());

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>
);
