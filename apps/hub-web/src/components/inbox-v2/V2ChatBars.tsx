/**
 * @task شريطا المحادثة: الرسائل المثبّتة القابلة للطي وشريط التحديد المتعدد
 */
'use client';

import React from 'react';
import { Pin, X } from 'lucide-react';

export function V2PinnedBar({ pinned, open, onToggle, onUnpin }: {
  pinned: any[]; open: boolean; onToggle: () => void; onUnpin: (row: any) => void;
}) {
  if (pinned.length === 0) return null;
  if (!open) {
    return (
      <button type="button" onClick={onToggle}
        className="flex items-center gap-1.5 border-b px-3.5 py-1.5 text-xs font-semibold"
        style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
        <Pin className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />
        رسائل مثبّتة (<bdi dir="ltr" className="tabular-nums">{pinned.length}</bdi>)
      </button>
    );
  }
  return (
    <div className="space-y-1 border-b px-3.5 py-2 text-xs"
      style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
      {pinned.slice(0, 3).map((row) => (
        <div key={row.id} className="flex items-center gap-2">
          <Pin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />
          <span className="min-w-0 flex-1 truncate">{row.body || 'رسالة مثبّتة'}</span>
          <button type="button" onClick={() => onUnpin(row)} aria-label="إلغاء تثبيت الرسالة"
            className="grid h-7 w-7 place-items-center rounded-lg border" style={{ borderColor: 'var(--ds-border)' }}>
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      ))}
      <button type="button" onClick={onToggle} className="text-[11px] font-bold"
        style={{ color: 'var(--ds-accent)' }}>طي المثبّتات</button>
    </div>
  );
}

export function V2BulkBar({ count, onDelete, onCancel }: {
  count: number; onDelete: (everyone: boolean) => void; onCancel: () => void;
}) {
  if (count === 0) return null;
  return (
    <div className="mx-3 mb-2 flex items-center justify-between rounded-2xl border px-3 py-2 text-xs font-bold shadow-lg"
      style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
      <span>المحددة: <bdi dir="ltr" className="tabular-nums">{count}</bdi></span>
      <div className="flex gap-3">
        <button type="button" className="min-h-[36px]" onClick={() => onDelete(false)} style={{ color: 'var(--ds-danger)' }}>حذف عندي</button>
        <button type="button" className="min-h-[36px]" onClick={() => onDelete(true)} style={{ color: 'var(--ds-danger)' }}>حذف لدى الجميع</button>
        <button type="button" className="min-h-[36px]" onClick={onCancel}>إلغاء</button>
      </div>
    </div>
  );
}
