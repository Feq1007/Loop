import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Construction } from 'lucide-react';
import { api } from '../api/client';
import { QueryError } from '../components/QueryError';
import { SkeletonGroup } from '../design-system';
import { errorMessage } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

export function SpokePlaceholder({ pluginId }: { pluginId: string }) {
  const navigateHub = useUiStore((state) => state.navigateHub);
  const { data: plugins = [], isPending, isError, error, refetch } = useQuery({
    queryKey: ['plugins'],
    queryFn: api.listPlugins,
    staleTime: 30_000,
  });
  const plugin = plugins.find((item) => item.id === pluginId);

  return (
    <div className="loop-spoke-page">
      <header className="loop-page-head">
        <div>
          <span className="loop-eyebrow">Spoke · {pluginId}</span>
          <h1>{plugin?.name ?? '专业工坊'}</h1>
          <p>{plugin?.description ?? '工坊 manifest 尚未读取完成。'}</p>
        </div>
        <div className="loop-page-head__actions">
          <button
            type="button"
            className="loop-btn loop-btn--ghost"
            onClick={() => navigateHub('today')}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            返回主控台
          </button>
        </div>
      </header>

      {isError ? (
        <QueryError
          message={`工坊信息读取失败：${errorMessage(error)}`}
          onRetry={() => void refetch()}
        />
      ) : isPending ? (
        <article className="loop-card loop-section-card">
          <SkeletonGroup rows={4} />
        </article>
      ) : !plugin ? (
        <article className="loop-card loop-section-card">
          <span className="loop-eyebrow">Not found</span>
          <h2>未找到工坊「{pluginId}」</h2>
          <p>请确认 plugins 目录下存在对应的 manifest，并刷新插件列表。</p>
        </article>
      ) : (
        <>
          <article className="loop-card loop-section-card">
            <header className="loop-section__head">
              <div>
                <span className="loop-eyebrow">Manifest</span>
                <h2>真实插件信息</h2>
              </div>
              <span className="loop-pill loop-pill--info">v{plugin.version}</span>
            </header>
            <dl className="loop-detail-grid">
              <div>
                <dt>插件 ID</dt>
                <dd>{plugin.id}</dd>
              </div>
              <div>
                <dt>API 版本</dt>
                <dd>{plugin.apiVersion}</dd>
              </div>
              <div>
                <dt>业务分类</dt>
                <dd>{plugin.categoryDir ?? '未声明'}</dd>
              </div>
              <div>
                <dt>Web Hub</dt>
                <dd>{plugin.ui?.web?.hub ?? '未声明'}</dd>
              </div>
            </dl>
            <div className="loop-tag-row" aria-label="插件权限">
              {(plugin.permissions ?? []).length > 0 ? (
                plugin.permissions.map((permission) => (
                  <span key={permission} className="loop-tag">
                    {permission}
                  </span>
                ))
              ) : (
                <span className="loop-muted">未声明权限</span>
              )}
            </div>
          </article>

          <div className="loop-inline-note">
            <Construction size={15} aria-hidden="true" />
            <span>
              Phase 4 将在此接入通用 Spoke 流水线与产出物管理；当前页面不填充流程演示数据。
            </span>
          </div>
        </>
      )}
    </div>
  );
}
