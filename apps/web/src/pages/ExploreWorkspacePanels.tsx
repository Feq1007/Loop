import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileArchive,
  FileImage,
  FileText,
  Folder,
  FolderOpen,
  Link2,
  Pin,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ExploreOption,
  ExploreVerifyItem,
  ExploreWorkspaceState,
} from '@workplatform/shared';
import { api } from '../api/client';
import { Dialog, MarkdownView, SegmentedControl, SelectMenu, TimeField } from '../design-system';
import { errorMessage, formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type SessionDetail = Awaited<ReturnType<typeof api.getSession>>;
type ParseJobSummary = SessionDetail['parseJobs'][number];

export interface UnifiedMaterialItem {
  id: string;
  kind: 'image' | 'link' | 'file' | 'archive';
  tag: string;
  title: string;
  summary: string;
  meta: string;
  parseStatus: 'queued' | 'running' | 'completed' | 'failed' | 'ready';
  keywords: string[];
  ocrEngine: string | null;
  vaultPath: string | null;
  resultDocumentPath: string | null;
  sourceUrl: string | null;
  job: ParseJobSummary | null;
}

const STUDIO_CHOICES = [
  { value: '', label: '轻量目标（不挂载工坊）' },
  { value: 'dev-studio', label: '挂载【开发工坊】' },
  { value: 'video-studio', label: '挂载【视频工作室】' },
  { value: 'reading', label: '挂载【阅读书房】' },
  { value: 'wealth-ledger', label: '挂载【理财账本】' },
];

const WEIGHT_PRESETS: Array<{
  id: 'balanced' | 'fast' | 'ux' | 'safe';
  label: string;
  weights: { effort: number; ux: number; risk: number };
}> = [
  { id: 'balanced', label: '均衡', weights: { effort: 35, ux: 40, risk: 25 } },
  { id: 'fast', label: '省时', weights: { effort: 60, ux: 20, risk: 20 } },
  { id: 'ux', label: '体验', weights: { effort: 18, ux: 65, risk: 17 } },
  { id: 'safe', label: '低风险', weights: { effort: 20, ux: 25, risk: 55 } },
];

function computeOptionScore(
  option: ExploreOption,
  weights: { effort: number; ux: number; risk: number },
  pinnedCount: number
): number {
  const totalW = Math.max(1, weights.effort + weights.ux + weights.risk);
  const raw =
    ((100 - option.effort) * weights.effort +
      option.ux * weights.ux +
      (100 - option.risk) * weights.risk) /
    totalW;
  const pinBonus = Math.min(6, pinnedCount * 1.5);
  return Math.max(4.0, Math.min(9.9, Math.round((raw / 10 + pinBonus * 0.1) * 10) / 10));
}

function isImagePath(relPath: string | null): boolean {
  if (!relPath) return false;
  return /\.(png|jpe?g|webp|gif|bmp)$/i.test(relPath);
}

function isGithubRepoJob(job: ParseJobSummary): boolean {
  if (job.isGithubRepo) return true;
  if (job.sourceType !== 'url' || !job.sourceLabel) return false;
  return /^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+\/?$/i.test(job.sourceLabel.trim());
}

function cleanBaseName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '未命名资料';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return trimmed.replace(/\\/g, '/').split('/').pop() ?? trimmed;
}

function formatBytesShort(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildUnifiedMaterials(
  parseJobs: ParseJobSummary[],
  files: string[]
): UnifiedMaterialItem[] {
  const items: UnifiedMaterialItem[] = [];
  const usedPaths = new Set<string>();

  for (const job of parseJobs) {
    const label = job.sourceLabel ?? job.sourceType ?? job.jobType;
    const isUrl = job.sourceType === 'url' && /^https?:\/\//i.test(label);
    const isImg = !isUrl && isImagePath(label);
    const isArchive = Boolean(job.repoArchivePath);
    if (job.resultDocumentPath) usedPaths.add(job.resultDocumentPath);
    if (job.repoArchivePath) usedPaths.add(job.repoArchivePath);
    if (!isUrl && label) usedPaths.add(label);

    items.push({
      id: `job:${job.id}`,
      kind: isImg ? 'image' : isUrl ? 'link' : isArchive ? 'archive' : 'file',
      tag: isImg
        ? '截图'
        : isGithubRepoJob(job)
          ? 'GitHub'
          : isUrl
            ? '链接'
            : '附件',
      title: job.sourceTitle?.trim() || cleanBaseName(label),
      summary:
        job.parsedSummary?.trim() ||
        job.errorMessage ||
        (job.status === 'completed'
          ? '解析完成，点击查看完整摘要与原始文件'
          : job.status === 'failed'
            ? '解析失败，可点击重试'
            : `后台解析中（${job.progress}%）`),
      meta: job.ocrEngine
        ? `OCR: ${job.ocrEngine}`
        : isArchive && job.repoArchiveFileCount != null
          ? `源码包 ${job.repoArchiveFileCount} 文件`
          : isUrl
            ? '网页/分享链接'
            : '本地资料',
      parseStatus:
        job.status === 'completed'
          ? 'completed'
          : job.status === 'failed'
            ? 'failed'
            : job.status === 'running'
              ? 'running'
              : 'queued',
      keywords: job.keywords ?? [],
      ocrEngine: job.ocrEngine ?? null,
      vaultPath: !isUrl && label ? label : job.repoArchivePath ?? null,
      resultDocumentPath: job.resultDocumentPath ?? null,
      sourceUrl: isUrl ? label : null,
      job,
    });
  }

  for (const relPath of files) {
    if (usedPaths.has(relPath)) continue;
    if (/\/parse\/[^/]+\/(result\.json|source\/github_repo\.json|source\/social_share\.json)$/i.test(relPath)) {
      continue;
    }
    const isImg = isImagePath(relPath);
    const isZip = /\.zip$/i.test(relPath);
    items.push({
      id: `file:${relPath}`,
      kind: isImg ? 'image' : isZip ? 'archive' : 'file',
      tag: isImg ? '图片' : isZip ? '源码包' : '空间文件',
      title: cleanBaseName(relPath),
      summary: relPath,
      meta: '会话临时空间',
      parseStatus: 'ready',
      keywords: [],
      ocrEngine: null,
      vaultPath: relPath,
      resultDocumentPath: /\.md$/i.test(relPath) ? relPath : null,
      sourceUrl: null,
      job: null,
    });
  }

  return items;
}

export function IntentProposalChatCard({
  exploreState,
  busy,
  onPlan,
  onConfirm,
  onDiscuss,
}: {
  exploreState: ExploreWorkspaceState;
  busy: boolean;
  onPlan: () => void;
  onConfirm: () => void;
  onDiscuss: () => void;
}) {
  const it = exploreState.intent;
  if (!it.real) return null;
  const confirmed = it.status === 'confirmed';
  const pendingConstraints = it.constraints.filter((c) => c.status === 'pending').length;
  const pendingMemories = it.memories.filter((m) => m.status === 'pending').length;
  return (
    <div className={`intent-proposal-card ${confirmed ? 'is-confirmed' : ''}`}>
      <div className="ip-head">
        <span className={`pill ${confirmed ? 'ok' : 'warn'}`}>
          {confirmed ? '最终意图已确认' : 'AI 归纳 · 待你确认'}
        </span>
        <span className="tag">v{it.version}</span>
      </div>
      <p className="ip-lead">
        {confirmed ? '可选择方案并转为目标' : '确认前不会覆盖正式规划或写入长期记忆'}
      </p>
      <p className="ip-stmt">{it.real}</p>
      <dl className="ip-fields">
        <div>
          <dt>本次交付</dt>
          <dd>{it.scope || '待补充'}</dd>
        </div>
        <div>
          <dt>验收标准</dt>
          <dd>{it.acceptance || '待补充'}</dd>
        </div>
        <div>
          <dt>暂不做</dt>
          <dd>{it.outOfScope || '待补充'}</dd>
        </div>
      </dl>
      {confirmed ? (
        <div className="ip-confirmed-meta">
          {!exploreState.archive?.goalId && (
            <button type="button" className="btn btn-primary sm" disabled={busy} onClick={onPlan}>
              选择规划并转为目标
            </button>
          )}
          已由你确认{it.confirmedAt ? ` · ${formatDateTime(it.confirmedAt)}` : ''}
          {pendingConstraints + pendingMemories > 0
            ? ` · 仍有 ${pendingConstraints} 条约束、${pendingMemories} 条记忆待确认`
            : ''}
        </div>
      ) : (
        <>
          <div className="ip-hint">
            {pendingConstraints + pendingMemories > 0
              ? `右侧还有约束 ${pendingConstraints} 项、命中记忆 ${pendingMemories} 项待确认；确认前不会参与正式规划。`
              : '确认后才会记录为最终意图，并解锁多方案采纳立项。'}
          </div>
          <div className="ip-acts">
            <button
              type="button"
              className="btn btn-primary sm"
              disabled={busy}
              onClick={onConfirm}
            >
              <Check size={13} aria-hidden="true" /> 确认最终意图
            </button>
            <button
              type="button"
              className="btn btn-ghost sm"
              disabled={busy}
              onClick={onDiscuss}
            >
              再聊聊
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function VerifyListSection({
  label,
  items,
  disabled,
  onConfirmOne,
  onRejectOne,
  onConfirmAll,
  onAddText,
  addPlaceholder,
}: {
  label: string;
  items: ExploreVerifyItem[];
  disabled: boolean;
  onConfirmOne: (id: string) => void;
  onRejectOne: (id: string) => void;
  onConfirmAll: () => void;
  onAddText?: (text: string) => void;
  addPlaceholder?: string;
}) {
  const [draft, setDraft] = useState('');
  const visible = items.filter((item) => item.status !== 'rejected');
  const pendingCount = visible.filter((item) => item.status === 'pending').length;

  return (
    <div className="cv-section intent-verify-section">
      <div className="intent-verify-head">
        <h4>
          {label} <span>{visible.length}</span>
        </h4>
        {pendingCount > 0 ? (
          <>
            <span className="intent-verify-pending">{pendingCount} 待确认</span>
            <button
              type="button"
              className="link-btn"
              disabled={disabled}
              onClick={onConfirmAll}
            >
              全部确认
            </button>
          </>
        ) : visible.length > 0 ? (
          <span className="intent-verify-ok">已确认</span>
        ) : null}
      </div>
      {visible.length === 0 ? (
        <p className="intent-empty">
          {label === '约束'
            ? '暂未识别约束，可在对话中补充或直接添加。'
            : '暂未命中相关记忆，对话中提到“记住/偏好”会自动生成候选。'}
        </p>
      ) : (
        <ul className="intent-verify-list">
          {visible.map((item) => (
            <li
              key={item.id}
              className={`intent-verify-item ${item.status} ${item.isNew ? 'is-new' : ''}`}
            >
              <span className="verify-mark" aria-hidden="true">
                {item.status === 'confirmed' ? <Check size={11} className="ic" /> : <i />}
              </span>
              <div className="verify-body">
                <p>{item.text}</p>
                <small>
                  {item.status === 'confirmed'
                    ? '已确认'
                    : item.isNew
                      ? '新记忆候选 · 待确认'
                      : '待确认'}{' '}
                  · {item.source}
                </small>
              </div>
              {item.status === 'pending' ? (
                <div className="verify-acts">
                  <button
                    type="button"
                    className="verify-btn is-ok"
                    disabled={disabled}
                    onClick={() => onConfirmOne(item.id)}
                  >
                    确认
                  </button>
                  <button
                    type="button"
                    className="verify-btn"
                    disabled={disabled}
                    onClick={() => onRejectOne(item.id)}
                  >
                    忽略
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {onAddText ? (
        <form
          className="explore-inline-add"
          onSubmit={(event) => {
            event.preventDefault();
            const text = draft.trim();
            if (!text) return;
            onAddText(text);
            setDraft('');
          }}
        >
          <input
            className="loop-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={addPlaceholder ?? '添加一条…'}
            disabled={disabled}
          />
          <button type="submit" className="btn btn-ghost sm" disabled={disabled || !draft.trim()}>
            <Plus size={12} aria-hidden="true" />
          </button>
        </form>
      ) : null}
    </div>
  );
}

function WorkspaceFolderBrowser({
  materials,
  onPreviewMaterial,
}: {
  materials: UnifiedMaterialItem[];
  onPreviewMaterial: (item: UnifiedMaterialItem) => void;
}) {
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const grouped = useMemo(() => {
    const map = new Map<string, UnifiedMaterialItem[]>();
    for (const item of materials) {
      const loc = item.resultDocumentPath || item.vaultPath;
      if (!loc) continue;
      const parts = loc.replace(/\\/g, '/').split('/').filter(Boolean);
      let folder = '根目录';
      if (parts.includes('notes')) folder = 'notes';
      else if (parts.includes('attachments')) folder = 'attachments';
      else if (parts.includes('parse')) folder = 'parse';
      else if (parts.length > 1) folder = parts[parts.length - 2];
      const list = map.get(folder) ?? [];
      list.push(item);
      map.set(folder, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [materials]);

  if (grouped.length === 0) return null;

  return (
    <div className="cv-section explore-folder-box">
      <div className="intent-verify-head">
        <h4>
          资料文件夹浏览 <span>{grouped.reduce((sum, [, items]) => sum + items.length, 0)}</span>
        </h4>
      </div>
      <div className="explore-folder-tree">
        {grouped.map(([folder, items]) => {
          const isCollapsed = Boolean(collapsedFolders[folder]);
          return (
            <div key={folder} className="explore-folder-group">
              <button
                type="button"
                className="explore-folder-hd"
                onClick={() =>
                  setCollapsedFolders((prev) => ({ ...prev, [folder]: !prev[folder] }))
                }
              >
                {isCollapsed ? (
                  <ChevronRight size={13} aria-hidden="true" />
                ) : (
                  <ChevronDown size={13} aria-hidden="true" />
                )}
                {isCollapsed ? (
                  <Folder size={13} aria-hidden="true" />
                ) : (
                  <FolderOpen size={13} aria-hidden="true" />
                )}
                <b>{folder}/</b>
                <small>{items.length}</small>
              </button>
              {!isCollapsed ? (
                <ul className="explore-folder-files">
                  {items.map((item) => {
                    const targetPath = item.resultDocumentPath || item.vaultPath || '';
                    const fileName = targetPath.split('/').pop() || item.title;
                    return (
                      <li key={`tree-${item.id}`}>
                        <button
                          type="button"
                          className="explore-folder-file"
                          title={targetPath}
                          onClick={() => onPreviewMaterial(item)}
                        >
                          {item.kind === 'image' ? (
                            <FileImage size={12} aria-hidden="true" />
                          ) : item.kind === 'archive' ? (
                            <FileArchive size={12} aria-hidden="true" />
                          ) : (
                            <FileText size={12} aria-hidden="true" />
                          )}
                          <span>{fileName}</span>
                          <small>预览</small>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CanvasIntentPanel({
  exploreState,
  firstUserMessage,
  materials,
  filesPending,
  busy,
  onPlan,
  onSynthesizeIntent,
  onPatchState,
  onDiscussIntent,
  onAddUrlSource,
  onRetryJob,
  onDownloadRepo,
  onDeleteJob,
  onPreviewMaterial,
  retryingJobId,
  downloadingRepoJobId,
  deletingJobId,
}: {
  exploreState: ExploreWorkspaceState;
  firstUserMessage: string;
  materials: UnifiedMaterialItem[];
  filesPending: boolean;
  busy: boolean;
  onPlan: () => void;
  onSynthesizeIntent: () => void;
  onPatchState: (patch: Parameters<typeof api.patchExploreState>[1]) => void;
  onDiscussIntent: () => void;
  onAddUrlSource: (url: string) => void;
  onRetryJob: (job: ParseJobSummary) => void;
  onDownloadRepo: (job: ParseJobSummary) => void;
  onDeleteJob: (job: ParseJobSummary) => void;
  onPreviewMaterial: (item: UnifiedMaterialItem) => void;
  retryingJobId: string | null;
  downloadingRepoJobId: string | null;
  deletingJobId: string | null;
}) {
  const [showAddSource, setShowAddSource] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const it = exploreState.intent;
  const pinnedSet = new Set(exploreState.pinnedSourceIds);
  const pendingConstraints = it.constraints.filter((c) => c.status === 'pending').length;
  const pendingMemories = it.memories.filter((m) => m.status === 'pending').length;

  const updateList = (
    group: 'constraints' | 'memories',
    nextItems: ExploreVerifyItem[]
  ) => {
    onPatchState({ intent: { [group]: nextItems } });
  };

  const togglePin = (id: string) => {
    const next = pinnedSet.has(id)
      ? exploreState.pinnedSourceIds.filter((item) => item !== id)
      : [...exploreState.pinnedSourceIds, id];
    onPatchState({ pinnedSourceIds: next });
  };

  return (
    <div className="cv-section">
      <div className="intent-head">
        <h3>意图画像</h3>
        <div className="explore-intent-meter-wrap">
          <div className="intent-meter" aria-label={`清晰度 ${exploreState.clarity}%`}>
            <i style={{ '--w': `${exploreState.clarity}%` } as CSSProperties} />
          </div>
          <small>{exploreState.clarity}%</small>
        </div>
      </div>

      <div className="intent-item intent-initial">
        <div className="intent-item-head">
          <small>初始诉求</small>
          <button
            type="button"
            className="link-btn"
            disabled={busy}
            onClick={onSynthesizeIntent}
          >
            <Sparkles size={12} aria-hidden="true" /> 提炼意图
          </button>
        </div>
        <p className="intent-final-text">
          {it.initial || firstUserMessage || '还没有输入初始诉求，在中间输入框描述你的想法或贴链接/截图。'}
        </p>
      </div>

      <div
        className={`intent-item intent-final ${
          it.status === 'confirmed'
            ? 'is-confirmed'
            : it.status === 'proposed'
              ? 'is-proposed'
              : 'is-pending'
        }`}
      >
        <div className="intent-item-head">
          <small>最终意图 · v{it.version}</small>
          <span
            className={`pill ${
              it.status === 'confirmed' ? 'ok' : it.status === 'proposed' ? 'warn' : ''
            }`}
          >
            {it.status === 'confirmed'
              ? '已确认'
              : it.status === 'proposed'
                ? '待确认'
                : '讨论中'}
          </span>
        </div>
        {it.real ? (
          <>
            <p className="intent-final-text">{it.real}</p>
            <dl className="intent-final-fields">
              <div>
                <dt>本次交付</dt>
                <dd>{it.scope || '—'}</dd>
              </div>
              <div>
                <dt>验收标准</dt>
                <dd>{it.acceptance || '—'}</dd>
              </div>
              <div>
                <dt>暂不做</dt>
                <dd>{it.outOfScope || '—'}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="intent-empty">点击上方「提炼意图」，由系统结合对话与已解析资料整理候选意图。</p>
        )}
        {it.status === 'confirmed' ? (
          <div className="intent-confirmed-meta">
            已由你确认 · v{it.version}
            {it.confirmedAt ? ` · ${formatDateTime(it.confirmedAt)}` : ''} · 正式规划已解锁
          </div>
        ) : null}
        <div className="intent-actions">
          {it.status === 'proposed' ? (
            <>
              <button
                type="button"
                className="btn btn-primary sm"
                disabled={busy}
                onClick={() => onPatchState({ intent: { status: 'confirmed' } })}
              >
                <Check size={13} aria-hidden="true" /> 确认最终意图
              </button>
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={busy}
                onClick={onDiscussIntent}
              >
                再聊聊
              </button>
            </>
          ) : it.status === 'confirmed' && !exploreState.archive?.goalId ? (
            <>
            <button type="button" className="btn btn-primary sm" disabled={busy} onClick={onPlan}>
              选择规划并转为目标
            </button>
            <button
              type="button"
              className="btn btn-ghost sm"
              disabled={busy}
              onClick={() => onPatchState({ intent: { status: 'exploring' } })}
            >
              修订最终意图
            </button>
            </>
          ) : null}
        </div>
      </div>

      {pendingConstraints + pendingMemories > 0 ? (
        <p className="intent-hint">
          还有 {pendingConstraints} 条约束、{pendingMemories} 条命中记忆待你确认；未确认前不参与正式规划。
        </p>
      ) : null}

      <VerifyListSection
        label="约束"
        items={it.constraints}
        disabled={busy}
        onConfirmOne={(id) =>
          updateList(
            'constraints',
            it.constraints.map((c) => (c.id === id ? { ...c, status: 'confirmed' } : c))
          )
        }
        onRejectOne={(id) =>
          updateList(
            'constraints',
            it.constraints.map((c) => (c.id === id ? { ...c, status: 'rejected' } : c))
          )
        }
        onConfirmAll={() =>
          updateList(
            'constraints',
            it.constraints.map((c) =>
              c.status === 'pending' ? { ...c, status: 'confirmed' } : c
            )
          )
        }
        addPlaceholder="补充一条约束（回车添加）…"
        onAddText={(text) =>
          updateList('constraints', [
            ...it.constraints,
            {
              id: `c_user_${Date.now()}`,
              text,
              status: 'confirmed',
              source: '手动添加',
            },
          ])
        }
      />

      <VerifyListSection
        label="命中记忆"
        items={it.memories}
        disabled={busy}
        onConfirmOne={(id) =>
          updateList(
            'memories',
            it.memories.map((m) => (m.id === id ? { ...m, status: 'confirmed' } : m))
          )
        }
        onRejectOne={(id) =>
          updateList(
            'memories',
            it.memories.map((m) => (m.id === id ? { ...m, status: 'rejected' } : m))
          )
        }
        onConfirmAll={() =>
          updateList(
            'memories',
            it.memories.map((m) =>
              m.status === 'pending' ? { ...m, status: 'confirmed' } : m
            )
          )
        }
      />

      <div className="cv-section materials-panel">
        <div className="intent-verify-head">
          <h4>
            资料 · 本次讨论 <span>{materials.length}</span>
          </h4>
          <button
            type="button"
            className="link-btn"
            style={{ marginLeft: 'auto' }}
            onClick={() => setShowAddSource((prev) => !prev)}
          >
            <Plus size={12} aria-hidden="true" /> 添加链接
          </button>
        </div>
        {showAddSource ? (
          <form
            className="explore-inline-add"
            onSubmit={(event) => {
              event.preventDefault();
              const clean = urlDraft.trim();
              if (!clean) return;
              onAddUrlSource(clean);
              setUrlDraft('');
              setShowAddSource(false);
            }}
          >
            <input
              className="loop-input"
              value={urlDraft}
              onChange={(event) => setUrlDraft(event.target.value)}
              placeholder="粘贴 GitHub / 抖音 / X / 小红书 / 公众号链接…"
            />
            <button type="submit" className="btn btn-primary sm" disabled={!urlDraft.trim()}>
              解析
            </button>
          </form>
        ) : null}

        {filesPending && materials.length === 0 ? (
          <p className="intent-empty">正在读取会话资料…</p>
        ) : materials.length === 0 ? (
          <p className="intent-empty">
            还没有资料。贴链接、Ctrl+V 粘贴截图或上传文件后，这里会自动汇总摘要与关键词。
          </p>
        ) : (
          <div className="cv-sources">
            {materials.map((item) => {
              const pinned = pinnedSet.has(item.id);
              const job = item.job;
              const isGithub = job ? isGithubRepoJob(job) : false;
              const hasArchive = Boolean(job?.repoArchivePath);
              const rowBusy = job
                ? retryingJobId === job.id ||
                  downloadingRepoJobId === job.id ||
                  deletingJobId === job.id
                : false;
              return (
                <article
                  key={item.id}
                  className={`cv-source material-card ${pinned ? 'is-pinned' : ''} ${
                    item.parseStatus === 'running' || item.parseStatus === 'queued'
                      ? 'is-parsing'
                      : ''
                  }`}
                >
                  <div className="cv-source-top">
                    <span className={`material-kind k-${item.kind === 'archive' ? 'file' : item.kind}`}>
                      {item.kind === 'image' ? (
                        <FileImage size={12} aria-hidden="true" />
                      ) : item.kind === 'link' ? (
                        <Link2 size={12} aria-hidden="true" />
                      ) : item.kind === 'archive' ? (
                        <FileArchive size={12} aria-hidden="true" />
                      ) : (
                        <FileText size={12} aria-hidden="true" />
                      )}
                      {item.tag}
                    </span>
                    <span className="source-acts">
                      <button
                        type="button"
                        className={`btn-icon sm explore-job__btn ${pinned ? 'is-accent' : ''}`}
                        aria-label={pinned ? '取消置顶依据' : '置顶为方案依据'}
                        data-tip={pinned ? '取消置顶依据' : '置顶为方案依据'}
                        onClick={() => togglePin(item.id)}
                      >
                        <Pin size={12} aria-hidden="true" />
                      </button>
                      {job && isGithub ? (
                        <button
                          type="button"
                          className="btn-icon sm explore-job__btn is-accent"
                          aria-label={hasArchive ? '重下源码包' : '下载源码包'}
                          data-tip={hasArchive ? '重下源码包' : '下载源码包'}
                          disabled={rowBusy}
                          onClick={() => onDownloadRepo(job)}
                        >
                          <Download size={12} aria-hidden="true" />
                        </button>
                      ) : null}
                      {job ? (
                        <>
                          <button
                            type="button"
                            className="btn-icon sm explore-job__btn"
                            aria-label="重新解析"
                            data-tip="重新解析"
                            disabled={rowBusy}
                            onClick={() => onRetryJob(job)}
                          >
                            <RefreshCw
                              size={12}
                              aria-hidden="true"
                              className={retryingJobId === job.id ? 'spin' : undefined}
                            />
                          </button>
                          <button
                            type="button"
                            className="btn-icon sm explore-job__btn is-danger"
                            aria-label="删除解析任务及文件"
                            data-tip="删除解析任务及文件"
                            disabled={rowBusy}
                            onClick={() => onDeleteJob(job)}
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        </>
                      ) : null}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="explore-material-open"
                    onClick={() => onPreviewMaterial(item)}
                  >
                    <b>{item.title}</b>
                    <p className="cv-source-summary">{item.summary}</p>
                    {item.keywords.length > 0 ? (
                      <div className="explore-job__kw-row">
                        {item.keywords.slice(0, 5).map((kw) => (
                          <span key={kw} className="explore-kw-chip">#{kw}</span>
                        ))}
                      </div>
                    ) : null}
                    <div className="cv-source-foot">
                      <small>{item.meta}</small>
                      <span className="material-foot-right">
                        <span
                          className={`pill ${
                            item.parseStatus === 'completed' || item.parseStatus === 'ready'
                              ? 'ok'
                              : item.parseStatus === 'failed'
                                ? 'err'
                                : 'warn'
                          }`}
                        >
                          {item.parseStatus === 'completed'
                            ? '已解析'
                            : item.parseStatus === 'failed'
                              ? '失败'
                              : item.parseStatus === 'ready'
                                ? '已就绪'
                                : '解析中'}
                        </span>
                        <span className="cv-preview-hint">预览 ↗</span>
                      </span>
                    </div>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <WorkspaceFolderBrowser
        materials={materials}
        onPreviewMaterial={onPreviewMaterial}
      />
    </div>
  );
}

export function CanvasOptionsPanel({
  exploreState,
  busy,
  onSynthesizeOptions,
  onPatchWeights,
  onJumpIntent,
  onOpenOption,
}: {
  exploreState: ExploreWorkspaceState;
  busy: boolean;
  onSynthesizeOptions: (mode: 'options' | 'iterate', instruction?: string) => void;
  onPatchWeights: (weights: { effort: number; ux: number; risk: number }) => void;
  onJumpIntent: () => void;
  onOpenOption: (option: ExploreOption) => void;
}) {
  const [view, setView] = useState<'cards' | 'matrix'>('cards');
  const [iterateText, setIterateText] = useState('');
  const confirmed = exploreState.intent.status === 'confirmed';

  const activeWeightPreset = useMemo(() => {
    const w = exploreState.weights;
    return (
      WEIGHT_PRESETS.find(
        (preset) =>
          preset.weights.effort === w.effort &&
          preset.weights.ux === w.ux &&
          preset.weights.risk === w.risk
      )?.id ?? 'balanced'
    );
  }, [exploreState.weights]);

  const ranked = useMemo(() => {
    return exploreState.options
      .map((option) => ({
        option,
        score: computeOptionScore(option, exploreState.weights, exploreState.pinnedSourceIds.length),
      }))
      .sort((a, b) => b.score - a.score);
  }, [exploreState.options, exploreState.pinnedSourceIds.length, exploreState.weights]);

  const topKey = ranked[0]?.option.key;

  return (
    <div className="cv-section">
      {!confirmed ? (
        <div className="cv-gate cv-gate-draft">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>最终意图还没确认，下面仅作草稿对比，无法采纳立项。</span>
          <button type="button" className="link-btn" onClick={onJumpIntent}>
            去确认意图
          </button>
        </div>
      ) : exploreState.planStale ? (
        <div className="cv-gate cv-gate-stale">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>最终意图已修订，旧方案已过期。</span>
          <button
            type="button"
            className="link-btn"
            disabled={busy}
            onClick={() => onSynthesizeOptions('options')}
          >
            重新生成方案
          </button>
        </div>
      ) : null}

      <div className="cv-bar">
        <SegmentedControl
          ariaLabel="方案权重偏好"
          value={activeWeightPreset}
          onChange={(presetId) => {
            const found = WEIGHT_PRESETS.find((p) => p.id === presetId);
            if (found) onPatchWeights(found.weights);
          }}
          options={WEIGHT_PRESETS.map((p) => [p.id, p.label] as [typeof p.id, string])}
        />
        <SegmentedControl
          ariaLabel="方案展示模式"
          value={view}
          onChange={setView}
          options={
            [
              ['cards', '卡片'],
              ['matrix', '矩阵'],
            ] as Array<[typeof view, string]>
          }
        />
      </div>

      <div className="cv-tip-bar">
        <span>按权重自动重排打分；点击任意方案可编辑步骤、批注、接受风险并预览立项。</span>
        <button
          type="button"
          className="btn btn-primary sm"
          disabled={busy}
          onClick={() => onSynthesizeOptions('options')}
        >
          <Sparkles size={12} aria-hidden="true" />
          {exploreState.options.length > 0 ? '重新生成' : '生成多方案'}
        </button>
      </div>

      {ranked.length === 0 ? (
        <div className="archive-card">
          <h4>还没有候选方案</h4>
          <p className="intent-empty">
            建议先在「意图与资料」提炼并确认意图，再点击「生成多方案」，系统会结合已解析资料与约束生成可对比的 A/B/C 方案。
          </p>
        </div>
      ) : view === 'cards' ? (
        <div className="cv-options">
          {ranked.map(({ option, score }) => {
            const isReco = option.key === topKey;
            return (
              <article
                key={option.key}
                className={`option ${isReco ? 'is-reco' : ''}`}
                onClick={() => onOpenOption(option)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpenOption(option);
                  }
                }}
              >
                <div className="opt-head">
                  <span className="opt-key">{option.key}</span>
                  <span className={`tag ${isReco ? 'reco' : ''}`}>
                    {isReco ? '当前首选' : option.tag}
                  </span>
                </div>
                <h4>{option.title}</h4>
                <p>{option.desc}</p>
                <dl className="opt-scores">
                  <div>
                    <dt>投入</dt>
                    <dd><i style={{ '--w': `${option.effort}%` } as CSSProperties} /></dd>
                  </div>
                  <div>
                    <dt>体验</dt>
                    <dd><i style={{ '--w': `${option.ux}%` } as CSSProperties} /></dd>
                  </div>
                  <div>
                    <dt>风险</dt>
                    <dd><i style={{ '--w': `${option.risk}%` } as CSSProperties} /></dd>
                  </div>
                </dl>
                <div className="opt-foot">
                  <small>
                    {option.steps.length} 项步骤 · 点击调整并转为目标 →
                  </small>
                  <b className="opt-score">{score.toFixed(1)}</b>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="matrix-wrap">
          <table className="cmp-table">
            <thead>
              <tr>
                <th>维度</th>
                {ranked.map(({ option }) => (
                  <th key={option.key} className={option.key === topKey ? 'is-reco-col' : undefined}>
                    方案 {option.key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>标题</td>
                {ranked.map(({ option }) => (
                  <td key={option.key}>{option.title}</td>
                ))}
              </tr>
              <tr>
                <td>综合分</td>
                {ranked.map(({ option, score }) => (
                  <td key={option.key}><b>{score.toFixed(1)}</b></td>
                ))}
              </tr>
              <tr>
                <td>周期</td>
                {ranked.map(({ option }) => (
                  <td key={option.key}>{option.weeks} 周</td>
                ))}
              </tr>
              <tr>
                <td>投入 / 体验 / 风险</td>
                {ranked.map(({ option }) => (
                  <td key={option.key}>
                    {option.effort} / {option.ux} / {option.risk}
                  </td>
                ))}
              </tr>
              <tr>
                <td>操作</td>
                {ranked.map(({ option }) => (
                  <td key={option.key}>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onOpenOption(option)}
                    >
                      详情与立项 ↗
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {ranked.length > 0 ? (
        <form
          className="explore-inline-add"
          style={{ marginTop: 10 }}
          onSubmit={(event) => {
            event.preventDefault();
            const text = iterateText.trim();
            if (!text) return;
            onSynthesizeOptions('iterate', text);
            setIterateText('');
          }}
        >
          <input
            className="loop-input"
            value={iterateText}
            onChange={(event) => setIterateText(event.target.value)}
            placeholder="例如：融合 A+B / 把周期压到 1 周…"
            disabled={busy}
          />
          <button type="submit" className="btn btn-ghost sm" disabled={busy || !iterateText.trim()}>
            生成新方案
          </button>
        </form>
      ) : null}
    </div>
  );
}

export function MaterialPreviewDialog({
  sessionId,
  item,
  pinned,
  onClose,
  onTogglePin,
  onCiteToComposer,
}: {
  sessionId: string;
  item: UnifiedMaterialItem | null;
  pinned: boolean;
  onClose: () => void;
  onTogglePin: (id: string) => void;
  onCiteToComposer: (text: string) => void;
}) {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setTextContent(null);
    setLoadError(null);
    const targetPath = item.resultDocumentPath || (!isImagePath(item.vaultPath) ? item.vaultPath : null);
    if (!targetPath || /\.zip$/i.test(targetPath)) return;
    let active = true;
    setLoading(true);
    api
      .getSessionSpaceTextFile(sessionId, targetPath)
      .then((res) => {
        if (active) setTextContent(res.content);
      })
      .catch((err) => {
        if (active) setLoadError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [item, sessionId]);

  return (
    <Dialog
      open={Boolean(item)}
      onClose={onClose}
      title={item?.title ?? '资料预览'}
      description={item ? `${item.tag} · ${item.meta}` : undefined}
      size="md"
    >
      {item ? (
        <div className="explore-preview-body">
          {item.kind === 'image' && item.vaultPath ? (
            <img
              className="sp-image"
              src={`/api/v1/sessions/${encodeURIComponent(sessionId)}/space/file?path=${encodeURIComponent(item.vaultPath)}`}
              alt={item.title}
            />
          ) : null}
          {item.keywords.length > 0 ? (
            <div className="explore-job__kw-row">
              {item.keywords.map((kw) => (
                <span key={kw} className="explore-kw-chip">#{kw}</span>
              ))}
            </div>
          ) : null}
          <div className="sp-summary">{item.summary}</div>
          {loading ? (
            <p className="intent-empty">正在读取文件内容…</p>
          ) : loadError ? (
            <p className="explore-error">{loadError}</p>
          ) : textContent ? (
            /\.md$/i.test(item.resultDocumentPath || item.vaultPath || '') ? (
              <div className="explore-md-preview">
                <MarkdownView content={textContent.slice(0, 20000)} compact />
              </div>
            ) : (
              <pre className="sp-code">{textContent.slice(0, 12000)}</pre>
            )
          ) : null}
          {item.vaultPath ? (
            <small className="sp-source-loc">位置：{item.vaultPath}</small>
          ) : null}
          <div className="loop-actions" style={{ justifyContent: 'space-between', marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-ghost sm"
              onClick={() => onTogglePin(item.id)}
            >
              <Pin size={13} aria-hidden="true" />
              {pinned ? '取消置顶依据' : '置顶为依据'}
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              {item.sourceUrl ? (
                <a
                  className="btn btn-ghost sm"
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  打开原链接 <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              ) : null}
              <button
                type="button"
                className="btn btn-primary sm"
                onClick={() => {
                  const kwNote =
                    item.keywords.length > 0 ? `（关键词：${item.keywords.slice(0, 5).join('、')}）` : '';
                  onCiteToComposer(`结合资料《${item.title}》${kwNote}，帮我进一步细化落地方案：`);
                  onClose();
                }}
              >
                引用到对话提问
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

export function OptionDetailDialog({
  option,
  exploreState,
  goals,
  busy,
  onClose,
  error,
  onSaveOption,
  onAdopt,
}: {
  option: ExploreOption | null;
  exploreState: ExploreWorkspaceState;
  goals: Awaited<ReturnType<typeof api.listGoals>>;
  busy: boolean;
  onClose: () => void;
  error: string | null;
  onSaveOption: (next: ExploreOption) => Promise<boolean>;
  onAdopt: (payload: {
    optionKey: string;
    title: string;
    rationale: string;
    goalId?: string;
    createGoal?: boolean;
    studioId?: string | null;
  }) => void;
}) {
  const [tab, setTab] = useState<'steps' | 'risks' | 'evidence'>('steps');
  const [previewAdopt, setPreviewAdopt] = useState(false);
  const [draft, setDraft] = useState<ExploreOption | null>(null);
  const [stepTitle, setStepTitle] = useState('');
  const [stepTime, setStepTime] = useState('');
  const [targetGoalChoice, setTargetGoalChoice] = useState('__new__');
  const [studioId, setStudioId] = useState('');

  useEffect(() => {
    setDraft(option ? { ...option, steps: [...option.steps], risks: [...option.risks] } : null);
    setTab('steps');
    setPreviewAdopt(false);
    setStepTitle('');
    setStepTime('');
    setTargetGoalChoice('__new__');
    setStudioId('');
  }, [option]);

  const valid = !!draft?.title.trim() && !!draft.steps.length && draft.steps.every(step => step.title.trim());
  const canAdopt = valid && exploreState.intent.status === 'confirmed' && !exploreState.planStale;
  function changeStep(index: number, patch: Partial<ExploreOption['steps'][number]>) {
    setDraft(current => current && ({
      ...current,
      steps: current.steps.map((step, i) => i === index ? { ...step, ...patch } : step),
    }));
  }

  return (
    <Dialog
      open={Boolean(draft)}
      onClose={() => !busy && onClose()}
      title={draft ? `方案 ${draft.key} · ${draft.title}` : '方案详情'}
      description={draft ? `预计 ${draft.weeks} 周 · 投入 ${draft.effort} / 体验 ${draft.ux} / 风险 ${draft.risk}` : undefined}
      size="lg"
      dismissible={!busy}
    >
      {error && <p role="alert" className="hub-error-line">{error}</p>}
      {draft ? (
        previewAdopt ? (
          <div className="adopt-preview-box">
            <h4>目标规划预览</h4>
            <p className="intent-empty">
              <b>{draft.title}</b> · {targetGoalChoice === '__new__'
                ? `${draft.steps.length} 个阶段，每阶段包含一个里程碑和一项可执行行动。`
                : '将会话任务关联至已有目标，保留其原有规划。'}
            </p>
            <div className="loop-form-grid">
              <div className="loop-field">
                <small className="muted">目标归属</small>
                <SelectMenu
                  variant="field"
                  ariaLabel="目标归属"
                  value={targetGoalChoice}
                  onChange={setTargetGoalChoice}
                  options={[
                    { value: '__new__', label: '新建同名目标（含方案阶段与里程碑）' },
                    ...goals.map((g) => ({ value: g.id, label: `归入：${g.title}` })),
                  ]}
                />
              </div>
              <div className="loop-field">
                <small className="muted">挂载专业工坊（可选）</small>
                <SelectMenu
                  variant="field"
                  ariaLabel="挂载专业工坊"
                  value={studioId}
                  onChange={setStudioId}
                  options={STUDIO_CHOICES}
                />
              </div>
            </div>
            <ul className="adopt-ms-list">
              {draft.steps.map((step, idx) => (
                <li key={`${step.title}-${idx}`}>
                  <b>P{idx + 1} · {step.title}</b>
                  <small>{step.desc || step.title} · {step.targetDate || step.time || '待排期'}</small>
                </li>
              ))}
            </ul>
            <div className="loop-actions" style={{ justifyContent: 'space-between', marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={busy}
                onClick={() => setPreviewAdopt(false)}
              >
                返回修改步骤
              </button>
              <button
                type="button"
                className="btn btn-primary sm"
                disabled={busy}
                onClick={() =>
                  onAdopt({
                    optionKey: draft.key,
                    title: draft.title,
                    rationale: draft.note.trim() || draft.desc,
                    goalId:
                      targetGoalChoice && targetGoalChoice !== '__new__'
                        ? targetGoalChoice
                        : undefined,
                    createGoal: targetGoalChoice === '__new__' ? true : undefined,
                    studioId: studioId || null,
                  })
                }
              >
                <Check size={13} aria-hidden="true" /> {busy ? '正在保存…' : targetGoalChoice === '__new__' ? '确认创建目标及规划' : '确认关联已有目标'}
              </button>
            </div>
          </div>
        ) : (
          <div className="explore-opt-detail">
            <SegmentedControl
              ariaLabel="方案详情标签"
              value={tab}
              onChange={setTab}
              options={
                [
                  ['steps', '步骤与批注'],
                  ['risks', '风险评估'],
                  ['evidence', '支撑证据'],
                ] as Array<[typeof tab, string]>
              }
            />
            {tab === 'steps' ? (
              <div className="loop-form-grid" style={{ marginTop: 12 }}>
                <label className="loop-field">目标名称
                  <input className="loop-input" maxLength={120} value={draft.title}
                    onChange={e => setDraft({ ...draft, title: e.target.value })} />
                </label>
                <ol className="steps">
                  {draft.steps.map((step, idx) => (
                    <li key={idx} className="step-edit-row">
                      <div className="plan-step-fields">
                        <label>阶段与行动
                          <input className="loop-input" value={step.title}
                            onChange={e => changeStep(idx, { title: e.target.value })} />
                        </label>
                        <label>交付与验收标准
                          <textarea className="loop-textarea" rows={2} value={step.desc}
                            placeholder="填写可验证的交付结果" onChange={e => changeStep(idx, { desc: e.target.value })} />
                        </label>
                        <div className="plan-step-meta">
                          <label>时间安排
                            <input className="loop-input" value={step.time}
                              onChange={e => changeStep(idx, { time: e.target.value })} />
                          </label>
                          <TimeField variant="date" label="截止日期" compact allowClear
                            value={step.targetDate ?? ''} emptyLabel="暂不设截止日"
                            onChange={value => changeStep(idx, { targetDate: value || undefined })} />
                          <div className="loop-field">
                            <small>证明方式</small>
                            <SelectMenu variant="field" ariaLabel={`步骤 ${idx + 1} 证明方式`}
                              value={step.closureType ?? 'check'}
                              onChange={value => changeStep(idx, { closureType: value as typeof step.closureType })}
                              options={[
                                { value: 'check', label: '勾选确认' },
                                { value: 'note', label: '文字说明' },
                                { value: 'link', label: '链接证据' },
                                { value: 'file', label: '文件产物' },
                              ]} />
                          </div>
                        </div>
                      </div>
                      <div className="step-edit-actions">
                        <button
                          type="button"
                          className="btn-icon sm"
                          aria-label="上移步骤"
                          disabled={idx === 0}
                          onClick={() => {
                            if (idx === 0) return;
                            const next = [...draft.steps];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            setDraft({ ...draft, steps: next });
                          }}
                        >
                          <ArrowUp size={12} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="btn-icon sm"
                          aria-label="下移步骤"
                          disabled={idx === draft.steps.length - 1}
                          onClick={() => {
                            if (idx === draft.steps.length - 1) return;
                            const next = [...draft.steps];
                            [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                            setDraft({ ...draft, steps: next });
                          }}
                        >
                          <ArrowDown size={12} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="btn-icon sm"
                          aria-label="删除步骤"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              steps: draft.steps.filter((_, i) => i !== idx),
                            })
                          }
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
                <div className="explore-inline-add">
                  <input
                    className="loop-input"
                    value={stepTitle}
                    onChange={(event) => setStepTitle(event.target.value)}
                    placeholder="新增步骤标题…"
                  />
                  <input
                    className="loop-input"
                    style={{ maxWidth: 110 }}
                    value={stepTime}
                    onChange={(event) => setStepTime(event.target.value)}
                    placeholder="耗时"
                  />
                  <button
                    type="button"
                    className="btn btn-ghost sm"
                    disabled={!stepTitle.trim()}
                    onClick={() => {
                      setDraft({
                        ...draft,
                        steps: [
                          ...draft.steps,
                          { title: stepTitle.trim(), desc: '', time: stepTime.trim() || '待定' },
                        ],
                      });
                      setStepTitle('');
                      setStepTime('');
                    }}
                  >
                    <Plus size={12} aria-hidden="true" /> 添加
                  </button>
                </div>
                <label className="loop-field">
                  <small className="muted">你的批注 / 决策理由（将沉淀到立项档案）</small>
                  <textarea
                    className="loop-textarea"
                    rows={3}
                    value={draft.note}
                    onChange={(event) => setDraft({ ...draft, note: event.target.value })}
                    placeholder="写下选择此方案的原因或需要注意的边界…"
                  />
                </label>
              </div>
            ) : tab === 'risks' ? (
              <div className="loop-form-grid" style={{ marginTop: 12 }}>
                {draft.risks.map((risk, idx) => (
                  <div key={`${risk.title}-${idx}`} className="risk">
                    <div className="intent-item-head">
                      <span
                        className={`pill ${
                          risk.level === 'high' ? 'err' : risk.level === 'mid' ? 'warn' : ''
                        }`}
                      >
                        {risk.label}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost sm"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            risks: draft.risks.map((r, i) =>
                              i === idx ? { ...r, accepted: !r.accepted } : r
                            ),
                          })
                        }
                      >
                        {risk.accepted ? '已接受 ✓' : '标为已接受'}
                      </button>
                    </div>
                    <b>{risk.title}</b>
                    <p className="intent-empty">{risk.desc}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="loop-form-grid" style={{ marginTop: 12 }}>
                {draft.evidences.map((ev, idx) => (
                  <div key={`${ev.title}-${idx}`} className="intent-item">
                    <small>{ev.meta}</small>
                    <p className="intent-final-text">{ev.title}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="loop-actions" style={{ justifyContent: 'space-between', marginTop: 14 }}>
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={busy || !valid}
                onClick={() => void onSaveOption(draft)}
              >
                保存修改
              </button>
              <button
                type="button"
                className="btn btn-primary sm"
                disabled={busy || !canAdopt}
                onClick={async () => {
                  if (await onSaveOption(draft)) setPreviewAdopt(true);
                }}
              >
                {exploreState.intent.status !== 'confirmed'
                  ? '先确认最终意图'
                  : exploreState.planStale
                    ? '旧方案已过期'
                    : !valid ? '请填写目标与至少一个步骤' : '预览并转为目标'}
              </button>
            </div>
          </div>
        )
      ) : null}
    </Dialog>
  );
}

export function DecisionLogCard({
  exploreState,
  materials,
  onOpenGoal,
  onStartV2,
  onPreviewMaterial,
}: {
  exploreState: ExploreWorkspaceState;
  materials: UnifiedMaterialItem[];
  onOpenGoal: (goalId: string) => void;
  onStartV2: () => void;
  onPreviewMaterial: (item: UnifiedMaterialItem) => void;
}) {
  const navigateSpace = useUiStore((state) => state.navigateSpace);
  const archive = exploreState.archive;
  if (!archive) return null;
  const studioLabel =
    STUDIO_CHOICES.find((c) => c.value === archive.studioId)?.label.replace(/^挂载/, '') ??
    archive.studioId;

  return (
    <div className="loop-form-grid" style={{ marginBottom: 12 }}>
      <div className="archive-card">
        <div className="intent-item-head">
          <span className="tag reco">决策档案 · Decision Log</span>
          <small>{formatDateTime(archive.adoptedAt)}</small>
        </div>
        <h4>
          已采纳方案 {archive.adoptedKey}：{archive.adoptedTitle}
        </h4>
        <p className="intent-empty">{archive.rationale}</p>
        <div className="intent-actions">
          {archive.goalId ? (
            <button
              type="button"
              className="btn btn-primary sm"
              onClick={() => onOpenGoal(archive.goalId as string)}
            >
              查看 02 目标规划
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost sm" onClick={onStartV2}>
            基于原资料续聊 v2 方案
          </button>
        </div>
      </div>

      {archive.studioId ? (
        <div className="studio-bind-card">
          <div>
            <small>已挂载专业工坊</small>
            <b>{studioLabel}</b>
          </div>
          <button
            type="button"
            className="btn btn-ghost sm"
            onClick={() => navigateSpace(archive.studioId as string)}
          >
            进入工坊 <ArrowUpRight size={13} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {materials.length > 0 ? (
        <div className="cv-card">
          <div className="cv-section-hd">
            <h4>归档原始资料（{materials.length}）</h4>
          </div>
          <ul className="intent-verify-list">
            {materials.map((item) => (
              <li key={item.id} className="intent-verify-item">
                <button
                  type="button"
                  className="explore-material-open"
                  onClick={() => onPreviewMaterial(item)}
                >
                  <b>{item.title}</b>
                  <small>{item.tag} · {formatBytesShort(item.job?.repoArchiveBytes) || item.meta}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
