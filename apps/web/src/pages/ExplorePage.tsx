import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Target,
} from 'lucide-react';
import type { ExploreWorkspaceItem, LauncherAppId } from '@workplatform/shared';
import { api } from '../api/client';
import { Dialog, SelectMenu } from '../design-system';
import { errorMessage, formatDateTime } from '../lib/format';
import { copyTextToClipboard } from '../lib/export-download';
import { useUiStore } from '../stores/ui-store';
import './explore-launcher.css';

const MCP_ADD_CMD =
  'agy mcp add workplatform node D:\\WorkPlatform\\apps\\server\\src\\mcp\\stdio-bridge.mjs';

export function ExplorePage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const setActiveGoalId = useUiStore((state) => state.setActiveGoalId);

  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState('');
  const [launcherOverride, setLauncherOverride] = useState<LauncherAppId | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Rule-based 1-click workspace creation
  const [ruleCategoryDir, setRuleCategoryDir] = useState('05_开发计划');
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleParentDir, setRuleParentDir] = useState('');
  const [ruleNote, setRuleNote] = useState('');
  const [ruleCreateGoal, setRuleCreateGoal] = useState(true);
  const [ruleAutoLaunch, setRuleAutoLaunch] = useState(true);
  const [creatingRuleWs, setCreatingRuleWs] = useState(false);

  // Convert existing flash idea to rule-based directory
  const [promoteIdea, setPromoteIdea] = useState<ExploreWorkspaceItem | null>(null);
  const [promoteCatDir, setPromoteCatDir] = useState('05_开发计划');
  const [promoteParentDir, setPromoteParentDir] = useState('');
  const [promoteAutoLaunch, setPromoteAutoLaunch] = useState(true);

  const rulesQuery = useQuery({
    queryKey: ['workspace-category-rules'],
    queryFn: api.listWorkspaceCategoryRules,
    staleTime: 60_000,
  });
  const appsQuery = useQuery({
    queryKey: ['launcher-apps'],
    queryFn: api.listLauncherApps,
    staleTime: 60_000,
  });
  const prefsQuery = useQuery({
    queryKey: ['launcher-prefs'],
    queryFn: api.getLauncherPrefs,
    staleTime: 30_000,
  });
  const workspacesQuery = useQuery({
    queryKey: ['explore-workspaces'],
    queryFn: api.listExploreWorkspaces,
    refetchInterval: 20_000,
  });
  const goalsQuery = useQuery({
    queryKey: ['goals'],
    queryFn: api.listGoals,
    staleTime: 20_000,
  });

  const apps = appsQuery.data ?? [];
  const rules = rulesQuery.data ?? [];
  const activeRule = useMemo(
    () => rules.find((r) => r.dir === ruleCategoryDir) ?? rules[0] ?? null,
    [rules, ruleCategoryDir]
  );
  const selectedLauncher: LauncherAppId =
    launcherOverride ?? prefsQuery.data?.defaultLauncher ?? 'agy_terminal';
  const ideas = workspacesQuery.data ?? [];
  const goals = goalsQuery.data ?? [];

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of ideas) {
      for (const tag of item.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [ideas]);

  const filteredIdeas = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return ideas.filter((item) => {
      if (selectedTag && !item.tags.includes(selectedTag)) return false;
      if (!needle) return true;
      return `${item.title} ${item.goalNote ?? ''} ${item.tags.join(' ')} ${item.displayCode}`
        .toLowerCase()
        .includes(needle);
    });
  }, [ideas, search, selectedTag]);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['explore-workspaces'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['user-live-brief'] }),
      queryClient.invalidateQueries({ queryKey: ['global-search'] }),
    ]);
  };

  const handleQuickIdea = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title || creating) return;
    setCreating(true);
    try {
      await api.createIdeaTask({
        title,
        referenceUrl: newUrl.trim() || undefined,
      });
      setNewTitle('');
      setNewUrl('');
      await invalidateAll();
      pushToast({ title: '闪念已记录', body: title, tone: 'ok' });
    } catch (err) {
      pushToast({ title: '记录闪念失败', body: errorMessage(err), tone: 'err' });
    } finally {
      setCreating(false);
    }
  };

  const handleCreateRuleWorkspace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = ruleTitle.trim();
    if (!title || creatingRuleWs) return;
    setCreatingRuleWs(true);
    try {
      const res = await api.createWorkspaceByRule({
        categoryDir: ruleCategoryDir,
        title,
        parentDir: ruleParentDir.trim() || undefined,
        goalNote: ruleNote.trim() || undefined,
        createGoal: ruleCreateGoal,
        launcher: selectedLauncher,
        autoLaunch: ruleAutoLaunch,
      });
      setRuleTitle('');
      setRuleParentDir('');
      setRuleNote('');
      await invalidateAll();
      pushToast({
        title: res.launched ? `已建目录并拉起 ${res.launcher}` : '已按规则创建工作目录',
        body: `${res.displayCode} · ${res.relativePath}`,
        tone: 'ok',
        durationMs: 6000,
      });
    } catch (err) {
      pushToast({ title: '按规则创建目录失败', body: errorMessage(err), tone: 'err' });
    } finally {
      setCreatingRuleWs(false);
    }
  };

  const handlePromoteIdeaByRule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!promoteIdea || creatingRuleWs) return;
    setCreatingRuleWs(true);
    try {
      const res = await api.createWorkspaceByRule({
        categoryDir: promoteCatDir,
        title: promoteIdea.title,
        parentDir: promoteParentDir.trim() || undefined,
        goalNote: promoteIdea.goalNote ?? undefined,
        tags: promoteIdea.tags.length > 0 ? promoteIdea.tags : undefined,
        ideaTaskId: promoteIdea.ideaTaskId,
        createGoal: promoteCatDir !== '01_idea记录',
        launcher: selectedLauncher,
        autoLaunch: promoteAutoLaunch,
      });
      setPromoteIdea(null);
      setPromoteParentDir('');
      await invalidateAll();
      pushToast({
        title: res.launched ? `已转规则目录并拉起 ${res.launcher}` : '闪念已按规则转为工作目录',
        body: `${res.displayCode} · ${res.relativePath}`,
        tone: 'ok',
        durationMs: 6000,
      });
    } catch (err) {
      pushToast({ title: '转化失败', body: errorMessage(err), tone: 'err' });
    } finally {
      setCreatingRuleWs(false);
    }
  };

  const handleExploreInApp = async (ideaTaskId: string, launcher?: LauncherAppId) => {
    const key = `explore:${ideaTaskId}:${launcher ?? selectedLauncher}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const res = await api.prepareExploreWorkspace({
        ideaTaskId,
        launcher: launcher ?? selectedLauncher,
        autoLaunch: true,
      });
      await invalidateAll();
      await copyTextToClipboard(res.launchPrompt).catch(() => {});
      pushToast({
        title: `已拉起 ${res.launcher}`,
        body: `临时目录：${res.relativePath}（启动提示词已同步复制备用）`,
        tone: 'ok',
        durationMs: 6000,
      });
    } catch (err) {
      pushToast({
        title: '拉起 AI Coding APP 失败',
        body: errorMessage(err),
        tone: 'err',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenGoal = async (
    goalId: string,
    opts: { launcher?: LauncherAppId; newSession?: boolean }
  ) => {
    const key = `goal:${goalId}:${opts.launcher ?? selectedLauncher}:${String(opts.newSession)}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const res = await api.launchWorkspace({
        targetType: 'goal',
        targetId: goalId,
        launcher: opts.launcher ?? selectedLauncher,
        newSession: opts.newSession,
      });
      await invalidateAll();
      pushToast({
        title: opts.launcher === 'explorer' ? '已打开目标目录' : opts.newSession ? '已新开目标会话' : '已继续目标会话',
        body: res.relativePath,
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: '打开目标目录失败',
        body: errorMessage(err),
        tone: 'err',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDismiss = async (ideaTaskId: string, title: string) => {
    if (busyKey) return;
    setBusyKey(`dismiss:${ideaTaskId}`);
    try {
      await api.updateTask(ideaTaskId, { status: 'canceled' });
      await invalidateAll();
      pushToast({ title: '已收起闪念', body: title, tone: 'info' });
    } catch (err) {
      pushToast({ title: '收起失败', body: errorMessage(err), tone: 'err' });
    } finally {
      setBusyKey(null);
    }
  };

  const copyMcpAdd = async () => {
    try {
      await copyTextToClipboard(MCP_ADD_CMD);
      setCopiedCmd(true);
      pushToast({ title: '已复制 MCP 注册命令', body: MCP_ADD_CMD, tone: 'ok' });
      window.setTimeout(() => setCopiedCmd(false), 2000);
    } catch (err) {
      pushToast({ title: '复制失败', body: errorMessage(err), tone: 'err' });
    }
  };

  return (
    <section className="page hub-page exl-page" data-page="explore">
      <header className="exl-head">
        <div>
          <p className="eyebrow">01 闪念与探索启动台 · 外部 AI Coding APP 执行</p>
          <h1 className="h1">
            把闪念一键送进 <em className="hl">临时探索目录</em>
          </h1>
          <div className="exl-guide">
            <span>① 记下闪念</span>
            <span>→</span>
            <span>② 一键拉起 AI App（自动加载 Skill + 画像）</span>
            <span>→</span>
            <span>③ 聊完调 MCP 立项并迁移至目标专属目录</span>
          </div>
        </div>
        <div className="exl-head__controls">
          <div style={{ minWidth: 210 }}>
            <SelectMenu
              variant="field"
              ariaLabel="选择启动的 AI Coding APP"
              value={selectedLauncher}
              onChange={(val) => setLauncherOverride(val as LauncherAppId)}
              options={
                apps.length > 0
                  ? apps.map((app) => ({
                      value: app.id,
                      label: `${app.name}${app.available ? '' : '（未检测到）'}`,
                      description: app.description,
                      disabled: !app.available,
                    }))
                  : [{ value: 'agy_terminal', label: 'Antigravity CLI (agy)' }]
              }
            />
          </div>
          <button
            type="button"
            className="loop-btn loop-btn--ghost loop-btn--sm"
            onClick={() => void copyMcpAdd()}
          >
            {copiedCmd ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
            {copiedCmd ? '已复制命令' : '复制 MCP 命令'}
          </button>
          <button
            type="button"
            className="loop-btn loop-btn--ghost loop-btn--sm"
            onClick={() => void invalidateAll()}
          >
            <RefreshCw size={13} aria-hidden="true" />
            刷新
          </button>
        </div>
      </header>

      <form className="exl-quick-bar" onSubmit={(e) => void handleQuickIdea(e)}>
        <input
          type="text"
          className="exl-input exl-quick-bar__title"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="记录一条新闪念（回车保存至 01_idea记录）…"
          aria-label="记录新闪念"
          maxLength={160}
        />
        <input
          type="text"
          className="exl-input exl-quick-bar__url"
          value={newUrl}
          onChange={(e) => setNewUrl(e.target.value)}
          placeholder="可选：相关链接（探索时写入 BRIEF.md）"
          aria-label="相关链接"
        />
        <button
          type="submit"
          className="loop-btn loop-btn--primary"
          disabled={creating || !newTitle.trim()}
        >
          <Plus size={14} aria-hidden="true" />
          {creating ? '保存中…' : '记下闪念'}
        </button>
      </form>

      <form className="exl-rule-box" onSubmit={(e) => void handleCreateRuleWorkspace(e)}>
        <div className="exl-rule-box__row">
          <div style={{ minWidth: 190 }}>
            <SelectMenu
              variant="field"
              ariaLabel="选择规则分类目录"
              value={ruleCategoryDir}
              onChange={(val) => setRuleCategoryDir(val)}
              options={
                rules.length > 0
                  ? rules.map((r) => ({
                      value: r.dir,
                      label: `${r.dir} (${r.prefix})`,
                      description: r.subfolders.join(' / '),
                    }))
                  : [{ value: '05_开发计划', label: '05_开发计划 (DEV)' }]
              }
            />
          </div>
          <input
            type="text"
            className="exl-input exl-quick-bar__title"
            value={ruleTitle}
            onChange={(e) => setRuleTitle(e.target.value)}
            placeholder="按规则一键创建工作目录（如：字幕提取工具 / 某选题视频）…"
            aria-label="规则工作目录标题"
            maxLength={160}
          />
          <input
            type="text"
            className="exl-input"
            style={{ width: 170 }}
            value={ruleParentDir}
            onChange={(e) => setRuleParentDir(e.target.value)}
            placeholder="可选：合集/父目录"
            aria-label="可选合集目录"
          />
          <button
            type="submit"
            className="loop-btn loop-btn--primary"
            disabled={creatingRuleWs || !ruleTitle.trim()}
          >
            <FolderPlus size={14} aria-hidden="true" />
            {creatingRuleWs ? '创建中…' : '一键按规则建目录'}
          </button>
        </div>
        <div className="exl-rule-box__row">
          <input
            type="text"
            className="exl-input"
            style={{ flex: '1 1 260px' }}
            value={ruleNote}
            onChange={(e) => setRuleNote(e.target.value)}
            placeholder="可选：目标说明（自动写入目录 README.md 与 CONTEXT.md）"
            aria-label="工作目录目标说明"
          />
          <label className="exl-rule-check">
            <input
              type="checkbox"
              checked={ruleCreateGoal}
              onChange={(e) => setRuleCreateGoal(e.target.checked)}
            />
            同步建立目标
          </label>
          <label className="exl-rule-check">
            <input
              type="checkbox"
              checked={ruleAutoLaunch}
              onChange={(e) => setRuleAutoLaunch(e.target.checked)}
            />
            建完直接用当前 App 打开
          </label>
        </div>
        {activeRule ? (
          <div className="exl-rule-box__preview">
            <span>规则模板：</span>
            <code>
              {activeRule.dir}/{ruleParentDir.trim() ? `${ruleParentDir.trim()}/` : ''}
              {activeRule.prefix}-YYYYMM-NN_{ruleTitle.trim() || '标题'}
            </code>
            <span>子目录：</span>
            {activeRule.subfolders.map((sub) => (
              <code key={sub}>{sub}</code>
            ))}
          </div>
        ) : null}
      </form>

      <div className="exl-toolbar">
        <div className="exl-tags" role="group" aria-label="按标签筛选闪念">
          <button
            type="button"
            className={`loop-chip ${selectedTag === '' ? 'is-active' : ''}`}
            onClick={() => setSelectedTag('')}
          >
            全部 ({ideas.length})
          </button>
          {allTags.map(([tag, count]) => (
            <button
              key={tag}
              type="button"
              className={`loop-chip ${selectedTag === tag ? 'is-active' : ''}`}
              onClick={() => setSelectedTag((cur) => (cur === tag ? '' : tag))}
            >
              #{tag} ({count})
            </button>
          ))}
        </div>
        <div className="exec-search-box" style={{ minWidth: 190, maxWidth: 260 }}>
          <Search size={14} aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索闪念…"
            aria-label="搜索闪念"
          />
        </div>
      </div>

      {workspacesQuery.isError ? (
        <p className="hub-error-line" role="alert">
          读取探索工作区失败：{errorMessage(workspacesQuery.error)}
        </p>
      ) : workspacesQuery.isPending ? (
        <div className="exl-empty">正在读取闪念与临时目录状态…</div>
      ) : filteredIdeas.length === 0 ? (
        <div className="exl-empty">
          {ideas.length === 0
            ? '收集箱目前是空的。先在上方记一条闪念，再点「在 AI App 中探索」。'
            : '没有匹配的闪念，试试清空搜索或切换标签。'}
        </div>
      ) : (
        <div className="exl-grid">
          {filteredIdeas.map((item) => (
            <article key={item.ideaTaskId} className="exl-card">
              <div className="exl-card__top">
                <span>
                  {item.displayCode} · {formatDateTime(item.updatedAt)}
                </span>
                {item.fileCount > 0 ? (
                  <span className="loop-pill loop-pill--info">{item.fileCount} 个文件</span>
                ) : null}
              </div>
              <h3 className="exl-card__title">{item.title}</h3>
              {item.goalNote ? <p className="exl-card__note">{item.goalNote}</p> : null}
              {item.tags.length > 0 ? (
                <div className="exl-tags">
                  {item.tags.slice(0, 4).map((tag) => (
                    <span key={tag} className="loop-tag">
                      #{tag}
                    </span>
                  ))}
                </div>
              ) : null}
              {item.relativeExploreDir ? (
                <div className="exl-card__path">
                  <FolderOpen size={12} aria-hidden="true" />
                  <span>{item.relativeExploreDir}</span>
                </div>
              ) : null}
              <div className="exl-card__actions">
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  disabled={Boolean(busyKey)}
                  onClick={() => void handleDismiss(item.ideaTaskId, item.title)}
                >
                  <Archive size={13} aria-hidden="true" />
                  收起
                </button>
                {item.exploreDir ? (
                  <button
                    type="button"
                    className="loop-btn loop-btn--ghost loop-btn--sm"
                    disabled={Boolean(busyKey)}
                    onClick={() => void handleExploreInApp(item.ideaTaskId, 'explorer')}
                  >
                    <FolderOpen size={13} aria-hidden="true" />
                    打开目录
                  </button>
                ) : null}
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  disabled={Boolean(busyKey)}
                  onClick={() => setPromoteIdea(item)}
                >
                  <FolderPlus size={13} aria-hidden="true" />
                  按规则建目录
                </button>
                <button
                  type="button"
                  className="loop-btn loop-btn--primary loop-btn--sm"
                  disabled={Boolean(busyKey)}
                  onClick={() => void handleExploreInApp(item.ideaTaskId)}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  {busyKey === `explore:${item.ideaTaskId}:${selectedLauncher}`
                    ? '拉起中…'
                    : '在 AI App 中探索'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <section className="exl-section" aria-labelledby="exl-goals-title">
        <header className="exl-section__head">
          <div>
            <p className="eyebrow" style={{ margin: 0 }}>
              目标专属目录 · 探索立项后自动迁移资料
            </p>
            <h2 id="exl-goals-title">快速继续已立项的目标</h2>
          </div>
          <button
            type="button"
            className="loop-btn loop-btn--ghost loop-btn--sm"
            onClick={() => navigateHub('goals')}
          >
            <Target size={13} aria-hidden="true" />
            前往 02 目标规划
          </button>
        </header>

        {goals.length === 0 ? (
          <p className="wl-prefs__hint">
            还没有已立项的目标。在外部 AI 对话确认后调用 MCP <code>workbench.goals.crystallize_from_explore</code>，目标和资料会自动出现在这里。
          </p>
        ) : (
          <div className="exl-goal-list">
            {goals.slice(0, 8).map((goal) => (
              <div key={goal.id} className="exl-goal-row">
                <div className="exl-goal-row__info">
                  <span className="exl-goal-row__title">
                    {goal.title}{' '}
                    <span className="loop-pill loop-pill--info" style={{ marginLeft: 6 }}>
                      {goal.progressPct}%
                    </span>
                  </span>
                  <span className="exl-goal-row__path">
                    {goal.workspacePath || '尚未初始化目录（点击任意打开按钮自动创建）'}
                  </span>
                </div>
                <div className="exl-goal-row__actions">
                  <button
                    type="button"
                    className="loop-btn loop-btn--ghost loop-btn--sm"
                    onClick={() => {
                      setActiveGoalId(goal.id);
                      navigateHub('goals');
                    }}
                  >
                    详情
                  </button>
                  <button
                    type="button"
                    className="loop-btn loop-btn--ghost loop-btn--sm"
                    disabled={Boolean(busyKey)}
                    onClick={() => void handleOpenGoal(goal.id, { launcher: 'explorer' })}
                  >
                    <FolderOpen size={13} aria-hidden="true" />
                    打开目录
                  </button>
                  <button
                    type="button"
                    className="loop-btn loop-btn--ghost loop-btn--sm"
                    disabled={Boolean(busyKey)}
                    onClick={() => void handleOpenGoal(goal.id, { newSession: true })}
                  >
                    <ExternalLink size={13} aria-hidden="true" />
                    新开会话
                  </button>
                  <button
                    type="button"
                    className="loop-btn loop-btn--primary loop-btn--sm"
                    disabled={Boolean(busyKey)}
                    onClick={() => void handleOpenGoal(goal.id, { newSession: false })}
                  >
                    <Play size={13} aria-hidden="true" />
                    继续会话
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Dialog
        open={Boolean(promoteIdea)}
        onClose={() => setPromoteIdea(null)}
        size="md"
        title="从闪念按规则生成目标目录"
        description={promoteIdea ? `${promoteIdea.displayCode} · ${promoteIdea.title}` : undefined}
      >
        {promoteIdea ? (
          <form className="exl-rule-box" style={{ border: 0, padding: 0 }} onSubmit={(e) => void handlePromoteIdeaByRule(e)}>
            <div className="loop-field">
              <span className="loop-field__label">归入分类规则</span>
              <SelectMenu
                variant="field"
                ariaLabel="选择闪念转化分类"
                value={promoteCatDir}
                onChange={(v) => setPromoteCatDir(v)}
                options={rules
                  .filter((r) => r.dir !== '01_idea记录')
                  .map((r) => ({
                    value: r.dir,
                    label: `${r.dir} (${r.prefix})`,
                    description: r.subfolders.join(' / '),
                  }))}
              />
            </div>
            <div className="loop-field">
              <span className="loop-field__label">可选：父目录 / 合集名</span>
              <input
                type="text"
                className="exl-input"
                value={promoteParentDir}
                onChange={(e) => setPromoteParentDir(e.target.value)}
                placeholder="留空则直接建在分类根目录下"
              />
            </div>
            <label className="exl-rule-check">
              <input
                type="checkbox"
                checked={promoteAutoLaunch}
                onChange={(e) => setPromoteAutoLaunch(e.target.checked)}
              />
              生成目录后立即用当前 AI App 打开（并迁移已有探索资料）
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="loop-btn loop-btn--ghost loop-btn--sm"
                onClick={() => setPromoteIdea(null)}
              >
                取消
              </button>
              <button
                type="submit"
                className="loop-btn loop-btn--primary loop-btn--sm"
                disabled={creatingRuleWs}
              >
                <FolderPlus size={13} aria-hidden="true" />
                {creatingRuleWs ? '生成中…' : '确认生成目录'}
              </button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </section>
  );
}
