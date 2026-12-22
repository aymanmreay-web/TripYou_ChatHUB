'use client';

import React from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import {
  TRASH_ENTITY_LABELS,
  TRASH_STATE_LABELS,
  type TrashItem,
} from '../../lib/trash/types';
import { daysUntilPurge } from '../../lib/trash/retention';

interface Props {
  items: TrashItem[];
  loading: boolean;
  error: string | null;
  onRestore: (item: TrashItem) => void;
  onPurge: (item: TrashItem) => void;
  restoringId?: string | null;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
}

/** جدول سلة المحذوفات (16-ج): النوع، العنصر، حذفه، متى، يُمسح بعد + إجراءات */
export function TrashTable({ items, loading, error, onRestore, onPurge, restoringId }: Props) {
  if (loading) return <p className="p-4 text-sm text-[var(--text-muted)]">جارٍ تحميل سلة المحذوفات…</p>;
  if (error) return <p role="alert" className="p-4 text-sm text-[var(--bad)]">{error}</p>;
  if (items.length === 0) {
    return <p className="p-4 text-sm text-[var(--text-muted)]">سلة المحذوفات فارغة — لا عناصر محذوفة مطابقة.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-[var(--border-subtle)] text-start text-[var(--text-muted)]">
            <th className="px-3 py-2 text-start font-semibold">النوع</th>
            <th className="px-3 py-2 text-start font-semibold">العنصر</th>
            <th className="px-3 py-2 text-start font-semibold">حذفه</th>
            <th className="px-3 py-2 text-start font-semibold">متى</th>
            <th className="px-3 py-2 text-start font-semibold">يُمسح بعد</th>
            <th className="px-3 py-2 text-start font-semibold">الحالة</th>
            <th className="px-3 py-2 text-start font-semibold">إجراءات</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const left = daysUntilPurge(item.purge_after);
            return (
              <tr key={item.id} className="border-b border-[var(--border-subtle)]">
                <td className="px-3 py-2">{TRASH_ENTITY_LABELS[item.entity_type] || item.entity_type}</td>
                <td className="max-w-[240px] truncate px-3 py-2 font-medium" title={item.title_snapshot || item.entity_id}>
                  {item.title_snapshot || item.entity_id}
                </td>
                <td className="px-3 py-2">{item.deleted_by_name || '—'}</td>
                <td className="px-3 py-2">{fmtDate(item.deleted_at)}</td>
                <td className="px-3 py-2">
                  {item.state !== 'trashed' ? '—' : left === null ? '—' : left > 0 ? `${left} يوم` : 'مستحق الآن'}
                </td>
                <td className="px-3 py-2">{TRASH_STATE_LABELS[item.state] || item.state}</td>
                <td className="px-3 py-2">
                  {item.state === 'trashed' && (
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => onRestore(item)}
                        disabled={restoringId === item.id}
                        aria-label={`استعادة ${item.title_snapshot || item.entity_id}`}
                        className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--card-surface)] px-3 font-semibold text-[var(--text-main)] disabled:opacity-50"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden /> استعادة
                      </button>
                      <button
                        type="button"
                        onClick={() => onPurge(item)}
                        aria-label={`حذف نهائي ${item.title_snapshot || item.entity_id}`}
                        className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--card-surface)] px-3 font-semibold text-[var(--bad)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden /> حذف نهائي
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
