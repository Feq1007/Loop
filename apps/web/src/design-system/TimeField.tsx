import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Timer,
  X,
} from 'lucide-react';
import { Portal } from './Portal';

export interface TimeFieldOption {
  value: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  badge?: string;
}

interface TimeFieldBaseProps {
  label: string;
  icon?: ReactNode;
  title?: string;
  hint?: string;
  accent?: boolean;
  compact?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export interface TimeFieldDateProps extends TimeFieldBaseProps {
  variant: 'date';
  value: string;
  onChange: (value: string) => void;
  allowClear?: boolean;
  emptyLabel?: string;
}

export interface TimeFieldTimeProps extends TimeFieldBaseProps {
  variant: 'time';
  value: string;
  onChange: (value: string) => void;
  allowNone?: boolean;
  noneLabel?: string;
  busyHours?: Set<number>;
  hourRange?: [number, number];
}

export interface TimeFieldDurationProps extends TimeFieldBaseProps {
  variant: 'duration';
  value: number;
  onChange: (value: number) => void;
  presets?: number[];
}

export interface TimeFieldOptionsProps extends TimeFieldBaseProps {
  variant: 'options';
  value: string;
  onChange: (value: string) => void;
  options: TimeFieldOption[];
  columns?: 1 | 2;
}

export type TimeFieldProps =
  | TimeFieldDateProps
  | TimeFieldTimeProps
  | TimeFieldDurationProps
  | TimeFieldOptionsProps;

const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];
const DEFAULT_DURATION_PRESETS = [15, 30, 45, 60, 90, 120];
const MINUTES_STEP = Array.from({ length: 12 }, (_, index) => index * 5);

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateKey(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + deltaMonths;
  return {
    year: Math.floor(total / 12),
    month: ((total % 12) + 12) % 12 + 1,
  };
}

export function buildCalendarCells(year: number, month: number): Array<number | null> {
  const firstDay = new Date(year, month - 1, 1);
  // 周一作为一周起点（0 = 周一 ... 6 = 周日）
  const offset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < offset; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(day);
  return cells;
}

export function formatDateLabelCn(value: string, emptyLabel = '不设截止日'): string {
  if (!value) return emptyLabel;
  const parsed = parseDateKey(value);
  if (!parsed) return value;
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowKey = toLocalDateKey(tomorrow);
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const dt = new Date(parsed.year, parsed.month - 1, parsed.day);
  const wk = weekNames[dt.getDay()];
  if (value === todayKey) return `今天 · ${parsed.month}/${parsed.day}`;
  if (value === tomorrowKey) return `明天 · ${parsed.month}/${parsed.day}`;
  if (parsed.year === now.getFullYear()) return `${parsed.month}/${parsed.day} ${wk}`;
  return `${parsed.year}/${parsed.month}/${parsed.day}`;
}

export function formatDurationLabel(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  if (safe < 60) return `${safe} 分钟`;
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分钟`;
}

export function parseHourMinute(value: string): { hour: number; minute: number } | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export function formatHourMinute(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`;
}

function defaultIconFor(variant: TimeFieldProps['variant']): ReactNode {
  if (variant === 'date') return <CalendarDays size={14} aria-hidden="true" className="ic" />;
  if (variant === 'time') return <Clock size={14} aria-hidden="true" className="ic" />;
  if (variant === 'duration') return <Timer size={14} aria-hidden="true" className="ic" />;
  return null;
}

function defaultHintFor(variant: TimeFieldProps['variant']): string {
  if (variant === 'date') return '点击日期立即生效 · 可跨年切换';
  if (variant === 'time') return '先选小时，再选分钟立即生效';
  if (variant === 'duration') return '选择预设或输入自定义时长';
  return '点击选项立即生效';
}

export function TimeField(props: TimeFieldProps) {
  const {
    label,
    icon,
    title,
    hint,
    accent = false,
    compact = false,
    disabled = false,
    className = '',
    ariaLabel,
  } = props;

  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const [tickKey, setTickKey] = useState(0);

  // 日期面板状态
  const [calView, setCalView] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [calSlide, setCalSlide] = useState<'none' | 'next' | 'prev'>('none');
  const [yearMode, setYearMode] = useState(false);
  const [yearPageStart, setYearPageStart] = useState(() => new Date().getFullYear() - 4);

  // 时间面板状态
  const [timeStep, setTimeStep] = useState<'hour' | 'minute'>('hour');
  const [draftHour, setDraftHour] = useState(9);
  const [draftMinute, setDraftMinute] = useState(0);

  // 自定义时长状态
  const [customRaw, setCustomRaw] = useState('');
  const [customUnit, setCustomUnit] = useState<'min' | 'hour'>('min');
  const [customInvalid, setCustomInvalid] = useState(false);

  const displayValue = useMemo(() => {
    if (props.variant === 'date') {
      return formatDateLabelCn(props.value, props.emptyLabel);
    }
    if (props.variant === 'time') {
      if (!props.value || props.value === 'none') return props.noneLabel ?? '暂不排今日';
      return props.value;
    }
    if (props.variant === 'duration') {
      return formatDurationLabel(props.value);
    }
    const found = props.options.find((opt) => opt.value === props.value);
    return found ? found.label : props.value || '请选择';
  }, [props]);

  const rawValueKey = String(props.value);
  const prevValueRef = useRef(rawValueKey);
  useEffect(() => {
    if (prevValueRef.current !== rawValueKey) {
      prevValueRef.current = rawValueKey;
      setTickKey((k) => k + 1);
    }
  }, [rawValueKey]);

  const openPicker = () => {
    if (disabled) return;
    if (props.variant === 'date') {
      const parsed = parseDateKey(props.value);
      const base = parsed ?? {
        year: new Date().getFullYear(),
        month: new Date().getMonth() + 1,
      };
      setCalView({ year: base.year, month: base.month });
      setCalSlide('none');
      setYearMode(false);
      setYearPageStart(base.year - 4);
    } else if (props.variant === 'time') {
      const parsed = parseHourMinute(props.value);
      setDraftHour(parsed ? parsed.hour : 9);
      setDraftMinute(parsed ? Math.floor(parsed.minute / 5) * 5 : 0);
      setTimeStep('hour');
    } else if (props.variant === 'duration') {
      if (props.value >= 60 && props.value % 60 === 0) {
        setCustomRaw(String(props.value / 60));
        setCustomUnit('hour');
      } else {
        setCustomRaw(String(props.value));
        setCustomUnit('min');
      }
      setCustomInvalid(false);
    }
    setOpen(true);
    setEntered(false);
  };

  const closePicker = () => {
    setEntered(false);
    setOpen(false);
    window.setTimeout(() => {
      triggerRef.current?.focus();
    }, 0);
  };

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      setEntered(true);
      panelRef.current?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closePicker();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const resolvedIcon = icon !== undefined ? icon : defaultIconFor(props.variant);
  const todayKey = toLocalDateKey(new Date());
  const tomorrowKey = (() => {
    const now = new Date();
    return toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  })();

  const renderDateBody = () => {
    if (props.variant !== 'date') return null;
    if (yearMode) {
      const years = Array.from({ length: 12 }, (_, idx) => yearPageStart + idx);
      const currentYear = new Date().getFullYear();
      return (
        <div className="tfp-years">
          <div className="tfp-cal-head">
            <button
              type="button"
              className="tfp-month-btn"
              aria-label="上一组年份"
              onClick={() => setYearPageStart((y) => y - 12)}
            >
              <ChevronLeft size={14} aria-hidden="true" className="ic" />
            </button>
            <b>
              {years[0]} – {years[years.length - 1]}
            </b>
            <button
              type="button"
              className="tfp-month-btn"
              aria-label="下一组年份"
              onClick={() => setYearPageStart((y) => y + 12)}
            >
              <ChevronRight size={14} aria-hidden="true" className="ic" />
            </button>
          </div>
          <div className="tfp-year-grid">
            {years.map((year, idx) => (
              <button
                key={year}
                type="button"
                className={[
                  'tfp-year',
                  year === currentYear ? 'is-current' : '',
                  year === calView.year ? 'is-selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ '--i': idx } as CSSProperties}
                onClick={() => {
                  setCalView((prev) => ({ ...prev, year }));
                  setYearMode(false);
                }}
              >
                {year}
              </button>
            ))}
          </div>
          <div className="tfp-cal-foot">
            <button type="button" className="btn btn-ghost sm" onClick={() => setYearMode(false)}>
              返回月历
            </button>
          </div>
        </div>
      );
    }

    const cells = buildCalendarCells(calView.year, calView.month);
    const shiftMonth = (delta: number) => {
      setCalSlide(delta > 0 ? 'next' : 'prev');
      setCalView((prev) => shiftYearMonth(prev.year, prev.month, delta));
    };

    return (
      <div className="tfp-cal">
        <div className="tfp-cal-head">
          <button
            type="button"
            className="tfp-month-btn"
            aria-label="上一年"
            onClick={() => shiftMonth(-12)}
          >
            <ChevronsLeft size={14} aria-hidden="true" className="ic" />
          </button>
          <button
            type="button"
            className="tfp-period-btn"
            onClick={() => {
              setYearPageStart(calView.year - 4);
              setYearMode(true);
            }}
          >
            {calView.year} 年 {calView.month} 月
          </button>
          <button
            type="button"
            className="tfp-month-btn"
            aria-label="下一年"
            onClick={() => shiftMonth(12)}
          >
            <ChevronsRight size={14} aria-hidden="true" className="ic" />
          </button>
        </div>

        <div className="tfp-month-nav">
          <button
            type="button"
            className="tfp-month-btn sm"
            aria-label="上一个月"
            onClick={() => shiftMonth(-1)}
          >
            <ChevronLeft size={12} aria-hidden="true" className="ic" />
          </button>
          <span>{calView.month}月</span>
          <button
            type="button"
            className="tfp-month-btn sm"
            aria-label="下一个月"
            onClick={() => shiftMonth(1)}
          >
            <ChevronRight size={12} aria-hidden="true" className="ic" />
          </button>
        </div>

        <div className="tfp-weekdays">
          {WEEKDAY_HEADERS.map((wd) => (
            <span key={wd}>{wd}</span>
          ))}
        </div>

        <div
          key={`${calView.year}-${calView.month}`}
          className={[
            'tfp-days',
            calSlide === 'next' ? 'is-next' : '',
            calSlide === 'prev' ? 'is-prev' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {cells.map((day, idx) => {
            if (day === null) {
              return <span key={`e-${idx}`} className="tfp-day is-empty" aria-hidden="true" />;
            }
            const key = `${calView.year}-${pad2(calView.month)}-${pad2(day)}`;
            return (
              <button
                key={key}
                type="button"
                className={[
                  'tfp-day',
                  key === todayKey ? 'is-today' : '',
                  key === props.value ? 'is-selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ '--i': Math.min(idx, 10) } as CSSProperties}
                onClick={() => {
                  props.onChange(key);
                  closePicker();
                }}
              >
                {day}
              </button>
            );
          })}
        </div>

        <div className="tfp-cal-foot">
          <button
            type="button"
            className="btn btn-ghost sm"
            onClick={() => {
              props.onChange(todayKey);
              closePicker();
            }}
          >
            今天
          </button>
          <button
            type="button"
            className="btn btn-ghost sm"
            onClick={() => {
              props.onChange(tomorrowKey);
              closePicker();
            }}
          >
            明天
          </button>
          {props.allowClear ? (
            <button
              type="button"
              className={`btn btn-ghost sm tfp-long-btn ${!props.value ? 'is-selected' : ''}`}
              onClick={() => {
                props.onChange('');
                closePicker();
              }}
            >
              {props.emptyLabel ?? '不设截止日'}
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  const renderTimeBody = () => {
    if (props.variant !== 'time') return null;
    const [startHour, endHour] = props.hourRange ?? [0, 23];
    const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i);
    const hasBusyInfo = props.busyHours !== undefined;

    return (
      <div className="tfp-time">
        {props.allowNone ? (
          <button
            type="button"
            className={`tfp-option ${!props.value || props.value === 'none' ? 'is-selected' : ''}`}
            style={{ '--i': 0 } as CSSProperties}
            onClick={() => {
              props.onChange('none');
              closePicker();
            }}
          >
            <span>{props.noneLabel ?? '暂不排今日（仅进待排期）'}</span>
          </button>
        ) : null}

        <div className="tfp-time-head">
          <button
            type="button"
            className={`tfp-time-part ${timeStep === 'hour' ? 'is-active' : ''}`}
            onClick={() => setTimeStep('hour')}
          >
            {pad2(draftHour)}
            <small>小时</small>
          </button>
          <b>:</b>
          <button
            type="button"
            className={`tfp-time-part ${timeStep === 'minute' ? 'is-active' : ''}`}
            onClick={() => setTimeStep('minute')}
          >
            {pad2(draftMinute)}
            <small>分钟</small>
          </button>
          <span className="tfp-time-hint">
            {timeStep === 'hour' ? '第 1 步 · 选小时' : '第 2 步 · 选分钟'}
          </span>
        </div>

        <div className={`tfp-time-cols ${timeStep === 'minute' ? 'show-minutes' : ''}`}>
          <div className={`tfp-time-col tfp-time-col-hour ${timeStep === 'hour' ? 'is-focus' : ''}`}>
            <div className="tfp-col-title">小时（00–23）</div>
            <div className="tfp-num-grid">
              {hours.map((hour, idx) => {
                const isBusy = hasBusyInfo ? props.busyHours!.has(hour) : false;
                const statusClass = hasBusyInfo ? (isBusy ? 'is-busy' : 'is-free') : '';
                return (
                  <button
                    key={hour}
                    type="button"
                    className={[
                      'tfp-num',
                      statusClass,
                      hour === draftHour ? 'is-selected' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    style={{ '--i': idx } as CSSProperties}
                    title={hasBusyInfo ? (isBusy ? `${pad2(hour)}:00 已有安排` : `${pad2(hour)}:00 空闲`) : undefined}
                    onClick={() => {
                      setDraftHour(hour);
                      setTimeStep('minute');
                    }}
                  >
                    {pad2(hour)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="tfp-time-col tfp-time-col-min">
            <div className="tfp-col-title">分钟（每 5 分钟一档）</div>
            <div className="tfp-num-grid">
              {MINUTES_STEP.map((minute, idx) => (
                <button
                  key={minute}
                  type="button"
                  className={`tfp-num ${minute === draftMinute ? 'is-selected' : ''}`}
                  style={{ '--i': idx } as CSSProperties}
                  onClick={() => {
                    setDraftMinute(minute);
                    props.onChange(formatHourMinute(draftHour, minute));
                    closePicker();
                  }}
                >
                  {pad2(minute)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {hasBusyInfo ? (
          <div className="tfp-time-legend">
            <span className="lg-item">
              <i className="lg-dot is-free" aria-hidden="true" />
              空闲时段
            </span>
            <span className="lg-item">
              <i className="lg-dot is-busy" aria-hidden="true" />
              已有日程（{props.busyHours!.size} 个小时）
            </span>
            <span className="lg-sum">来自今日真实日历排期；选择分钟后立即确认。</span>
          </div>
        ) : null}
      </div>
    );
  };

  const renderDurationBody = () => {
    if (props.variant !== 'duration') return null;
    const presets = props.presets ?? DEFAULT_DURATION_PRESETS;
    const applyCustom = () => {
      const parsed = Number(customRaw);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setCustomInvalid(true);
        return;
      }
      const minutes = Math.round(customUnit === 'hour' ? parsed * 60 : parsed);
      if (minutes < 1 || minutes > 1440) {
        setCustomInvalid(true);
        return;
      }
      setCustomInvalid(false);
      props.onChange(minutes);
      closePicker();
    };

    return (
      <>
        <div className="tfp-options is-grid">
          {presets.map((minutes, idx) => (
            <button
              key={minutes}
              type="button"
              className={`tfp-option ${props.value === minutes ? 'is-selected' : ''}`}
              style={{ '--i': idx } as CSSProperties}
              onClick={() => {
                props.onChange(minutes);
                closePicker();
              }}
            >
              <span>{formatDurationLabel(minutes)}</span>
            </button>
          ))}
        </div>

        <div className="tfp-dur-custom">
          <span className="tfp-dur-custom-cap">自定义时长</span>
          <div className="tfp-dur-custom-row">
            <input
              type="number"
              min={1}
              max={customUnit === 'hour' ? 24 : 1440}
              step={customUnit === 'hour' ? 0.5 : 5}
              className={`tfp-dur-input ${customInvalid ? 'is-invalid' : ''}`}
              value={customRaw}
              placeholder="输入数值"
              aria-label="自定义时长数值"
              onChange={(event) => {
                setCustomRaw(event.target.value);
                setCustomInvalid(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  applyCustom();
                }
              }}
            />
            <div className="tfp-dur-units" role="group" aria-label="时长单位">
              <button
                type="button"
                className={`tfp-dur-unit ${customUnit === 'min' ? 'is-active' : ''}`}
                onClick={() => setCustomUnit('min')}
              >
                分钟
              </button>
              <button
                type="button"
                className={`tfp-dur-unit ${customUnit === 'hour' ? 'is-active' : ''}`}
                onClick={() => setCustomUnit('hour')}
              >
                小时
              </button>
            </div>
          </div>
          <button type="button" className="btn btn-primary sm tfp-dur-apply" onClick={applyCustom}>
            应用时长
          </button>
        </div>
      </>
    );
  };

  const renderOptionsBody = () => {
    if (props.variant !== 'options') return null;
    const isGrid = props.columns === 2;
    return (
      <div className={`tfp-options ${isGrid ? 'is-grid' : ''}`}>
        {props.options.map((option, idx) => (
          <button
            key={option.value}
            type="button"
            className={`tfp-option ${props.value === option.value ? 'is-selected' : ''}`}
            style={{ '--i': idx } as CSSProperties}
            onClick={() => {
              props.onChange(option.value);
              closePicker();
            }}
          >
            {option.icon}
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block' }}>{option.label}</span>
              {option.description ? (
                <small style={{ display: 'block', fontSize: 10.5, color: 'var(--ink-3)', fontWeight: 400 }}>
                  {option.description}
                </small>
              ) : null}
            </span>
          </button>
        ))}
      </div>
    );
  };

  const triggerButton = (
    <button
      ref={triggerRef}
      type="button"
      className={`tfield-trigger ${tickKey > 0 ? 'is-tick' : ''}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={ariaLabel ?? `${label}：${displayValue}`}
      disabled={disabled}
      onClick={openPicker}
    >
      <span key={tickKey} className="tfield-value">
        {displayValue}
      </span>
      <span className="tfield-caret" aria-hidden="true">
        <ChevronDown size={12} className="ic" />
      </span>
    </button>
  );

  return (
    <>
      {compact ? (
        <div
          className={['qc-chip-ctrl has-tfield', open ? 'is-open' : '', accent ? 'is-accent' : '', className]
            .filter(Boolean)
            .join(' ')}
        >
          {resolvedIcon}
          {triggerButton}
        </div>
      ) : (
        <div
          className={['qc-chip-ctrl has-tfield', open ? 'is-open' : '', accent ? 'is-accent' : '', className]
            .filter(Boolean)
            .join(' ')}
          onClick={(event) => {
            if (event.target !== triggerRef.current && !triggerRef.current?.contains(event.target as Node)) {
              openPicker();
            }
          }}
        >
          {resolvedIcon}
          <span>{label}</span>
          {triggerButton}
        </div>
      )}

      {open ? (
        <Portal>
          <div className={`tfp-layer ${entered ? 'is-open' : ''}`}>
            <div className="tfp-scrim" onClick={closePicker} />
            <section
              ref={panelRef}
              className="tfp-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              tabIndex={-1}
            >
              <header className="tfp-head">
                <div className="tfp-head-main">
                  <small className="eyebrow">TIME FIELD</small>
                  <h3 id={titleId}>{title ?? `选择${label}`}</h3>
                </div>
                <button
                  type="button"
                  className="btn-icon sm"
                  aria-label="关闭选择器"
                  onClick={closePicker}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </header>
              <div className="tfp-current">
                <small>当前选择</small>
                <b>{displayValue}</b>
              </div>
              <div className="tfp-body">
                {props.variant === 'date' ? renderDateBody() : null}
                {props.variant === 'time' ? renderTimeBody() : null}
                {props.variant === 'duration' ? renderDurationBody() : null}
                {props.variant === 'options' ? renderOptionsBody() : null}
              </div>
              <footer className="tfp-foot">
                <span className="tfp-hint">{hint ?? defaultHintFor(props.variant)}</span>
                <button type="button" className="btn btn-ghost sm" onClick={closePicker}>
                  取消
                </button>
              </footer>
            </section>
          </div>
        </Portal>
      ) : null}
    </>
  );
}
