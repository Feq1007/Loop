import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ChevronDown,
  Moon,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  applyAppearance,
  ClosureProofDialog,
  CopilotPanel,
  DropdownMenu,
  FlipList,
  initialMotion,
  initialTheme,
  motionMs,
  MOTION_TIER_LABELS,
  MOTION_TIERS,
  persistMotion,
  persistTheme,
  QuickCaptureDialog,
  Skeleton,
  SkeletonGroup,
  ToastRegion,
  type ClosureProofDraft,
  type DropdownItem,
  type MotionTier,
  type QuickCaptureDraft,
  type Theme,
  type ToastNotice,
} from '../design-system';
import './design-system.css';

const SWATCHES = [
  { name: 'bg', className: 'ds-swatch--bg' },
  { name: 'surface', className: 'ds-swatch--surface' },
  { name: 'ink', className: 'ds-swatch--ink' },
  { name: 'ink-2', className: 'ds-swatch--ink-2' },
  { name: 'ink-3', className: 'ds-swatch--ink-3' },
  { name: 'accent', className: 'ds-swatch--accent' },
  { name: 'ok', className: 'ds-swatch--ok' },
  { name: 'warn', className: 'ds-swatch--warn' },
  { name: 'err', className: 'ds-swatch--err' },
  { name: 'c-explore', className: 'ds-swatch--explore' },
  { name: 'c-review', className: 'ds-swatch--review' },
  { name: 'c-memory', className: 'ds-swatch--memory' },
] as const;

const MOTION_ROWS = [
  { token: '--d-1', label: '微交互' },
  { token: '--d-2', label: '小组件' },
  { token: '--d-3', label: '面板' },
  { token: '--d-4', label: '页面/FLIP' },
  { token: '--d-5', label: '叙事' },
] as const;

interface DemoItem {
  id: string;
  label: string;
}

export function DesignSystemPage() {
  const [theme, setTheme] = useState<Theme>(() => initialTheme());
  const [tier, setTier] = useState<MotionTier>(() => initialMotion());
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const toastSeq = useRef(0);
  const [quickOpen, setQuickOpen] = useState(false);
  const [closureOpen, setClosureOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [skeletonVisible, setSkeletonVisible] = useState(false);
  const [lastCapture, setLastCapture] = useState<QuickCaptureDraft | null>(null);
  const [lastProof, setLastProof] = useState<ClosureProofDraft | null>(null);
  const [motionTick, setMotionTick] = useState(0);
  const [items, setItems] = useState<DemoItem[]>([
    { id: 'a', label: '资料检索' },
    { id: 'b', label: '方案对比' },
    { id: 'c', label: '立项档案' },
  ]);

  useEffect(() => {
    applyAppearance(theme, tier);
  }, [theme, tier]);

  const updateTheme = useCallback((next: Theme) => {
    setTheme(next);
    persistTheme(next);
  }, []);

  const updateTier = useCallback((next: MotionTier) => {
    setTier(next);
    persistMotion(next);
  }, []);

  const pushToast = useCallback((toast: Omit<ToastNotice, 'id'>) => {
    toastSeq.current += 1;
    const id = `ds-toast-${toastSeq.current}`;
    setToasts((current) => [...current.slice(-3), { ...toast, id }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const themeItems: DropdownItem[] = [
    { kind: 'label', label: '明暗主题' },
    {
      kind: 'item',
      id: 'theme-light',
      label: '纸感浅色',
      description: '暖纸底色 · 专注阅读',
      icon: <Sun size={15} aria-hidden="true" />,
      active: theme === 'light',
      onSelect: () => updateTheme('light'),
    },
    {
      kind: 'item',
      id: 'theme-dark',
      label: '夜间工作室',
      description: '深暖黑 · 柔白文字',
      icon: <Moon size={15} aria-hidden="true" />,
      active: theme === 'dark',
      onSelect: () => updateTheme('dark'),
    },
  ];

  const motionItems: DropdownItem[] = [
    { kind: 'label', label: '动效档位' },
    ...MOTION_TIERS.map<DropdownItem>((option) => ({
      kind: 'item',
      id: `motion-${option}`,
      label: MOTION_TIER_LABELS[option],
      description:
        option === 'full'
          ? '完整节奏，保留所有反馈'
          : option === 'reduced'
            ? '降低幅度，适合长时间专注'
            : '仅保留最终状态',
      active: tier === option,
      onSelect: () => updateTier(option),
    })),
  ];

  const addItem = () => {
    setItems((current) => {
      const nextIndex = current.length + 1;
      return [...current, { id: `item-${Date.now()}`, label: `演示阶段 ${nextIndex}` }];
    });
  };

  const removeItem = () => {
    setItems((current) => current.slice(0, -1));
  };

  const reorderItems = () => {
    setItems((current) => (current.length < 2 ? current : [...current].reverse()));
  };

  return (
    <main className="ds-page">
      <header className="ds-topbar">
        <div className="ds-brand">
          <span className="ds-brand__mark" aria-hidden="true">
            <Sparkles size={20} />
          </span>
          <div>
            <strong className="ds-brand__name">Loop</strong>
            <span className="ds-brand__sub">Design System · Phase 2</span>
          </div>
        </div>

        <div className="ds-toolbar">
          <DropdownMenu
            label="切换明暗主题"
            trigger={
              <>
                {theme === 'light' ? (
                  <Sun size={15} aria-hidden="true" />
                ) : (
                  <Moon size={15} aria-hidden="true" />
                )}
                <span>{theme === 'light' ? '纸感浅色' : '夜间工作室'}</span>
                <ChevronDown size={14} aria-hidden="true" />
              </>
            }
            items={themeItems}
          />
          <DropdownMenu
            label="切换动效档位"
            trigger={
              <>
                <span>动效 · {MOTION_TIER_LABELS[tier]}</span>
                <ChevronDown size={14} aria-hidden="true" />
              </>
            }
            items={motionItems}
          />
        </div>
      </header>

      <section className="ds-hero loop-card loop-card--tinted loop-card--flat">
        <span className="loop-eyebrow">Loop design system / Phase 2</span>
        <h1>先把底座做稳，再让每个页面有呼吸。</h1>
        <p>
          纸感浅色、夜间工作室、4px 间距、7 个模块识别色与统一动效节奏都在这里收口。
          组件均为受控 React 实现，业务数据将在 Phase 3 接入真实 API。
        </p>
        <div className="ds-toolbar ds-toolbar--hero">
          <div className="loop-seg" role="group" aria-label="主题">
            <button
              type="button"
              className="loop-seg__btn"
              aria-pressed={theme === 'light'}
              onClick={() => updateTheme('light')}
            >
              浅色
            </button>
            <button
              type="button"
              className="loop-seg__btn"
              aria-pressed={theme === 'dark'}
              onClick={() => updateTheme('dark')}
            >
              深色
            </button>
          </div>
          <div className="loop-seg" role="group" aria-label="动效档位">
            {MOTION_TIERS.map((option) => (
              <button
                key={option}
                type="button"
                className="loop-seg__btn"
                aria-pressed={tier === option}
                onClick={() => updateTier(option)}
              >
                {MOTION_TIER_LABELS[option]}
              </button>
            ))}
          </div>
          <span className="loop-kbd">prefers-reduced-motion</span>
        </div>
      </section>

      <section className="ds-grid" aria-label="设计令牌">
        <article className="loop-card ds-card ds-card--wide">
          <header className="ds-card__head">
            <div>
              <span className="loop-eyebrow">01 / Tokens</span>
              <h2>颜色与语义层</h2>
            </div>
            <span className="loop-pill loop-pill--info">WCAG AA</span>
          </header>
          <div className="ds-swatches">
            {SWATCHES.map((swatch) => (
              <div key={swatch.name} className="ds-swatch-item">
                <span className={`ds-swatch ${swatch.className}`} aria-hidden="true" />
                <span className="ds-swatch-name">--{swatch.name}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="loop-card ds-card">
          <header className="ds-card__head">
            <div>
              <span className="loop-eyebrow">02 / Type</span>
              <h2>字体阶梯</h2>
            </div>
          </header>
          <p className="ds-type-display">专注是一种可被设计的环境。</p>
          <p className="ds-type-body">正文 14px · 强调信息清晰、克制、不喧宾夺主。</p>
          <p className="ds-type-mono">MONO / 11.5px / 01 探索与设计</p>
        </article>

        <article className="loop-card ds-card">
          <header className="ds-card__head">
            <div>
              <span className="loop-eyebrow">03 / Motion</span>
              <h2>三档节奏</h2>
            </div>
            <button
              type="button"
              className="loop-btn loop-btn--ghost loop-btn--sm"
              onClick={() => setMotionTick((value) => value + 1)}
            >
              <RotateCcw size={14} aria-hidden="true" />
              重播
            </button>
          </header>
          <div key={motionTick} className="ds-motion-demo loop-motion-rise">
            <span className="loop-pill loop-pill--ok">动效回放</span>
            <p>当前：{MOTION_TIER_LABELS[tier]}（data-motion={tier}）</p>
          </div>
          <dl className="ds-motion-list">
            {MOTION_ROWS.map((row) => (
              <div key={row.token} className="ds-motion-row">
                <dt>{row.label}</dt>
                <dd>
                  <code>{row.token}</code>
                  <span>{motionMs(row.token, tier)}ms</span>
                </dd>
              </div>
            ))}
          </dl>
        </article>

        <article className="loop-card ds-card">
          <header className="ds-card__head">
            <div>
              <span className="loop-eyebrow">04 / Overlays</span>
              <h2>受控浮层</h2>
            </div>
          </header>
          <p>Portal 下拉、居中快收集、闭环证明与非阻断副驾驶共享同一 z-index 与焦点约定。</p>
          <div className="ds-demo-row">
            <button type="button" className="loop-btn loop-btn--primary" onClick={() => setQuickOpen(true)}>
              打开快收集
            </button>
            <button type="button" className="loop-btn" onClick={() => setClosureOpen(true)}>
              打开闭环证明
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={() => setCopilotOpen(true)}
            >
              <PanelRightOpen size={15} aria-hidden="true" />
              打开副驾驶
            </button>
          </div>
          {lastCapture ? (
            <pre className="ds-payload" aria-label="最近一次快收集回调数据">
              {JSON.stringify(lastCapture, null, 2)}
            </pre>
          ) : (
            <p className="ds-hint">提交后的回调数据会显示在这里，用于验证表单状态。</p>
          )}
          {lastProof ? (
            <pre className="ds-payload" aria-label="最近一次闭环证明回调数据">
              {JSON.stringify(lastProof, null, 2)}
            </pre>
          ) : null}
        </article>

        <article className="loop-card ds-card">
          <header className="ds-card__head">
            <div>
              <span className="loop-eyebrow">05 / Feedback</span>
              <h2>Toast 与骨架</h2>
            </div>
          </header>
          <div className="ds-demo-row">
            <button
              type="button"
              className="loop-btn loop-btn--primary"
              onClick={() =>
                pushToast({
                  title: '组件预览 · 已记录',
                  body: '这是 Toast 的撤销能力演示。',
                  tone: 'ok',
                  actionLabel: '撤销',
                  onAction: () =>
                    pushToast({
                      title: '已撤销',
                      body: '预览操作已撤回。',
                      tone: 'info',
                    }),
                })
              }
            >
              生成可撤销提示
            </button>
            <button
              type="button"
              className="loop-btn"
              onClick={() => setSkeletonVisible((visible) => !visible)}
            >
              {skeletonVisible ? '隐藏骨架' : '显示骨架'}
            </button>
          </div>
          {skeletonVisible ? (
            <div className="ds-skeleton-panel">
              <Skeleton width="58%" height={20} />
              <SkeletonGroup rows={3} />
              <Skeleton width={120} height={32} radius="var(--r-pill)" />
            </div>
          ) : (
            <p className="ds-hint">骨架屏用于 &gt; 300ms 的异步加载；关闭动效时停止流光。</p>
          )}
        </article>

        <article className="loop-card ds-card ds-card--wide">
          <header className="ds-card__head">
            <div>
              <span className="loop-eyebrow">06 / Layout transition</span>
              <h2>FLIP 列表过渡</h2>
            </div>
            <div className="ds-demo-row">
              <button type="button" className="loop-btn loop-btn--sm" onClick={addItem}>
                <Plus size={14} aria-hidden="true" />
                添加
              </button>
              <button
                type="button"
                className="loop-btn loop-btn--sm"
                onClick={reorderItems}
                disabled={items.length < 2}
              >
                <ArrowDownUp size={14} aria-hidden="true" />
                反转
              </button>
              <button
                type="button"
                className="loop-btn loop-btn--ghost loop-btn--sm"
                onClick={removeItem}
                disabled={items.length === 0}
              >
                <Trash2 size={14} aria-hidden="true" />
                删除
              </button>
            </div>
          </header>
          {items.length === 0 ? (
            <p className="ds-hint">列表为空。添加一项以观察 FLIP 补位。</p>
          ) : (
            <FlipList className="ds-flip-list">
              {items.map((item) => (
                <div key={item.id} data-flip-id={item.id} className="loop-card ds-flip-item">
                  {item.label}
                </div>
              ))}
            </FlipList>
          )}
        </article>
      </section>

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
      <QuickCaptureDialog
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        onSubmit={(draft) => {
          setLastCapture(draft);
          pushToast({
            title: '快收集回调已触发',
            body: draft.title,
            tone: 'info',
          });
        }}
      />
      <ClosureProofDialog
        open={closureOpen}
        onClose={() => setClosureOpen(false)}
        onSubmit={(draft) => {
          setLastProof(draft);
          pushToast({
            title: '闭环证明回调已触发',
            body: `${draft.closureType} · ${draft.summary.slice(0, 24)}`,
            tone: 'ok',
          });
        }}
      />
      <CopilotPanel open={copilotOpen} onClose={() => setCopilotOpen(false)}>
        <div className="ds-copilot-copy">
          <p>
            这是受控的右侧非阻断副驾驶浮板。它不创建遮罩，也不拦截主视口交互。
          </p>
          <div className="loop-inline-note">
            <Sparkles size={15} aria-hidden="true" />
            <span>
              Phase 3 将在此接入统一 Runtime 与 Proposal 审批流；当前仅用于布局、焦点与
              Esc 关闭验证。
            </span>
          </div>
        </div>
      </CopilotPanel>
    </main>
  );
}
