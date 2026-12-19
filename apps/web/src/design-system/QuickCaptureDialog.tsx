import { useEffect, useId, useState, type FormEvent } from 'react';
import { Dialog } from './Dialog';

export interface QuickCaptureDraft {
  title: string;
  note: string;
  tags: string[];
}

interface QuickCaptureDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (draft: QuickCaptureDraft) => void | Promise<void>;
}

function parseTags(input: string): string[] {
  const seen = new Set<string>();
  for (const raw of input.split(/[,，\s]+/)) {
    const tag = raw.trim();
    if (tag) seen.add(tag);
  }
  return Array.from(seen);
}

export function QuickCaptureDialog({ open, onClose, onSubmit }: QuickCaptureDialogProps) {
  const errorId = useId();
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [tags, setTags] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setNote('');
    setTags('');
    setError(null);
    setSubmitting(false);
  }, [open]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('请填写标题');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ title: trimmed, note: note.trim(), tags: parseTags(tags) });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="快速记录"
      description="先记下闪念，稍后在「探索与设计」里澄清、立项或转为任务。"
      size="md"
      dismissible={!submitting}
    >
      <form className="loop-form-grid" onSubmit={handleSubmit}>
        <label className="loop-field">
          <span className="loop-field__label">标题</span>
          <input
            className="loop-input"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setError(null);
            }}
            placeholder="一句话说清楚你要记什么"
            maxLength={160}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            data-autofocus
          />
        </label>

        <label className="loop-field">
          <span className="loop-field__label">补充说明</span>
          <textarea
            className="loop-textarea"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="可选的上下文、问题或下一步"
            rows={4}
            maxLength={2000}
          />
        </label>

        <label className="loop-field">
          <span className="loop-field__label">标签</span>
          <input
            className="loop-input"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="用逗号或空格分隔"
          />
          <span className="loop-field__hint">例如：灵感 视频 待验证</span>
        </label>

        {error ? (
          <p id={errorId} className="loop-field__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="loop-actions">
          <button
            type="button"
            className="loop-btn loop-btn--ghost"
            onClick={onClose}
            disabled={submitting}
          >
            取消
          </button>
          <button type="submit" className="loop-btn loop-btn--primary" disabled={submitting}>
            {submitting ? '提交中…' : '记下来'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
