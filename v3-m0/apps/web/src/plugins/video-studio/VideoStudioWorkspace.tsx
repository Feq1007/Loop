import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Film, Save, Cpu, FileText } from 'lucide-react';
import { api, buildVaultStreamUrl } from '../../api/client';
import { useUiStore } from '../../stores/ui-store';
import type { TaskDetailPayload } from '../../types/api';
import { MarkdownBlock } from '../../components/MarkdownBlock';

export default function VideoStudioWorkspace({ detail }: { detail: TaskDetailPayload }) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const studio = detail.studioState || {};
  const scriptArtifact = detail.artifacts.find(
    (a) => a.artifactType.includes('script') || a.vaultPath.endsWith('.md')
  );
  const videoArtifact = detail.artifacts.find((a) => /\.(mp4|webm|mov)$/i.test(a.vaultPath));

  const [refUrl, setRefUrl] = useState(detail.task.referencesJson?.[0]?.url || '');
  const [scriptText, setScriptText] = useState('');

  const { data: loadedScript } = useQuery({
    queryKey: ['vault-file', scriptArtifact?.vaultPath],
    queryFn: () => api.readVaultFile(scriptArtifact!.vaultPath),
    enabled: Boolean(scriptArtifact?.vaultPath),
  });

  useEffect(() => {
    if (loadedScript?.content !== undefined) {
      setScriptText(loadedScript.content);
    }
  }, [loadedScript?.content]);

  const breakdownMut = useMutation({
    mutationFn: () => api.triggerVideoBreakdown(detail.task.id, refUrl.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', detail.task.id] });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      pushToast({ title: '已提交本机拉片 + SenseVoice ASR 算力任务', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '提交拉片失败', body: (err as Error).message, tone: 'terra' }),
  });

  const saveScriptMut = useMutation({
    mutationFn: () =>
      api.saveMarkdownArtifact(detail.task.id, {
        relFileName: scriptArtifact
          ? scriptArtifact.vaultPath.replace(`${detail.task.vaultPath}/`, '')
          : '01_文案脚本/分镜剧本.md',
        title: scriptArtifact?.title || '分镜剧本终稿',
        content: scriptText,
        artifactType: 'script_markdown',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', detail.task.id] });
      pushToast({ title: '分镜剧本已保存至 Vault', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '保存失败', body: (err as Error).message, tone: 'terra' }),
  });

  const keyframes: string[] = Array.isArray(studio.keyframes) ? studio.keyframes : [];
  const transcript = String(studio.asrTranscript || studio.transcript || '');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Breakdown Trigger & Video Player */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5 }}>
          <Film size={15} color="var(--terra)" /> 参考片拉片 & Range 206 流媒体预览
        </strong>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            style={{ flex: 1 }}
            placeholder="参考视频 URL（用于 yt-dlp 下载 + ffmpeg 抽帧 + SenseVoice CLI 转写）"
            value={refUrl}
            onChange={(e) => setRefUrl(e.target.value)}
          />
          <button
            className="wp-btn wp-btn-primary"
            disabled={breakdownMut.isPending}
            onClick={() => breakdownMut.mutate()}
          >
            <Cpu size={14} /> 启动异步拉片
          </button>
        </div>

        {videoArtifact ? (
          <video
            controls
            src={buildVaultStreamUrl(videoArtifact.vaultPath)}
            style={{ width: '100%', maxHeight: 340, borderRadius: 10, background: '#000' }}
          />
        ) : null}

        {keyframes.length > 0 ? (
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
              抽帧关键帧网格 ({keyframes.length})
            </div>
            <div className="wp-grid-4">
              {keyframes.map((kf, idx) => (
                <img
                  key={idx}
                  src={buildVaultStreamUrl(kf)}
                  alt={`frame-${idx}`}
                  style={{ width: '100%', borderRadius: 8, border: '1px solid var(--border)' }}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Split Pane: ASR Transcript vs Script Editor */}
      <div className="wp-grid-2">
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ fontSize: 14 }}>ASR 逐字稿与镜头节奏结构（studio.json）</strong>
          {transcript ? (
            <pre className="wp-code" style={{ maxHeight: 360 }}>
              {transcript}
            </pre>
          ) : (
            <div className="wp-card-warm" style={{ fontSize: 12.5, color: 'var(--ink-2)' }}>
              {Object.keys(studio).length > 0 ? (
                <pre className="wp-code" style={{ fontSize: 11.5 }}>
                  {JSON.stringify(studio, null, 2)}
                </pre>
              ) : (
                '暂无拉片结构数据。可在上方触发异步拉片，或等待 video_prep_agent 回写 studio_state。'
              )}
            </div>
          )}
        </div>

        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
              <FileText size={14} color="var(--pine)" /> 分镜剧本编辑器
            </strong>
            <button
              className="wp-btn wp-btn-pine wp-btn-sm"
              disabled={saveScriptMut.isPending}
              onClick={() => saveScriptMut.mutate()}
            >
              <Save size={13} /> 保存至 Vault
            </button>
          </div>
          <textarea
            rows={12}
            placeholder="# 00:00 开场 Hook&#10;在这里编写或修订 AI 生成的时间轴分镜剧本..."
            value={scriptText}
            onChange={(e) => setScriptText(e.target.value)}
            style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
          />
          {scriptText ? (
            <div className="wp-card-warm">
              <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginBottom: 4 }}>实时排版预览</div>
              <MarkdownBlock content={scriptText} compact />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
