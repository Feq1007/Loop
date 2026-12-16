import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Upload,
  Archive,
  Save,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { api, buildVaultStreamUrl } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import { MarkdownBlock } from '../components/MarkdownBlock';
import { TaskAiRunnerPanel } from '../components/TaskAiRunnerPanel';

const VideoStudioWorkspace = lazy(() => import('../plugins/video-studio/VideoStudioWorkspace'));
const DevStudioWorkspace = lazy(() => import('../plugins/dev-studio/DevStudioWorkspace'));

export function TaskWorkspace() {
  const queryClient = useQueryClient();
  const taskId = useUiStore((s) => s.selectedTaskId);
  const navigateCategory = useUiStore((s) => s.navigateCategory);
  const pushToast = useUiStore((s) => s.pushToast);

  const [tab, setTab] = useState<'overview' | 'ai' | 'plugin' | 'projection'>('overview');
  const [progressDraft, setProgressDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState('doing');
  const [newTodoText, setNewTodoText] = useState('');
  const [evidenceSummary, setEvidenceSummary] = useState('');
  const [selectedCriteriaId, setSelectedCriteriaId] = useState('');
  const [closureSummary, setClosureSummary] = useState('');
  const [selectedArtifactPath, setSelectedArtifactPath] = useState<string | null>(null);
  const [projFile, setProjFile] = useState<'README.md' | 'CONTEXT.md'>('README.md');

  const { data: detail, isLoading } = useQuery({
    queryKey: ['task', taskId],
    queryFn: () => api.getTaskDetail(taskId!),
    enabled: Boolean(taskId),
  });

  const task = detail?.task;

  useEffect(() => {
    if (task) {
      setProgressDraft(task.progress || '');
      setStatusDraft(task.status);
      setClosureSummary(task.closureSummary || '');
    }
  }, [task?.id, task?.version]);

  const { data: projContent } = useQuery({
    queryKey: ['vault-file', task?.vaultPath, projFile],
    queryFn: () => api.readVaultFile(`${task!.vaultPath}/${projFile}`),
    enabled: Boolean(task && tab === 'projection'),
    retry: false,
  });

  const { data: artifactContent } = useQuery({
    queryKey: ['vault-file', selectedArtifactPath],
    queryFn: () => api.readVaultFile(selectedArtifactPath!),
    enabled: Boolean(selectedArtifactPath),
    retry: false,
  });

  const updateMut = useMutation({
    mutationFn: (patch: Record<string, unknown>) =>
      api.updateTask(task!.id, { ...patch, expectedVersion: task!.version }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({ title: '任务已保存并同步投影', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '保存失败', body: (err as Error).message, tone: 'terra' }),
  });

  const evidenceMut = useMutation({
    mutationFn: () =>
      api.addEvidence(task!.id, {
        criteriaId: selectedCriteriaId || undefined,
        evidenceType: 'user_note',
        summary: evidenceSummary.trim(),
      }),
    onSuccess: () => {
      setEvidenceSummary('');
      void queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      pushToast({ title: '已登记验收证据', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '登记失败', body: (err as Error).message, tone: 'terra' }),
  });

  const closureMut = useMutation({
    mutationFn: () =>
      api.completeClosure(task!.id, {
        closureSummary: closureSummary.trim(),
        autoAcceptPendingCriteria: true,
        expectedVersion: task!.version,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({ title: '强闭环验收通过！', body: '已自动触发记忆提炼与 Vault 投影', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '闭环被拦截', body: (err as Error).message, tone: 'terra' }),
  });

  const archiveMut = useMutation({
    mutationFn: (artifactId: string) =>
      api.archiveArtifactToAssets({ artifactId, assetCategory: 'documents' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      void queryClient.invalidateQueries({ queryKey: ['assets'] });
      pushToast({ title: '产物已归档至 11_素材中心', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '归档失败', body: (err as Error).message, tone: 'terra' }),
  });

  const handleFileUpload = async (file: File) => {
    if (!task) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = String(reader.result || '');
        const res = (await api.uploadAttachment({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          taskId: task.id,
          tags: ['任务证据'],
        })) as any;
        await api.addEvidence(task.id, {
          criteriaId: selectedCriteriaId || undefined,
          evidenceType: 'file_attachment',
          evidenceRef: res.relPath,
          summary: `上传证据文件：${file.name}`,
        });
        void queryClient.invalidateQueries({ queryKey: ['task', taskId] });
        void queryClient.invalidateQueries({ queryKey: ['assets'] });
        pushToast({ title: '证据文件已上传并绑定验收标准', body: file.name, tone: 'pine' });
      } catch (err) {
        pushToast({ title: '上传失败', body: (err as Error).message, tone: 'terra' });
      }
    };
    reader.readAsDataURL(file);
  };

  if (!taskId) return <div className="wp-card">请先选择一个任务。</div>;
  if (isLoading || !detail || !task) return <div className="wp-card">正在加载任务工作区...</div>;

  const hasPluginWorkspace =
    task.categoryDir === '03_视频制作' || task.categoryDir === '05_开发计划';

  const toggleTodo = (todoId: string) => {
    const next = (task.todosJson || []).map((td) =>
      td.id === todoId ? { ...td, done: !td.done } : td
    );
    updateMut.mutate({ todos: next });
  };

  const addTodo = () => {
    if (!newTodoText.trim()) return;
    const next = [
      ...(task.todosJson || []),
      { id: `td_${Date.now()}`, text: newTodoText.trim(), done: false },
    ];
    setNewTodoText('');
    updateMut.mutate({ todos: next });
  };

  return (
    <>
      <div className="wp-page-header">
        <div>
          <button
            className="wp-btn wp-btn-sm"
            style={{ marginBottom: 8 }}
            onClick={() => navigateCategory(task.categoryDir)}
          >
            <ArrowLeft size={13} /> 返回 {task.categoryDir}
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="wp-badge wp-badge-terra">{task.displayCode}</span>
            <h1 className="wp-page-title">{task.title}</h1>
            <span className={`wp-badge ${task.status === 'done' ? 'wp-badge-pine' : 'wp-badge-cobalt'}`}>
              {task.status}
            </span>
            <span className="wp-badge wp-badge-muted">v{task.version}</span>
          </div>
          <div className="wp-page-sub">Vault 路径：<code>{task.vaultPath}</code></div>
        </div>

        <div className="wp-tabs">
          <button className={`wp-tab ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>
            强闭环工作区
          </button>
          <button className={`wp-tab ${tab === 'ai' ? 'active' : ''}`} onClick={() => setTab('ai')}>
            🤖 AI 协作执行
          </button>
          {hasPluginWorkspace ? (
            <button className={`wp-tab ${tab === 'plugin' ? 'active' : ''}`} onClick={() => setTab('plugin')}>
              {task.categoryDir === '03_视频制作' ? '🎬 视频拉片/剧本' : '🛠️ 开发沙箱/Diff'}
            </button>
          ) : null}
          <button className={`wp-tab ${tab === 'projection' ? 'active' : ''}`} onClick={() => setTab('projection')}>
            <FileText size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            Vault 投影
          </button>
        </div>
      </div>

      {tab === 'ai' ? (
        <TaskAiRunnerPanel detail={detail} />
      ) : tab === 'plugin' && hasPluginWorkspace ? (
        <Suspense fallback={<div className="wp-card">加载插件专属任务工作区...</div>}>
          {task.categoryDir === '03_视频制作' ? (
            <VideoStudioWorkspace detail={detail} />
          ) : (
            <DevStudioWorkspace detail={detail} />
          )}
        </Suspense>
      ) : tab === 'projection' ? (
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="wp-tabs">
              <button
                className={`wp-tab ${projFile === 'README.md' ? 'active' : ''}`}
                onClick={() => setProjFile('README.md')}
              >
                README.md
              </button>
              <button
                className={`wp-tab ${projFile === 'CONTEXT.md' ? 'active' : ''}`}
                onClick={() => setProjFile('CONTEXT.md')}
              >
                CONTEXT.md（供外部 CLI 读取）
              </button>
            </div>
            <span className="wp-badge wp-badge-pine">Outbox 单向可读投影</span>
          </div>
          {projContent ? (
            <div className="wp-card-warm">
              <MarkdownBlock content={projContent.content} />
            </div>
          ) : (
            <div style={{ color: 'var(--ink-muted)', fontSize: 12.5 }}>
              该任务目录下尚未生成 {projFile}（或投影模式为 v3_only / disabled）。
            </div>
          )}
        </div>
      ) : (
        <div className="wp-grid-2">
          {/* Left: Progress, Todos, Closure */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: 14.5 }}>执行状态与进展</strong>
              {task.goalNote ? (
                <div className="wp-card-warm" style={{ fontSize: 12.5 }}>
                  <strong>任务目标：</strong> {task.goalNote}
                </div>
              ) : null}
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  value={statusDraft}
                  onChange={(e) => setStatusDraft(e.target.value)}
                  disabled={task.status === 'done'}
                >
                  <option value="inbox">inbox</option>
                  <option value="todo">todo</option>
                  <option value="doing">doing</option>
                  <option value="canceled">canceled</option>
                </select>
                <button
                  className="wp-btn wp-btn-primary"
                  disabled={updateMut.isPending || task.status === 'done'}
                  onClick={() => updateMut.mutate({ status: statusDraft, progress: progressDraft })}
                >
                  <Save size={13} /> 保存进展
                </button>
              </div>
              <textarea
                rows={3}
                placeholder="记录当前进展、卡点或关键发现..."
                value={progressDraft}
                onChange={(e) => setProgressDraft(e.target.value)}
              />
            </div>

            <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 14.5 }}>任务待办清单 ({(task.todosJson || []).length})</strong>
              {(task.todosJson || []).map((td) => (
                <label
                  key={td.id}
                  className="wp-row"
                  style={{ cursor: 'pointer', padding: '7px 10px' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={td.done}
                      onChange={() => toggleTodo(td.id)}
                    />
                    <span style={{ textDecoration: td.done ? 'line-through' : 'none', opacity: td.done ? 0.6 : 1 }}>
                      {td.text}
                    </span>
                  </div>
                </label>
              ))}
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  style={{ flex: 1 }}
                  placeholder="新增待办子项..."
                  value={newTodoText}
                  onChange={(e) => setNewTodoText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addTodo()}
                />
                <button className="wp-btn" onClick={addTodo}>
                  <Plus size={14} /> 添加
                </button>
              </div>
            </div>

            {/* Strong Closure Panel */}
            <div
              className="wp-card"
              style={{
                borderColor: task.status === 'done' ? 'var(--pine-border)' : 'var(--terra-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5 }}>
                <ShieldCheck size={16} color="var(--pine)" />
                强闭环验收面板（Criteria + Evidence + Summary）
              </strong>
              {detail.criteria.map((c) => {
                const accepted = c.evidence.some((e) => e.verificationStatus === 'accepted');
                return (
                  <div key={c.id} className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 650, fontSize: 13 }}>{c.title}</span>
                      <span className={`wp-badge ${accepted ? 'wp-badge-pine' : 'wp-badge-ochre'}`}>
                        {accepted ? `已验 (${c.evidence.length})` : '待补证据'}
                      </span>
                    </div>
                    {c.evidence.map((ev) => (
                      <div key={ev.id} style={{ fontSize: 11.5, color: 'var(--ink-2)' }}>
                        • [{ev.source}] {ev.summary} {ev.evidenceRef ? <code>({ev.evidenceRef})</code> : null}
                      </div>
                    ))}
                  </div>
                );
              })}

              {task.status !== 'done' ? (
                <>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <select
                      value={selectedCriteriaId}
                      onChange={(e) => setSelectedCriteriaId(e.target.value)}
                      style={{ fontSize: 12 }}
                    >
                      <option value="">默认绑定首条标准</option>
                      {detail.criteria.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <input
                      style={{ flex: 1, minWidth: 150 }}
                      placeholder="补充文字验收证据..."
                      value={evidenceSummary}
                      onChange={(e) => setEvidenceSummary(e.target.value)}
                    />
                    <button
                      className="wp-btn wp-btn-sm"
                      disabled={!evidenceSummary.trim() || evidenceMut.isPending}
                      onClick={() => evidenceMut.mutate()}
                    >
                      登记证据
                    </button>
                    <label className="wp-btn wp-btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={13} /> 上传文件证据
                      <input
                        type="file"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleFileUpload(f);
                        }}
                      />
                    </label>
                  </div>

                  <textarea
                    rows={2}
                    placeholder="填写闭环总结 closureSummary（必填，闭环后自动触发经验沉淀）..."
                    value={closureSummary}
                    onChange={(e) => setClosureSummary(e.target.value)}
                  />
                  <button
                    className="wp-btn wp-btn-pine"
                    disabled={closureSummary.trim().length < 2 || closureMut.isPending}
                    onClick={() => closureMut.mutate()}
                  >
                    <CheckCircle2 size={15} /> 执行强闭环验收并置为 Done
                  </button>
                </>
              ) : (
                <div className="wp-badge wp-badge-pine" style={{ alignSelf: 'flex-start', padding: '5px 10px' }}>
                  已于 {task.completedAt?.slice(0, 16).replace('T', ' ')} 闭环：{task.closureSummary}
                </div>
              )}
            </div>
          </div>

          {/* Right: Artifacts, Conclusions, Jobs */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 14.5 }}>任务产物 ({detail.artifacts.length})</strong>
              {detail.artifacts.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无登记产物</div>
              ) : (
                detail.artifacts.map((art) => {
                  const isMedia = /\.(mp4|webm|mov|mp3|wav|m4a|png|jpg|jpeg|webp)$/i.test(art.vaultPath);
                  return (
                    <div key={art.id} className="wp-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div>
                          <strong style={{ fontSize: 13 }}>{art.title}</strong>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                            <code>{art.vaultPath}</code>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {!isMedia ? (
                            <button
                              className="wp-btn wp-btn-sm"
                              onClick={() => setSelectedArtifactPath(art.vaultPath)}
                            >
                              预览
                            </button>
                          ) : null}
                          {!art.archivedAssetId ? (
                            <button
                              className="wp-btn wp-btn-sm"
                              disabled={archiveMut.isPending}
                              onClick={() => archiveMut.mutate(art.id)}
                            >
                              <Archive size={12} /> 归档素材
                            </button>
                          ) : (
                            <span className="wp-badge wp-badge-pine">已归档</span>
                          )}
                        </div>
                      </div>
                      {isMedia && /\.(mp4|webm|mov)$/i.test(art.vaultPath) ? (
                        <video controls src={buildVaultStreamUrl(art.vaultPath)} style={{ width: '100%', borderRadius: 8 }} />
                      ) : null}
                    </div>
                  );
                })
              )}

              {selectedArtifactPath && artifactContent ? (
                <div className="wp-card-warm" style={{ marginTop: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <code style={{ fontSize: 11.5 }}>{selectedArtifactPath}</code>
                    <button className="wp-btn wp-btn-sm" onClick={() => setSelectedArtifactPath(null)}>
                      关闭预览
                    </button>
                  </div>
                  <MarkdownBlock content={artifactContent.content} compact />
                </div>
              ) : null}
            </div>

            <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 14.5 }}>💎 关键结论沉淀 ({(task.conclusionsJson || []).length})</strong>
              {(task.conclusionsJson || []).length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无关键结论</div>
              ) : (
                (task.conclusionsJson || []).map((c, idx) => (
                  <div key={idx} className="wp-card-warm" style={{ fontSize: 12.5 }}>
                    {c}
                  </div>
                ))
              )}
            </div>

            <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 14.5 }}>后台算力 Jobs ({detail.jobs.length})</strong>
              {detail.jobs.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无关联异步算力任务</div>
              ) : (
                detail.jobs.map((j) => (
                  <div key={j.id} className="wp-card-warm">
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                      <strong>{j.jobType}</strong>
                      <span className="wp-badge wp-badge-cobalt">{j.status} · {j.progress}%</span>
                    </div>
                    <div className="wp-progress-track" style={{ marginTop: 6 }}>
                      <div className="wp-progress-fill" style={{ width: `${j.progress}%` }} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
