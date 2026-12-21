import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, Plus, Trash2 } from 'lucide-react';
import type { AvailableTimeSlot, PersonalSchedulePrefs } from '@workplatform/shared';
import { api } from '../api/client';
import { TimeField } from '../design-system';
import { errorMessage } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

function SlotGroupEditor({
  title,
  hint,
  slots,
  disabled,
  onChange,
}: {
  title: string;
  hint: string;
  slots: AvailableTimeSlot[];
  disabled: boolean;
  onChange: (next: AvailableTimeSlot[]) => void;
}) {
  return (
    <div className="pref-slot-group">
      <div className="pref-slot-head">
        <div>
          <b>{title}</b>
          <small>{hint}</small>
        </div>
        <button
          type="button"
          className="btn btn-ghost sm"
          disabled={disabled || slots.length >= 8}
          onClick={() => onChange([...slots, { start: '19:00', end: '21:00', label: '晚间' }])}
        >
          <Plus size={12} aria-hidden="true" /> 添加时段
        </button>
      </div>
      <div className="pref-slot-list">
        {slots.map((slot, idx) => (
          <div key={`${title}-${idx}`} className="pref-slot-row">
            <input
              className="loop-input"
              style={{ maxWidth: 100 }}
              value={slot.label ?? ''}
              placeholder="时段名"
              disabled={disabled}
              onChange={(event) =>
                onChange(
                  slots.map((item, i) => (i === idx ? { ...item, label: event.target.value } : item))
                )
              }
            />
            <TimeField
              variant="time"
              compact
              label="开始"
              value={slot.start}
              onChange={(val) =>
                onChange(slots.map((item, i) => (i === idx ? { ...item, start: val } : item)))
              }
              ariaLabel={`${title}时段 ${idx + 1} 开始时间`}
            />
            <span className="muted">–</span>
            <TimeField
              variant="time"
              compact
              label="结束"
              value={slot.end}
              onChange={(val) =>
                onChange(slots.map((item, i) => (i === idx ? { ...item, end: val } : item)))
              }
              ariaLabel={`${title}时段 ${idx + 1} 结束时间`}
            />
            <button
              type="button"
              className="btn-icon sm"
              aria-label={`删除${title}时段 ${idx + 1}`}
              disabled={disabled || slots.length <= 1}
              onClick={() => onChange(slots.filter((_, i) => i !== idx))}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PersonalSchedulePrefsCard() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const prefsQuery = useQuery({
    queryKey: ['schedule-prefs'],
    queryFn: api.getSchedulePrefs,
    staleTime: 30_000,
  });

  const [draft, setDraft] = useState<PersonalSchedulePrefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (prefsQuery.data) setDraft(prefsQuery.data);
  }, [prefsQuery.data]);

  const save = async () => {
    if (!draft || busy) return;
    for (const s of [...draft.weekdaySlots, ...draft.weekendSlots]) {
      if (s.end <= s.start) {
        setError(`时段 ${s.start}–${s.end} 无效：结束时间必须晚于开始时间。`);
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await api.updateSchedulePrefs(draft);
      setDraft(saved);
      await queryClient.invalidateQueries({ queryKey: ['schedule-prefs'] });
      pushToast({
        title: '个人可支配时间已保存',
        body: '后续「无冲突排期」将严格按你的可用时段安排任务。',
        tone: 'ok',
      });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="loop-card loop-section-card pref-schedule-card">
      <header className="loop-section__head">
        <div>
          <span className="loop-eyebrow">Profile · Schedule</span>
          <h2>
            <Clock size={16} aria-hidden="true" style={{ marginRight: 6, verticalAlign: '-2px' }} />
            个人可支配时间
          </h2>
          <p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
            设置工作日与周末的可用时间段、每日专注上限与精力预算，自动排期将严格在此范围内寻找空闲。
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary sm"
          disabled={busy || !draft}
          onClick={() => void save()}
        >
          <Check size={13} aria-hidden="true" />
          {busy ? '保存中…' : '保存时间设置'}
        </button>
      </header>

      {error ? (
        <p className="hub-error-line" role="alert">
          {error}
        </p>
      ) : null}

      {!draft ? (
        <p className="muted" style={{ fontSize: 13 }}>
          {prefsQuery.isPending ? '正在加载可支配时间配置…' : '暂无配置'}
        </p>
      ) : (
        <div className="pref-schedule-body">
          <div className="pref-budget-row">
            <div className="loop-field">
              <span className="loop-field__label">每日最大专注时长</span>
              <TimeField
                variant="duration"
                compact
                label="每日专注"
                value={draft.dailyFocusMinutes}
                presets={[60, 120, 180, 240, 300, 360]}
                onChange={(val) => setDraft({ ...draft, dailyFocusMinutes: val })}
                ariaLabel="每日最大专注时长"
              />
            </div>
            <div className="loop-field">
              <span className="loop-field__label">每日精力预算（2–20）</span>
              <input
                type="number"
                className="loop-input"
                style={{ maxWidth: 140 }}
                min={2}
                max={20}
                value={draft.dailyEnergyBudget}
                onChange={(event) => {
                  const n = Number(event.target.value);
                  if (Number.isFinite(n)) {
                    setDraft({ ...draft, dailyEnergyBudget: Math.max(2, Math.min(20, Math.round(n))) });
                  }
                }}
              />
            </div>
          </div>

          <SlotGroupEditor
            title="工作日可支配时段（周一至周五）"
            hint="例如：晚上 19:30–22:00 用于深度开发与学习"
            slots={draft.weekdaySlots}
            disabled={busy}
            onChange={(weekdaySlots) => setDraft({ ...draft, weekdaySlots })}
          />

          <SlotGroupEditor
            title="周末可支配时段（周六至周日）"
            hint="可适当安排更长专注块处理大目标"
            slots={draft.weekendSlots}
            disabled={busy}
            onChange={(weekendSlots) => setDraft({ ...draft, weekendSlots })}
          />
        </div>
      )}
    </article>
  );
}
