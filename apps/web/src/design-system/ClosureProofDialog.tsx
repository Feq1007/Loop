import { useEffect, useId, useState, type FormEvent } from 'react';
import { Check, FileText, Link2, Paperclip } from 'lucide-react';
import { CLOSURE_TYPES, type ClosureType } from '@workplatform/shared';
import { Dialog } from './Dialog';

export interface ClosureProofDraft {
  closureType: ClosureType;
  summary: string;
  evidenceRef?: string;
}

interface ClosureProofDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (draft: ClosureProofDraft) => void | Promise<void>;
  defaultType?: ClosureType;
}

const LABELS: Record<ClosureType, string> = {
  check: '勾选确认',
  file: '文件产物',
  link: '链接证据',
  note: '文字说明',
};

const HINTS: Record<ClosureType, string> = {
  check: '说明已经完成并核对了什么',
  file: '指向任务产物或本地文件',
  link: '提供可验证的外部链接',
  note: '留下一段可复盘的结论',
};

function ProofIcon({ type }: { type: ClosureType }) {
  if (type === 'file') return <Paperclip size={16} aria-hidden="true" />;
  if (type === 'link') return <Link2 size={16} aria-hidden="true" />;
  if (type === 'note') return <FileText size={16} aria-hidden="true" />;
  return <Check size={16} aria-hidden="true" />;
}

export function ClosureProofDialog({
  open,
  onClose,
  onSubmit,
  defaultType = 'check',
}: ClosureProofDialogProps) {
  const errorId = useId();
  const [closureType, setClosureType] = useState<ClosureType>(defaultType);
  const [summary, setSummary] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setClosureType(defaultType);
    setSummary('');
    setEvidenceRef('');
    setError(null);
    setSubmitting(false);
  }, [open, defaultType]);

  const requiresRef = closureType === 'file' || closureType === 'link';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedSummary = summary.trim();
    const trimmedRef = evidenceRef.trim();
    if (!trimmedSummary) {
      setError('请填写闭环说明');
      return;
    }
    if (requiresRef && !trimmedRef) {
      setError('请填写文件路径或链接');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        closureType,
        summary: trimmedSummary,
        evidenceRef: trimmedRef || undefined,
      });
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
      title="提交闭环证明"
      description="用最小但可验证的证据，给这件事一个清楚的完成态。"
      size="md"
      dismissible={!submitting}
    >
      <form className="loop-form-grid" onSubmit={handleSubmit}>
        <div className="loop-field">
          <span className="loop-field__label" id={`${errorId}-proof-label`}>
            证明方式
          </span>
          <div className="loop-proof-options" role="group" aria-labelledby={`${errorId}-proof-label`}>
            {CLOSURE_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                className="loop-proof-option"
                aria-pressed={closureType === type}
                onClick={() => {
                  setClosureType(type);
                  setError(null);
                }}
              >
                <ProofIcon type={type} />
                <span>{LABELS[type]}</span>
              </button>
            ))}
          </div>
          <span className="loop-field__hint">{HINTS[closureType]}</span>
        </div>

        {requiresRef ? (
          <label className="loop-field">
            <span className="loop-field__label">{closureType === 'file' ? '文件路径' : '链接地址'}</span>
            <input
              className="loop-input"
              value={evidenceRef}
              onChange={(event) => {
                setEvidenceRef(event.target.value);
                setError(null);
              }}
              placeholder={closureType === 'file' ? '例如：artifacts/demo.mp4' : 'https://…'}
              aria-invalid={error ? true : undefined}
            />
          </label>
        ) : null}

        <label className="loop-field">
          <span className="loop-field__label">闭环说明</span>
          <textarea
            className="loop-textarea"
            value={summary}
            onChange={(event) => {
              setSummary(event.target.value);
              setError(null);
            }}
            placeholder="写清楚做完了什么，以及如何验证"
            rows={4}
            maxLength={2000}
            aria-invalid={error ? true : undefined}
            data-autofocus
          />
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
            {submitting ? '提交中…' : '提交证明'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
