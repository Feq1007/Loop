import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, FolderRoot, Save } from 'lucide-react';
import type { LauncherAppId, McpWriteMode } from '@workplatform/shared';
import { api } from '../api/client';
import { SegmentedControl, SelectMenu } from '../design-system';
import { copyTextToClipboard } from '../lib/export-download';
import { errorMessage } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import '../pages/explore-launcher.css';

const MCP_ADD_CMD =
  'agy mcp add workplatform node D:\\WorkPlatform\\apps\\server\\src\\mcp\\stdio-bridge.mjs';

export function WorkspaceLauncherPrefsCard() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);

  const prefsQuery = useQuery({
    queryKey: ['launcher-prefs'],
    queryFn: api.getLauncherPrefs,
  });
  const appsQuery = useQuery({
    queryKey: ['launcher-apps'],
    queryFn: api.listLauncherApps,
  });

  const [workspaceRoot, setWorkspaceRoot] = useState('');
  const [resourceHubRoot, setResourceHubRoot] = useState('');
  const [defaultLauncher, setDefaultLauncher] = useState<LauncherAppId>('agy_terminal');
  const [mcpWriteMode, setMcpWriteMode] = useState<McpWriteMode>('interactive_direct');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!prefsQuery.data) return;
    setWorkspaceRoot(prefsQuery.data.workspaceRoot ?? '');
    setResourceHubRoot(prefsQuery.data.resourceHubRoot ?? '');
    setDefaultLauncher(prefsQuery.data.defaultLauncher);
    setMcpWriteMode(prefsQuery.data.mcpWriteMode);
  }, [prefsQuery.data]);

  const apps = appsQuery.data ?? [];

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const updated = await api.updateLauncherPrefs({
        workspaceRoot: workspaceRoot.trim() || null,
        resourceHubRoot: resourceHubRoot.trim() || null,
        defaultLauncher,
        mcpWriteMode,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['launcher-prefs'] }),
        queryClient.invalidateQueries({ queryKey: ['explore-workspaces'] }),
        queryClient.invalidateQueries({ queryKey: ['hub-assets'] }),
        queryClient.invalidateQueries({ queryKey: ['hub-tools'] }),
        queryClient.invalidateQueries({ queryKey: ['hub-skills'] }),
      ]);
      pushToast({
        title: '启动器与目录规则已保存',
        body: `工作区：${updated.effectiveWorkspaceRoot} · 资源中心：${updated.effectiveResourceHubRoot}`,
        tone: 'ok',
      });
    } catch (err) {
      pushToast({ title: '保存失败', body: errorMessage(err), tone: 'err' });
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    try {
      await copyTextToClipboard(MCP_ADD_CMD);
      setCopied(true);
      pushToast({ title: '已复制 MCP 注册命令', body: MCP_ADD_CMD, tone: 'ok' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      pushToast({ title: '复制失败', body: errorMessage(err), tone: 'err' });
    }
  };

  return (
    <article className="loop-card loop-section-card wl-prefs">
      <header className="loop-section__head">
        <div>
          <span className="loop-eyebrow">
            <FolderRoot size={12} aria-hidden="true" style={{ marginRight: 4, verticalAlign: 'middle' }} />
            AI Coding APP & Workspaces
          </span>
          <h2>外部 AI 启动器与目标目录规则</h2>
        </div>
        <button
          type="button"
          className="loop-btn loop-btn--primary loop-btn--sm"
          onClick={() => void handleSave()}
          disabled={saving}
        >
          <Save size={13} aria-hidden="true" />
          {saving ? '保存中…' : '保存设置'}
        </button>
      </header>

      <div className="loop-field">
        <span className="loop-field__label">工作区根目录（留空使用默认 Vault）</span>
        <div className="wl-prefs__root">
          <input
            type="text"
            className="exl-input"
            value={workspaceRoot}
            onChange={(e) => setWorkspaceRoot(e.target.value)}
            placeholder={prefsQuery.data?.effectiveWorkspaceRoot || '例如：D:\\MyGoals'}
            aria-label="工作区根目录"
          />
        </div>
        <p className="wl-prefs__hint">
          当前生效根目录：<code>{prefsQuery.data?.effectiveWorkspaceRoot || '读取中…'}</code>
          （规则目录在 <code>01_idea记录</code> ～ <code>09_其他</code>，探索临时目录在 <code>_explore_tmp/</code>，目标专属目录在 <code>goals/</code>）
        </p>
      </div>

      <div className="loop-field">
        <span className="loop-field__label">资源中心根目录（10_工具目录 / 11_素材中心 / 12_技能中心，留空跟随工作区根目录）</span>
        <div className="wl-prefs__root">
          <input
            type="text"
            className="exl-input"
            value={resourceHubRoot}
            onChange={(e) => setResourceHubRoot(e.target.value)}
            placeholder={prefsQuery.data?.effectiveResourceHubRoot || '例如：D:\\1.workplatform'}
            aria-label="资源中心根目录"
          />
        </div>
        <p className="wl-prefs__hint">
          当前资源中心生效目录：<code>{prefsQuery.data?.effectiveResourceHubRoot || '读取中…'}</code>
        </p>
      </div>

      <div className="wl-prefs__row">
        <div className="loop-field">
          <span className="loop-field__label">默认启动的 AI Coding APP</span>
          <SelectMenu
            variant="field"
            ariaLabel="默认启动的 AI Coding APP"
            value={defaultLauncher}
            onChange={(val) => setDefaultLauncher(val as LauncherAppId)}
            options={
              apps.length > 0
                ? apps.map((app) => ({
                    value: app.id,
                    label: `${app.name}${app.available ? ' · 可用' : ' · 未检测到'}`,
                    description: app.executablePath || app.description,
                  }))
                : [{ value: 'agy_terminal', label: 'Antigravity CLI (agy)' }]
            }
          />
        </div>
        <div className="loop-field">
          <span className="loop-field__label">外部交互式 MCP 写入权限</span>
          <SegmentedControl
            ariaLabel="外部交互式 MCP 写入权限"
            value={mcpWriteMode}
            onChange={(val) => setMcpWriteMode(val)}
            options={[
              ['interactive_direct', '交互直写（推荐）'],
              ['proposal_gate', '全量走审批提案'],
            ]}
          />
        </div>
      </div>

      <div className="wl-prefs__cmd">
        <span>{MCP_ADD_CMD}</span>
        <button
          type="button"
          className="loop-btn loop-btn--ghost loop-btn--sm"
          onClick={() => void handleCopy()}
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          {copied ? '已复制' : '复制命令'}
        </button>
      </div>
      <p className="wl-prefs__hint">
        每次点击「探索」或「继续会话」都会自动在目标目录写入 <code>.mcp.json</code>（零密钥）与对应 Skill；执行上方命令一次即可让终端全局使用 WorkPlatform MCP。
      </p>
    </article>
  );
}
