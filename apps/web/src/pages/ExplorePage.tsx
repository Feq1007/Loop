import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  Link2,
  Loader2,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { streamSessionMessage } from '../api/session-stream';
import {
  AutoGrowTextarea,
  Dialog,
  DropdownMenu,
  MarkdownView,
  Portal,
  SegmentedControl,
  SelectMenu,
  type DropdownItem,
} from '../design-system';
import { errorMessage, formatDateTime } from '../lib/format';
import {
  copyTextToClipboard,
  downloadTextFile,
  formatSessionExportJson,
} from '../lib/export-download';
import { fileToBase64, MAX_ATTACHMENT_BYTES } from '../lib/files';
import { useUiStore } from '../stores/ui-store';
import { groupTopics, resolveTopicTitle } from './explore-topics-utils';
import {
  buildUnifiedMaterials,
  CanvasIntentPanel,
  CanvasOptionsPanel,
  DecisionLogCard,
  IntentProposalChatCard,
  MaterialPreviewDialog,
  OptionDetailDialog,
  type UnifiedMaterialItem,
} from './ExploreWorkspacePanels';
import type { ExploreOption, ExploreWorkspaceState } from '@workplatform/shared';
import './explore.css';

const EMPTY_EXPLORE_STATE: ExploreWorkspaceState = {
  clarity: 15,
  planStale: false,
  intent: {
    initial: '',
    goal: '',
    real: '',
    scope: '',
    acceptance: '',
    outOfScope: '',
    status: 'exploring',
    version: 1,
    confirmedAt: null,
    confirmedBy: null,
    awaitingRevision: false,
    history: [],
    constraints: [],
    memories: [],
  },
  weights: { effort: 35, ux: 40, risk: 25 },
  pinnedSourceIds: [],
  options: [],
  archive: null,
};

type SessionDetail = Awaited<ReturnType<typeof api.getSession>>;
type SessionMessage = SessionDetail['messages'][number];
type ParseJobSummary = SessionDetail['parseJobs'][number];
type HistoryItem = Awaited<ReturnType<typeof api.listSessionHistory>>[number];

interface StreamState {
  sessionId: string;
  messageId: string | null;
  assistantText: string;
  steps: string[];
  pending: boolean;
  mode: string | null;
}

interface PendingAttachment {
  sessionId: string;
  vaultPath: string;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
}

const CHANNEL_LABELS: Record<string, string> = {
  fast_lane: '快速记录',
  deep_worker: '统一 Runtime',
  parse_task: '内容解析',
  parse_task_status: '解析状态',
  content_followup: '资料分析',
};

function sessionTitle(item: HistoryItem): string {
  return resolveTopicTitle(item);
}

function readStepSummary(event: Record<string, unknown>): string | null {
  const step = event.step as Record<string, unknown> | undefined;
  if (step && typeof step.summary === 'string' && step.summary.trim()) return step.summary.trim();
  const run = event.run as Record<string, unknown> | undefined;
  if (run && typeof run.status === 'string') return `运行状态：${run.status}`;
  return null;
}

function cleanDisplaySource(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const normalized = trimmed.replace(/\\/g, '/');
  if (normalized.includes('.session_space/') || normalized.includes('/attachments/')) {
    return normalized.split('/').pop() ?? normalized;
  }
  return normalized.split('/').pop() ?? trimmed;
}

function SystemParseNoticeCard({ message }: { message: SessionMessage }) {
  const meta = (message.metaJson ?? {}) as Record<string, unknown>;
  const event = typeof meta.parseEvent === 'string' ? meta.parseEvent : 'started';
  const tone = event === 'ready' ? 'ok' : event === 'failed' ? 'err' : 'warn';
  const heading =
    event === 'ready'
      ? '后台解析完成'
      : event === 'failed'
        ? '后台解析失败'
        : '后台解析中';
  const parsedTitle = typeof meta.parsedTitle === 'string' ? meta.parsedTitle.trim() : '';
  const parsedExcerpt = typeof meta.parsedExcerpt === 'string' ? meta.parsedExcerpt.trim() : '';
  const rawSourceLabel = typeof meta.sourceLabel === 'string' ? meta.sourceLabel.trim() : '';
  const sourceLabel = cleanDisplaySource(rawSourceLabel);
  const ocrEngine = typeof meta.ocrEngine === 'string' ? meta.ocrEngine.trim() : '';
  const keywords = Array.isArray(meta.keywords)
    ? (meta.keywords as unknown[])
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, 8)
    : [];

  return (
    <div className={`explore-system-card is-${event}`} role="status">
      <div className="explore-system-card__head">
        {event === 'ready' ? (
          <CheckCircle2 size={14} aria-hidden="true" className="explore-system-card__icon" />
        ) : event === 'failed' ? (
          <AlertTriangle size={14} aria-hidden="true" className="explore-system-card__icon" />
        ) : (
          <Loader2 size={14} aria-hidden="true" className="explore-system-card__icon" />
        )}
        <span className={`pill ${tone}`}>{heading}</span>
        {ocrEngine ? <span className="pill">{ocrEngine}</span> : null}
        {parsedTitle ? <b className="explore-system-card__title">{parsedTitle}</b> : null}
        <span className="explore-spacer" />
        <small className="explore-system-card__time">{formatDateTime(message.createdAt)}</small>
      </div>
      {parsedExcerpt ? (
        <p className="explore-system-card__excerpt">{parsedExcerpt}</p>
      ) : (
        <p className="explore-system-card__body">{message.content}</p>
      )}
      {sourceLabel || keywords.length > 0 ? (
        <div className="explore-system-card__meta">
          {sourceLabel ? <span className="explore-system-card__chip">{sourceLabel}</span> : null}
          {keywords.map((kw) => (
            <span key={kw} className="explore-kw-chip">#{kw}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function MessageBubble({ message }: { message: SessionMessage }) {
  const isUser = message.role === 'user';
  const channel =
    message.metaJson && typeof message.metaJson.channel === 'string'
      ? CHANNEL_LABELS[message.metaJson.channel] ?? message.metaJson.channel
      : null;
  return (
    <div className={`msg ${isUser ? 'user' : 'ai'}`}>
      {!isUser ? (
        <span className="ai-av">
          <Sparkles size={16} aria-hidden="true" />
        </span>
      ) : null}
      <div className="bubble">
        {isUser ? (
          <p className="bubble-text">{message.content}</p>
        ) : (
          <MarkdownView content={message.content} />
        )}
        <span className="bubble-meta">
          {channel ? `${channel} · ` : ''}
          {formatDateTime(message.createdAt)}
        </span>
      </div>
    </div>
  );
}

function CanvasArchive({
  detail,
  sessionId,
  firstUserMessage,
  task,
  taskPending,
  categories,
  goals,
  onDone,
}: {
  detail: SessionDetail;
  sessionId: string;
  firstUserMessage: string;
  task: Awaited<ReturnType<typeof api.getTask>> | null;
  taskPending: boolean;
  categories: string[];
  goals: Awaited<ReturnType<typeof api.listGoals>>;
  onDone: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [promoteCategory, setPromoteCategory] = useState('01_idea记录');
  const [mountGoalId, setMountGoalId] = useState('');
  const [targetGoalChoice, setTargetGoalChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionTaskId = detail.session.taskId;
  const taskTitle = task?.task.title;

  useEffect(() => {
    setTitle('');
    setNote('');
    setError(null);
    setPromoteCategory('01_idea记录');
    setMountGoalId('');
    setTargetGoalChoice('');
  }, [sessionId]);

  const confirmIdea = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.confirmSessionIdea(sessionId, {
        title: title.trim() || firstUserMessage.slice(0, 80) || undefined,
        goalNote: note.trim() || firstUserMessage || undefined,
        goalId:
          targetGoalChoice && targetGoalChoice !== '__new__'
            ? targetGoalChoice
            : undefined,
        createGoal: targetGoalChoice === '__new__' ? true : undefined,
      });
      await onDone();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const promote = async () => {
    if (busy || !sessionTaskId) return;
    setBusy(true);
    setError(null);
    try {
      await api.promoteSession(sessionId, { targetCategoryDir: promoteCategory });
      await onDone();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const mountGoal = async () => {
    if (busy || !sessionTaskId || !mountGoalId) return;
    setBusy(true);
    setError(null);
    try {
      await api.linkTaskToGoal(mountGoalId, { taskId: sessionTaskId });
      await onDone();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cv-section">
      <div className="intent-head">
        <h3>立项档案</h3>
        <small>{sessionTaskId ? '已立项' : '待确认'}</small>
      </div>

      {error ? (
        <p className="explore-error" role="alert">
          {error}
        </p>
      ) : null}

      {sessionTaskId ? (
        <>
          <div className="intent-item is-confirmed intent-final">
            <div className="intent-item-head">
              <b>已关联任务</b>
              <span className="pill ok">已立项</span>
            </div>
            {taskPending ? (
              <p className="intent-empty">正在读取任务详情…</p>
            ) : task ? (
              <>
                <p className="intent-final-text">{task.task.title}</p>
                <dl className="intent-final-fields">
                  <div>
                    <dt>编号</dt>
                    <dd>{task.task.displayCode}</dd>
                  </div>
                  <div>
                    <dt>分类</dt>
                    <dd>{task.task.categoryDir}</dd>
                  </div>
                  <div>
                    <dt>状态</dt>
                    <dd>{task.task.status}</dd>
                  </div>
                  <div>
                    <dt>路径</dt>
                    <dd>{task.task.vaultPath}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <p className="intent-final-text">{taskTitle ?? '任务详情读取失败，可直接刷新会话重试。'}</p>
            )}
          </div>

          <div className="explore-archive-form">
            <div className="loop-field">
              <small className="muted">转为目标分类</small>
              <SelectMenu
                variant="field"
                ariaLabel="转为目标分类"
                value={promoteCategory}
                onChange={setPromoteCategory}
                disabled={busy}
                options={categories.map((category) => ({ value: category, label: category }))}
              />
            </div>
            <div className="explore-archive-actions">
              <button
                type="button"
                className="btn btn-ghost sm"
                onClick={() => void promote()}
                disabled={busy || !categories.includes(promoteCategory)}
              >
                <RefreshCw size={13} aria-hidden="true" /> 转分类
              </button>
            </div>
            <div className="loop-field">
              <small className="muted">挂载到目标</small>
              <SelectMenu
                variant="field"
                ariaLabel="挂载到目标"
                placeholder="选择目标…"
                value={mountGoalId}
                onChange={setMountGoalId}
                disabled={busy}
                options={[
                  { value: '', label: '不挂载' },
                  ...goals.map((goal) => ({ value: goal.id, label: goal.title })),
                ]}
              />
            </div>
            <div className="explore-archive-actions">
              <button
                type="button"
                className="btn btn-ghost sm"
                onClick={() => void mountGoal()}
                disabled={busy || !mountGoalId}
              >
                <Link2 size={13} aria-hidden="true" /> 挂载目标
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="explore-archive-form">
            <label className="loop-field">
              <small className="muted">立项标题</small>
              <input
                className="loop-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={firstUserMessage.slice(0, 60) || '给这个课题起个名字'}
                maxLength={120}
                disabled={busy}
              />
            </label>
            <label className="loop-field">
              <small className="muted">立项说明</small>
              <textarea
                className="loop-textarea"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="沉淀这次探索的背景、结论或下一步"
                maxLength={2000}
                disabled={busy}
              />
            </label>
            <div className="loop-field">
              <small className="muted">同时归入目标（可选）</small>
              <SelectMenu
                variant="field"
                ariaLabel="同时归入目标"
                value={targetGoalChoice}
                onChange={setTargetGoalChoice}
                disabled={busy}
                options={[
                  { value: '', label: '仅生成 Idea 任务' },
                  { value: '__new__', label: '新建同名目标并归入资料' },
                  ...goals.map((goal) => ({ value: goal.id, label: `归入：${goal.title}` })),
                ]}
              />
            </div>
            <div className="explore-archive-actions">
              <button
                type="button"
                className="btn btn-primary sm"
                onClick={() => void confirmIdea()}
                disabled={busy}
              >
                <Check size={13} aria-hidden="true" />{' '}
                {targetGoalChoice ? '确认立项并归入目标' : '确认立项'}
              </button>
              <small className="muted">
                确认后会迁移会话临时空间中的全部资料（含已下载的源码压缩包）到对应任务/目标资料中。
              </small>
            </div>
          </div>
        </>
      )}

      <div className="cv-card">
        <div className="cv-section-hd">
          <h4>决策记录</h4>
          <small className="muted">来自本会话消息</small>
        </div>
        {detail.messages.filter((message) => message.role !== 'tool').length === 0 ? (
          <p className="intent-empty">还没有决策记录。</p>
        ) : (
          <ul className="intent-verify-list">
            {detail.messages
              .filter((message) => message.role !== 'tool')
              .slice(-6)
              .map((message) => (
                <li key={message.id} className="intent-verify-item">
                  <span className="verify-mark" aria-hidden="true" />
                  <div className="verify-body">
                    <p>{message.role === 'user' ? '你' : 'Agent'}：{message.content.slice(0, 140)}</p>
                    <small>{formatDateTime(message.createdAt)}</small>
                  </div>
                </li>
              ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function ExplorePage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const activeSessionId = useUiStore((state) => state.activeSessionId);
  const setActiveSessionId = useUiStore((state) => state.setActiveSessionId);
  const setActiveGoalId = useUiStore((state) => state.setActiveGoalId);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const pendingExploreDraft = useUiStore((state) => state.pendingExploreDraft);
  const setPendingExploreDraft = useUiStore((state) => state.setPendingExploreDraft);
  const liveSessionDeltas = useUiStore((state) => state.liveSessionDeltas);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [canvasCollapsed, setCanvasCollapsed] = useState(false);
  const [canvasTab, setCanvasTab] = useState<0 | 1 | 2>(0);
  const [topicView, setTopicView] = useState<'active' | 'archived'>('active');
  const [topicFilter, setTopicFilter] = useState('');
  const [composer, setComposer] = useState('');
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [streaming, setStreaming] = useState<StreamState | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [hoveredTopic, setHoveredTopic] = useState<{ item: HistoryItem; left: number; top: number } | null>(null);
  const [renameTarget, setRenameTarget] = useState<HistoryItem | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [groupTarget, setGroupTarget] = useState<HistoryItem | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<HistoryItem | null>(null);
  const [deleteJobTarget, setDeleteJobTarget] = useState<ParseJobSummary | null>(null);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [downloadingRepoJobId, setDownloadingRepoJobId] = useState<string | null>(null);
  const [jobDeleting, setJobDeleting] = useState(false);
  const [exploreBusy, setExploreBusy] = useState(false);
  const [previewMaterial, setPreviewMaterial] = useState<UnifiedMaterialItem | null>(null);
  const [activeOption, setActiveOption] = useState<ExploreOption | null>(null);
  const [topicBusy, setTopicBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const historyQuery = useQuery({
    queryKey: ['session-history'],
    queryFn: () => api.listSessionHistory(100),
    refetchInterval: 15_000,
  });
  const history = useMemo(
    () => (historyQuery.data ?? []).filter((item) => item.agentProfile !== 'copilot'),
    [historyQuery.data]
  );
  const groupedTopics = useMemo(
    () => groupTopics(history, topicView, topicFilter),
    [history, topicView, topicFilter]
  );
  const visibleTopicCount =
    groupedTopics.pinned.length +
    groupedTopics.groups.reduce((sum, g) => sum + g.items.length, 0) +
    groupedTopics.ungrouped.length;

  useEffect(() => {
    if (!pendingExploreDraft) return;
    setComposer(pendingExploreDraft);
    setPendingExploreDraft(null);
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }, [pendingExploreDraft, setPendingExploreDraft]);

  const activeList = useMemo(
    () => history.filter((item) => item.status !== 'archived'),
    [history]
  );
  const sessionId = activeSessionId ?? activeList[0]?.id ?? history[0]?.id ?? null;
  const detailQuery = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => api.getSession(sessionId as string),
    enabled: Boolean(sessionId),
    refetchInterval: (query) => {
      const jobs = query.state.data?.parseJobs ?? [];
      return jobs.some((job) => job.status === 'queued' || job.status === 'running') ? 2000 : false;
    },
  });
  const detail = detailQuery.data ?? null;
  const messages = detail?.messages ?? [];
  const parseJobs = detail?.parseJobs ?? [];
  const firstUserMessage = useMemo(
    () =>
      messages.find((message) => message.role === 'user')?.content ??
      history.find((item) => item.id === sessionId)?.firstUserMessage ??
      '',
    [history, messages, sessionId]
  );

  const spaceQuery = useQuery({
    queryKey: ['session-space', sessionId],
    queryFn: () => api.getSessionSpace(sessionId as string),
    enabled: Boolean(sessionId) && canvasTab === 0,
  });
  const taskQuery = useQuery({
    queryKey: ['task', detail?.session.taskId ?? ''],
    queryFn: () => api.getTask(detail?.session.taskId as string),
    enabled: Boolean(detail?.session.taskId),
  });
  const goalsQuery = useQuery({
    queryKey: ['goals'],
    queryFn: api.listGoals,
    staleTime: 30_000,
  });
  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
    staleTime: 60_000,
  });
  const categories = useMemo(
    () => Object.keys(healthQuery.data?.categories ?? {}),
    [healthQuery.data]
  );

  const activeHistory = history.find((item) => item.id === sessionId);
  const title =
    activeHistory?.title?.trim() ||
    taskQuery.data?.task.title ||
    activeHistory?.linkedTask?.title ||
    (firstUserMessage ? firstUserMessage.slice(0, 48) : '新课题');
  const runningJobs = parseJobs.filter(
    (job) => job.status === 'queued' || job.status === 'running'
  );
  const visibleMessages = useMemo(
    () =>
      messages.filter(
        (message) => !(streaming?.messageId && message.id === streaming.messageId)
      ),
    [messages, streaming]
  );

  const liveDelta = sessionId ? liveSessionDeltas[sessionId] : undefined;

  useEffect(() => {
    const scroll = scrollRef.current;
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }, [messages.length, streaming?.assistantText, streaming?.steps.length, liveDelta?.text]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    []
  );

  const ensureSession = async (): Promise<string> => {
    if (sessionId) return sessionId;
    const created = await api.createSession({ agentProfile: 'explore' });
    setActiveSessionId(created.id);
    await queryClient.invalidateQueries({ queryKey: ['session-history'] });
    return created.id;
  };

  const selectSession = (id: string) => {
    if (streaming?.pending) abortRef.current?.abort();
    setStreaming(null);
    setStreamError(null);
    setActionError(null);
    setAttachment(null);
    setActiveSessionId(id);
  };

  const createTopic = async () => {
    if (creating) return;
    setCreating(true);
    setActionError(null);
    try {
      const created = await api.createSession({ agentProfile: 'explore' });
      setActiveSessionId(created.id);
      setComposer('');
      setAttachment(null);
      setStreamError(null);
      await queryClient.invalidateQueries({ queryKey: ['session-history'] });
    } catch (error) {
      setActionError(`创建课题失败：${errorMessage(error)}`);
    } finally {
      setCreating(false);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setActionError(null);
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setActionError(`附件过大（上限 20MB）：${file.name}`);
      return;
    }
    setUploading(true);
    try {
      const sid = await ensureSession();
      const base64Data = await fileToBase64(file);
      const uploaded = await api.uploadSessionAttachment(sid, {
        fileName: file.name,
        mimeType: file.type || undefined,
        base64Data,
      });
      setAttachment({
        sessionId: sid,
        vaultPath: uploaded.vaultPath,
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
      });
      await queryClient.invalidateQueries({ queryKey: ['session', sid] });
      await queryClient.invalidateQueries({ queryKey: ['session-space', sid] });
    } catch (error) {
      setActionError(`上传失败：${errorMessage(error)}`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const send = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const text = composer.trim();
    if (streaming || uploading) return;
    let sid: string;
    try {
      sid = await ensureSession();
    } catch (error) {
      setStreamError(`创建课题失败：${errorMessage(error)}`);
      return;
    }
    const usableAttachment = attachment && attachment.sessionId === sid ? attachment : null;
    if (!text && !usableAttachment) return;

    setStreamError(null);
    setActionError(null);
    setComposer('');
    if (usableAttachment) setAttachment(null);

    const input = {
      content: text || '请解析我上传的资料并帮我梳理。',
      forceDeep: true,
      attachments: usableAttachment
        ? [
            {
              vaultPath: usableAttachment.vaultPath,
              fileName: usableAttachment.fileName,
              mimeType: usableAttachment.mimeType,
              sizeBytes: usableAttachment.sizeBytes,
            },
          ]
        : undefined,
    };

    const controller = new AbortController();
    abortRef.current = controller;
    let streamFailure: string | null = null;
    setStreaming({
      sessionId: sid,
      messageId: null,
      assistantText: '',
      steps: [],
      pending: true,
      mode: null,
    });

    try {
      await streamSessionMessage(
        sid,
        input,
        {
          onEvent: (streamEvent) => {
            setStreaming((previous) => {
              if (!previous || previous.sessionId !== sid) return previous;
              if (streamEvent.type === 'result') {
                return {
                  ...previous,
                  mode: streamEvent.result.mode,
                  messageId:
                    streamEvent.result.assistantMessage?.id ?? previous.messageId,
                };
              }
              if (streamEvent.type === 'delta') {
                return { ...previous, assistantText: previous.assistantText + streamEvent.text };
              }
              if (streamEvent.type === 'delta_reset') {
                return { ...previous, assistantText: '' };
              }
              if (streamEvent.type === 'message') {
                return {
                  ...previous,
                  assistantText: streamEvent.message.content,
                  messageId: streamEvent.message.id,
                };
              }
              if (streamEvent.type === 'step') {
                const summary = readStepSummary(streamEvent.event);
                return summary
                  ? { ...previous, steps: [...previous.steps, summary].slice(-6) }
                  : previous;
              }
              if (streamEvent.type === 'error') {
                streamFailure = streamEvent.error;
                return { ...previous, pending: false };
              }
              return { ...previous, pending: false };
            });
          },
        },
        controller.signal
      );
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        streamFailure = errorMessage(error);
      }
    } finally {
      abortRef.current = null;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['session', sid] }),
        queryClient.invalidateQueries({ queryKey: ['session-history'] }),
        queryClient.invalidateQueries({ queryKey: ['parse-jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['session-space', sid] }),
      ]);
      setStreaming((previous) => (previous && previous.sessionId === sid ? null : previous));
      if (streamFailure) setStreamError(streamFailure);
    }
  };

  const refreshHistory = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['session-history'] }),
      queryClient.invalidateQueries({ queryKey: ['global-search'] }),
    ]);
  };

  const handleTogglePin = async (item: HistoryItem) => {
    setHoveredTopic(null);
    setActionError(null);
    try {
      await api.updateSession(item.id, { pinned: !item.pinned });
      await refreshHistory();
      pushToast({
        title: item.pinned ? '已取消置顶' : '已置顶课题',
        body: sessionTitle(item),
        tone: 'ok',
      });
    } catch (error) {
      setActionError(`更新置顶失败：${errorMessage(error)}`);
    }
  };

  const handleToggleArchive = async (item: HistoryItem) => {
    setHoveredTopic(null);
    setActionError(null);
    const nextStatus = item.status === 'archived' ? 'active' : 'archived';
    try {
      await api.updateSession(item.id, { status: nextStatus });
      await refreshHistory();
      pushToast({
        title: nextStatus === 'archived' ? '已归档课题' : '已恢复课题',
        body: sessionTitle(item),
        tone: 'ok',
      });
    } catch (error) {
      setActionError(`更新归档状态失败：${errorMessage(error)}`);
    }
  };

  const submitRename = async () => {
    if (!renameTarget || topicBusy) return;
    const trimmed = renameDraft.trim();
    setTopicBusy(true);
    setActionError(null);
    try {
      await api.updateSession(renameTarget.id, { title: trimmed || null });
      await Promise.all([
        refreshHistory(),
        queryClient.invalidateQueries({ queryKey: ['session', renameTarget.id] }),
      ]);
      pushToast({
        title: '课题已重命名',
        body: trimmed || '已恢复默认标题',
        tone: 'ok',
      });
      setRenameTarget(null);
    } catch (error) {
      setActionError(`重命名失败：${errorMessage(error)}`);
    } finally {
      setTopicBusy(false);
    }
  };

  const submitGroup = async (nextGroupRaw: string) => {
    if (!groupTarget || topicBusy) return;
    const trimmed = nextGroupRaw.trim();
    setTopicBusy(true);
    setActionError(null);
    try {
      await api.updateSession(groupTarget.id, { topicGroup: trimmed || null });
      await refreshHistory();
      pushToast({
        title: trimmed ? '已设置课题分组' : '已清除课题分组',
        body: `${sessionTitle(groupTarget)}${trimmed ? ` → ${trimmed}` : ''}`,
        tone: 'ok',
      });
      setGroupTarget(null);
    } catch (error) {
      setActionError(`设置分组失败：${errorMessage(error)}`);
    } finally {
      setTopicBusy(false);
    }
  };

  const confirmDeleteTopic = async () => {
    if (!deleteTarget || topicBusy) return;
    const targetId = deleteTarget.id;
    const targetName = sessionTitle(deleteTarget);
    setTopicBusy(true);
    setActionError(null);
    try {
      await api.deleteSession(targetId);
      const remaining = history.filter((item) => item.id !== targetId);
      if (sessionId === targetId) {
        setActiveSessionId(remaining.find((item) => item.status !== 'archived')?.id ?? remaining[0]?.id ?? null);
      }
      await refreshHistory();
      queryClient.removeQueries({ queryKey: ['session', targetId] });
      pushToast({ title: '已永久删除课题', body: targetName, tone: 'ok' });
      setDeleteTarget(null);
    } catch (error) {
      setActionError(`永久删除失败：${errorMessage(error)}`);
    } finally {
      setTopicBusy(false);
    }
  };

  const invalidateParseQueries = async (targetSessionId: string | null) => {
    const tasks: Promise<unknown>[] = [
      queryClient.invalidateQueries({ queryKey: ['session-history'] }),
      queryClient.invalidateQueries({ queryKey: ['parse-jobs'] }),
    ];
    if (targetSessionId) {
      tasks.push(
        queryClient.invalidateQueries({ queryKey: ['session', targetSessionId] }),
        queryClient.invalidateQueries({ queryKey: ['session-space', targetSessionId] })
      );
    }
    await Promise.all(tasks);
  };

  const handleRetryJob = async (job: ParseJobSummary) => {
    if (retryingJobId) return;
    setRetryingJobId(job.id);
    setActionError(null);
    try {
      await api.retryParseJob(job.id);
      await invalidateParseQueries(sessionId);
      pushToast({
        title: '已重新发起后台解析',
        body: cleanDisplaySource(job.sourceLabel ?? job.sourceType ?? ''),
        tone: 'ok',
      });
    } catch (error) {
      const msg = errorMessage(error);
      setActionError(`重新解析失败：${msg}`);
      pushToast({ title: '重新解析失败', body: msg, tone: 'err' });
    } finally {
      setRetryingJobId(null);
    }
  };

  const handleDownloadRepo = async (job: ParseJobSummary) => {
    if (downloadingRepoJobId) return;
    setDownloadingRepoJobId(job.id);
    setActionError(null);
    try {
      await api.retryParseJob(job.id, { downloadRepo: true });
      await invalidateParseQueries(sessionId);
      pushToast({
        title: '已开始下载代码仓源码包',
        body: '将保存至临时会话空间，立项或关联目标后自动归入目标资料。',
        tone: 'ok',
      });
    } catch (error) {
      const msg = errorMessage(error);
      setActionError(`下载源码包失败：${msg}`);
      pushToast({ title: '下载源码包失败', body: msg, tone: 'err' });
    } finally {
      setDownloadingRepoJobId(null);
    }
  };

  const confirmDeleteJob = async () => {
    if (!deleteJobTarget || jobDeleting) return;
    const target = deleteJobTarget;
    setJobDeleting(true);
    setActionError(null);
    try {
      const res = await api.deleteParseJob(target.id);
      await invalidateParseQueries(sessionId);
      pushToast({
        title: `已删除解析任务，同时清理了 ${res.deletedFilesCount} 个关联文件`,
        body: cleanDisplaySource(target.sourceLabel ?? target.sourceType ?? ''),
        tone: 'ok',
      });
      setDeleteJobTarget(null);
    } catch (error) {
      const msg = errorMessage(error);
      setActionError(`删除解析任务失败：${msg}`);
      pushToast({ title: '删除解析任务失败', body: msg, tone: 'err' });
    } finally {
      setJobDeleting(false);
    }
  };

  const showTopicHover = (item: HistoryItem, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const cardW = 276;
    const cardH = 220;
    const left =
      rect.right + 10 + cardW <= window.innerWidth - 8
        ? rect.right + 10
        : Math.max(8, rect.left - cardW - 10);
    const top = Math.min(Math.max(12, rect.top), Math.max(12, window.innerHeight - cardH - 12));
    setHoveredTopic({ item, left, top });
  };

  const handleExportSession = async (
    targetSessionId: string,
    mode: 'copy_md' | 'download_md' | 'download_json'
  ) => {
    if (exporting) return;
    setExporting(true);
    setActionError(null);
    try {
      const payload = await api.exportSession(targetSessionId);
      if (mode === 'copy_md') {
        const ok = await copyTextToClipboard(payload.markdown);
        if (!ok) throw new Error('浏览器未授予剪贴板权限，请改用导出 Markdown 文件');
        pushToast({
          title: '已复制诊断报告，可直接粘贴发送',
          body: `${payload.suggestedFileName}.md（已自动脱敏）`,
          tone: 'ok',
        });
      } else if (mode === 'download_md') {
        downloadTextFile(
          `${payload.suggestedFileName}.md`,
          payload.markdown,
          'text/markdown;charset=utf-8'
        );
        pushToast({
          title: '已导出 Markdown 诊断文件',
          body: `${payload.suggestedFileName}.md`,
          tone: 'ok',
        });
      } else {
        downloadTextFile(
          `${payload.suggestedFileName}.json`,
          formatSessionExportJson(payload),
          'application/json;charset=utf-8'
        );
        pushToast({
          title: '已导出 JSON 诊断文件',
          body: `${payload.suggestedFileName}.json`,
          tone: 'ok',
        });
      }
    } catch (error) {
      const msg = errorMessage(error);
      setActionError(`导出会话失败：${msg}`);
      pushToast({ title: '导出会话失败', body: msg, tone: 'err' });
    } finally {
      setExporting(false);
    }
  };

  const buildTopicMenuItems = (item: HistoryItem): DropdownItem[] => {
    const isArchived = item.status === 'archived';
    return [
      {
        kind: 'item',
        id: 'pin',
        label: item.pinned ? '取消置顶' : '置顶课题',
        icon: item.pinned ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />,
        onSelect: () => void handleTogglePin(item),
      },
      {
        kind: 'item',
        id: 'rename',
        label: '重命名',
        icon: <Pencil size={14} aria-hidden="true" />,
        onSelect: () => {
          setHoveredTopic(null);
          setRenameDraft(item.title ?? sessionTitle(item));
          setRenameTarget(item);
        },
      },
      {
        kind: 'item',
        id: 'group',
        label: '设置分组',
        icon: <FolderOpen size={14} aria-hidden="true" />,
        onSelect: () => {
          setHoveredTopic(null);
          setGroupDraft(item.topicGroup ?? '');
          setGroupTarget(item);
        },
      },
      {
        kind: 'item',
        id: 'archive',
        label: isArchived ? '恢复课题' : '归档课题',
        icon: isArchived ? <ArchiveRestore size={14} aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />,
        onSelect: () => void handleToggleArchive(item),
      },
      { kind: 'separator' },
      {
        kind: 'item',
        id: 'export-copy',
        label: '复制诊断报告',
        icon: <Copy size={14} aria-hidden="true" />,
        onSelect: () => {
          setHoveredTopic(null);
          void handleExportSession(item.id, 'copy_md');
        },
      },
      {
        kind: 'item',
        id: 'export-md',
        label: '导出 Markdown（.md）',
        icon: <Download size={14} aria-hidden="true" />,
        onSelect: () => {
          setHoveredTopic(null);
          void handleExportSession(item.id, 'download_md');
        },
      },
      {
        kind: 'item',
        id: 'export-json',
        label: '导出 JSON（.json）',
        icon: <FileCode2 size={14} aria-hidden="true" />,
        onSelect: () => {
          setHoveredTopic(null);
          void handleExportSession(item.id, 'download_json');
        },
      },
      { kind: 'separator' },
      {
        kind: 'item',
        id: 'delete',
        label: '永久删除',
        tone: 'danger',
        icon: <Trash2 size={14} aria-hidden="true" />,
        onSelect: () => {
          setHoveredTopic(null);
          setDeleteTarget(item);
        },
      },
    ];
  };

  const renderTopicItem = (item: HistoryItem) => {
    const pill =
      item.status === 'archived'
        ? { label: '已归档', cls: '' }
        : item.linkedTask
          ? { label: '已立项', cls: 'ok' }
          : item.parseJobsRunning > 0
            ? { label: '解析中', cls: 'warn' }
            : { label: '探索中', cls: '' };
    return (
      <li key={item.id}>
        <div
          className={[
            'topic-item',
            item.id === sessionId ? 'is-active' : '',
            item.pinned ? 'is-pinned' : '',
            item.status === 'archived' ? 'is-archived' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          onMouseEnter={(event) => showTopicHover(item, event.currentTarget)}
          onMouseLeave={() => setHoveredTopic((curr) => (curr?.item.id === item.id ? null : curr))}
        >
          <button
            type="button"
            className="topic-item__main"
            onClick={() => selectSession(item.id)}
          >
            <div className="topic-item-top">
              <span className="topic-item__title-wrap">
                {item.pinned ? <Pin size={11} aria-hidden="true" className="topic-pin-ic" /> : null}
                <b>{sessionTitle(item)}</b>
              </span>
              <span className={`pill ${pill.cls}`}>{pill.label}</span>
            </div>
            <div className="topic-item-meta">
              <span>{formatDateTime(item.updatedAt)}</span>
              <span>{item.messageCount} 条</span>
            </div>
          </button>
          <div
            className="topic-item__actions"
            onClick={(event) => event.stopPropagation()}
          >
            <DropdownMenu
              align="end"
              label={`管理课题 ${sessionTitle(item)}`}
              triggerLabel="课题操作"
              triggerClassName="topic-menu-btn"
              trigger={<MoreHorizontal size={14} aria-hidden="true" />}
              items={buildTopicMenuItems(item)}
            />
          </div>
        </div>
      </li>
    );
  };

  const refreshSession = async () => {
    if (!sessionId) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['session', sessionId] }),
      queryClient.invalidateQueries({ queryKey: ['session-history'] }),
      queryClient.invalidateQueries({ queryKey: ['session-space', sessionId] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['goal'] }),
      queryClient.invalidateQueries({ queryKey: ['memories'] }),
    ]);
  };

  const exploreState = detail?.exploreState ?? EMPTY_EXPLORE_STATE;
  const unifiedMaterials = useMemo(
    () => buildUnifiedMaterials(parseJobs, spaceQuery.data?.files ?? []),
    [parseJobs, spaceQuery.data?.files]
  );

  const handlePatchExploreState = async (
    patch: Parameters<typeof api.patchExploreState>[1],
    toastTitle?: string
  ) => {
    if (!sessionId || exploreBusy) return false;
    setExploreBusy(true);
    setActionError(null);
    try {
      const saved = await api.patchExploreState(sessionId, patch);
      if (patch.intent?.status === 'confirmed' && !saved.archive?.goalId) {
        setCanvasCollapsed(false);
        setCanvasTab(1);
        if (saved.planStale || !saved.options.length) {
          await api.synthesizeExplore(sessionId, { mode: 'options' });
        }
      }
      await refreshSession();
      if (toastTitle) pushToast({ title: toastTitle, body: '', tone: 'ok' });
      return true;
    } catch (error) {
      const msg = errorMessage(error);
      setActionError(`更新探索状态失败：${msg}`);
      pushToast({ title: '更新失败', body: msg, tone: 'err' });
      return false;
    } finally {
      setExploreBusy(false);
    }
  };

  const handleSynthesizeExplore = async (
    mode: 'intent' | 'options' | 'all' | 'iterate',
    instruction?: string
  ) => {
    if (!sessionId || exploreBusy) return;
    setExploreBusy(true);
    setActionError(null);
    try {
      await api.synthesizeExplore(sessionId, { mode, instruction });
      await refreshSession();
      if (mode === 'options' || mode === 'iterate') setCanvasTab(1);
      pushToast({
        title:
          mode === 'intent'
            ? '已提炼候选意图'
            : mode === 'iterate'
              ? '已生成迭代新方案'
              : '已生成候选多方案',
        body: mode === 'intent' ? '请在右侧或对话卡片中确认。' : '点击任意方案可编辑步骤并预览立项。',
        tone: 'ok',
      });
    } catch (error) {
      const msg = errorMessage(error);
      setActionError(`提炼失败：${msg}`);
      pushToast({ title: '提炼失败', body: msg, tone: 'err' });
    } finally {
      setExploreBusy(false);
    }
  };

  const handleSaveOption = async (next: ExploreOption) => {
    const nextOptions = exploreState.options.map((opt) =>
      opt.key === next.key ? next : opt
    );
    return handlePatchExploreState({ options: nextOptions }, '已保存方案修改');
  };

  const handleAdoptOption = async (payload: {
    optionKey: string;
    title: string;
    rationale: string;
    goalId?: string;
    createGoal?: boolean;
    studioId?: string | null;
  }) => {
    if (!sessionId || exploreBusy) return;
    setExploreBusy(true);
    setActionError(null);
    try {
      const res = await api.adoptExploreOption(sessionId, payload);
      await refreshSession();
      setActiveOption(null);
      setCanvasTab(2);
      if (res.goalId) {
        setActiveGoalId(res.goalId);
        navigateHub('goals');
      }
      pushToast({
        title: '已采纳方案并完成立项',
        body: res.goalId ? '已同步创建/关联目标并迁移全部资料。' : '已生成 Idea 任务并迁移资料。',
        tone: 'ok',
        actionLabel: res.goalId ? '查看目标' : undefined,
        onAction: res.goalId
          ? () => {
              setActiveGoalId(res.goalId as string);
              navigateHub('goals');
            }
          : undefined,
      });
    } catch (error) {
      const msg = errorMessage(error);
      setActionError(`立项失败：${msg}`);
      pushToast({ title: '立项失败', body: msg, tone: 'err' });
    } finally {
      setExploreBusy(false);
    }
  };

  const openPlanning = () => {
    setCanvasCollapsed(false);
    setCanvasTab(1);
    if (!exploreState.options.length || exploreState.planStale) {
      void handleSynthesizeExplore('options');
    }
  };

  const handleDiscussIntent = () => {
    setComposer('关于刚才的最终意图，我想补充调整一下范围与验收标准：');
    window.requestAnimationFrame(() => composerRef.current?.focus());
  };

  const handleStartV2 = () => {
    setComposer('基于当前已归档的资料和结论，帮我继续探讨 v2 优化方案：');
    window.requestAnimationFrame(() => composerRef.current?.focus());
  };

  const handleAddUrlSource = (url: string) => {
    setComposer(`帮我解析这个链接并提取关键词与要点：${url}`);
    window.requestAnimationFrame(() => composerRef.current?.focus());
  };

  let canvasContent: ReactNode;
  if (!sessionId) {
    canvasContent = (
      <p className="intent-empty">先新建一个课题，或从左侧选择一个历史课题。</p>
    );
  } else if (!detail) {
    canvasContent = detailQuery.isError ? (
      <p className="explore-error" role="alert">
        课题读取失败：{errorMessage(detailQuery.error)}
      </p>
    ) : (
      <p className="intent-empty">正在读取课题…</p>
    );
  } else if (canvasTab === 0) {
    canvasContent = (
      <CanvasIntentPanel
        exploreState={exploreState}
        firstUserMessage={firstUserMessage}
        materials={unifiedMaterials}
        filesPending={spaceQuery.isPending && spaceQuery.fetchStatus !== 'idle'}
        busy={exploreBusy}
        onPlan={openPlanning}
        onSynthesizeIntent={() => void handleSynthesizeExplore('intent')}
        onPatchState={(patch) => void handlePatchExploreState(patch)}
        onDiscussIntent={handleDiscussIntent}
        onAddUrlSource={handleAddUrlSource}
        onRetryJob={(job) => void handleRetryJob(job)}
        onDownloadRepo={(job) => void handleDownloadRepo(job)}
        onDeleteJob={(job) => setDeleteJobTarget(job)}
        onPreviewMaterial={(item) => setPreviewMaterial(item)}
        retryingJobId={retryingJobId}
        downloadingRepoJobId={downloadingRepoJobId}
        deletingJobId={jobDeleting && deleteJobTarget ? deleteJobTarget.id : null}
      />
    );
  } else if (canvasTab === 1) {
    canvasContent = (
      <CanvasOptionsPanel
        exploreState={exploreState}
        busy={exploreBusy}
        onSynthesizeOptions={(mode, instruction) =>
          void handleSynthesizeExplore(mode, instruction)
        }
        onPatchWeights={(weights) => void handlePatchExploreState({ weights })}
        onJumpIntent={() => setCanvasTab(0)}
        onOpenOption={(option) => { setActionError(null); setActiveOption(option); }}
      />
    );
  } else {
    canvasContent = (
      <>
        {exploreState.archive ? (
          <DecisionLogCard
            exploreState={exploreState}
            materials={unifiedMaterials}
            onOpenGoal={(goalId) => {
              setActiveGoalId(goalId);
              navigateHub('goals');
            }}
            onStartV2={handleStartV2}
            onPreviewMaterial={(item) => setPreviewMaterial(item)}
          />
        ) : null}
        {exploreState.intent.status === 'confirmed' && !exploreState.archive?.goalId ? (
          <button className="btn btn-primary sm" disabled={exploreBusy} onClick={openPlanning}>
            选择规划并转为目标
          </button>
        ) : <CanvasArchive
          detail={detail}
          sessionId={sessionId}
          firstUserMessage={firstUserMessage}
          task={taskQuery.data ?? null}
          taskPending={taskQuery.isPending && Boolean(detail.session.taskId)}
          categories={categories}
          goals={goalsQuery.data ?? []}
          onDone={refreshSession}
        />}
      </>
    );
  }

  const currentPillLabel = activeHistory?.linkedTask
    ? '已立项'
    : runningJobs.length > 0
      ? '解析中'
      : streaming
        ? '生成中'
        : '探索中';
  const currentPillClass = activeHistory?.linkedTask
    ? 'ok'
    : runningJobs.length > 0
      ? 'warn'
      : '';

  // 与动效图谱 #14「标签切换」一致：滑动 .tab-ink 指示条（宽度 + translateX 对齐当前 tab）。
  const canvasTabsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = canvasTabsRef.current;
    if (!host) return;
    const syncInk = () => {
      const ink = host.querySelector<HTMLElement>('.tab-ink');
      const active = host.querySelector<HTMLElement>('.tab.is-active');
      if (!ink || !active || active.offsetWidth === 0) return;
      ink.style.width = `${active.offsetWidth}px`;
      ink.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    syncInk();
    window.addEventListener('resize', syncInk);
    return () => window.removeEventListener('resize', syncInk);
  }, [canvasTab, canvasCollapsed]);

  return (
    <section className="page" data-page="explore">
      <div
        className={`explore explore-v4 ${railCollapsed ? 'is-rail-collapsed' : ''} ${
          canvasCollapsed ? 'is-canvas-collapsed' : ''
        }`}
      >
        <aside className="topic-rail">
          <div className="topic-rail-head">
            <h3>课题工作间</h3>
            <div className="topic-rail-acts">
              <button
                type="button"
                className="btn-icon sm"
                aria-label="新建课题"
                data-tip="新建课题"
                onClick={() => void createTopic()}
                disabled={creating}
              >
                <Plus size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn-icon sm"
                aria-label="收起历史栏"
                data-tip="收起历史栏"
                onClick={() => setRailCollapsed(true)}
              >
                <ChevronLeft size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="topic-search">
            <Search size={14} aria-hidden="true" />
            <input
              value={topicFilter}
              onChange={(event) => setTopicFilter(event.target.value)}
              placeholder="筛选探索与立项档案…"
              aria-label="筛选历史课题"
            />
          </div>
          <SegmentedControl
            ariaLabel="课题状态"
            className="topic-rail-seg"
            value={topicView}
            onChange={(next) => {
              setHoveredTopic(null);
              setTopicView(next);
            }}
            options={[
              ['active', `进行中 ${groupedTopics.activeCount}`],
              ['archived', `已归档 ${groupedTopics.archivedCount}`],
            ]}
          />
          {historyQuery.isError ? (
            <p className="explore-error" role="alert">
              历史课题读取失败：{errorMessage(historyQuery.error)}
            </p>
          ) : null}
          {historyQuery.isPending ? (
            <p className="intent-empty">正在读取历史课题…</p>
          ) : visibleTopicCount === 0 ? (
            <p className="intent-empty">
              {topicView === 'archived'
                ? '还没有已归档课题。'
                : history.length === 0
                  ? '还没有课题。点击 + 开始第一次探索。'
                  : '没有匹配的课题。'}
            </p>
          ) : (
            <ul
              className="topic-list"
              onScroll={() => setHoveredTopic(null)}
            >
              {groupedTopics.pinned.length > 0 ? (
                <li className="topic-group-block">
                  <div className="topic-group-head">
                    <Pin size={11} aria-hidden="true" />
                    <span>置顶课题</span>
                    <small>{groupedTopics.pinned.length}</small>
                  </div>
                  <ul className="topic-list" style={{ overflow: 'visible', paddingRight: 0 }}>
                    {groupedTopics.pinned.map(renderTopicItem)}
                  </ul>
                </li>
              ) : null}

              {groupedTopics.groups.map((group) => (
                <li key={group.name} className="topic-group-block">
                  <div className="topic-group-head">
                    <FolderOpen size={11} aria-hidden="true" />
                    <span>{group.name}</span>
                    <small>{group.items.length}</small>
                  </div>
                  <ul className="topic-list" style={{ overflow: 'visible', paddingRight: 0 }}>
                    {group.items.map(renderTopicItem)}
                  </ul>
                </li>
              ))}

              {groupedTopics.ungrouped.length > 0 ? (
                <li className="topic-group-block">
                  {groupedTopics.pinned.length > 0 || groupedTopics.groups.length > 0 ? (
                    <div className="topic-group-head">
                      <span>未分组</span>
                      <small>{groupedTopics.ungrouped.length}</small>
                    </div>
                  ) : null}
                  <ul className="topic-list" style={{ overflow: 'visible', paddingRight: 0 }}>
                    {groupedTopics.ungrouped.map(renderTopicItem)}
                  </ul>
                </li>
              ) : null}
            </ul>
          )}
        </aside>

        <div className="chat">
          <div className="chat-head">
            <div className="chat-head-left">
              {railCollapsed ? (
                <button
                  type="button"
                  className="btn-icon sm rail-expand-btn"
                  aria-label="展开课题栏"
                  data-tip="展开课题栏"
                  onClick={() => setRailCollapsed(false)}
                >
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ) : null}
              <div>
                <h2 className="h2">{title}</h2>
                <small>
                  {detail
                    ? `课题 · ${formatDateTime(detail.session.createdAt)} · ${detail.session.status}`
                    : '课题 · 等待创建或选择'}
                </small>
              </div>
            </div>
            <div className="chat-head-actions">
              {exploreState.intent.status === 'confirmed' && !exploreState.archive?.goalId ? (
                <button type="button" className="btn btn-primary sm" disabled={exploreBusy} onClick={openPlanning}>
                  转为目标
                </button>
              ) : <span className={`pill ${currentPillClass}`}>{currentPillLabel}</span>}
              {sessionId ? (
                <DropdownMenu
                  align="end"
                  label="导出当前会话"
                  triggerLabel={exporting ? '正在导出会话' : '导出会话'}
                  triggerClassName="btn-icon sm"
                  trigger={
                    exporting ? (
                      <Loader2 size={15} aria-hidden="true" />
                    ) : (
                      <Download size={15} aria-hidden="true" />
                    )
                  }
                  items={[
                    {
                      kind: 'item',
                      id: 'copy-md',
                      label: '复制诊断报告（直接粘贴发给 AI）',
                      icon: <Copy size={14} aria-hidden="true" />,
                      onSelect: () => void handleExportSession(sessionId, 'copy_md'),
                    },
                    {
                      kind: 'item',
                      id: 'download-md',
                      label: '导出 Markdown（.md）',
                      icon: <Download size={14} aria-hidden="true" />,
                      onSelect: () => void handleExportSession(sessionId, 'download_md'),
                    },
                    {
                      kind: 'item',
                      id: 'download-json',
                      label: '导出 JSON（.json）',
                      icon: <FileCode2 size={14} aria-hidden="true" />,
                      onSelect: () => void handleExportSession(sessionId, 'download_json'),
                    },
                  ]}
                />
              ) : null}
              {canvasCollapsed ? (
                <button
                  type="button"
                  className="btn-icon sm canvas-expand-btn"
                  aria-label="展开右侧课题画布"
                  data-tip="展开右侧课题画布"
                  onClick={() => setCanvasCollapsed(false)}
                >
                  <ChevronLeft size={15} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="chat-scroll" ref={scrollRef}>
            {detailQuery.isError ? (
              <p className="explore-error" role="alert">
                课题详情读取失败：{errorMessage(detailQuery.error)}
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => void detailQuery.refetch()}
                >
                  重试
                </button>
              </p>
            ) : detailQuery.isPending && sessionId ? (
              <p className="intent-empty">正在读取会话消息…</p>
            ) : visibleMessages.length === 0 && !streaming ? (
              <div className="intent-item intent-initial">
                <div className="intent-item-head">
                  <b>从一个想法或资料开始</b>
                </div>
                <p className="intent-empty">
                  在下方输入你的想法、贴一个链接，或上传文件。对话会通过统一 Runtime 流式回复，资料会创建真实解析任务。
                </p>
              </div>
            ) : null}

            {visibleMessages
              .filter((message) => {
                if (message.role === 'user' || message.role === 'assistant') return true;
                if (message.role === 'system') {
                  const meta = message.metaJson;
                  return Boolean(
                    meta &&
                      (meta.channel === 'parse_task' || typeof meta.parseEvent === 'string')
                  );
                }
                return false;
              })
              .map((message) => {
                if (message.role === 'system') {
                  return <SystemParseNoticeCard key={message.id} message={message} />;
                }
                if (
                  message.role === 'assistant' &&
                  message.metaJson &&
                  message.metaJson.intentCard === true &&
                  exploreState.intent.real
                ) {
                  return (
                    <div key={message.id} className="msg ai">
                      <span className="ai-av">
                        <Sparkles size={16} aria-hidden="true" />
                      </span>
                      <div className="bubble">
                        <IntentProposalChatCard
                          exploreState={exploreState}
                          busy={exploreBusy}
                          onPlan={openPlanning}
                          onConfirm={() =>
                            void handlePatchExploreState(
                              { intent: { status: 'confirmed' } },
                              '已确认最终意图'
                            )
                          }
                          onDiscuss={handleDiscussIntent}
                        />
                      </div>
                    </div>
                  );
                }
                return <MessageBubble key={message.id} message={message} />;
              })}

            {runningJobs.length > 0 ? (
              <div className="explore-parse-banner">
                <Loader2 size={14} aria-hidden="true" className="ic" />
                <span>
                  正在解析 {runningJobs.length} 项资料：{runningJobs.map((job) => `${job.progress}%`).join(' / ')}
                </span>
              </div>
            ) : null}

            {streaming ? (
              <div className="msg ai">
                <span className="ai-av">
                  <Sparkles size={16} aria-hidden="true" />
                </span>
                <div className="bubble">
                  {streaming.steps.map((step, index) => (
                    <div key={`${index}-${step}`} className="tool-step">
                      <Check size={13} aria-hidden="true" />
                      <span>{step}</span>
                    </div>
                  ))}
                  {streaming.assistantText ? (
                    <MarkdownView content={streaming.assistantText} />
                  ) : (
                    <span className="typing" aria-label="正在生成回复">
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                  <span className="bubble-meta">
                    {streaming.mode === 'deep_worker' ? '统一 Runtime' : streaming.mode ?? '流式回复'}
                    {streaming.pending ? ' · 生成中' : ''}
                  </span>
                </div>
              </div>
            ) : liveDelta?.text ? (
              <div className="msg ai">
                <span className="ai-av">
                  <Sparkles size={16} aria-hidden="true" />
                </span>
                <div className="bubble">
                  <MarkdownView content={liveDelta.text} />
                  <span className="bubble-meta">统一 Runtime · 补充探讨生成中</span>
                </div>
              </div>
            ) : null}
          </div>

          {streamError ? (
            <p className="explore-error" role="alert">
              {streamError}
            </p>
          ) : null}
          {actionError ? (
            <p className="explore-error" role="alert">
              {actionError}
            </p>
          ) : null}

          <form
            className="explore-composer-card"
            onSubmit={(event) => void send(event)}
            onDragOver={(event) => {
              if (event.dataTransfer?.types?.includes('Files')) event.preventDefault();
            }}
            onDrop={(event) => {
              const file = event.dataTransfer?.files?.[0];
              if (!file) return;
              event.preventDefault();
              void handleFile(file);
            }}
            onPaste={(event) => {
              const items = event.clipboardData?.items;
              if (!items) return;
              for (let i = 0; i < items.length; i += 1) {
                const item = items[i];
                if (item.kind === 'file' && item.type.startsWith('image/')) {
                  const file = item.getAsFile();
                  if (file) {
                    event.preventDefault();
                    void handleFile(file);
                    break;
                  }
                }
              }
            }}
          >
            <div className="explore-composer-tools">
              <label className={`mm-chip ${uploading ? 'is-disabled' : ''}`} data-tip="上传截图 / 文档 / 视频 / 音频（支持 Ctrl+V 粘贴截图与拖拽）">
                {uploading ? (
                  <Loader2 size={13} aria-hidden="true" />
                ) : (
                  <Upload size={13} aria-hidden="true" />
                )}
                {uploading ? '上传中…' : '上传资料'}
                <input
                  ref={fileInputRef}
                  type="file"
                  hidden
                  disabled={uploading}
                  onChange={(event) => void handleFile(event.target.files?.[0])}
                />
              </label>
              {attachment && attachment.sessionId === sessionId ? (
                <span className="explore-attachment">
                  {attachment.mimeType?.startsWith('image/') ? (
                    <img
                      className="explore-attachment__thumb"
                      src={`/api/v1/sessions/${encodeURIComponent(sessionId)}/space/file?path=${encodeURIComponent(attachment.vaultPath)}`}
                      alt={attachment.fileName}
                    />
                  ) : (
                    <FileText size={13} aria-hidden="true" />
                  )}
                  <span>{attachment.fileName}</span>
                  <button
                    type="button"
                    className="btn-icon sm"
                    aria-label="移除待发送附件"
                    onClick={() => setAttachment(null)}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </span>
              ) : null}
              <span className="explore-spacer" />
              <span className="muted" style={{ fontSize: 11 }}>
                支持粘贴截图 / 抖音·X·小红书·GitHub 链接
              </span>
            </div>

            <AutoGrowTextarea
              ref={composerRef}
              className="explore-composer-textarea"
              value={composer}
              onChange={(event) => setComposer(event.target.value)}
              onSubmit={() => void send()}
              placeholder="贴 GitHub / 抖音 / X / 小红书 / 公众号链接，Ctrl+V 粘贴截图自动 OCR，或直接讨论…"
              aria-label="向当前课题发送消息"
              disabled={streaming?.pending || uploading}
              minHeight={28}
              maxHeight={180}
            />

            <div className="explore-composer-foot">
              <span className="explore-composer-hint">Enter 发送 · Shift+Enter 换行</span>
              <button
                type="submit"
                className={`send-btn sm ${composer.trim() || attachment ? 'is-ready' : ''}`}
                aria-label="发送"
                disabled={streaming?.pending || uploading || (!composer.trim() && !attachment)}
              >
                <ArrowUp size={16} aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>

        <aside className="design-canvas">
          <div className="canvas-top">
            <div className="tabs canvas-tabs" ref={canvasTabsRef}>
              <div className="tab-list" role="tablist" aria-label="课题画布">
                <span className="tab-ink" aria-hidden="true" />
                <button
                  type="button"
                  role="tab"
                  aria-selected={canvasTab === 0}
                  className={`tab ${canvasTab === 0 ? 'is-active' : ''}`}
                  onClick={() => setCanvasTab(0)}
                >
                  意图与资料
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={canvasTab === 1}
                  className={`tab ${canvasTab === 1 ? 'is-active' : ''}`}
                  onClick={() => setCanvasTab(1)}
                >
                  方案对比 <b className="tab-cnt">{exploreState.options.length}</b>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={canvasTab === 2}
                  className={`tab ${canvasTab === 2 ? 'is-active' : ''}`}
                  onClick={() => setCanvasTab(2)}
                >
                  立项档案
                </button>
                <button
                  type="button"
                  className="btn-icon sm canvas-collapse-btn"
                  aria-label="收起右侧画布"
                  data-tip="收起右侧画布"
                  onClick={() => setCanvasCollapsed(true)}
                >
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </div>
              <div className="tab-panels canvas-panels">
                <div className={`tab-panel ${canvasTab === 0 ? 'is-active' : ''}`}>
                  {canvasTab === 0 ? canvasContent : null}
                </div>
                <div className={`tab-panel ${canvasTab === 1 ? 'is-active' : ''}`}>
                  {canvasTab === 1 ? canvasContent : null}
                </div>
                <div className={`tab-panel ${canvasTab === 2 ? 'is-active' : ''}`}>
                  {canvasTab === 2 ? canvasContent : null}
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {hoveredTopic ? (
        <Portal>
          <div
            className="topic-hover-card"
            role="tooltip"
            style={{ left: hoveredTopic.left, top: hoveredTopic.top }}
          >
            <div className="topic-hover-card__head">
              <b>{sessionTitle(hoveredTopic.item)}</b>
              <span className={`pill ${hoveredTopic.item.status === 'archived' ? '' : hoveredTopic.item.linkedTask ? 'ok' : ''}`}>
                {hoveredTopic.item.status === 'archived'
                  ? '已归档'
                  : hoveredTopic.item.linkedTask
                    ? '已立项'
                    : '探索中'}
              </span>
            </div>
            {(hoveredTopic.item.pinned || hoveredTopic.item.topicGroup) ? (
              <div className="topic-hover-card__badges">
                {hoveredTopic.item.pinned ? <span className="pill warn">已置顶</span> : null}
                {hoveredTopic.item.topicGroup ? (
                  <span className="pill">分组：{hoveredTopic.item.topicGroup}</span>
                ) : null}
              </div>
            ) : null}
            {hoveredTopic.item.linkedTask ? (
              <div className="topic-hover-card__task">
                关联任务：{hoveredTopic.item.linkedTask.displayCode} · {hoveredTopic.item.linkedTask.title}
              </div>
            ) : null}
            <p className="topic-hover-card__preview">
              {hoveredTopic.item.lastMessagePreview || hoveredTopic.item.firstUserMessage || '暂无对话内容'}
            </p>
            <div className="topic-hover-card__meta">
              <span>消息：<strong>{hoveredTopic.item.messageCount} 条</strong></span>
              <span>
                解析：<strong>{hoveredTopic.item.parseJobsCompleted}/{hoveredTopic.item.parseJobCount}</strong>
              </span>
              <span>创建：<strong>{formatDateTime(hoveredTopic.item.createdAt)}</strong></span>
              <span>更新：<strong>{formatDateTime(hoveredTopic.item.updatedAt)}</strong></span>
            </div>
          </div>
        </Portal>
      ) : null}

      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => !topicBusy && setRenameTarget(null)}
        title="重命名课题"
        description="留空保存将恢复使用关联任务或首条消息作为标题。"
        size="sm"
        dismissible={!topicBusy}
      >
        <form
          className="loop-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void submitRename();
          }}
        >
          <label className="loop-field">
            <span className="loop-field__label">课题名称</span>
            <input
              className="loop-input"
              value={renameDraft}
              onChange={(event) => setRenameDraft(event.target.value)}
              placeholder="输入清晰简短的课题名称"
              maxLength={120}
              data-autofocus
            />
          </label>
          <div className="loop-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost sm" disabled={topicBusy} onClick={() => setRenameTarget(null)}>
              取消
            </button>
            <button type="submit" className="btn btn-primary sm" disabled={topicBusy}>
              {topicBusy ? '保存中…' : '保存名称'}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(groupTarget)}
        onClose={() => !topicBusy && setGroupTarget(null)}
        title="设置课题分组"
        description={groupTarget ? `课题：${sessionTitle(groupTarget)}` : undefined}
        size="sm"
        dismissible={!topicBusy}
      >
        <form
          className="loop-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void submitGroup(groupDraft);
          }}
        >
          <label className="loop-field">
            <span className="loop-field__label">分组名称</span>
            <input
              className="loop-input"
              value={groupDraft}
              onChange={(event) => setGroupDraft(event.target.value)}
              placeholder="例如：产品研究、开源调研、内容选题"
              maxLength={40}
              data-autofocus
            />
          </label>
          {groupedTopics.existingGroups.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {groupedTopics.existingGroups.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`chip static ${groupDraft.trim() === name ? 'is-picked' : ''}`}
                  onClick={() => setGroupDraft(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}
          <div className="loop-actions" style={{ justifyContent: 'space-between' }}>
            <button
              type="button"
              className="btn btn-ghost sm"
              disabled={topicBusy}
              onClick={() => void submitGroup('')}
            >
              清除分组
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-ghost sm" disabled={topicBusy} onClick={() => setGroupTarget(null)}>
                取消
              </button>
              <button type="submit" className="btn btn-primary sm" disabled={topicBusy}>
                {topicBusy ? '保存中…' : '保存分组'}
              </button>
            </div>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => !topicBusy && setDeleteTarget(null)}
        title="永久删除课题"
        description="该操作不可撤销，会同时删除此课题下的所有对话消息与临时空间文件。"
        size="sm"
        dismissible={!topicBusy}
      >
        <div className="loop-form-grid">
          <div className="intent-item">
            <b>{deleteTarget ? sessionTitle(deleteTarget) : ''}</b>
            <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>
              共 {deleteTarget?.messageCount ?? 0} 条消息
              {deleteTarget?.linkedTask ? ` · 关联任务 ${deleteTarget.linkedTask.displayCode}（不会被删除）` : ''}
            </p>
          </div>
          <div className="loop-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost sm" disabled={topicBusy} onClick={() => setDeleteTarget(null)}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary sm"
              disabled={topicBusy}
              onClick={() => void confirmDeleteTopic()}
            >
              {topicBusy ? '删除中…' : '确认永久删除'}
            </button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleteJobTarget)}
        onClose={() => !jobDeleting && setDeleteJobTarget(null)}
        title="删除解析任务"
        description="确认删除此解析任务及其关联文件吗？"
        size="sm"
        dismissible={!jobDeleting}
      >
        <div className="loop-form-grid">
          <div className="intent-item">
            <b>
              {deleteJobTarget
                ? cleanDisplaySource(
                    deleteJobTarget.sourceLabel ??
                      deleteJobTarget.sourceType ??
                      deleteJobTarget.jobType
                  )
                : ''}
            </b>
            <p className="muted" style={{ margin: '6px 0 0', fontSize: 12, lineHeight: 1.5 }}>
              删除该解析任务将<strong>同时永久删除该任务下载的原始文件与解析结果文件</strong>，且无法恢复。确认继续吗？
            </p>
          </div>
          <div className="loop-actions" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-ghost sm"
              disabled={jobDeleting}
              onClick={() => setDeleteJobTarget(null)}
            >
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary sm"
              disabled={jobDeleting}
              onClick={() => void confirmDeleteJob()}
            >
              {jobDeleting ? '删除中…' : '确认删除'}
            </button>
          </div>
        </div>
      </Dialog>

      {sessionId ? (
        <MaterialPreviewDialog
          sessionId={sessionId}
          item={previewMaterial}
          pinned={Boolean(
            previewMaterial && exploreState.pinnedSourceIds.includes(previewMaterial.id)
          )}
          onClose={() => setPreviewMaterial(null)}
          onTogglePin={(id) => {
            const exists = exploreState.pinnedSourceIds.includes(id);
            const next = exists
              ? exploreState.pinnedSourceIds.filter((item) => item !== id)
              : [...exploreState.pinnedSourceIds, id];
            void handlePatchExploreState({ pinnedSourceIds: next });
          }}
          onCiteToComposer={(text) => {
            setComposer(text);
            window.requestAnimationFrame(() => composerRef.current?.focus());
          }}
        />
      ) : null}

      <OptionDetailDialog
        option={activeOption}
        exploreState={exploreState}
        goals={goalsQuery.data ?? []}
        busy={exploreBusy}
        onClose={() => setActiveOption(null)}
        onSaveOption={handleSaveOption}
        error={actionError}
        onAdopt={(payload) => void handleAdoptOption(payload)}
      />
    </section>
  );
}
