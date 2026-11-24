'use client';

/**
 * حوار جدولة اجتماع (VO-2) — بمعيار نوافذ WP10: Dialog + WindowHeader،
 * والإغلاق/الحبس من الأساسيات. الحقول على نمط معاينة التصميم المعتمدة:
 * العنوان، التاريخ، الوقت، المدة (رقائق)، المدعوون.
 */
import React, { useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { Dialog } from '../overlay/Dialog';
import { WindowHeader } from '../overlay/WindowHeader';
import { AR } from '../../lib/i18n/ar';
import { StaffPicker, type StaffOption } from './StaffPicker';

const DURATION_MIN = [30, 45, 60, 120];

export interface ScheduleDraft {
  title: string;
  startsAt: string;
  endsAt: string;
  inviteeIds: string[];
}

export function ScheduleMeetingDialog({
  open,
  onClose,
  staff,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  staff: StaffOption[];
  onSubmit: (draft: ScheduleDraft) => Promise<boolean>;
}) {
  const now = new Date();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [time, setTime] = useState(() => `${String((now.getHours() + 1) % 24).padStart(2, '0')}:00`);
  const [duration, setDuration] = useState(30);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = async () => {
    if (!title.trim() || busy) return;
    const start = new Date(`${date}T${time}:00`);
    if (Number.isNaN(start.getTime())) return;
    const end = new Date(start.getTime() + duration * 60_000);
    setBusy(true);
    try {
      const ok = await onSubmit({ title: title.trim(), startsAt: start.toISOString(), endsAt: end.toISOString(), inviteeIds: Array.from(selected) });
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => onClose()}
      ariaLabel={AR.meetings.scheduleTitle}
      panelClassName="max-w-lg rounded-3xl p-5"
      title={<WindowHeader icon={<CalendarPlus className="h-5 w-5" aria-hidden />} title={AR.meetings.scheduleTitle} subtitle={AR.meetings.scheduleSubtitle} bordered />}
    >
      <div className="flex flex-col gap-4 pt-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[var(--text-muted)]">{AR.meetings.fieldTitle}</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={AR.meetings.titlePlaceholder}
            className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2 text-sm text-[var(--text-main)] outline-none"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[var(--text-muted)]">{AR.meetings.fieldDate}</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2 text-sm text-[var(--text-main)] outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[var(--text-muted)]">{AR.meetings.fieldTime}</span>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2 text-sm text-[var(--text-main)] outline-none"
            />
          </label>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[var(--text-muted)]">{AR.meetings.fieldDuration}</span>
          <div className="flex flex-wrap gap-2">
            {DURATION_MIN.map((min, i) => (
              <button
                key={min}
                type="button"
                onClick={() => setDuration(min)}
                aria-pressed={duration === min}
                className={`min-h-[44px] rounded-full border px-4 text-sm font-bold ${
                  duration === min
                    ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {AR.meetings.durations[i]}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[var(--text-muted)]">{AR.meetings.fieldInvitees}</span>
          <StaffPicker staff={staff} selected={selected} onToggle={toggle} />
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => onClose()}
            className="min-h-[44px] rounded-full border border-[var(--border-subtle)] px-5 text-sm font-bold text-[var(--text-muted)]"
          >
            {AR.meetings.cancelBtn}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!title.trim() || busy}
            className="min-h-[44px] rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-50"
          >
            {AR.meetings.saveSchedule}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
