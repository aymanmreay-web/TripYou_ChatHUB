'use client';

import React from 'react';
import { CalendarClock } from 'lucide-react';
import type { Task } from '../../lib/tasks/types';
import { dueInfo, type DueTone } from '../../lib/tasks/dates';

/** ألوان دلالية من متغيرات الثيم فقط (globals.css) */
const TONE_VAR: Record<DueTone, string> = {
  overdue: 'var(--bad)',
  today: 'var(--warn)',
  week: 'var(--accent)',
  future: 'var(--text-muted)',
  none: 'var(--text-muted)',
  done: 'var(--ok)',
};

/** شارة موعد المهمة: لون دلالي (متأخرة/اليوم/هذا الأسبوع) + تسمية عربية */
export function DueBadge({
  task,
  timeZone,
}: {
  task: Pick<Task, 'due_at' | 'status'>;
  /** منطقة المستخدم الزمنية — مرّرها من المتصفح، لا تُثبَّت هنا */
  timeZone: string;
}) {
  const info = dueInfo(task, timeZone);
  const color = TONE_VAR[info.tone];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ color, backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)` }}
    >
      <CalendarClock className="h-3.5 w-3.5" aria-hidden />
      {info.label}
    </span>
  );
}
