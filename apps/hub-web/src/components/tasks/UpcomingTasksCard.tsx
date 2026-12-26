'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ListTodo, Loader2 } from 'lucide-react';
import type { Task } from '../../lib/tasks/types';
import { tasksApi } from '../../lib/tasks/tasksApi';
import { TaskChip } from './TaskChip';
import { TaskQuickCreate } from './TaskQuickCreate';
import { CreateActivityDialog } from './CreateActivityDialog';
import { toast } from '../common/Toaster';

/**
 * بطاقة «مهام قادمة» قابلة للتضمين في لوحة معلومات المحادثة (يربطها المنسق في components/desktop/inbox)
 * أو في «مساحتي». عند تمرير conversationId تعرض مهام هذه المحادثة فقط.
 */
export function UpcomingTasksCard({
  conversationId,
  contactId = null,
  linkedLabel = null,
  timeZone,
  limit = 5,
  canCreate = true,
}: {
  conversationId?: string;
  contactId?: string | null;
  /** اسم المحادثة/الجهة — يظهر في «مرتبط بـ» داخل نافذة النشاط الموحّدة */
  linkedLabel?: string | null;
  timeZone?: string;
  limit?: number;
  /** إظهار الإنشاء السريع — يُربط بصلاحية tasks.create عند التضمين (الخادم يفرضها على أي حال) */
  canCreate?: boolean;
}) {
  const tz = timeZone || (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activityOpen, setActivityOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tasksApi.list({
        scope: conversationId ? 'all' : 'mine',
        conversation_id: conversationId,
        page: 1,
        page_size: 50,
      }).catch(async (e) => {
        // نطاق "all" يتطلب إدارة الكل؛ عند الرفض نسقط إلى "mine" حتى لا تنكسر اللوحة
        if (conversationId) return tasksApi.list({ scope: 'mine', conversation_id: conversationId, page: 1, page_size: 50 });
        throw e;
      });
      const open = res.data.filter((t) => t.status !== 'done' && t.status !== 'cancelled');
      setTasks(open.slice(0, limit));
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل المهام');
    } finally {
      setLoading(false);
    }
  }, [conversationId, limit]);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (task: Task) => {
    const next = task.status === 'done' ? 'open' : 'done';
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
    try {
      await tasksApi.patch(task.id, { status: next as any });
      toast({ title: next === 'done' ? 'أُنجزت المهمة' : 'أُعيد فتح المهمة', kind: 'success' });
    } catch (e: any) {
      toast({ title: e?.message || 'تعذر تحديث المهمة', kind: 'error' });
      load();
    }
  };

  return (
    <section
      aria-label="مهام قادمة"
      className="rounded-2xl border p-3"
      style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--text-main)' }}>
          <ListTodo className="h-4 w-4" aria-hidden />
          مهام قادمة
        </h3>
        {canCreate && (
          <button
            type="button"
            onClick={() => setActivityOpen(true)}
            className="min-h-[36px] rounded-full border px-3 text-xs font-semibold"
            style={{ borderColor: 'var(--card-border)', color: 'var(--text-main)' }}
          >
            + إنشاء نشاط
          </button>
        )}
      </div>
      <CreateActivityDialog
        open={activityOpen}
        onClose={() => setActivityOpen(false)}
        conversationId={conversationId || null}
        contactId={contactId}
        linkedLabel={linkedLabel}
        onCreated={() => void load()}
      />

      {loading ? (
        <div className="flex items-center gap-2 py-4" style={{ color: 'var(--text-muted)' }} role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          <span className="text-xs">جارٍ التحميل…</span>
        </div>
      ) : error ? (
        <p className="py-2 text-xs" style={{ color: 'var(--bad)' }} role="alert">{error}</p>
      ) : tasks.length === 0 ? (
        <p className="py-2 text-xs" style={{ color: 'var(--text-muted)' }}>لا مهام قادمة</p>
      ) : (
        <div className="space-y-2">
          {tasks.map((t) => (
            <TaskChip key={t.id} task={t} timeZone={tz} onToggle={toggle} />
          ))}
        </div>
      )}

      {canCreate && (
        <div className="mt-3">
          <TaskQuickCreate conversationId={conversationId || null} contactId={contactId} timeZone={tz} onCreated={load} />
        </div>
      )}
    </section>
  );
}
