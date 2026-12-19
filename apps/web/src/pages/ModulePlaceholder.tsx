import type { CSSProperties } from 'react';
import { ArrowLeft, ArrowUpRight, Construction } from 'lucide-react';
import { HUB_ROUTE_ICONS } from '../app/hub-icons';
import { HUB_ROUTE_META, type HubLoopRoute } from '../app/routes';
import { useUiStore } from '../stores/ui-store';

export function ModulePlaceholder({ route }: { route: HubLoopRoute }) {
  const meta = HUB_ROUTE_META[route];
  const Icon = HUB_ROUTE_ICONS[route];
  const navigateHub = useUiStore((state) => state.navigateHub);

  return (
    <div className="loop-module-page" style={{ '--hue': meta.hue } as CSSProperties}>
      <header className="loop-page-head">
        <div>
          <span className="loop-eyebrow">
            {meta.index} · {route.toUpperCase()}
          </span>
          <h1>{meta.pageTitle}</h1>
          <p>{meta.description}</p>
        </div>
        <div className="loop-page-head__actions">
          <button
            type="button"
            className="loop-btn loop-btn--ghost"
            onClick={() => navigateHub('today')}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            返回今日
          </button>
        </div>
      </header>

      <section className="loop-card loop-module-placeholder">
        <span className="loop-module-placeholder__icon" aria-hidden="true">
          <Icon size={28} />
        </span>
        <div>
          <span className="loop-eyebrow">Phase 3 · Real data</span>
          <h2>{meta.label}将在 Phase 3 接入真实链路。</h2>
          <p>
            本阶段只搭建 AppShell 与设计系统，不填充任何演示任务、演示日程或假计数。
            当前页面可以返回今日，或打开系统状态页查看真实的 Core 与 Worker 状态。
          </p>
          <button
            type="button"
            className="loop-btn loop-btn--primary"
            onClick={() => navigateHub('system')}
          >
            查看系统状态
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </div>
      </section>

      <div className="loop-inline-note">
        <Construction size={15} aria-hidden="true" />
        <span>
          Phase 3 将逐个替换为真实页面：探索与设计、目标规划、唯一时间安排、执行跟踪、复盘评估、记忆沉淀。
        </span>
      </div>
    </div>
  );
}
