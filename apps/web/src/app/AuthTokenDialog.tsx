import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { Dialog } from '../design-system';
import { useUiStore } from '../stores/ui-store';

/**
 * 仅为 WORKPLATFORM_AUTH_TOKEN 远程访问场景设置 Bearer Token。
 * 不做假多用户登录，也不在鉴权前修改任何全局工作目录。
 */
export function AuthTokenDialog() {
  const open = useUiStore((state) => state.authDialogOpen);
  const setOpen = useUiStore((state) => state.setAuthDialogOpen);
  const authToken = useUiStore((state) => state.authToken);
  const setAuthToken = useUiStore((state) => state.setAuthToken);
  const pushToast = useUiStore((state) => state.pushToast);
  const [draft, setDraft] = useState(authToken);

  useEffect(() => {
    if (open) setDraft(authToken);
  }, [open, authToken]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = draft.trim();
    setAuthToken(next);
    setOpen(false);
    pushToast({
      title: next ? '访问令牌已更新' : '访问令牌已清除',
      body: '实时连接将使用新令牌重新连接。',
      tone: 'info',
    });
  };

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="远程访问令牌"
      description="当 Core 开启 WORKPLATFORM_AUTH_TOKEN 时，用于本机之外的鉴权。本地回环访问请留空。"
      size="sm"
    >
      <form className="loop-form-grid" onSubmit={submit}>
        <label className="loop-field">
          <span className="loop-field__label">Bearer Token</span>
          <input
            type="password"
            className="loop-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="输入令牌（留空即清除）"
            autoComplete="off"
            data-autofocus
          />
          <span className="loop-field__hint">
            <KeyRound size={12} aria-hidden="true" /> 令牌只保存在当前浏览器本地。
          </span>
        </label>
        <div className="loop-actions">
          <button type="button" className="loop-btn loop-btn--ghost" onClick={() => setOpen(false)}>
            取消
          </button>
          <button type="submit" className="loop-btn loop-btn--primary">
            保存并重连
          </button>
        </div>
      </form>
    </Dialog>
  );
}
