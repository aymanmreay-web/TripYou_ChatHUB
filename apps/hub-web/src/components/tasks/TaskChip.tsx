'use client';

import React from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, type Task } from '../../lib/tasks/types';
import { DueBadge } from './DueBadge';

/**
 * صف مهمة مضغوط قابل للتضمين في أي مكان (قائمة، لوحة معلومات، مساحتي).
 * الإتمام/إعادة الفتح عبر onToggle — والمستدعي مسؤول عن التراجع (undo) إن أراد.
 */
export function TaskChip({
  task,
  timeZone,
  onToggle,
  onSelect,
}: {
  task: Task;
  timeZone: string;
  onToggle?: (task: Task) => void;
  onSelect?: (task: Task) => void;
}) {
  const done = task.status === 'done';
  const closed = done || task.status === 'cancelled';
  return (
    <div
      className="flex min-h-[44px] items-center gap-2 rounded-xl border px-2 py-1.5"
      style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
    >
      {onToggle && (
        <button
          type="button"
          onClick={() => onToggle(task)}
          aria-label={done ? `إعادة فتح المهمة: ${task.title}` : `إتمام المهمة: ${task.title}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition hover:opacity-80"
          style={{
            borderColor: done ? 'var(--ok)' : 'var(--card-border)',
            backgroundColor: done ? 'color-mix(in srgb, var(--ok) 15%, transparent)' : 'transparent',
            color: done ? 'var(--ok)' : 'var(--text-muted)',
          }}
        >
          {done ? <RotateCcw className="h-4 w-4" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
        </button>
      )}
      <button
        type="button"
        onClick={() => onSelect?.(task)}
        className="min-w-0 flex-1 text-right"
        aria-label={`تفاصيل المهمة: ${task.title}`}
      >
        <span
          className="block truncate text-sm font-medium"
          style={{ color: 'var(--text-main)', textDecoration: closed ? 'line-through' : 'none', opacity: closed ? 0.6 : 1 }}
        >
          {task.title}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <span>{TASK_STATUS_LABELS[task.status]}</span>
          <span aria-hidden>·</span>
          <span>{TASK_PRIORITY_LABELS[task.priority] || ''}</span>
          {task.assignee_name && (
            <>
              <span aria-hidden>·</span>
              <span>{task.assignee_name}</span>
            </>
          )}
        </span>
      </button>
      <DueBadge task={task} timeZone={timeZone} />
    </div>
  );
}
