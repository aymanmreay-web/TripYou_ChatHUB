'use client';

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { TASK_PRIORITY_LABELS, type CreateTaskInput } from '../../lib/tasks/types';

export interface StaffOption {
  id: string;
  full_name: string;
}

const inputStyle: React.CSSProperties = {
  backgroundColor: 'var(--card-bg)',
  borderColor: 'var(--card-border)',
  color: 'var(--text-main)',
};

/**
 * نموذج إنشاء/تحرير مهمة — مضمّن (لا نافذة)، رسائل خطأ تحت الحقول، بلا نوافذ أصلية.
 * خيارات الموظفين تأتي من المستدعي (صفحة المهام تجلب /api/staff عند توفر الصلاحية).
 */
export function TaskForm({
  staffOptions = [],
  initial,
  submitting = false,
  error = null,
  onSubmit,
  onCancel,
}: {
  staffOptions?: StaffOption[];
  initial?: Partial<CreateTaskInput>;
  submitting?: boolean;
  error?: string | null;
  onSubmit: (input: CreateTaskInput) => void;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [priority, setPriority] = useState<number>(initial?.priority || 3);
  const [assigneeId, setAssigneeId] = useState<string>(initial?.assignee_id || '');
  const [dueLocal, setDueLocal] = useState<string>(
    initial?.due_at ? new Date(initial.due_at).toISOString().slice(0, 16) : ''
  );
  const [titleError, setTitleError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setTitleError('عنوان المهمة مطلوب');
      return;
    }
    setTitleError(null);
    onSubmit({
      title: title.trim(),
      description: description.trim() || null,
      priority,
      assignee_id: assigneeId || null,
      due_at: dueLocal ? new Date(dueLocal).toISOString() : null,
      conversation_id: initial?.conversation_id ?? null,
      contact_id: initial?.contact_id ?? null,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div>
        <label htmlFor="task-title" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
          العنوان *
        </label>
        <input
          id="task-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="min-h-[44px] w-full rounded-lg border px-3 text-sm"
          style={inputStyle}
          placeholder="ماذا يجب أن يُنجز؟"
          maxLength={300}
        />
        {titleError && (
          <p className="mt-1 text-xs" style={{ color: 'var(--bad)' }} role="alert">{titleError}</p>
        )}
      </div>

      <div>
        <label htmlFor="task-desc" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
          التفاصيل
        </label>
        <textarea
          id="task-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-lg border px-3 py-2 text-sm"
          style={inputStyle}
          rows={3}
          maxLength={5000}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="task-due" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
            الموعد
          </label>
          <input
            id="task-due"
            type="datetime-local"
            value={dueLocal}
            onChange={(e) => setDueLocal(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border px-3 text-sm"
            style={inputStyle}
          />
        </div>
        <div>
          <label htmlFor="task-priority" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
            الأولوية
          </label>
          <select
            id="task-priority"
            value={priority}
            onChange={(e) => setPriority(Number(e.target.value))}
            className="min-h-[44px] w-full rounded-lg border px-3 text-sm"
            style={inputStyle}
          >
            {[1, 2, 3, 4].map((p) => (
              <option key={p} value={p}>{TASK_PRIORITY_LABELS[p]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="task-assignee" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
            المسند إليه
          </label>
          <select
            id="task-assignee"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border px-3 text-sm"
            style={inputStyle}
          >
            <option value="">أنا</option>
            {staffOptions.map((s) => (
              <option key={s.id} value={s.id}>{s.full_name}</option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <p className="text-sm" style={{ color: 'var(--bad)' }} role="alert">{error}</p>
      )}

      <div className="flex items-center gap-2 pt-1">
        <button
          type="submit"
          disabled={submitting}
          className="flex min-h-[44px] items-center gap-2 rounded-lg px-5 text-sm font-bold disabled:opacity-60"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--bubble-user-text)' }}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          حفظ المهمة
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-lg border px-4 text-sm"
            style={{ borderColor: 'var(--card-border)', color: 'var(--text-main)' }}
          >
            إلغاء
          </button>
        )}
      </div>
    </form>
  );
}
