import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileText,
  FolderKanban,
  Link2,
  Paperclip,
  Repeat,
  X,
} from 'lucide-react';
import type { ClosureType } from '@workplatform/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { endOfLocalDay, formatClock, startOfLocalDay } from '../lib/format';
import { Portal } from './Portal';
import { SegmentedControl } from './SegmentedControl';
import { TimeField, toLocalDateKey } from './TimeField';
import {
  buildCronExpression,
  buildLocalDaySlotIso,
  clockToMinutes,
  describeCronExpression,
  DOW_OPTIONS,
  extractBusyHours,
  findSlotConflicts,
  formatFileSize,
  minutesToClock,
  normalizeTagInput,
  PRESET_TAGS,
  REPEAT_OPTIONS,
  suggestFreeSlots,
  TASK_CATEGORY_OPTIONS,
  type RepeatMode,
} from './quick-capture-utils';

export type QuickCaptureMode = 'flash' | 'task';

export interface QuickCaptureFlashDraft {
  title: string;
  note: string;
  tags: string[];
  files: File[];
}

export interface QuickCaptureTaskDraft {
  title: string;
  note: string;
  tags: string[];
  categoryDir: string;
  dueDate: string;
  estimatedMinutes: number;
  todaySlot: string;
  repeatMode: RepeatMode;
  recurrenceRule: string;
  closureType: ClosureType;
}

interface QuickCaptureDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmitFlash: (draft: QuickCaptureFlashDraft) => Promise<void>;
  onExploreFlash: (draft: QuickCaptureFlashDraft) => Promise<void>;
  onSubmitTask: (draft: QuickCaptureTaskDraft) => Promise<void>;
}

const CLOSURE_OPTIONS: Array<{ value: ClosureType; label: string; description: string }> = [
  { value: 'check', label: '勾选确认', description: '轻量完成，直接打勾闭环' },
  { value: 'file', label: '文件产物', description: '完成后提交本地或附件产物' },
  { value: 'link', label: '链接证据', description: '提交 PR / 文档 / 发布链接' },
  { value: 'note', label: '文字结论', description: '记录一段可复盘的结果说明' },
];

const MAX_TAGS = 6;

function TagEditor({
  tags,
  onAddTag,
  onRemoveTag,
  leavingTag,
}: {
  tags: string[];
  onAddTag: (raw: string) => void;
  onRemoveTag: (tag: string) => void;
  leavingTag: string | null;
}) {
  const [input, setInput] = useState('');

  const commit = () => {
    const cleaned = normalizeTagInput(input);
    if (!cleaned) return;
    onAddTag(cleaned);
    setInput('');
  };

  return (
    <div>
      <div className="qc-tags-row">
        <span className="qc-tags-lbl">标签</span>
        <div className="qc-tags">
          {tags.map((tag, index) => (
            <span
              key={tag}
              className={`tag-chip is-entering ${leavingTag === tag ? 'is-leaving' : ''}`}
              style={{ '--i': index, '--hue': 'var(--c-explore)' } as CSSProperties}
            >
              #{tag}
              <button
                type="button"
                className="tag-chip-del"
                aria-label={`移除标签 ${tag}`}
                onClick={() => onRemoveTag(tag)}
              >
                ×
              </button>
            </span>
          ))}
          {tags.length < MAX_TAGS ? (
            <input
              className="qc-tag-input"
              value={input}
              placeholder="+ 回车加标签"
              aria-label="添加自定义标签"
              maxLength={16}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commit();
                }
              }}
              onBlur={() => {
                if (input.trim()) commit();
              }}
            />
          ) : null}
        </div>
      </div>
      <div className="qc-tags-row qc-tags-pick">
        <span className="qc-tags-lbl">常用</span>
        <div className="qc-tags">
          {PRESET_TAGS.map((tag) => {
            const picked = tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                className={`chip static ${picked ? 'is-picked' : ''}`}
                disabled={!picked && tags.length >= MAX_TAGS}
                onClick={() => (picked ? onRemoveTag(tag) : onAddTag(tag))}
              >
                #{tag}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function QuickCaptureDialog({
  open,
  onClose,
  onSubmitFlash,
  onExploreFlash,
  onSubmitTask,
}: QuickCaptureDialogProps) {
  const titleId = useId();
  const titleInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [entered, setEntered] = useState(false);

  const [mode, setMode] = useState<QuickCaptureMode>('flash');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [leavingTag, setLeavingTag] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);

  // 临时任务专属字段
  const [categoryDir, setCategoryDir] = useState('09_其他');
  const [dueDate, setDueDate] = useState(() => toLocalDateKey(new Date()));
  const [estimatedMinutes, setEstimatedMinutes] = useState(30);
  const [todaySlot, setTodaySlot] = useState('none');
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('none');
  const [repeatDays, setRepeatDays] = useState<number[]>([1, 2, 3]);
  const [cronExpr, setCronExpr] = useState('0 21 * * 1,2,3');
  const [closureType, setClosureType] = useState<ClosureType>('check');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'primary' | 'explore' | null>(null);

  const todayBounds = useMemo(() => {
    const now = new Date();
    return {
      dayDate: now,
      start: startOfLocalDay(now).toISOString(),
      end: endOfLocalDay(now).toISOString(),
    };
  }, [open]);

  const calendarQuery = useQuery({
    queryKey: ['calendar', 'quick-capture-today', todayBounds.start],
    queryFn: () => api.getCalendarWindow(todayBounds.start, todayBounds.end),
    enabled: open,
    staleTime: 15_000,
  });

  const todayAllocations = calendarQuery.data ?? [];
  const todayBusyHours = useMemo(
    () => extractBusyHours(todayAllocations, todayBounds.dayDate),
    [todayAllocations, todayBounds.dayDate]
  );

  const selectedSlotRange = useMemo(() => {
    if (todaySlot === 'none') return null;
    return buildLocalDaySlotIso(todaySlot, estimatedMinutes, todayBounds.dayDate);
  }, [todaySlot, estimatedMinutes, todayBounds.dayDate]);

  const slotConflicts = useMemo(() => {
    if (!selectedSlotRange) return [];
    return findSlotConflicts(
      selectedSlotRange.startIso,
      selectedSlotRange.endIso,
      todayAllocations
    );
  }, [selectedSlotRange, todayAllocations]);

  const freeSlotSuggestions = useMemo(() => {
    if (!selectedSlotRange || slotConflicts.length === 0) return [];
    return suggestFreeSlots(estimatedMinutes, todayAllocations, {
      dayDate: todayBounds.dayDate,
      preferredStartMinutes: clockToMinutes(todaySlot) ?? 9 * 60,
      maxSuggestions: 3,
    });
  }, [selectedSlotRange, slotConflicts.length, estimatedMinutes, todayAllocations, todayBounds.dayDate, todaySlot]);

  const cronStatus = useMemo(() => {
    if (repeatMode === 'none') return { valid: true, text: '' };
    return describeCronExpression(cronExpr);
  }, [repeatMode, cronExpr]);

  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }
    setMode('flash');
    setTitle('');
    setNote('');
    setNotesOpen(false);
    setTags([]);
    setLeavingTag(null);
    setFiles([]);
    setCategoryDir('09_其他');
    setDueDate(toLocalDateKey(new Date()));
    setEstimatedMinutes(30);
    setTodaySlot('none');
    setRepeatMode('none');
    setRepeatDays([1, 2, 3]);
    setCronExpr('0 21 * * 1,2,3');
    setClosureType('check');
    setError(null);
    setSubmitting(null);

    const raf = window.requestAnimationFrame(() => {
      setEntered(true);
      titleInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || submitting) return;
      if (document.querySelector('.tfp-layer.is-open, .dd-menu.is-open, .loop-menu')) {
        return;
      }
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, submitting]);

  const handleAddTag = (raw: string) => {
    const cleaned = normalizeTagInput(raw);
    if (!cleaned || tags.includes(cleaned) || tags.length >= MAX_TAGS) return;
    setTags((prev) => [...prev, cleaned]);
  };

  const handleRemoveTag = (tag: string) => {
    setLeavingTag(tag);
    window.setTimeout(() => {
      setTags((prev) => prev.filter((item) => item !== tag));
      setLeavingTag((curr) => (curr === tag ? null : curr));
    }, 160);
  };

  const handleRepeatChange = (next: RepeatMode) => {
    setRepeatMode(next);
    if (next !== 'none' && next !== 'custom') {
      const baseTime = todaySlot !== 'none' ? todaySlot : '21:00';
      setCronExpr(buildCronExpression(next, { time: baseTime, daysOfWeek: repeatDays }));
    }
  };

  const toggleRepeatDay = (day: number) => {
    const nextDays = repeatDays.includes(day)
      ? repeatDays.filter((d) => d !== day)
      : [...repeatDays, day];
    setRepeatDays(nextDays);
    if (repeatMode === 'weekly') {
      const baseTime = todaySlot !== 'none' ? todaySlot : '21:00';
      setCronExpr(buildCronExpression('weekly', { time: baseTime, daysOfWeek: nextDays }));
    }
  };

  const buildFlashDraft = (): QuickCaptureFlashDraft => ({
    title: title.trim(),
    note: note.trim(),
    tags,
    files,
  });

  const handleExploreClick = async () => {
    if (submitting) return;
    const trimmed = title.trim();
    if (!trimmed && files.length === 0) {
      setError('先写一句想法，或附加一个文件再进深度探索');
      titleInputRef.current?.focus();
      return;
    }
    setSubmitting('explore');
    setError(null);
    try {
      await onExploreFlash(buildFlashDraft());
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '发起探索失败，请稍后重试');
    } finally {
      setSubmitting(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const trimmed = title.trim();

    if (mode === 'flash') {
      if (!trimmed && files.length === 0) {
        setError('写一句闪念，或者附加图片 / 文档 / 音频');
        titleInputRef.current?.focus();
        return;
      }
      setSubmitting('primary');
      setError(null);
      try {
        if (files.length > 0) {
          await onExploreFlash(buildFlashDraft());
        } else {
          await onSubmitFlash(buildFlashDraft());
        }
        onClose();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : '保存闪念失败，请稍后重试');
      } finally {
        setSubmitting(null);
      }
      return;
    }

    if (!trimmed) {
      setError('请填写临时任务标题');
      titleInputRef.current?.focus();
      return;
    }
    if (repeatMode !== 'none' && !cronStatus.valid) {
      setError(`重复规则无效：${cronStatus.text}`);
      return;
    }

    setSubmitting('primary');
    setError(null);
    try {
      await onSubmitTask({
        title: trimmed,
        note: note.trim(),
        tags,
        categoryDir,
        dueDate,
        estimatedMinutes,
        todaySlot,
        repeatMode,
        recurrenceRule: repeatMode === 'none' ? '' : cronExpr.trim(),
        closureType,
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '创建任务失败，请稍后重试');
    } finally {
      setSubmitting(null);
    }
  };

  if (!open) return null;

  const slotSummary = selectedSlotRange
    ? `${todaySlot}–${minutesToClock(selectedSlotRange.endMinutes)}`
    : null;

  return (
    <Portal>
      <div className={`qc-layer ${entered ? 'is-open' : ''}`}>
        <div
          className="qc-scrim"
          onClick={() => {
            if (!submitting) onClose();
          }}
        />
        <form
          className="qc"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onSubmit={handleSubmit}
        >
          <header className="qc-head">
            <h2 id={titleId} className="sr-only">
              快速记录
            </h2>
            <SegmentedControl
              ariaLabel="记录类型"
              value={mode}
              onChange={(next) => {
                setMode(next);
                setError(null);
              }}
              options={[
                ['flash', '闪念灵感'],
                ['task', '临时任务'],
              ]}
            />
            <span className="qc-shortcut">
              <kbd>Alt</kbd>+<kbd>N</kbd> 随时唤起 · <kbd>Esc</kbd> 关闭
            </span>
            <button
              type="button"
              className="btn-icon sm"
              aria-label="关闭快速记录"
              disabled={Boolean(submitting)}
              onClick={onClose}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </header>

          <div className="qc-body">
            <input
              ref={titleInputRef}
              className="qc-title-input"
              value={title}
              maxLength={200}
              placeholder={
                mode === 'flash'
                  ? '一闪而过的念头，写一句就行…'
                  : '要做的临时任务，例如：给张总回邮件…'
              }
              aria-label={mode === 'flash' ? '闪念内容' : '临时任务标题'}
              onChange={(event) => {
                setTitle(event.target.value);
                if (error) setError(null);
              }}
            />

            {error ? (
              <p className="hub-error-line" role="alert" style={{ margin: 0 }}>
                {error}
              </p>
            ) : null}

            {mode === 'task' ? (
              <div className="qc-task-fields">
                <div className="qc-chips-grid">
                  <TimeField
                    variant="date"
                    label="截止"
                    allowClear
                    emptyLabel="不设截止日"
                    value={dueDate}
                    onChange={setDueDate}
                    ariaLabel="截止日期"
                  />
                  <TimeField
                    variant="duration"
                    label="时长"
                    value={estimatedMinutes}
                    onChange={setEstimatedMinutes}
                    ariaLabel="预计时长"
                  />
                  <TimeField
                    variant="time"
                    label="今日时段"
                    accent={todaySlot !== 'none'}
                    allowNone
                    noneLabel="暂不排今日（仅进待排期）"
                    busyHours={todayBusyHours}
                    value={todaySlot}
                    onChange={setTodaySlot}
                    ariaLabel="今日时段"
                  />
                  <TimeField
                    variant="options"
                    label="重复"
                    icon={<Repeat size={14} aria-hidden="true" className="ic" />}
                    value={repeatMode}
                    onChange={(val) => handleRepeatChange(val as RepeatMode)}
                    options={REPEAT_OPTIONS}
                    columns={2}
                    ariaLabel="重复规则"
                  />
                  <TimeField
                    variant="options"
                    label="闭环"
                    icon={
                      closureType === 'file' ? (
                        <Paperclip size={14} aria-hidden="true" className="ic" />
                      ) : closureType === 'link' ? (
                        <Link2 size={14} aria-hidden="true" className="ic" />
                      ) : closureType === 'note' ? (
                        <FileText size={14} aria-hidden="true" className="ic" />
                      ) : (
                        <Check size={14} aria-hidden="true" className="ic" />
                      )
                    }
                    value={closureType}
                    onChange={(val) => setClosureType(val as ClosureType)}
                    options={CLOSURE_OPTIONS.map((opt) => ({
                      ...opt,
                      icon:
                        opt.value === 'file' ? (
                          <Paperclip size={14} aria-hidden="true" />
                        ) : opt.value === 'link' ? (
                          <Link2 size={14} aria-hidden="true" />
                        ) : opt.value === 'note' ? (
                          <FileText size={14} aria-hidden="true" />
                        ) : (
                          <Check size={14} aria-hidden="true" />
                        ),
                    }))}
                    columns={2}
                    ariaLabel="闭环方式"
                  />
                  <TimeField
                    variant="options"
                    label="分类"
                    icon={<FolderKanban size={14} aria-hidden="true" className="ic" />}
                    value={categoryDir}
                    onChange={setCategoryDir}
                    options={TASK_CATEGORY_OPTIONS.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }))}
                    columns={1}
                    ariaLabel="所属分类"
                  />
                </div>

                {repeatMode !== 'none' ? (
                  <div className="qc-cron-panel">
                    {repeatMode === 'weekly' ? (
                      <div className="qc-cron-row">
                        <small>重复星期</small>
                        <div className="qc-dow-pills">
                          {DOW_OPTIONS.map((dow) => (
                            <button
                              key={dow.value}
                              type="button"
                              className={`qc-dow ${repeatDays.includes(dow.value) ? 'is-on' : ''}`}
                              onClick={() => toggleRepeatDay(dow.value)}
                            >
                              {dow.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    <div className="qc-cron-expr-row">
                      <input
                        className="input"
                        value={cronExpr}
                        aria-label="Cron 表达式"
                        placeholder="0 21 * * 1,2,3"
                        onChange={(event) => {
                          setCronExpr(event.target.value);
                          setRepeatMode('custom');
                        }}
                      />
                      <span className={`qc-cron-human ${cronStatus.valid ? '' : 'is-bad'}`}>
                        {cronStatus.text}
                      </span>
                    </div>
                  </div>
                ) : null}

                {selectedSlotRange ? (
                  <div
                    className={`qc-conflict ${slotConflicts.length > 0 ? 'is-warn' : 'is-ok'}`}
                    role="status"
                  >
                    <div className="qc-conflict-head">
                      {slotConflicts.length > 0 ? (
                        <>
                          <AlertTriangle size={15} aria-hidden="true" className="ic" />
                          <span>
                            与 {slotConflicts.length} 条今日日程重叠：
                            {slotConflicts
                              .slice(0, 2)
                              .map((c) => `${c.title || '已排期任务'} (${formatClock(c.startAt)}–${formatClock(c.endAt)})`)
                              .join('、')}
                          </span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={15} aria-hidden="true" className="ic" />
                          <span>今日 {slotSummary} 空闲，可直接写入 03 时间安排</span>
                        </>
                      )}
                    </div>
                    {slotConflicts.length > 0 ? (
                      <div className="qc-alt-slots">
                        <small>建议改到：</small>
                        {freeSlotSuggestions.map((slot) => (
                          <button
                            key={slot.startTime}
                            type="button"
                            className="qc-alt-btn"
                            onClick={() => setTodaySlot(slot.startTime)}
                          >
                            {slot.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="qc-alt-btn"
                          onClick={() => setTodaySlot('none')}
                        >
                          仅进待排期
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <label className="mm-chip" style={{ cursor: 'pointer' }}>
                  <Paperclip size={13} aria-hidden="true" className="ic" />
                  <span>附加图片 / 文档 / 音频</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    hidden
                    onChange={(event) => {
                      const picked = Array.from(event.target.files ?? []);
                      if (picked.length === 0) return;
                      setFiles((prev) => [...prev, ...picked].slice(0, 5));
                      event.target.value = '';
                      setError(null);
                    }}
                  />
                </label>
                {files.map((file, idx) => (
                  <span key={`${file.name}-${idx}`} className="tag-chip is-entering">
                    {file.name} ({formatFileSize(file.size)})
                    <button
                      type="button"
                      className="tag-chip-del"
                      aria-label={`移除附件 ${file.name}`}
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <TagEditor
              tags={tags}
              leavingTag={leavingTag}
              onAddTag={handleAddTag}
              onRemoveTag={handleRemoveTag}
            />

            <div className="qc-notes-wrap">
              <button
                type="button"
                className="qc-notes-toggle"
                onClick={() => setNotesOpen((prev) => !prev)}
              >
                <FileText size={14} aria-hidden="true" className="ic" />
                <span>{notesOpen ? '收起备注' : '添加备注'}</span>
              </button>
              {notesOpen ? (
                <textarea
                  className="input"
                  rows={2}
                  value={note}
                  maxLength={2000}
                  placeholder="补充上下文、链接或完成标准…"
                  aria-label="备注"
                  onChange={(event) => setNote(event.target.value)}
                />
              ) : null}
            </div>
          </div>

          <footer className="qc-foot">
            <span className="qc-foot-hint">
              {mode === 'flash'
                ? files.length > 0
                  ? '包含附件将直接创建 01 深度探索会话并解析素材'
                  : '存入闪念池并在首页顶层流星弹幕循环展示'
                : slotSummary
                  ? `创建后同步写入 03 时间安排（今日 ${slotSummary}）`
                  : '创建为待排期任务，可在 03 时间安排或 04 执行跟踪处理'}
            </span>
            <div className="qc-foot-acts">
              {mode === 'flash' ? (
                <button
                  type="button"
                  className="btn btn-ghost sm"
                  disabled={Boolean(submitting)}
                  onClick={() => void handleExploreClick()}
                >
                  {submitting === 'explore' ? '进入中…' : '直接进 01 深度探索'}
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={Boolean(submitting)}
                onClick={onClose}
              >
                取消
              </button>
              <button type="submit" className="btn btn-primary sm" disabled={Boolean(submitting)}>
                {submitting === 'primary'
                  ? '保存中…'
                  : mode === 'flash'
                    ? files.length > 0
                      ? '解析并探索'
                      : '发射到弹幕'
                    : '创建任务'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </Portal>
  );
}
