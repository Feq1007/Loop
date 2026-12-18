import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Film, Plus, PlayCircle, Cpu } from 'lucide-react';
import { api } from '../../api/client';
import { useUiStore } from '../../stores/ui-store';

export default function VideoStudioHub() {
  const queryClient = useQueryClient();
  const navigateTask = useUiStore((s) => s.navigateTask);
  const pushToast = useUiStore((s) => s.pushToast);

  const [title, setTitle] = useState('');
  const [refUrl, setRefUrl] = useState('');

  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks', '03_视频制作'],
    queryFn: () => api.listTasks({ categoryDir: '03_视频制作' }),
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ['jobs'],
    queryFn: () => api.listJobs(),
  });

  const createVidMut = useMutation({
    mutationFn: async () => {
      const idea = await api.createIdea({
        title: title.trim(),
        goalNote: '通过视频工作台直接孵化',
        referenceUrl: refUrl.trim() || undefined,
      });
      return api.promoteTask(idea.id, {
        targetCategoryDir: '03_视频制作',
        expectedVersion: idea.version,
      });
    },
    onSuccess: (res) => {
      setTitle('');
      setRefUrl('');
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({
        title: `已启动视频筹备 ${res.promotedTask.displayCode}`,
        body: 'Outbox 已唤醒 video_prep_agent 执行拉片与选题筹备',
        tone: 'pine',
      });
      navigateTask(res.promotedTask.id);
    },
    onError: (err) => pushToast({ title: '立项失败', body: (err as Error).message, tone: 'terra' }),
  });

  const videoJobs = jobs.filter((j) => j.jobType.includes('video'));
  const activeCount = tasks.filter((t) => t.status === 'doing' || t.status === 'todo').length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="wp-grid-3">
        <div className="wp-kpi">
          <div className="wp-kpi-label">制作中视频项目</div>
          <div className="wp-kpi-val">{activeCount}</div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">已闭环成片</div>
          <div className="wp-kpi-val" style={{ color: 'var(--pine)' }}>{doneCount}</div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">本机拉片 / ASR 队列</div>
          <div className="wp-kpi-val">{videoJobs.length}</div>
        </div>
      </div>

      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5 }}>
          <Film size={15} color="var(--terra)" /> 一键视频立项（自动点火 video_prep_agent）
        </strong>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            style={{ flex: 2, minWidth: 200 }}
            placeholder="视频选题方向（如：CPU 流水线 3D 微缩科普）"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <input
            style={{ flex: 2, minWidth: 200 }}
            placeholder="参考片 URL（可选，自动触发 yt-dlp + ffmpeg + SenseVoice）"
            value={refUrl}
            onChange={(e) => setRefUrl(e.target.value)}
          />
          <button
            className="wp-btn wp-btn-primary"
            disabled={!title.trim() || createVidMut.isPending}
            onClick={() => createVidMut.mutate()}
          >
            <Plus size={14} /> 立项并筹备
          </button>
        </div>
      </div>

      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ fontSize: 14.5 }}>视频制作项目列表 ({tasks.length})</strong>
        {tasks.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无视频制作项目</div>
        ) : (
          tasks.map((t) => (
            <div
              key={t.id}
              className="wp-row wp-row-clickable"
              onClick={() => navigateTask(t.id)}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="wp-badge wp-badge-terra">{t.displayCode}</span>
                  <strong>{t.title}</strong>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  {t.progress || t.goalNote || '点击进入拉片关键帧、ASR 逐字稿与分镜剧本工作区'}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className={`wp-badge ${t.status === 'done' ? 'wp-badge-pine' : 'wp-badge-cobalt'}`}>
                  {t.status}
                </span>
                <PlayCircle size={16} color="var(--terra)" />
              </div>
            </div>
          ))
        )}
      </div>

      {videoJobs.length > 0 ? (
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
            <Cpu size={14} color="var(--cobalt)" /> 拉片算力历史
          </strong>
          {videoJobs.slice(0, 6).map((j) => (
            <div key={j.id} className="wp-card-warm">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                <span>{j.jobType} ({j.id.slice(-8)})</span>
                <span className="wp-badge wp-badge-cobalt">{j.status} {j.progress}%</span>
              </div>
              <div className="wp-progress-track" style={{ marginTop: 5 }}>
                <div className="wp-progress-fill" style={{ width: `${j.progress}%` }} />
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
