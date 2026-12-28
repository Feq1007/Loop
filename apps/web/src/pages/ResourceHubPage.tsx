import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  BookOpen,
  Box,
  Brain,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  FileAudio,
  FileCode,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Star,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { HubAssetItem, HubAssetMediaType, HubToolItem } from '@workplatform/shared';
import { api } from '../api/client';
import { Dialog, MarkdownView, SegmentedControl, SelectMenu } from '../design-system';
import { copyTextToClipboard } from '../lib/export-download';
import { errorMessage, formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import './resource-hub.css';

type HubTab = 'assets' | 'tools' | 'skills';

const MEDIA_LABELS: Record<HubAssetMediaType, string> = {
  folder: '文件夹',
  video: '视频',
  audio: '音频',
  image: '图片',
  hdr: 'HDR',
  model3d: '3D 模型',
  html: 'HTML',
  pdf: 'PDF',
  markdown: 'Markdown',
  text: '文本/代码',
  archive: '压缩包',
  llm: 'AI 模型',
  opensource: '开源模板',
  other: '文件',
};

const ASSET_TYPE_FILTERS: Array<[string, string]> = [
  ['all', '全部类型'],
  ['image', '图片'],
  ['video', '视频'],
  ['audio', '音频'],
  ['markdown', 'Markdown'],
  ['text', '文本/代码'],
  ['pdf', 'PDF'],
  ['model3d', '3D 模型'],
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function renderMediaIcon(mediaType: HubAssetMediaType) {
  switch (mediaType) {
    case 'folder':
    case 'opensource':
      return <Folder size={30} aria-hidden="true" />;
    case 'video':
      return <Film size={30} aria-hidden="true" />;
    case 'audio':
      return <FileAudio size={30} aria-hidden="true" />;
    case 'image':
    case 'hdr':
      return <ImageIcon size={30} aria-hidden="true" />;
    case 'markdown':
    case 'pdf':
      return <FileText size={30} aria-hidden="true" />;
    case 'text':
    case 'html':
      return <FileCode size={30} aria-hidden="true" />;
    case 'model3d':
    case 'llm':
      return <Box size={30} aria-hidden="true" />;
    default:
      return <Archive size={30} aria-hidden="true" />;
  }
}

export function ResourceHubPage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const navigateHub = useUiStore((state) => state.navigateHub);

  const [tab, setTab] = useState<HubTab>('assets');

  // --- Assets state ---
  const [assetPath, setAssetPath] = useState('');
  const [assetMode, setAssetMode] = useState<'tree' | 'flat'>('tree');
  const [assetType, setAssetType] = useState('all');
  const [assetSearch, setAssetSearch] = useState('');
  const [favoriteOnly, setFavoriteOnly] = useState(false);

  // QuickLook preview modal state
  const [previewItem, setPreviewItem] = useState<HubAssetItem | null>(null);
  const [imgZoom, setImgZoom] = useState<'fit' | '100' | '150'>('fit');
  const [imgChecker, setImgChecker] = useState(false);
  const [mdRawMode, setMdRawMode] = useState(false);
  const [jsonPretty, setJsonPretty] = useState(true);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaTags, setMetaTags] = useState('');
  const [metaNote, setMetaNote] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Archive file modal state
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveSourcePath, setArchiveSourcePath] = useState('');
  const [archiveCatDir, setArchiveCatDir] = useState('07_自创素材');
  const [archiveTitle, setArchiveTitle] = useState('');
  const [archiveTags, setArchiveTags] = useState('');
  const [archiveNote, setArchiveNote] = useState('');
  const [archiving, setArchiving] = useState(false);

  // --- Tools state ---
  const [toolSearch, setToolSearch] = useState('');
  const [toolInstallFilter, setToolInstallFilter] = useState('ALL');
  const [createToolOpen, setCreateToolOpen] = useState(false);
  const [toolName, setToolName] = useState('');
  const [toolDesc, setToolDesc] = useState('');
  const [toolCmd, setToolCmd] = useState('');
  const [toolMcpEntry, setToolMcpEntry] = useState('');
  const [toolTags, setToolTags] = useState('');
  const [creatingTool, setCreatingTool] = useState(false);

  // --- Skills state ---
  const [skillSearch, setSkillSearch] = useState('');
  const [skillScene, setSkillScene] = useState('ALL');
  const [skillGithub, setSkillGithub] = useState<'ALL' | 'github' | 'local'>('ALL');

  // Shared Markdown viewer dialog (for Tool README / Skill SKILL.md)
  const [docModal, setDocModal] = useState<{
    title: string;
    path: string;
    content: string;
    openAction?: () => Promise<void>;
  } | null>(null);

  const prefsQuery = useQuery({
    queryKey: ['launcher-prefs'],
    queryFn: api.getLauncherPrefs,
    staleTime: 30_000,
  });

  const assetsQuery = useQuery({
    queryKey: ['hub-assets', assetPath, assetMode, assetType, assetSearch, favoriteOnly],
    queryFn: () =>
      api.browseHubAssets({
        path: assetPath,
        mode: assetMode,
        type: assetType,
        q: assetSearch.trim() || undefined,
        favoriteOnly,
      }),
    enabled: tab === 'assets',
  });

  const toolsQuery = useQuery({
    queryKey: ['hub-tools'],
    queryFn: api.listHubTools,
    enabled: tab === 'tools',
  });

  const skillsQuery = useQuery({
    queryKey: ['hub-skills'],
    queryFn: api.listHubSkills,
    enabled: tab === 'skills',
  });

  const isTextPreviewable = Boolean(
    previewItem && (previewItem.mediaType === 'markdown' || previewItem.mediaType === 'text')
  );
  const textPreviewQuery = useQuery({
    queryKey: ['hub-asset-text', previewItem?.relPath],
    queryFn: () => api.getHubAssetTextPreview(previewItem!.relPath),
    enabled: isTextPreviewable && Boolean(previewItem?.relPath),
  });

  useEffect(() => {
    if (!previewItem) return;
    setMetaTitle(previewItem.title);
    setMetaTags(previewItem.tags.join(', '));
    setMetaNote(previewItem.note);
    setImgZoom('fit');
    setMdRawMode(false);
  }, [previewItem]);

  const assetFiles = assetsQuery.data?.files ?? [];
  const assetFolders = assetsQuery.data?.folders ?? [];
  const assetCategories = assetsQuery.data?.categories ?? [];

  const previewIndex = useMemo(() => {
    if (!previewItem) return -1;
    return assetFiles.findIndex((f) => f.relPath === previewItem.relPath);
  }, [assetFiles, previewItem]);

  useEffect(() => {
    if (!previewItem) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      if (event.key === 'ArrowLeft' && previewIndex > 0) {
        event.preventDefault();
        setPreviewItem(assetFiles[previewIndex - 1]);
      } else if (event.key === 'ArrowRight' && previewIndex >= 0 && previewIndex < assetFiles.length - 1) {
        event.preventDefault();
        setPreviewItem(assetFiles[previewIndex + 1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [assetFiles, previewIndex, previewItem]);

  const filteredTools = useMemo(() => {
    const tools = toolsQuery.data?.tools ?? [];
    const kw = toolSearch.trim().toLowerCase();
    return tools.filter((t) => {
      if (toolInstallFilter !== 'ALL' && t.installType !== toolInstallFilter) return false;
      if (!kw) return true;
      return `${t.name} ${t.id} ${t.description} ${t.tags.join(' ')} ${t.categories.join(' ')} ${t.launchCmd}`
        .toLowerCase()
        .includes(kw);
    });
  }, [toolsQuery.data, toolSearch, toolInstallFilter]);

  const filteredSkills = useMemo(() => {
    const skills = skillsQuery.data?.skills ?? [];
    const kw = skillSearch.trim().toLowerCase();
    return skills.filter((s) => {
      if (skillScene !== 'ALL' && !s.scenes.includes(skillScene)) return false;
      if (skillGithub === 'github' && !s.fromGithub) return false;
      if (skillGithub === 'local' && s.fromGithub) return false;
      if (!kw) return true;
      return `${s.name} ${s.description} ${s.primaryFrom} ${s.scenes.join(' ')} ${s.githubUrl}`
        .toLowerCase()
        .includes(kw);
    });
  }, [skillsQuery.data, skillSearch, skillScene, skillGithub]);

  const formattedTextContent = useMemo(() => {
    const raw = textPreviewQuery.data?.content ?? '';
    if (!previewItem || previewItem.ext !== '.json' || !jsonPretty) return raw;
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }, [jsonPretty, previewItem, textPreviewQuery.data]);

  const refreshActiveTab = async () => {
    if (tab === 'assets') {
      await queryClient.invalidateQueries({ queryKey: ['hub-assets'] });
    } else if (tab === 'tools') {
      await queryClient.invalidateQueries({ queryKey: ['hub-tools'] });
    } else {
      await queryClient.invalidateQueries({ queryKey: ['hub-skills'] });
    }
  };

  const handleToggleFavorite = async (item: HubAssetItem) => {
    try {
      const updated = await api.updateHubAssetMeta({
        relPath: item.relPath,
        favorite: !item.favorite,
      });
      if (previewItem?.relPath === updated.relPath) setPreviewItem(updated);
      await queryClient.invalidateQueries({ queryKey: ['hub-assets'] });
    } catch (err) {
      pushToast({ title: '更新收藏失败', body: errorMessage(err), tone: 'err' });
    }
  };

  const handleSaveMeta = async (event: FormEvent) => {
    event.preventDefault();
    if (!previewItem || savingMeta) return;
    setSavingMeta(true);
    try {
      const tags = metaTags
        .split(/[,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const updated = await api.updateHubAssetMeta({
        relPath: previewItem.relPath,
        title: metaTitle.trim() || previewItem.name,
        tags,
        note: metaNote.trim(),
      });
      setPreviewItem(updated);
      await queryClient.invalidateQueries({ queryKey: ['hub-assets'] });
      pushToast({ title: '素材元数据已保存', body: updated.title, tone: 'ok' });
    } catch (err) {
      pushToast({ title: '保存失败', body: errorMessage(err), tone: 'err' });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleArchiveSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!archiveSourcePath.trim() || archiving) return;
    setArchiving(true);
    try {
      const tags = archiveTags
        .split(/[,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await api.archiveFileToHubAssets({
        sourcePath: archiveSourcePath.trim(),
        assetCategoryDir: archiveCatDir,
        title: archiveTitle.trim() || undefined,
        tags,
        note: archiveNote.trim() || undefined,
      });
      setArchiveOpen(false);
      setArchiveSourcePath('');
      setArchiveTitle('');
      setArchiveTags('');
      setArchiveNote('');
      await queryClient.invalidateQueries({ queryKey: ['hub-assets'] });
      pushToast({
        title: '已归档至素材中心',
        body: `${res.relPath}（已同步检索索引）`,
        tone: 'ok',
      });
    } catch (err) {
      pushToast({ title: '归档失败', body: errorMessage(err), tone: 'err' });
    } finally {
      setArchiving(false);
    }
  };

  const handleCreateTool = async (event: FormEvent) => {
    event.preventDefault();
    if (!toolName.trim() || creatingTool) return;
    setCreatingTool(true);
    try {
      const tags = toolTags
        .split(/[,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const created = await api.createHubTool({
        name: toolName.trim(),
        description: toolDesc.trim() || undefined,
        launchCmd: toolCmd.trim() || undefined,
        mcpEntry: toolMcpEntry.trim() || undefined,
        tags,
      });
      setCreateToolOpen(false);
      setToolName('');
      setToolDesc('');
      setToolCmd('');
      setToolMcpEntry('');
      setToolTags('');
      await queryClient.invalidateQueries({ queryKey: ['hub-tools'] });
      pushToast({ title: '工具已创建', body: created.relPath, tone: 'ok' });
    } catch (err) {
      pushToast({ title: '创建工具失败', body: errorMessage(err), tone: 'err' });
    } finally {
      setCreatingTool(false);
    }
  };

  const openToolReadme = async (tool: HubToolItem) => {
    try {
      const doc = await api.getHubToolReadme(tool.id);
      setDocModal({
        title: doc.title,
        path: doc.path,
        content: doc.content,
        openAction: async () => {
          await api.openHubToolDir(tool.id);
          pushToast({ title: '已打开工具目录', body: tool.name, tone: 'ok' });
        },
      });
    } catch (err) {
      pushToast({ title: '读取 README 失败', body: errorMessage(err), tone: 'err' });
    }
  };

  const openSkillReadme = async (skillName: string) => {
    try {
      const doc = await api.getHubSkillReadme(skillName);
      setDocModal({
        title: doc.title,
        path: doc.path,
        content: doc.content,
        openAction: async () => {
          await api.openHubSkillDir(skillName);
          pushToast({ title: '已打开 Skill 目录', body: skillName, tone: 'ok' });
        },
      });
    } catch (err) {
      pushToast({ title: '读取 SKILL.md 失败', body: errorMessage(err), tone: 'err' });
    }
  };

  const copyValue = async (value: string, label: string) => {
    try {
      await copyTextToClipboard(value);
      pushToast({ title: `已复制${label}`, body: value.slice(0, 120), tone: 'ok' });
    } catch (err) {
      pushToast({ title: '复制失败', body: errorMessage(err), tone: 'err' });
    }
  };

  const effectiveHubRoot =
    prefsQuery.data?.effectiveResourceHubRoot ||
    assetsQuery.data?.hubRoot ||
    toolsQuery.data?.hubRoot ||
    skillsQuery.data?.hubRoot ||
    '读取中…';

  const sceneEntries = Object.entries(skillsQuery.data?.sceneCounts ?? {}).sort(
    (a, b) => b[1] - a[1]
  );

  return (
    <section className="page hub-page rh-page" data-page="resources">
      <header className="rh-head">
        <div>
          <p className="eyebrow">资源复用中心 · 11 素材 / 10 工具 / 12 技能</p>
          <h1 className="h1">
            把任务产出沉淀为 <em className="hl">可预览可复用的资产</em>
          </h1>
          <div className="rh-head__meta">
            <span>当前资源根目录：</span>
            <code>{effectiveHubRoot}</code>
            <button
              type="button"
              className="loop-btn loop-btn--ghost loop-btn--sm"
              onClick={() => navigateHub('system')}
            >
              <Settings size={13} aria-hidden="true" />
              配置目录
            </button>
          </div>
        </div>
        <div className="rh-head__actions">
          <SegmentedControl
            ariaLabel="切换资源中心子模块"
            value={tab}
            onChange={(val) => setTab(val)}
            options={[
              ['assets', '素材中心 (11)'],
              ['tools', '工具中心 (10)'],
              ['skills', '技能中心 (12)'],
            ]}
          />
          <button
            type="button"
            className="loop-btn loop-btn--ghost loop-btn--sm"
            onClick={() => void refreshActiveTab()}
          >
            <RefreshCw size={13} aria-hidden="true" />
            刷新
          </button>
        </div>
      </header>

      {/* ==================== TAB 1: ASSETS ==================== */}
      {tab === 'assets' ? (
        <>
          <div className="rh-toolbar">
            <div className="rh-toolbar__row">
              <div className="rh-chips" role="group" aria-label="按素材分类目录筛选">
                <button
                  type="button"
                  className={`loop-chip ${assetPath === '' ? 'is-active' : ''}`}
                  onClick={() => setAssetPath('')}
                >
                  全部根目录
                </button>
                {assetCategories.map((cat) => (
                  <button
                    key={cat.dir}
                    type="button"
                    className={`loop-chip ${assetPath === cat.dir || assetPath.startsWith(`${cat.dir}/`) ? 'is-active' : ''}`}
                    onClick={() => setAssetPath(cat.dir)}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
              <div className="rh-chips">
                <button
                  type="button"
                  className="loop-btn loop-btn--primary loop-btn--sm"
                  onClick={() => setArchiveOpen(true)}
                >
                  <Archive size={13} aria-hidden="true" />
                  归档任务产出
                </button>
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  onClick={() =>
                    void api
                      .openHubAssetDir(assetPath)
                      .then((r) => pushToast({ title: '已打开素材目录', body: r.path, tone: 'ok' }))
                      .catch((e) => pushToast({ title: '打开失败', body: errorMessage(e), tone: 'err' }))
                  }
                >
                  <FolderOpen size={13} aria-hidden="true" />
                  打开目录
                </button>
              </div>
            </div>

            <div className="rh-toolbar__row">
              <div className="rh-breadcrumbs" aria-label="素材路径导航">
                <button
                  type="button"
                  className={`rh-crumb ${assetPath === '' ? 'is-current' : ''}`}
                  onClick={() => setAssetPath('')}
                >
                  11_素材中心
                </button>
                {(assetsQuery.data?.breadcrumbs ?? []).map((bc, idx, arr) => (
                  <span key={bc.path} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>/</span>
                    <button
                      type="button"
                      className={`rh-crumb ${idx === arr.length - 1 ? 'is-current' : ''}`}
                      onClick={() => setAssetPath(bc.path)}
                    >
                      {bc.name}
                    </button>
                  </span>
                ))}
              </div>

              <div className="rh-chips">
                <SegmentedControl
                  ariaLabel="素材浏览模式"
                  value={assetMode}
                  onChange={(v) => setAssetMode(v)}
                  options={[
                    ['tree', '目录树'],
                    ['flat', '平铺检索'],
                  ]}
                />
                <div style={{ minWidth: 130 }}>
                  <SelectMenu
                    variant="field"
                    ariaLabel="按媒体类型筛选"
                    value={assetType}
                    onChange={(v) => setAssetType(v)}
                    options={ASSET_TYPE_FILTERS.map(([value, label]) => ({ value, label }))}
                  />
                </div>
                <button
                  type="button"
                  className={`loop-chip ${favoriteOnly ? 'is-active' : ''}`}
                  onClick={() => setFavoriteOnly((v) => !v)}
                >
                  <Star size={12} aria-hidden="true" />
                  仅收藏
                </button>
                <div className="exec-search-box" style={{ minWidth: 180, maxWidth: 240 }}>
                  <Search size={14} aria-hidden="true" />
                  <input
                    value={assetSearch}
                    onChange={(e) => setAssetSearch(e.target.value)}
                    placeholder="搜索标题、路径、标签…"
                    aria-label="搜索素材"
                  />
                </div>
              </div>
            </div>
          </div>

          {assetsQuery.isError ? (
            <p className="hub-error-line" role="alert">
              读取素材中心失败：{errorMessage(assetsQuery.error)}
            </p>
          ) : assetsQuery.isPending ? (
            <div className="rh-empty">正在扫描 11_素材中心…</div>
          ) : assetFolders.length === 0 && assetFiles.length === 0 ? (
            <div className="rh-empty">
              当前目录下暂无匹配素材。可点击上方「归档任务产出」把任务文件归档进来，或在系统设置将资源根目录指向既有素材库。
            </div>
          ) : (
            <div className="rh-grid">
              {assetFolders.map((folder) => (
                <article key={folder.id} className="rh-card">
                  <div
                    className="rh-card__thumb"
                    role="button"
                    tabIndex={0}
                    onClick={() => setAssetPath(folder.relPath)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setAssetPath(folder.relPath);
                      }
                    }}
                  >
                    <span className="rh-card__badge">
                      目录{typeof folder.childCount === 'number' ? ` · ${folder.childCount} 项` : ''}
                    </span>
                    {renderMediaIcon(folder.mediaType)}
                  </div>
                  <h3 className="rh-card__title">{folder.title}</h3>
                  <div className="rh-card__path" title={folder.relPath}>
                    {folder.relPath}
                  </div>
                  {folder.note ? <p className="rh-card__desc">{folder.note}</p> : null}
                  <div className="rh-card__actions">
                    <button
                      type="button"
                      className="loop-btn loop-btn--primary loop-btn--sm"
                      onClick={() => setAssetPath(folder.relPath)}
                    >
                      <FolderOpen size={13} aria-hidden="true" />
                      进入目录
                    </button>
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost loop-btn--sm"
                      onClick={() => void copyValue(folder.localPath, '本地路径')}
                    >
                      <Copy size={13} aria-hidden="true" />
                      路径
                    </button>
                  </div>
                </article>
              ))}

              {assetFiles.map((file) => (
                <article key={file.id} className="rh-card">
                  <div
                    className="rh-card__thumb"
                    role="button"
                    tabIndex={0}
                    onClick={() => setPreviewItem(file)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPreviewItem(file);
                      }
                    }}
                  >
                    <span className="rh-card__badge">
                      {MEDIA_LABELS[file.mediaType]} · {formatBytes(file.size)}
                    </span>
                    <button
                      type="button"
                      className="loop-icon-btn sm rh-card__fav"
                      aria-label={file.favorite ? '取消收藏' : '收藏素材'}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleFavorite(file);
                      }}
                    >
                      <Star
                        size={14}
                        aria-hidden="true"
                        fill={file.favorite ? 'currentColor' : 'none'}
                      />
                    </button>
                    {file.mediaType === 'image' ? (
                      <img
                        src={api.buildHubAssetStreamUrl(file.relPath)}
                        alt={file.title}
                        loading="lazy"
                      />
                    ) : (
                      renderMediaIcon(file.mediaType)
                    )}
                  </div>
                  <h3 className="rh-card__title">{file.title}</h3>
                  <div className="rh-card__path" title={file.relPath}>
                    {file.relPath}
                  </div>
                  {file.tags.length > 0 ? (
                    <div className="rh-chips">
                      {file.tags.slice(0, 4).map((tag) => (
                        <span key={tag} className="loop-tag">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {file.note ? <p className="rh-card__desc">{file.note}</p> : null}
                  <div className="rh-card__actions">
                    <button
                      type="button"
                      className="loop-btn loop-btn--primary loop-btn--sm"
                      onClick={() => setPreviewItem(file)}
                    >
                      <Eye size={13} aria-hidden="true" />
                      预览
                    </button>
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost loop-btn--sm"
                      onClick={() => void copyValue(file.localPath, '本地路径')}
                    >
                      <Copy size={13} aria-hidden="true" />
                      路径
                    </button>
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost loop-btn--sm"
                      onClick={() =>
                        void api
                          .openHubAssetDir(file.relPath)
                          .then((r) => pushToast({ title: '已定位所在目录', body: r.path, tone: 'ok' }))
                          .catch((e) => pushToast({ title: '打开失败', body: errorMessage(e), tone: 'err' }))
                      }
                    >
                      <FolderOpen size={13} aria-hidden="true" />
                      定位
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : null}

      {/* ==================== TAB 2: TOOLS ==================== */}
      {tab === 'tools' ? (
        <>
          <div className="rh-toolbar">
            <div className="rh-toolbar__row">
              <div className="rh-chips">
                {(['ALL', 'builtin', 'cli-mcp', 'portable-local', 'installed'] as const).map(
                  (mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`loop-chip ${toolInstallFilter === mode ? 'is-active' : ''}`}
                      onClick={() => setToolInstallFilter(mode)}
                    >
                      {mode === 'ALL'
                        ? `全部工具 (${toolsQuery.data?.total ?? 0})`
                        : mode}
                    </button>
                  )
                )}
              </div>
              <div className="rh-chips">
                <div className="exec-search-box" style={{ minWidth: 200, maxWidth: 260 }}>
                  <Search size={14} aria-hidden="true" />
                  <input
                    value={toolSearch}
                    onChange={(e) => setToolSearch(e.target.value)}
                    placeholder="搜索工具名、命令、标签…"
                    aria-label="搜索工具"
                  />
                </div>
                <button
                  type="button"
                  className="loop-btn loop-btn--primary loop-btn--sm"
                  onClick={() => setCreateToolOpen(true)}
                >
                  <Plus size={13} aria-hidden="true" />
                  登记工具
                </button>
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  onClick={() =>
                    void api
                      .openHubToolDir()
                      .then((r) => pushToast({ title: '已打开 10_工具目录', body: r.path, tone: 'ok' }))
                      .catch((e) => pushToast({ title: '打开失败', body: errorMessage(e), tone: 'err' }))
                  }
                >
                  <FolderOpen size={13} aria-hidden="true" />
                  打开根目录
                </button>
              </div>
            </div>
          </div>

          {toolsQuery.isError ? (
            <p className="hub-error-line" role="alert">
              读取工具中心失败：{errorMessage(toolsQuery.error)}
            </p>
          ) : toolsQuery.isPending ? (
            <div className="rh-empty">正在扫描 10_工具目录…</div>
          ) : filteredTools.length === 0 ? (
            <div className="rh-empty">暂无匹配的工具。</div>
          ) : (
            <div className="rh-grid">
              {filteredTools.map((tool) => (
                <article key={tool.id} className="rh-card">
                  <div className="rh-toolbar__row">
                    <span className="loop-pill loop-pill--info">
                      <Wrench size={11} aria-hidden="true" style={{ marginRight: 4 }} />
                      {tool.installType}
                    </span>
                    <span className="rh-card__path">v{tool.version}</span>
                  </div>
                  <h3 className="rh-card__title">{tool.name}</h3>
                  <div className="rh-card__path" title={tool.absPath || tool.relPath}>
                    {tool.relPath}
                  </div>
                  <p className="rh-card__desc">{tool.description || '暂无简介，点击查看说明文档。'}</p>
                  {tool.tags.length > 0 ? (
                    <div className="rh-chips">
                      {tool.tags.slice(0, 4).map((t) => (
                        <span key={t} className="loop-tag">
                          #{t}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div className="rh-card__actions">
                    <button
                      type="button"
                      className="loop-btn loop-btn--primary loop-btn--sm"
                      onClick={() => void openToolReadme(tool)}
                    >
                      <BookOpen size={13} aria-hidden="true" />
                      说明
                    </button>
                    {tool.launchCmd ? (
                      <button
                        type="button"
                        className="loop-btn loop-btn--ghost loop-btn--sm"
                        onClick={() => void copyValue(tool.launchCmd, '快捷命令')}
                      >
                        <Terminal size={13} aria-hidden="true" />
                        复制命令
                      </button>
                    ) : null}
                    {tool.mcpConfig ? (
                      <button
                        type="button"
                        className="loop-btn loop-btn--ghost loop-btn--sm"
                        onClick={() =>
                          void copyValue(JSON.stringify(tool.mcpConfig, null, 2), 'MCP 配置')
                        }
                      >
                        <Code2 size={13} aria-hidden="true" />
                        复制 MCP
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost loop-btn--sm"
                      onClick={() =>
                        void api
                          .openHubToolDir(tool.id)
                          .then((r) => pushToast({ title: '已打开目录', body: r.path, tone: 'ok' }))
                          .catch((e) => pushToast({ title: '打开失败', body: errorMessage(e), tone: 'err' }))
                      }
                    >
                      <FolderOpen size={13} aria-hidden="true" />
                      目录
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : null}

      {/* ==================== TAB 3: SKILLS ==================== */}
      {tab === 'skills' ? (
        <>
          <div className="rh-kpi-row">
            <div className="rh-kpi">
              <div className="rh-kpi__label">Skill 总数</div>
              <div className="rh-kpi__val">{skillsQuery.data?.total ?? 0}</div>
            </div>
            <div className="rh-kpi">
              <div className="rh-kpi__label">来自 GitHub</div>
              <div className="rh-kpi__val">
                {(skillsQuery.data?.skills ?? []).filter((s) => s.fromGithub).length}
              </div>
            </div>
            <div className="rh-kpi">
              <div className="rh-kpi__label">本地沉淀</div>
              <div className="rh-kpi__val">
                {(skillsQuery.data?.skills ?? []).filter((s) => !s.fromGithub).length}
              </div>
            </div>
            <div className="rh-kpi">
              <div className="rh-kpi__label">覆盖场景</div>
              <div className="rh-kpi__val">{sceneEntries.length}</div>
            </div>
          </div>

          <div className="rh-toolbar">
            <div className="rh-toolbar__row">
              <div className="rh-chips">
                <button
                  type="button"
                  className={`loop-chip ${skillScene === 'ALL' ? 'is-active' : ''}`}
                  onClick={() => setSkillScene('ALL')}
                >
                  全部场景 ({skillsQuery.data?.total ?? 0})
                </button>
                {sceneEntries.map(([scene, count]) => (
                  <button
                    key={scene}
                    type="button"
                    className={`loop-chip ${skillScene === scene ? 'is-active' : ''}`}
                    onClick={() => setSkillScene(scene)}
                  >
                    {scene} ({count})
                  </button>
                ))}
              </div>
            </div>
            <div className="rh-toolbar__row">
              <SegmentedControl
                ariaLabel="按 Skill 来源筛选"
                value={skillGithub}
                onChange={(v) => setSkillGithub(v)}
                options={[
                  ['ALL', '全部来源'],
                  ['github', 'GitHub 来源'],
                  ['local', '本地 Skill'],
                ]}
              />
              <div className="rh-chips">
                <div className="exec-search-box" style={{ minWidth: 200, maxWidth: 260 }}>
                  <Search size={14} aria-hidden="true" />
                  <input
                    value={skillSearch}
                    onChange={(e) => setSkillSearch(e.target.value)}
                    placeholder="搜索 Skill 名称、描述、场景…"
                    aria-label="搜索 Skill"
                  />
                </div>
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  onClick={() =>
                    void api
                      .openHubSkillDir()
                      .then((r) => pushToast({ title: '已打开 12_技能中心', body: r.path, tone: 'ok' }))
                      .catch((e) => pushToast({ title: '打开失败', body: errorMessage(e), tone: 'err' }))
                  }
                >
                  <FolderOpen size={13} aria-hidden="true" />
                  打开 12_技能中心
                </button>
              </div>
            </div>
          </div>

          {skillsQuery.isError ? (
            <p className="hub-error-line" role="alert">
              读取技能中心失败：{errorMessage(skillsQuery.error)}
            </p>
          ) : skillsQuery.isPending ? (
            <div className="rh-empty">正在读取 12_技能中心…</div>
          ) : filteredSkills.length === 0 ? (
            <div className="rh-empty">未找到匹配的 Skill。</div>
          ) : (
            <div className="rh-grid">
              {filteredSkills.map((skill) => (
                <article key={skill.name} className="rh-card">
                  <div className="rh-toolbar__row">
                    <span className="loop-pill loop-pill--info">
                      <Brain size={11} aria-hidden="true" style={{ marginRight: 4 }} />
                      {skill.primaryFrom}
                    </span>
                    <span className="rh-card__path">
                      {skill.fromGithub ? skill.githubKind : 'local'}
                    </span>
                  </div>
                  <h3 className="rh-card__title">{skill.name}</h3>
                  <div className="rh-card__path" title={skill.relPath}>
                    {skill.relPath}
                  </div>
                  <div className="rh-chips">
                    {skill.scenes.slice(0, 4).map((sc) => (
                      <span key={sc} className="loop-tag">
                        {sc}
                      </span>
                    ))}
                  </div>
                  <p className="rh-card__desc">
                    {skill.description || '（暂无简介，点击查看 SKILL.md）'}
                  </p>
                  <div className="rh-card__actions">
                    <button
                      type="button"
                      className="loop-btn loop-btn--primary loop-btn--sm"
                      onClick={() => void openSkillReadme(skill.name)}
                    >
                      <BookOpen size={13} aria-hidden="true" />
                      查看 SKILL.md
                    </button>
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost loop-btn--sm"
                      onClick={() =>
                        void api
                          .openHubSkillDir(skill.name)
                          .then((r) => pushToast({ title: '已打开目录', body: r.path, tone: 'ok' }))
                          .catch((e) => pushToast({ title: '打开失败', body: errorMessage(e), tone: 'err' }))
                      }
                    >
                      <FolderOpen size={13} aria-hidden="true" />
                      目录
                    </button>
                    {skill.githubUrl ? (
                      <a
                        className="loop-btn loop-btn--ghost loop-btn--sm"
                        href={skill.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink size={13} aria-hidden="true" />
                        GitHub
                      </a>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : null}

      {/* ==================== QUICKLOOK ASSET PREVIEW DIALOG ==================== */}
      <Dialog
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        size="lg"
        title={previewItem ? `${previewItem.title} (${MEDIA_LABELS[previewItem.mediaType]})` : ''}
        description={
          previewItem
            ? `${previewItem.relPath} · ${formatBytes(previewItem.size)} · 更新于 ${formatDateTime(previewItem.mtime)}`
            : undefined
        }
      >
        {previewItem ? (
          <div>
            <div className="rh-preview-bar">
              <div className="rh-chips">
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  disabled={previewIndex <= 0}
                  onClick={() => previewIndex > 0 && setPreviewItem(assetFiles[previewIndex - 1])}
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                  上一项
                </button>
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  disabled={previewIndex < 0 || previewIndex >= assetFiles.length - 1}
                  onClick={() =>
                    previewIndex >= 0 &&
                    previewIndex < assetFiles.length - 1 &&
                    setPreviewItem(assetFiles[previewIndex + 1])
                  }
                >
                  下一项
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
                {previewItem.mediaType === 'image' ? (
                  <>
                    <SegmentedControl
                      ariaLabel="图片缩放"
                      value={imgZoom}
                      onChange={(v) => setImgZoom(v)}
                      options={[
                        ['fit', '适应'],
                        ['100', '100%'],
                        ['150', '150%'],
                      ]}
                    />
                    <button
                      type="button"
                      className={`loop-chip ${imgChecker ? 'is-active' : ''}`}
                      onClick={() => setImgChecker((v) => !v)}
                    >
                      棋盘格底纹
                    </button>
                  </>
                ) : null}
                {previewItem.mediaType === 'markdown' ? (
                  <SegmentedControl
                    ariaLabel="Markdown 视图模式"
                    value={mdRawMode ? 'raw' : 'render'}
                    onChange={(v) => setMdRawMode(v === 'raw')}
                    options={[
                      ['render', '渲染预览'],
                      ['raw', '源码'],
                    ]}
                  />
                ) : null}
                {previewItem.ext === '.json' ? (
                  <button
                    type="button"
                    className={`loop-chip ${jsonPretty ? 'is-active' : ''}`}
                    onClick={() => setJsonPretty((v) => !v)}
                  >
                    JSON 美化
                  </button>
                ) : null}
              </div>

              <div className="rh-chips">
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  onClick={() => void handleToggleFavorite(previewItem)}
                >
                  <Star
                    size={13}
                    aria-hidden="true"
                    fill={previewItem.favorite ? 'currentColor' : 'none'}
                  />
                  {previewItem.favorite ? '已收藏' : '收藏'}
                </button>
                {isTextPreviewable && textPreviewQuery.data ? (
                  <button
                    type="button"
                    className="loop-btn loop-btn--ghost loop-btn--sm"
                    onClick={() => void copyValue(formattedTextContent, '文本内容')}
                  >
                    <Copy size={13} aria-hidden="true" />
                    复制内容
                  </button>
                ) : null}
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  onClick={() => void copyValue(previewItem.localPath, '本地路径')}
                >
                  <Copy size={13} aria-hidden="true" />
                  复制路径
                </button>
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  onClick={() =>
                    void api
                      .openHubAssetDir(previewItem.relPath)
                      .then((r) => pushToast({ title: '已定位文件目录', body: r.path, tone: 'ok' }))
                      .catch((e) => pushToast({ title: '打开失败', body: errorMessage(e), tone: 'err' }))
                  }
                >
                  <FolderOpen size={13} aria-hidden="true" />
                  打开目录
                </button>
              </div>
            </div>

            <div className={`rh-preview-stage ${imgChecker && previewItem.mediaType === 'image' ? 'is-checker' : ''}`}>
              {previewItem.mediaType === 'image' ? (
                <img
                  src={api.buildHubAssetStreamUrl(previewItem.relPath)}
                  alt={previewItem.title}
                  style={
                    imgZoom === 'fit'
                      ? undefined
                      : { maxWidth: 'none', maxHeight: 'none', width: `${imgZoom}%` }
                  }
                />
              ) : previewItem.mediaType === 'video' ? (
                <video
                  key={previewItem.relPath}
                  controls
                  src={api.buildHubAssetStreamUrl(previewItem.relPath)}
                />
              ) : previewItem.mediaType === 'audio' ? (
                <audio
                  key={previewItem.relPath}
                  controls
                  src={api.buildHubAssetStreamUrl(previewItem.relPath)}
                  style={{ width: '100%' }}
                />
              ) : previewItem.mediaType === 'pdf' ? (
                <iframe
                  title={previewItem.title}
                  src={api.buildHubAssetStreamUrl(previewItem.relPath)}
                />
              ) : previewItem.mediaType === 'html' ? (
                <iframe
                  title={previewItem.title}
                  sandbox=""
                  src={api.buildHubAssetStreamUrl(previewItem.relPath)}
                />
              ) : isTextPreviewable ? (
                <div className="rh-preview-text">
                  {textPreviewQuery.isPending ? (
                    <p className="rh-empty">正在读取文本内容…</p>
                  ) : textPreviewQuery.isError ? (
                    <p className="hub-error-line">{errorMessage(textPreviewQuery.error)}</p>
                  ) : previewItem.mediaType === 'markdown' && !mdRawMode ? (
                    <MarkdownView content={textPreviewQuery.data?.content ?? ''} />
                  ) : (
                    <pre className="rh-preview-pre">{formattedTextContent}</pre>
                  )}
                </div>
              ) : (
                <div className="rh-empty">
                  当前格式（{previewItem.ext || previewItem.mediaType}）暂不支持内嵌预览，可直接点击右上角「打开目录」或「复制路径」在本地应用中使用。
                </div>
              )}
            </div>

            <form className="rh-meta-form" onSubmit={(e) => void handleSaveMeta(e)}>
              <div className="loop-field">
                <span className="loop-field__label">显示标题</span>
                <input
                  type="text"
                  className="exl-input"
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                />
              </div>
              <div className="loop-field">
                <span className="loop-field__label">标签（逗号或空格分隔）</span>
                <input
                  type="text"
                  className="exl-input"
                  value={metaTags}
                  onChange={(e) => setMetaTags(e.target.value)}
                  placeholder="例如：封面, 模板, 常用"
                />
              </div>
              <div className="loop-field rh-meta-form__full">
                <span className="loop-field__label">用途说明 / 复用备注</span>
                <input
                  type="text"
                  className="exl-input"
                  value={metaNote}
                  onChange={(e) => setMetaNote(e.target.value)}
                  placeholder="写明何时复用、适用场景或来源任务…"
                />
              </div>
              <div className="rh-meta-form__full" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="loop-btn loop-btn--primary loop-btn--sm"
                  disabled={savingMeta}
                >
                  {savingMeta ? '保存中…' : '保存素材元信息'}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </Dialog>

      {/* ==================== ARCHIVE FILE TO ASSETS DIALOG ==================== */}
      <Dialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        size="md"
        title="归档任务产出到 11_素材中心"
        description="把工作区或目标目录中已完成的可复用文件归档进来，自动写入元数据与检索索引，方便后续直接预览复用。"
      >
        <form className="rh-meta-form" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }} onSubmit={(e) => void handleArchiveSubmit(e)}>
          <div className="loop-field rh-meta-form__full">
            <span className="loop-field__label">源文件路径（绝对路径或相对工作区路径）</span>
            <input
              type="text"
              className="exl-input"
              required
              value={archiveSourcePath}
              onChange={(e) => setArchiveSourcePath(e.target.value)}
              placeholder="例如：05_开发计划/DEV-202612-01_xxx/04_发布产物/script.mjs"
            />
          </div>
          <div className="loop-field">
            <span className="loop-field__label">归档目标分类</span>
            <SelectMenu
              variant="field"
              ariaLabel="选择素材归档分类"
              value={archiveCatDir}
              onChange={(v) => setArchiveCatDir(v)}
              options={(assetCategories.length > 0
                ? assetCategories
                : [{ dir: '07_自创素材', name: '自创素材', id: 'original', desc: '' }]
              ).map((c) => ({ value: c.dir, label: `${c.dir} · ${c.name}` }))}
            />
          </div>
          <div className="loop-field">
            <span className="loop-field__label">素材标题（可选，默认取文件名）</span>
            <input
              type="text"
              className="exl-input"
              value={archiveTitle}
              onChange={(e) => setArchiveTitle(e.target.value)}
            />
          </div>
          <div className="loop-field">
            <span className="loop-field__label">标签（逗号或空格分隔）</span>
            <input
              type="text"
              className="exl-input"
              value={archiveTags}
              onChange={(e) => setArchiveTags(e.target.value)}
              placeholder="脚本, 模板, 复用"
            />
          </div>
          <div className="loop-field">
            <span className="loop-field__label">复用说明（可选）</span>
            <input
              type="text"
              className="exl-input"
              value={archiveNote}
              onChange={(e) => setArchiveNote(e.target.value)}
            />
          </div>
          <div className="rh-meta-form__full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="loop-btn loop-btn--ghost loop-btn--sm"
              onClick={() => setArchiveOpen(false)}
            >
              取消
            </button>
            <button
              type="submit"
              className="loop-btn loop-btn--primary loop-btn--sm"
              disabled={archiving || !archiveSourcePath.trim()}
            >
              {archiving ? '归档中…' : '确认归档'}
            </button>
          </div>
        </form>
      </Dialog>

      {/* ==================== CREATE TOOL DIALOG ==================== */}
      <Dialog
        open={createToolOpen}
        onClose={() => setCreateToolOpen(false)}
        size="md"
        title="登记新工具到 10_工具目录"
        description="自动创建工具目录、tool.json 与 README.md。"
      >
        <form className="rh-meta-form" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }} onSubmit={(e) => void handleCreateTool(e)}>
          <div className="loop-field">
            <span className="loop-field__label">工具名称</span>
            <input
              type="text"
              className="exl-input"
              required
              value={toolName}
              onChange={(e) => setToolName(e.target.value)}
              placeholder="例如：字幕批处理脚本"
            />
          </div>
          <div className="loop-field">
            <span className="loop-field__label">标签（逗号分隔）</span>
            <input
              type="text"
              className="exl-input"
              value={toolTags}
              onChange={(e) => setToolTags(e.target.value)}
              placeholder="视频, 自动化"
            />
          </div>
          <div className="loop-field rh-meta-form__full">
            <span className="loop-field__label">简介说明</span>
            <input
              type="text"
              className="exl-input"
              value={toolDesc}
              onChange={(e) => setToolDesc(e.target.value)}
              placeholder="说明这个工具解决什么问题…"
            />
          </div>
          <div className="loop-field">
            <span className="loop-field__label">快捷运行命令（可选）</span>
            <input
              type="text"
              className="exl-input"
              value={toolCmd}
              onChange={(e) => setToolCmd(e.target.value)}
              placeholder="node index.mjs"
            />
          </div>
          <div className="loop-field">
            <span className="loop-field__label">MCP 入口相对路径（可选）</span>
            <input
              type="text"
              className="exl-input"
              value={toolMcpEntry}
              onChange={(e) => setToolMcpEntry(e.target.value)}
              placeholder="src/mcp.mjs"
            />
          </div>
          <div className="rh-meta-form__full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="loop-btn loop-btn--ghost loop-btn--sm"
              onClick={() => setCreateToolOpen(false)}
            >
              取消
            </button>
            <button
              type="submit"
              className="loop-btn loop-btn--primary loop-btn--sm"
              disabled={creatingTool || !toolName.trim()}
            >
              {creatingTool ? '创建中…' : '创建工具'}
            </button>
          </div>
        </form>
      </Dialog>

      {/* ==================== TOOL README / SKILL.MD DIALOG ==================== */}
      <Dialog
        open={Boolean(docModal)}
        onClose={() => setDocModal(null)}
        size="lg"
        title={docModal?.title ?? ''}
        description={docModal?.path}
      >
        {docModal ? (
          <div>
            <div className="rh-preview-bar">
              <span className="rh-card__path">{docModal.path}</span>
              <div className="rh-chips">
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost loop-btn--sm"
                  onClick={() => void copyValue(docModal.content, '文档内容')}
                >
                  <Copy size={13} aria-hidden="true" />
                  复制全文
                </button>
                {docModal.openAction ? (
                  <button
                    type="button"
                    className="loop-btn loop-btn--primary loop-btn--sm"
                    onClick={() => void docModal.openAction?.()}
                  >
                    <FolderOpen size={13} aria-hidden="true" />
                    打开目录
                  </button>
                ) : null}
              </div>
            </div>
            <div className="rh-preview-stage" style={{ alignItems: 'flex-start', justifyContent: 'flex-start' }}>
              <div className="rh-preview-text">
                <MarkdownView content={docModal.content} />
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
