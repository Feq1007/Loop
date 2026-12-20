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
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { streamSessionMessage } from '../api/session-stream';
import { SelectMenu } from '../design-system';
import { errorMessage, formatDateTime } from '../lib/format';
import { fileToBase64, MAX_ATTACHMENT_BYTES } from '../lib/files';
import { useUiStore } from '../stores/ui-store';
import './explore.css';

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
  const linked = item.linkedTask?.title;
  if (linked) return linked;
  const text = item.firstUserMessage?.replace(/\s+/g, ' ').trim();
  if (text) return text.length > 28 ? `${text.slice(0, 28)}…` : text;
  return '新课题';
}

function readStepSummary(event: Record<string, unknown>): string | null {
  const step = event.step as Record<string, unknown> | undefined;
  if (step && typeof step.summary === 'string' && step.summary.trim()) return step.summary.trim();
  const run = event.run as Record<string, unknown> | undefined;
  if (run && typeof run.status === 'string') return `运行状态：${run.status}`;
  return null;
}

function jobStatusTone(status: string): string {
  if (status === 'succeeded' || status === 'completed' || status === 'done') return 'ok';
  if (status === 'failed' || status === 'error') return 'err';
  if (status === 'running' || status === 'queued') return 'warn';
  return '';
}

function JobRow({ job }: { job: ParseJobSummary }) {
  const tone = jobStatusTone(job.status);
  const label = job.sourceLabel ?? job.sourceType ?? job.jobType;
  return (
    <div className="explore-job">
      <div className="explore-job__head">
        <FileText size={13} aria-hidden="true" />
        <b>{label}</b>
        <span className={`pill ${tone}`}>{job.status}</span>
        <span className="muted">{job.progress}%</span>
      </div>
      <div className="explore-progress" aria-hidden="true">
        <i style={{ width: `${Math.min(100, Math.max(0, job.progress))}%` }} />
      </div>
      {job.resultDocumentPath ? (
        <small className="muted">解析结果：{job.resultDocumentPath}</small>
      ) : null}
      {job.errorMessage ? <small className="bubble-meta">{job.errorMessage}</small> : null}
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
        <p className="bubble-text">{message.content}</p>
        <span className="bubble-meta">
          {channel ? `${channel} · ` : ''}
          {formatDateTime(message.createdAt)}
        </span>
      </div>
    </div>
  );
}

function CanvasIntent({
  detail,
  firstUserMessage,
  files,
  filesPending,
}: {
  detail: SessionDetail;
  firstUserMessage: string;
  files: string[];
  filesPending: boolean;
}) {
  const jobs = detail.parseJobs;
  const done = jobs.filter((job) => jobStatusTone(job.status) === 'ok').length;
  return (
    <div className="cv-section">
      <div className="intent-head">
        <h3>意图与资料</h3>
        <small>
          解析任务 {jobs.length} · 已就绪 <b>{done}</b>
        </small>
      </div>
      <div className="intent-item intent-initial">
        <div className="intent-item-head">
          <b>初始诉求</b>
          <small>{formatDateTime(detail.session.createdAt)}</small>
        </div>
        <p className="intent-final-text">
          {firstUserMessage || '还没有输入初始诉求，在中间对话框里描述你现在的想法或问题。'}
        </p>
      </div>

      <div className="cv-section">
        <div className="cv-section-hd">
          <h4>解析任务</h4>
          <small className="muted">{jobs.length} 项</small>
        </div>
        {jobs.length === 0 ? (
          <p className="intent-empty">还没有解析任务。输入链接或上传文件后会自动创建。</p>
        ) : (
          <div className="intent-verify-list">
            {jobs.map((job) => (
              <JobRow key={job.id} job={job} />
            ))}
          </div>
        )}
      </div>

      <div className="cv-section">
        <div className="cv-section-hd">
          <h4>会话临时空间</h4>
          <small className="muted">{detail.sessionSpacePath || '—'}</small>
        </div>
        {filesPending ? (
          <p className="intent-empty">正在读取会话文件…</p>
        ) : files.length === 0 ? (
          <p className="intent-empty">会话空间里还没有文件。</p>
        ) : (
          <ul className="intent-verify-list">
            {files.map((file) => (
              <li key={file} className="intent-verify-item">
                <span className="verify-mark" aria-hidden="true" />
                <div className="verify-body">
                  <p>{file.split('/').pop() ?? file}</p>
                  <small>{file}</small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CanvasOptions({
  assistantMessages,
  streaming,
}: {
  assistantMessages: SessionMessage[];
  streaming: StreamState | null;
}) {
  return (
    <div className="cv-section">
      <div className="intent-head">
        <h3>方案对比</h3>
        <small>
          对话迭代 <b>{assistantMessages.length}</b>
        </small>
      </div>
      {assistantMessages.length === 0 && !streaming ? (
        <p className="intent-empty">
          还没有对话迭代。在左侧发消息后，统一 Runtime 的回复会出现在这里。
        </p>
      ) : (
        <div className="intent-verify-list">
          {assistantMessages.map((message, index) => (
            <article key={message.id} className="intent-item">
              <div className="intent-item-head">
                <b>第 {index + 1} 轮回复</b>
                <small>{formatDateTime(message.createdAt)}</small>
              </div>
              <p className="bubble-text">{message.content}</p>
            </article>
          ))}
          {streaming ? (
            <article className="intent-item">
              <div className="intent-item-head">
                <b>正在生成</b>
                <small>
                  <Loader2 size={12} aria-hidden="true" className="spin" />
                </small>
              </div>
              {streaming.steps.length > 0 ? (
                <ul className="intent-verify-list">
                  {streaming.steps.map((step, index) => (
                    <li key={`${index}-${step}`} className="intent-verify-item">
                      <span className="verify-mark" aria-hidden="true" />
                      <div className="verify-body">
                        <p>{step}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="bubble-text">{streaming.assistantText || '等待 Runtime 输出…'}</p>
            </article>
          ) : null}
        </div>
      )}
      <p className="intent-hint">
        这里展示本课题的每一次真实对话回复；结构化候选方案尚未储存时不会伪造评分或选项。
      </p>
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
  }, [sessionId]);

  const confirmIdea = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.confirmSessionIdea(sessionId, {
        title: title.trim() || firstUserMessage.slice(0, 80) || undefined,
        goalNote: note.trim() || firstUserMessage || undefined,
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
            <div className="explore-archive-actions">
              <button
                type="button"
                className="btn btn-primary sm"
                onClick={() => void confirmIdea()}
                disabled={busy}
              >
                <Check size={13} aria-hidden="true" /> 确认立项
              </button>
              <small className="muted">确认后会创建一个真实的 Idea 任务并迁移会话资料。</small>
            </div>
          </div>
        </>
      )}

      <div className="cv-section">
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
  const activeSessionId = useUiStore((state) => state.activeSessionId);
  const setActiveSessionId = useUiStore((state) => state.setActiveSessionId);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [canvasCollapsed, setCanvasCollapsed] = useState(false);
  const [canvasTab, setCanvasTab] = useState<0 | 1 | 2>(0);
  const [topicFilter, setTopicFilter] = useState('');
  const [composer, setComposer] = useState('');
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [streaming, setStreaming] = useState<StreamState | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const historyQuery = useQuery({
    queryKey: ['session-history'],
    queryFn: () => api.listSessionHistory(50),
    refetchInterval: 15_000,
  });
  const history = useMemo(
    () => (historyQuery.data ?? []).filter((item) => item.agentProfile !== 'copilot'),
    [historyQuery.data]
  );
  const filteredHistory = useMemo(() => {
    const query = topicFilter.trim().toLowerCase();
    if (!query) return history;
    return history.filter((item) =>
      `${sessionTitle(item)} ${item.firstUserMessage ?? ''} ${item.linkedTask?.title ?? ''}`
        .toLowerCase()
        .includes(query)
    );
  }, [history, topicFilter]);

  const sessionId = activeSessionId ?? history[0]?.id ?? null;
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
  const assistantMessages = useMemo(
    () => messages.filter((message) => message.role === 'assistant'),
    [messages]
  );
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
    taskQuery.data?.task.title ??
    activeHistory?.linkedTask?.title ??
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

  useEffect(() => {
    const scroll = scrollRef.current;
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }, [messages.length, streaming?.assistantText, streaming?.steps.length]);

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

  const refreshSession = async () => {
    if (!sessionId) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['session', sessionId] }),
      queryClient.invalidateQueries({ queryKey: ['session-history'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
    ]);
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
      <CanvasIntent
        detail={detail}
        firstUserMessage={firstUserMessage}
        files={spaceQuery.data?.files ?? []}
        filesPending={spaceQuery.isPending && spaceQuery.fetchStatus !== 'idle'}
      />
    );
  } else if (canvasTab === 1) {
    canvasContent = (
      <CanvasOptions assistantMessages={assistantMessages} streaming={streaming} />
    );
  } else {
    canvasContent = (
      <CanvasArchive
        detail={detail}
        sessionId={sessionId}
        firstUserMessage={firstUserMessage}
        task={taskQuery.data ?? null}
        taskPending={taskQuery.isPending && Boolean(detail.session.taskId)}
        categories={categories}
        goals={goalsQuery.data ?? []}
        onDone={refreshSession}
      />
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
          {historyQuery.isError ? (
            <p className="explore-error" role="alert">
              历史课题读取失败：{errorMessage(historyQuery.error)}
            </p>
          ) : null}
          {historyQuery.isPending ? (
            <p className="intent-empty">正在读取历史课题…</p>
          ) : filteredHistory.length === 0 ? (
            <p className="intent-empty">
              {history.length === 0 ? '还没有课题。点击 + 开始第一次探索。' : '没有匹配的课题。'}
            </p>
          ) : (
            <ul className="topic-list">
              {filteredHistory.map((item) => {
                const pill = item.linkedTask
                  ? { label: '已立项', cls: 'ok' }
                  : item.parseJobsRunning > 0
                    ? { label: '解析中', cls: 'warn' }
                    : { label: '探索中', cls: '' };
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`topic-item ${item.id === sessionId ? 'is-active' : ''}`}
                      onClick={() => selectSession(item.id)}
                    >
                      <div className="topic-item-top">
                        <b>{sessionTitle(item)}</b>
                        <span className={`pill ${pill.cls}`}>{pill.label}</span>
                      </div>
                      <div className="topic-item-meta">
                        <span>{formatDateTime(item.updatedAt)}</span>
                        <span>{item.messageCount} 条消息</span>
                      </div>
                    </button>
                  </li>
                );
              })}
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
              <span className={`pill ${currentPillClass}`}>{currentPillLabel}</span>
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
              .filter((message) => message.role === 'user' || message.role === 'assistant')
              .map((message) => (
                <MessageBubble key={message.id} message={message} />
              ))}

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
                    <p className="bubble-text">{streaming.assistantText}</p>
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

          <div className="chat-mm-bar">
            <label className={`mm-chip ${uploading ? 'is-disabled' : ''}`} data-tip="上传截图 / 文档 / 视频 / 音频">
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
                <FileText size={13} aria-hidden="true" />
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
              解析与对话均来自本地 Core / 统一 Runtime
            </span>
          </div>

          <form className="chat-composer" onSubmit={(event) => void send(event)}>
            <input
              value={composer}
              onChange={(event) => setComposer(event.target.value)}
              placeholder="贴 GitHub 链接、输入想法，或直接说「把周期压到 5 周 / 融合 A+B」…"
              aria-label="向当前课题发送消息"
              autoComplete="off"
              disabled={streaming?.pending || uploading}
            />
            <button
              type="submit"
              className={`send-btn sm ${composer.trim() || attachment ? 'is-ready' : ''}`}
              aria-label="发送"
              disabled={streaming?.pending || uploading || (!composer.trim() && !attachment)}
            >
              <Sparkles size={16} aria-hidden="true" />
            </button>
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
                  方案对比 <b className="tab-cnt">{assistantMessages.length}</b>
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
    </section>
  );
}
