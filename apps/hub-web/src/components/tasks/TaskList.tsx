'use client';

import React from 'react';
import { ClipboardList, Loader2, AlertTriangle } from 'lucide-react';
import type { Task } from '../../lib/tasks/types';
import { groupTasks } from '../../lib/tasks/dates';
import { TaskChip } from './TaskChip';

const GROUP_TITLES: Array<{ key: string; title: string }> = [
  { key: 'overdue', title: 'متأخرة' },
  { key: 'today', title: 'اليوم' },
  { key: 'week', title: 'هذا الأسبوع' },
  { key: 'later', title: 'لاحقاً' },
  { key: 'noDue', title: 'بلا موعد' },
  { key: 'closed', title: 'منجزة وملغاة' },
];

/**
 * قائمة مهام مجمّعة (متأخرة/اليوم/الأسبوع/لاحقاً/بلا موعد/مغلقة)
 * مع حالات التحميل والخطأ والفراغ. لا تعتمد على صفحة بعينها.
 */
export function TaskList({
  tasks,
  timeZone,
  loading = false,
  error = null,
  onRetry,
  onToggle,
  onSelect,
  emptyText = 'لا توجد مهام هنا بعد',
}: {
  tasks: Task[];
  timeZone: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onToggle?: (task: Task) => void;
  onSelect?: (task: Task) => void;
  emptyText?: string;
}) {
  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-10" style={{ color: 'var(--text-muted)' }} role="status">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
        <span className="text-sm">جارٍ تحميل المهام…</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="py-10 text-center" role="alert">
        <AlertTriangle className="mx-auto mb-2 h-6 w-6" style={{ color: 'var(--bad)' }} aria-hidden />
        <p className="text-sm" style={{ color: 'var(--text-main)' }}>{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 min-h-[44px] rounded-lg px-4 text-sm font-medium"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--bubble-user-text)' }}
          >
            إعادة المحاولة
          </button>
        )}
      </div>
    );
  }
  if (tasks.length === 0) {
    return (
      <div className="py-10 text-center">
        <ClipboardList className="mx-auto mb-2 h-6 w-6" style={{ color: 'var(--text-muted)' }} aria-hidden />
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>{emptyText}</p>
      </div>
    );
  }

  const groups = groupTasks(tasks, timeZone);
  return (
    <div className="space-y-5">
      {GROUP_TITLES.map(({ key, title }) => {
        const items = (groups as any)[key] as Task[];
        if (!items || items.length === 0) return null;
        return (
          <section key={key} aria-label={title}>
            <h3 className="mb-2 text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              {title} ({items.length})
            </h3>
            <div className="space-y-2">
              {items.map((t) => (
                <TaskChip key={t.id} task={t} timeZone={timeZone} onToggle={onToggle} onSelect={onSelect} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
