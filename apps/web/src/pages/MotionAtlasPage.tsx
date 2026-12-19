import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { flushSync } from 'react-dom';
import {
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  FileText,
  Link2,
  Menu,
  MousePointer2,
  Pause,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { Dialog } from '../design-system';
import { MOTION_BASE_MS, currentMotionTier, rippleAt, runFlip } from '../design-system/motion';
import {
  MOTION_CATALOG,
  MOTION_GROUPS,
  motionEntriesByGroup,
  type MotionCatalogEntry,
} from '../design-system/motion-catalog';
import { useUiStore } from '../stores/ui-store';
import './motion-atlas.css';

const GROUP_HINTS: Record<string, string> = {};
for (const group of MOTION_GROUPS) GROUP_HINTS[group.no] = group.hint;

const WIDE_IDS = new Set(['danmaku', 'tag-add-remove', 'time-strip', 'time-field', 'icon-motion']);
const COL_IDS = new Set([
  'follow-cursor',
  'pointer-bg',
  'pointer-trail',
  'tilt',
  'spotlight',
  'flip-layout',
  'skeleton',
  'error-feedback',
  'ai-deck',
  'time-strip',
  'time-field',
  'icon-motion',
  'tag-add-remove',
]);

/* ------------------------------ 01 ------------------------------ */

function HoverDemo() {
  return (
    <>
      <button type="button" className="btn btn-ghost">
        悬停我
      </button>
      <a className="ulink" href="#/hub/motion" onClick={(event) => event.preventDefault()}>
        下划线生长
      </a>
    </>
  );
}

function DropdownDemo() {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('按截止时间');
  const options = ['按截止时间', '按优先级', '按目标'];
  return (
    <div className={`dd ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="btn btn-ghost"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((previous) => !previous)}
      >
        {value}
        <ChevronDown size={14} aria-hidden="true" className="ic" />
      </button>
      <div className="dd-menu" role="menu">
        {options.map((label, index) => (
          <button
            key={label}
            type="button"
            role="menuitemradio"
            aria-checked={value === label}
            className={`dd-item ${value === label ? 'is-active' : ''}`}
            style={{ '--di': index } as CSSProperties}
            onClick={() => {
              setValue(label);
              setOpen(false);
            }}
          >
            {label}
            {value === label ? <Check size={14} aria-hidden="true" className="ic dd-check" /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

function MagneticDemo() {
  const onMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (currentMotionTier() === 'off') return;
    const rect = event.currentTarget.getBoundingClientRect();
    const inner = event.currentTarget.querySelector<HTMLElement>('.btn-label');
    if (!inner) return;
    const strength = currentMotionTier() === 'reduced' ? 0.18 : 0.35;
    const dx = (event.clientX - (rect.left + rect.width / 2)) * strength;
    const dy = (event.clientY - (rect.top + rect.height / 2)) * strength;
    inner.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  };
  const reset = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const inner = event.currentTarget.querySelector<HTMLElement>('.btn-label');
    if (inner) inner.style.transform = '';
  };
  return (
    <button
      type="button"
      className="btn btn-primary"
      onPointerMove={onMove}
      onPointerLeave={reset}
    >
      <span
        className="btn-label"
        style={{ transition: 'transform var(--d-3) var(--ease-spring)' }}
      >
        <Plus size={14} aria-hidden="true" /> 靠近我
      </span>
    </button>
  );
}

function FollowCursorDemo() {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)));
    const ny = Math.max(-1, Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)));
    setOffset({ x: nx * 4, y: ny * 4 });
  };
  return (
    <div
      className="motion-atlas-follow"
      style={{ display: 'grid', placeItems: 'center', width: '100%', padding: '8px 0' }}
      onPointerMove={onMove}
      onPointerLeave={() => setOffset({ x: 0, y: 0 })}
    >
      <div className="core-face big" aria-hidden="true">
        <i className="eye">
          <b className="pupil" style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }} />
        </i>
        <i className="eye">
          <b className="pupil" style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }} />
        </i>
      </div>
    </div>
  );
}

/* ------------------------------ 02 ------------------------------ */

function CustomCursorDemo() {
  return (
    <div style={{ display: 'grid', gap: 6, justifyItems: 'center', textAlign: 'center' }}>
      <MousePointer2 size={22} aria-hidden="true" />
      <span className="hub-inline-note">系统光标保持可见</span>
      <span className="pill">已停用</span>
    </div>
  );
}

function PointerGlowDemo() {
  const [point, setPoint] = useState({ x: 50, y: 50 });
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setPoint({
      x: Math.round(((event.clientX - rect.left) / rect.width) * 100),
      y: Math.round(((event.clientY - rect.top) / rect.height) * 100),
    });
  };
  return (
    <div
      className="motion-atlas-glow"
      style={{ '--mx': `${point.x}%`, '--my': `${point.y}%` } as CSSProperties}
      onPointerMove={onMove}
    >
      在这里移动
    </div>
  );
}

function PointerTrailDemo() {
  return (
    <div style={{ display: 'grid', gap: 6, textAlign: 'center' }}>
      <Sparkles size={20} aria-hidden="true" style={{ justifySelf: 'center' }} />
      <span className="hub-inline-note">快速划过页面任意区域查看全局拖尾</span>
      <span className="pill">由外观菜单开关控制</span>
    </div>
  );
}

/* ------------------------------ 03 ------------------------------ */

function TiltDemo() {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hover: false });
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const ny = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    setTilt({
      rx: -ny * 8,
      ry: nx * 8,
      gx: Math.round((nx + 1) * 50),
      gy: Math.round((ny + 1) * 50),
      hover: true,
    });
  };
  return (
    <div
      className="mini-card"
      style={
        {
          '--hue': 'var(--c-research)',
          transform: tilt.hover
            ? `perspective(900px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`
            : 'perspective(900px)',
          transition: 'transform var(--d-2) var(--ease-out)',
        } as CSSProperties
      }
      onPointerMove={onMove}
      onPointerLeave={() => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, hover: false })}
    >
      <span className="tag" style={{ '--hue': 'var(--c-research)' } as CSSProperties}>
        聚焦
      </span>
      <b>倾斜我</b>
      <small>±8° · 带高光</small>
      <i
        className="glare"
        style={
          {
            opacity: tilt.hover ? 1 : 0,
            '--gx': `${tilt.gx}%`,
            '--gy': `${tilt.gy}%`,
          } as CSSProperties
        }
      />
    </div>
  );
}

function RevealDemo() {
  return (
    <div className="mini-card reveal-card">
      <b>悬停显现</b>
      <small>默认只显示结论</small>
      <div className="reveal-more">
        来源：真实会话
        <br />
        置信度 92% · 可撤回
      </div>
    </div>
  );
}

function TooltipDemo() {
  const [active, setActive] = useState<string | null>(null);
  const items = [
    { id: 'pin', label: '置顶', hint: '置顶到侧栏', Icon: Pin },
    { id: 'link', label: '关联到目标', hint: '关联到目标', Icon: Link2 },
    { id: 'trash', label: '删除', hint: '删除 · 可在 7 天内恢复', Icon: Trash2 },
  ];
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {items.map(({ id, label, hint, Icon }) => (
        <span
          key={id}
          className="motion-atlas-tip-wrap"
          onMouseEnter={() => setActive(id)}
          onMouseLeave={() => setActive(null)}
          onFocus={() => setActive(id)}
          onBlur={() => setActive(null)}
        >
          <button type="button" className="btn-icon" aria-label={label}>
            <Icon size={16} aria-hidden="true" />
          </button>
          {active === id ? (
            <span role="tooltip" className="motion-atlas-tip">
              {hint}
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

/* ------------------------------ 04 ------------------------------ */

function SpotlightDemo() {
  const [point, setPoint] = useState({ x: -999, y: -999 });
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setPoint({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  };
  return (
    <div
      className="lab-stage"
      style={{ width: '100%', minHeight: 0, padding: 0, gap: 8, background: 'none', border: 0, boxShadow: 'none' }}
      data-spotlight
      onPointerMove={onMove}
      onPointerLeave={() => setPoint({ x: -999, y: -999 })}
    >
      {['方案 A · 稳妥', '方案 B · 推荐'].map((label) => (
        <div
          key={label}
          className="option mini"
          style={{ '--mx': `${point.x}px`, '--my': `${point.y}px` } as CSSProperties}
        >
          <b>{label.split(' · ')[0]}</b>
          <small>{label.split(' · ')[1]}</small>
        </div>
      ))}
    </div>
  );
}

function SharedElementDemo() {
  const [selected, setSelected] = useState<string | null>(null);
  const letters = [
    { key: 'A', hue: 'var(--c-explore)', title: '方案 A · 稳妥', detail: '从缩略图「长」成详情卡片 · FLIP 共享元素' },
    { key: 'B', hue: 'var(--c-research)', title: '方案 B · 推荐', detail: '同一元素位置过渡，不改动其它卡片布局' },
    { key: 'C', hue: 'var(--c-plan)', title: '方案 C · 保守', detail: '再次点击或关闭回到缩略图' },
  ];
  const current = letters.find((item) => item.key === selected) ?? null;
  return (
    <div className="share-stage" style={{ display: 'grid', gap: 10, width: '100%' }}>
      <div style={{ display: 'flex', gap: 8 }}>
        {letters.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`share-thumb ${selected === item.key ? 'is-active' : ''}`}
            style={{ '--hue': item.hue } as CSSProperties}
            onClick={() => setSelected(selected === item.key ? null : item.key)}
          >
            <b>{item.key}</b>
          </button>
        ))}
      </div>
      {current ? (
        <div className="motion-atlas-shared" style={{ '--hue': current.hue } as CSSProperties}>
          <b>{current.title}</b>
          <small>{current.detail}</small>
          <button
            type="button"
            className="btn btn-ghost sm"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => setSelected(null)}
          >
            关闭详情
          </button>
        </div>
      ) : (
        <small className="hub-inline-note">点击任意字母缩略图查看共享元素展开</small>
      )}
    </div>
  );
}

/* ------------------------------ 05 ------------------------------ */

function CarouselDemo() {
  const slides = [
    { hue: 'var(--c-explore)', title: '证据 1 / 3：用户访谈 · 信息过载是第一痛点' },
    { hue: 'var(--c-research)', title: '证据 2 / 3：克制配色 + 强反馈' },
    { hue: 'var(--c-schedule)', title: '证据 3 / 3：动效降低 23% 的误操作' },
  ];
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % slides.length), 4000);
    return () => window.clearInterval(timer);
  }, [playing, slides.length]);
  const move = (direction: number) =>
    setIndex((value) => (value + direction + slides.length) % slides.length);
  return (
    <div style={{ width: '100%' }}>
      <div className="carousel">
        <div className="car-track" style={{ transform: `translateX(-${index * 100}%)` }}>
          {slides.map((slide) => (
            <div key={slide.title} className="car-slide" style={{ '--hue': slide.hue } as CSSProperties}>
              <small>方案证据</small>
              <b>{slide.title}</b>
            </div>
          ))}
        </div>
      </div>
      <div className="car-ctrl" style={{ marginTop: 8 }}>
        <button type="button" className="btn-icon sm" aria-label="上一张" onClick={() => move(-1)}>
          <ChevronLeft size={14} aria-hidden="true" />
        </button>
        <div style={{ display: 'flex', gap: 4 }}>
          {slides.map((slide, i) => (
            <button
              key={slide.title}
              type="button"
              className="btn-icon sm"
              style={{ width: 8, height: 8, minWidth: 0, borderRadius: 99 }}
              aria-label={`第 ${i + 1} 张`}
              aria-pressed={index === i}
              onClick={() => setIndex(i)}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 99,
                  background: index === i ? 'var(--accent)' : 'var(--line-2)',
                }}
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn-icon sm"
          aria-label={playing ? '暂停' : '播放'}
          onClick={() => setPlaying((value) => !value)}
        >
          {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
        </button>
        <button type="button" className="btn-icon sm" aria-label="下一张" onClick={() => move(1)}>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function TabsDemo() {
  const [tab, setTab] = useState(0);
  const tabs = ['概览', '风险', '证据'];
  const panels = [
    '指示条在标签间滑动，内容按方向进出。',
    '风险：范围蔓延、动效过量。',
    '证据：3 份研究资料。',
  ];
  return (
    <div className="tabs mini" style={{ width: '100%' }}>
      <div className="tab-list" role="tablist" aria-label="方案详情">
        {tabs.map((label, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={tab === i}
            className={`tab ${tab === i ? 'is-active' : ''}`}
            onClick={() => setTab(i)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="tab-panels">
        {panels.map((text, i) => (
          <div key={text} className={`tab-panel ${tab === i ? 'is-active' : ''}`}>
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>
              {text}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function IconMorphDemo() {
  const [playing, setPlaying] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [added, setAdded] = useState(false);
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <button
        type="button"
        className="btn-icon"
        aria-label={playing ? '暂停' : '播放'}
        onClick={() => setPlaying((value) => !value)}
      >
        {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="morph-add"
        aria-label="添加"
        onClick={() => setAdded((value) => !value)}
      >
        {added ? <Check size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="btn-icon"
        aria-label={menuOpen ? '关闭菜单' : '菜单'}
        onClick={() => setMenuOpen((value) => !value)}
      >
        {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}

/* ------------------------------ 06 ------------------------------ */

function RippleDemo() {
  return (
    <button
      type="button"
      className="btn btn-ghost big"
      style={{ position: 'relative', overflow: 'hidden' }}
      onPointerDown={(event) => rippleAt(event.currentTarget, event.clientX, event.clientY)}
    >
      点我
    </button>
  );
}

function SuccessDemo() {
  const [state, setState] = useState<'idle' | 'is-loading' | 'is-success'>('idle');
  useEffect(() => {
    if (state === 'is-loading') {
      const timer = window.setTimeout(() => setState('is-success'), 700);
      return () => window.clearTimeout(timer);
    }
    if (state === 'is-success') {
      const timer = window.setTimeout(() => setState('idle'), 1600);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [state]);
  return (
    <button
      type="button"
      className={`btn btn-primary ${state}`}
      onClick={() => {
        if (state === 'idle') setState('is-loading');
      }}
      aria-busy={state === 'is-loading'}
    >
      <span className="btn-label">保存</span>
    </button>
  );
}

function NumberRollDemo() {
  const [target, setTarget] = useState(128);
  const [value, setValue] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 900);
      setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return (
    <>
      <b className="odo big-odo">{value}</b>
      <button
        type="button"
        className="btn-icon"
        aria-label="随机变化"
        onClick={() => setTarget((current) => (current === 128 ? 72 : current === 72 ? 256 : 128))}
      >
        <RefreshCw size={16} aria-hidden="true" />
      </button>
    </>
  );
}

function ToastDemo() {
  const pushToast = useUiStore((state) => state.pushToast);
  return (
    <>
      <button
        type="button"
        className="btn btn-ghost sm"
        onClick={() => pushToast({ title: '已保存', body: '成功反馈 · 来自动效图谱演示', tone: 'ok' })}
      >
        成功
      </button>
      <button
        type="button"
        className="btn btn-ghost sm"
        onClick={() => pushToast({ title: '提示信息', body: '轻提示 · 底部堆叠 · 可撤销', tone: 'info' })}
      >
        信息
      </button>
      <button
        type="button"
        className="btn btn-ghost sm"
        onClick={() => pushToast({ title: '保存失败', body: '错误反馈 · 来自动效图谱演示', tone: 'err' })}
      >
        错误
      </button>
    </>
  );
}

function DrawerDemo() {
  const [open, setOpen] = useState(false);
  const setQuickCaptureOpen = useUiStore((state) => state.setQuickCaptureOpen);
  const setCopilotOpen = useUiStore((state) => state.setCopilotOpen);
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button type="button" className="btn btn-ghost sm" onClick={() => setOpen(true)}>
          打开抽屉
        </button>
        <button type="button" className="btn btn-ghost sm" onClick={() => setQuickCaptureOpen(true)}>
          居中快收集
        </button>
        <button type="button" className="btn btn-ghost sm" onClick={() => setCopilotOpen(true)}>
          副驾驶
        </button>
      </div>
      <div className="motion-atlas-drawer-demo" aria-hidden={!open}>
        <div className="motion-atlas-drawer-layer">
          <aside
            className={`motion-atlas-drawer ${open ? 'is-open' : ''}`}
            onTransitionEnd={() => undefined}
          >
            <b>右侧抽屉</b>
            <small className="hub-inline-note">右侧滑入 · 背景模糊 · Esc 关闭</small>
            <button
              type="button"
              className="btn btn-ghost sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => setOpen(false)}
            >
              关闭
            </button>
          </aside>
        </div>
      </div>
    </>
  );
}

function FlipLayoutDemo() {
  const [items, setItems] = useState(['晨间规划', '深度工作', '阅读']);
  const containerRef = useRef<HTMLUListElement>(null);
  const nextKey = useRef(1);
  const shuffle = () => {
    const container = containerRef.current;
    if (!container) return;
    runFlip(container, () => {
      flushSync(() => {
        setItems((previous) => [...previous].reverse());
      });
    });
  };
  const add = () => {
    const container = containerRef.current;
    if (!container) return;
    const label = `新行动 ${nextKey.current}`;
    nextKey.current += 1;
    runFlip(container, () => {
      flushSync(() => {
        setItems((previous) => [...previous, label]);
      });
    });
  };
  return (
    <div style={{ width: '100%' }}>
      <ul className="flip-list" ref={containerRef}>
        {items.map((label) => (
          <li key={label} data-flip-id={label}>
            {label}
          </li>
        ))}
      </ul>
      <div className="row" style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <button type="button" className="btn btn-ghost sm" onClick={shuffle}>
          打乱
        </button>
        <button type="button" className="btn btn-ghost sm" onClick={add}>
          添加
        </button>
      </div>
    </div>
  );
}

interface TagItem {
  id: string;
  label: string;
  hue: string;
}

function TagDemo() {
  const [tags, setTags] = useState<TagItem[]>([
    { id: 'lt-1', label: '开源', hue: 'var(--c-explore)' },
    { id: 'lt-2', label: '科普', hue: 'var(--c-research)' },
    { id: 'lt-3', label: '闭环', hue: 'var(--c-schedule)' },
  ]);
  const [input, setInput] = useState('');
  const seq = useRef(4);
  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = input.trim();
    if (!label) return;
    const id = `lt-${seq.current}`;
    seq.current += 1;
    setTags((previous) => [...previous, { id, label, hue: 'var(--c-plan)' }]);
    setInput('');
  };
  return (
    <div style={{ display: 'grid', gap: 8, justifyItems: 'center', width: '100%' }}>
      <div className="tag-lab-list">
        {tags.map((tag) => (
          <span
            key={tag.id}
            className="tag-chip"
            style={{ '--hue': tag.hue } as CSSProperties}
            data-flip-id={tag.id}
          >
            <span>#{tag.label}</span>
            <button
              type="button"
              className="tag-chip-del"
              aria-label={`删除标签 ${tag.label}`}
              onClick={() => setTags((previous) => previous.filter((item) => item.id !== tag.id))}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <form onSubmit={add} style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 360 }}>
        <input
          className="input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          style={{ height: 34, fontSize: 12 }}
          placeholder="输入标签名回车添加，点 × 删除…"
          autoComplete="off"
          aria-label="新标签名"
        />
        <button type="submit" className="btn btn-primary sm">
          <span className="btn-label">添加</span>
        </button>
      </form>
    </div>
  );
}

/* ------------------------------ 07 ------------------------------ */

function AccordionDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className={`phase mini ${open ? 'is-open' : ''}`} style={{ width: '100%' }}>
      <button
        type="button"
        className="phase-head"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="phase-title">
          <b>展开我</b>
          <small>高度与箭头联动</small>
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className="ic acc-chev"
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform var(--d-3) var(--ease-out)' }}
        />
      </button>
      <div className="acc-body">
        <div className="acc-inner">
          <p className="muted" style={{ margin: 0, padding: 16 }}>
            里程碑、行动、验收标准按层级展开。
          </p>
        </div>
      </div>
    </div>
  );
}

function SkeletonDemo() {
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    const timer = window.setTimeout(() => setLoading(false), 1200);
    return () => window.clearTimeout(timer);
  }, [tick]);
  return (
    <div style={{ width: '100%' }}>
      <div className={`skel-demo ${loading ? 'is-loading' : ''}`}>
        <span className="skeleton s-line w60" />
        <span className="skeleton s-line w90" />
        <span className="skeleton s-line w40" />
        <p className="skel-real">数据已加载完成 ✓</p>
      </div>
      <button type="button" className="btn btn-ghost sm" onClick={() => setTick((value) => value + 1)}>
        重新加载
      </button>
    </div>
  );
}

function DialogDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
        打开弹窗
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="确认删除？"
        description="从点击位置放大 · 仅用于需确认的不可逆操作。"
        size="md"
      >
        <p className="hub-inline-note" style={{ marginBottom: 12 }}>
          这是受控 React Dialog：焦点陷阱、Esc 关闭、背景滚动锁定。
        </p>
        <div className="loop-actions">
          <button type="button" className="btn btn-ghost sm" onClick={() => setOpen(false)}>
            取消
          </button>
          <button type="button" className="btn btn-primary sm" onClick={() => setOpen(false)}>
            确认
          </button>
        </div>
      </Dialog>
    </>
  );
}

function ErrorDemo() {
  const [error, setError] = useState(false);
  const [value, setValue] = useState('');
  return (
    <>
      <div className={`field ${error ? 'is-error' : ''}`} style={{ width: '100%', maxWidth: 240 }}>
        <input
          className="input"
          value={value}
          placeholder="输入邮箱"
          aria-label="输入邮箱"
          aria-invalid={error}
          onChange={(event) => {
            setValue(event.target.value);
            setError(false);
          }}
        />
        <p className="field-err">邮箱格式不对，例如 feq@loop.ai</p>
      </div>
      <button
        type="button"
        className="btn btn-ghost sm"
        onClick={() => setError(!value.includes('@'))}
      >
        提交
      </button>
    </>
  );
}

function PageTransitionDemo() {
  const navigateHub = useUiStore((state) => state.navigateHub);
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <button type="button" className="btn btn-ghost sm" onClick={() => navigateHub('explore')}>
        去探索
      </button>
      <button type="button" className="btn btn-ghost sm" onClick={() => navigateHub('goals')}>
        去规划
      </button>
      <button type="button" className="btn btn-ghost sm" onClick={() => navigateHub('memory')}>
        去记忆
      </button>
    </div>
  );
}

/* ------------------------------ 08 ------------------------------ */

function DanmakuDemo() {
  const items = [
    { lane: 12, dur: '16s', delay: '-1.5s', hue: 'var(--c-explore)', tag: '#架构', text: '多空间长期记忆支持「跨空间只读引用个人偏好」' },
    { lane: 68, dur: '20s', delay: '-8s', hue: 'var(--c-research)', tag: '#科普', text: '用 HTML 矢量帧做 B+ 树分裂动画替代 AE' },
    { lane: 124, dur: '18s', delay: '-13s', hue: 'var(--c-plan)', tag: '#阅读', text: '把 DDIA 第 5 章主从延迟改写成 3 分钟交互图解' },
    { lane: 12, dur: '22s', delay: '-18s', hue: 'var(--c-schedule)', tag: '#闭环', text: '把本周闭环进度贴到桌面，随时知道自己在第几步' },
    { lane: 124, dur: '19s', delay: '-3s', hue: 'var(--c-memory)', tag: '#记忆', text: '有 4 条记忆等待确认，确认后 AI 才会继续使用' },
  ];
  return (
    <div className="lab-danmaku" aria-label="动效图谱：闪念流星弹幕示例">
      {items.map((item, index) => (
        <div
          key={index}
          className="dm-comet"
          style={
            {
              '--lane-top': `${item.lane}px`,
              '--dm-dur': item.dur,
              '--dm-delay': item.delay,
              '--hue': item.hue,
            } as CSSProperties
          }
        >
          <span className="dm-dot" />
          <span className="tag-chip dm-tag-chip">{item.tag}</span>
          <span className="dm-text">{item.text}</span>
        </div>
      ))}
    </div>
  );
}

function AiDeckDemo() {
  const slides = [
    { title: '先处理今日最关键的 1 件事', meta: '建议 1 / 3' },
    { title: '把长任务拆成 3 个可验证步骤', meta: '建议 2 / 3' },
    { title: '午后留出 30 分钟复盘', meta: '建议 3 / 3' },
  ];
  const [index, setIndex] = useState(0);
  const move = (direction: number) =>
    setIndex((value) => (value + direction + slides.length) % slides.length);
  const slide = slides[index];
  return (
    <div className="mini-card" style={{ width: '100%', maxWidth: 280 }} key={index}>
      <span className="tag" style={{ '--hue': 'var(--accent)' } as CSSProperties}>
        <Sparkles size={12} aria-hidden="true" /> AI 建议
      </span>
      <b>{slide.title}</b>
      <small>{slide.meta} · 上下切换首尾循环</small>
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        <button type="button" className="btn-icon sm" aria-label="上一条" onClick={() => move(-1)}>
          <ChevronUp size={14} aria-hidden="true" />
        </button>
        <button type="button" className="btn-icon sm" aria-label="下一条" onClick={() => move(1)}>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------ 09 ------------------------------ */

function TimeStripDemo() {
  const [replay, setReplay] = useState(0);
  const segments = [
    { key: 'a', grow: 34, hue: 'var(--c-explore)' },
    { key: 'b', grow: 28, hue: 'var(--c-research)' },
    { key: 'c', grow: 22, hue: 'var(--c-plan)' },
    { key: 'd', grow: 16, hue: 'var(--c-schedule)' },
  ];
  return (
    <div style={{ width: '100%' }}>
      <div className="time-strip lab-time-strip" key={replay}>
        {segments.map((segment, index) => (
          <i
            key={segment.key}
            className="time-strip-seg"
            style={
              {
                '--hue': segment.hue,
                '--i': index,
                flexGrow: segment.grow,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="lab-time-meta" style={{ marginTop: 10 }}>
        <button
          type="button"
          className="btn btn-ghost sm"
          onClick={() => setReplay((value) => value + 1)}
        >
          <RefreshCw size={13} aria-hidden="true" /> 重播时长条
        </button>
        <small className="muted">今日已记录 4h10m · 4 个任务（演示）</small>
      </div>
    </div>
  );
}

/* ------------------------------ 10 ------------------------------ */

function TimeFieldDemo() {
  const [date, setDate] = useState('2026-12-19');
  const [time, setTime] = useState('10:30');
  return (
    <div className="lab-tf-demo" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <label className="qc-chip-ctrl">
        <CalendarDays size={14} aria-hidden="true" />
        <span>日期</span>
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} aria-label="示例日期" />
      </label>
      <label className="qc-chip-ctrl">
        <Clock size={14} aria-hidden="true" />
        <span>时间</span>
        <input type="time" value={time} onChange={(event) => setTime(event.target.value)} aria-label="示例时间" />
      </label>
    </div>
  );
}

/* ------------------------------ 11 ------------------------------ */

function IconSpecTile() {
  return (
    <div className="lab-tile wide" data-motion-id="icon-spec">
      <div className="lab-stage col">
        <div className="icon-lab">
          <div className="icon-spec">
            <div className="icon-spec-grid" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
                <path d="m8 12.2 2.8 2.8L16 9.6" />
              </svg>
            </div>
            <div className="icon-spec-list">
              <div className="icon-spec-item">
                <b>24×24</b>
                <span>统一网格，主体落在 3.5–20.5 安全区内</span>
              </div>
              <div className="icon-spec-item">
                <b>stroke 1.7</b>
                <span>圆头圆角 · 纯描边无填充 · 颜色跟随 currentColor</span>
              </div>
              <div className="icon-spec-item">
                <b>图标来源</b>
                <span>lucide-react 线性图标 · 与全站描边体系一致</span>
              </div>
            </div>
          </div>
          <div className="icon-modes">
            <span className="icon-mode">
              <b>hover</b>悬停轻弹
            </span>
            <span className="icon-mode">
              <b>click</b>状态切换
            </span>
            <span className="icon-mode">
              <b>loop</b>循环呼吸
            </span>
            <span className="icon-mode">
              <b>off</b>三档降级
            </span>
          </div>
        </div>
      </div>
      <div className="lab-cap">
        <b>图标规范</b>
        <small>全站图标共用 24 网格与 1.7 描边；动效必须来自第 32 项「图标微动效」</small>
      </div>
    </div>
  );
}

function IconMotionDemo() {
  const [toggled, setToggled] = useState(false);
  const copies = [
    { label: '直接勾选', sub: 'hover · pop', Icon: Check },
    { label: '文件 / 产物', sub: 'hover · draw', Icon: FileText },
    { label: '验证链接', sub: 'hover · draw', Icon: Link2 },
    { label: '验收总结', sub: 'hover · draw', Icon: FileText },
    { label: '提醒', sub: 'loop · breathe', Icon: Bell },
    { label: toggled ? '已完成' : '添加', sub: 'click · toggle', Icon: toggled ? Check : Plus },
  ];
  return (
    <div className="icon-row" style={{ width: '100%' }}>
      {copies.map(({ label, sub, Icon }) => (
        <button
          key={label}
          type="button"
          className={`icon-cell ${label === '提醒' ? 'is-loop' : ''} ${
            label === '已完成' || label === '添加' ? 'is-toggle' : ''
          }`}
          data-il="draw"
          onClick={() => {
            if (label === '已完成' || label === '添加') setToggled((value) => !value);
          }}
        >
          <Icon size={28} aria-hidden="true" strokeWidth={1.7} />
          <b>{label}</b>
          <small>{sub}</small>
        </button>
      ))}
    </div>
  );
}

/* ------------------------------ dispatcher ------------------------------ */

function MotionDemo({ id }: { id: string }) {
  switch (id) {
    case 'hover':
      return <HoverDemo />;
    case 'dropdown':
      return <DropdownDemo />;
    case 'magnetic':
      return <MagneticDemo />;
    case 'follow-cursor':
      return <FollowCursorDemo />;
    case 'custom-cursor':
      return <CustomCursorDemo />;
    case 'pointer-bg':
      return <PointerGlowDemo />;
    case 'pointer-trail':
      return <PointerTrailDemo />;
    case 'tilt':
      return <TiltDemo />;
    case 'reveal':
      return <RevealDemo />;
    case 'tooltip':
      return <TooltipDemo />;
    case 'spotlight':
      return <SpotlightDemo />;
    case 'shared-element':
      return <SharedElementDemo />;
    case 'carousel':
      return <CarouselDemo />;
    case 'tabs':
      return <TabsDemo />;
    case 'icon-morph':
      return <IconMorphDemo />;
    case 'ripple':
      return <RippleDemo />;
    case 'success':
      return <SuccessDemo />;
    case 'number-roll':
      return <NumberRollDemo />;
    case 'toast':
      return <ToastDemo />;
    case 'drawer-capture-copilot':
      return <DrawerDemo />;
    case 'flip-layout':
      return <FlipLayoutDemo />;
    case 'accordion':
      return <AccordionDemo />;
    case 'skeleton':
      return <SkeletonDemo />;
    case 'dialog':
      return <DialogDemo />;
    case 'error-feedback':
      return <ErrorDemo />;
    case 'page-transition':
      return <PageTransitionDemo />;
    case 'danmaku':
      return <DanmakuDemo />;
    case 'ai-deck':
      return <AiDeckDemo />;
    case 'time-strip':
      return <TimeStripDemo />;
    case 'time-field':
      return <TimeFieldDemo />;
    case 'icon-motion':
      return <IconMotionDemo />;
    case 'tag-add-remove':
      return <TagDemo />;
    default:
      return null;
  }
}

function AtlasTile({ entry }: { entry: MotionCatalogEntry }) {
  const wide = WIDE_IDS.has(entry.id);
  const stageClass = COL_IDS.has(entry.id) ? 'col' : '';
  return (
    <div
      className={`lab-tile ${wide ? 'wide' : ''}`}
      data-motion-id={entry.id}
      data-motion-no={entry.no}
    >
      <div
        className={`lab-stage ${stageClass} ${entry.id === 'danmaku' ? 'pad0' : ''}`}
      >
        <MotionDemo id={entry.id} />
      </div>
      <div className="lab-cap">
        <b>
          {String(entry.no).padStart(2, '0')} · {entry.name}
        </b>
        <small>{entry.summary}</small>
      </div>
    </div>
  );
}

const TOKEN_ROWS = [
  { key: '--d-1', label: '悬停 / 按压' },
  { key: '--d-2', label: '气泡 / 下拉' },
  { key: '--d-3', label: '抽屉 / 弹窗' },
  { key: '--d-4', label: '转场 / 共享元素' },
  { key: '--d-5', label: '数字 / 图表' },
] as const;

export function MotionAtlasPage() {
  const [tokenPlayKey, setTokenPlayKey] = useState(0);
  return (
    <section className="page hub-page" data-page="motion">
      <div className="page-head lab-head">
        <div>
          <p className="eyebrow">设计系统 · Motion</p>
          <h1 className="h1">
            动效不是装饰，
            <br />
            是界面在<em className="hl">回应</em>你。
          </h1>
          <p className="lede">
            每个动效都要回答三个问题：它回应了什么操作？它说明了什么关系？去掉它用户会失去什么？
          </p>
        </div>
        <div className="tokens-card is-playing" key={tokenPlayKey}>
          {TOKEN_ROWS.map((row) => (
            <div key={row.key} className="tk-row">
              <span>{row.key.replace('--', '')}</span>
              <i style={{ '--d': `${MOTION_BASE_MS[row.key]}ms` } as CSSProperties} />
              <b>{MOTION_BASE_MS[row.key]}ms</b>
              <small>{row.label}</small>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost sm"
            onClick={() => setTokenPlayKey((value) => value + 1)}
          >
            <Play size={13} aria-hidden="true" className="ic" />
            播放时长对比
          </button>
        </div>
      </div>

      <p className="motion-atlas-atlas-note">
        <Target size={13} aria-hidden="true" />
        32 项动效目录 · 来源 apps/web/src/design-system/motion-catalog.ts · 组件只能从这里选择动效
      </p>

      {MOTION_GROUPS.map((group) => (
        <div className="lab-group" key={group.no}>
          <div className="lab-group-head">
            <span className="lab-no">{group.no}</span>
            <h3>{group.title}</h3>
            <small>{group.hint}</small>
          </div>
          <div className="lab-tiles">
            {group.no === '11' ? <IconSpecTile /> : null}
            {motionEntriesByGroup(group.no).map((entry) => (
              <AtlasTile key={entry.id} entry={entry} />
            ))}
          </div>
        </div>
      ))}

      <p className="motion-atlas-atlas-note" style={{ marginTop: 'var(--s-6)' }}>
        <Check size={13} aria-hidden="true" />
        {MOTION_CATALOG.length} 项已登记 · 新增动效必须先在本图谱演示并写入目录
      </p>
    </section>
  );
}
