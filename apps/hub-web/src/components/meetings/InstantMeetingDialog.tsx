'use client';

/**
 * حوار الاجتماع اللحظي (VO-2) — بمعيار نوافذ WP10: Dialog +
 * WindowHeader. يختار المنظّم المدعوين ويبدأ الآن: يصلهم إشعار فوري
 * بالانضمام (يكتبه الخادم عند الإنشاء)، ويدخل المنظّم الغرفة مباشرة.
 */
import React, { useState } from 'react';
import { Zap } from 'lucide-react';
import { Dialog } from '../overlay/Dialog';
import { WindowHeader } from '../overlay/WindowHeader';
import { AR } from '../../lib/i18n/ar';
import { StaffPicker, type StaffOption } from './StaffPicker';

export function InstantMeetingDialog({
  open,
  onClose,
  staff,
  onStart,
}: {
  open: boolean;
  onClose: () => void;
  staff: StaffOption[];
  onStart: (inviteeIds: string[]) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const start = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await onStart(Array.from(selected));
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => onClose()}
      ariaLabel={AR.meetings.instantTitle}
      panelClassName="max-w-lg rounded-3xl p-5"
      title={<WindowHeader icon={<Zap className="h-5 w-5" aria-hidden />} title={AR.meetings.instantTitle} subtitle={AR.meetings.instantSubtitle} bordered />}
    >
      <div className="flex flex-col gap-4 pt-4">
        <StaffPicker staff={staff} selected={selected} onToggle={toggle} />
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
            onClick={start}
            disabled={busy}
            className="min-h-[44px] rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-50"
          >
            {AR.meetings.startNow}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
