'use client';

/**
 * نافذة مهام الجوال (W-07) — نفس واجهة مهام سطح المكتب ونفس مكوّناتها
 * (TaskList/TaskForm/TaskQuickCreate/EntityTagEditor عبر tasksApi):
 * نطاقات (مهامي/أسندتها/الكل)، عرض قائمة/أسبوع مكدّس، تفاصيل المهمة
 * ورقة سفلية (حالة + وسوم حقيقية + إلغاء منطقي)، وإنشاء سريع وكامل.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Undo2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Segmented } from '../ui/Segmented';
import { toast } from '../common/Toaster';
import { apiFetch } from '../../lib/apiFetch';
import { tasksApi } from '../../lib/tasks/tasksApi';
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type CreateTaskInput,
  type Task,
  type TaskScope,
  type TaskStatus,
} from '../../lib/tasks/types';
import { addLocalDays, localDayKey, startOfDayInTz } from '../../lib/tasks/dates';
import { TaskList } from '../tasks/TaskList';
import { TaskForm, type StaffOption } from '../tasks/TaskForm';
import { TaskQuickCreate } from '../tasks/TaskQuickCreate';
import { DueBadge } from '../tasks/DueBadge';
import { EntityTagEditor } from '../tags/EntityTagEditor';
import { MobileScreen, MobileBarButton } from './MobileScreen';
import { MobileSheet } from './MobileSheet';

type ViewMode = 'list' | 'week';

export function MobileTasks() {
  const { user } = useApp();
  const tz = useMemo(
    () => (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC'),
    []
  );
  const perms: string[] = user?.permissions || [];
  const canCreate = perms.includes('tasks.create') || perms.includes('tasks.manage_all');
  const canSeeAll = perms.includes('tasks.manage_all') || perms.includes('tasks.manage');

  const [scope, setScope] = useState<TaskScope>('mine');
  const [view, setView] = useState<ViewMode>('list');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [staffOptions, setStaffOptions] = useState<StaffOption[]>([]);
  const [selected, setSelected] = useState<Task | null>(null);
  const [undoTask, setUndoTask] = useState<{ task: Task; prevStatus: TaskStatus } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tasksApi.list({ scope, page: 1, page_size: 100 });
      setTasks(res.data);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل المهام');
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/staff');
        if (!res.ok) return;
        const data = await res.json();
        setStaffOptions(
          (data.data || [])
            .filter((s: any) => s.id !== user?.id)
            .map((s: any) => ({ id: s.id, full_name: s.full_name }))
        );
      } catch { /* صامت */ }
    })();
  }, [user?.id]);

  const createTask = async (input: CreateTaskInput) => {
    setSubmitting(true);
    setFormError(null);
    try {
      await tasksApi.create(input);
      setFormOpen(false);
      toast({ title: 'أُنشئت المهمة', kind: 'success' });
      load();
    } catch (e: any) {
      setFormError(e?.message || 'تعذر إنشاء المهمة');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleTask = async (task: Task) => {
    const prevStatus = task.status;
    const next: TaskStatus = prevStatus === 'done' ? 'open' : 'done';
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)));
    if (selected?.id === task.id) setSelected({ ...task, status: next });
    try {
      await tasksApi.patch(task.id, { status: next });
      if (undoTimer.current) clearTimeout(undoTimer.current);
      setUndoTask({ task, prevStatus });
      undoTimer.current = setTimeout(() => setUndoTask(null), 6000);
    } catch (e: any) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: prevStatus } : t)));
      toast({ title: e?.message || 'تعذر تحديث المهمة', kind: 'error' });
    }
  };

  const undo = async () => {
    if (!undoTask) return;
    const { task, prevStatus } = undoTask;
    setUndoTask(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: prevStatus } : t)));
    try {
      await tasksApi.patch(task.id, { status: prevStatus });
    } catch (e: any) {
      toast({ title: e?.message || 'تعذر التراجع', kind: 'error' });
      load();
    }
  };

  const changeStatus = async (task: Task, status: TaskStatus) => {
    try {
      const updated = await tasksApi.patch(task.id, { status });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      setSelected(updated);
      toast({ title: 'حُدّثت حالة المهمة', kind: 'success' });
    } catch (e: any) {
      toast({ title: e?.message || 'تعذر تحديث الحالة', kind: 'error' });
    }
  };

  const cancelTask = async (task: Task) => {
    try {
      const updated = await tasksApi.patch(task.id, { status: 'cancelled' });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      setSelected(updated);
      toast({ title: 'أُلغيت المهمة (إلغاء منطقي — لا حذف فعلي)', kind: 'info' });
    } catch (e: any) {
      toast({ title: e?.message || 'تعذر إلغاء المهمة', kind: 'error' });
    }
  };

  const weekDays = useMemo(() => {
    const now = new Date();
    const start = startOfDayInTz(now, tz);
    return Array.from({ length: 7 }, (_, i) => {
      const day = addLocalDays(start, i, tz);
      return {
        key: localDayKey(day, tz),
        label: new Intl.DateTimeFormat('ar', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(day),
        items: tasks.filter(
          (t) => t.due_at && localDayKey(new Date(t.due_at), tz) === localDayKey(day, tz) && t.status !== 'cancelled'
        ),
      };
    });
  }, [tasks, tz]);

  const scopeOptions = [
    { value: 'mine' as TaskScope, label: 'مهامي' },
    { value: 'assigned_by_me' as TaskScope, label: 'أسندتها' },
    ...(canSeeAll ? [{ value: 'all' as TaskScope, label: 'كل المهام' }] : []),
  ];

  return (
    <MobileScreen
      title="المهام"
      subtitle={loading ? 'جارٍ التحميل…' : `${tasks.length} مهمة`}
      actions={canCreate ? (
        <MobileBarButton label="مهمة جديدة" onClick={() => setFormOpen(true)}>
          <Plus className="h-6 w-6" aria-hidden="true" />
        </MobileBarButton>
      ) : undefined}
    >
      <div className="space-y-3 px-3 pt-3">
        {canCreate && <TaskQuickCreate timeZone={tz} onCreated={load} />}

        <div className="flex flex-wrap items-center gap-2">
          <Segmented ariaLabel="نطاق المهام" options={scopeOptions} value={scope} onChange={(v) => setScope(v as TaskScope)} />
          <Segmented
            ariaLabel="طريقة العرض"
            options={[
              { value: 'list' as ViewMode, label: 'قائمة' },
              { value: 'week' as ViewMode, label: 'الأسبوع' },
            ]}
            value={view}
            onChange={(v) => setView(v as ViewMode)}
          />
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-3">
          {view === 'list' ? (
            <TaskList tasks={tasks} timeZone={tz} loading={loading} error={error} onRetry={load} onToggle={toggleTask} onSelect={setSelected} />
          ) : loading ? (
            <TaskList tasks={[]} timeZone={tz} loading onRetry={load} />
          ) : error ? (
            <TaskList tasks={[]} timeZone={tz} error={error} onRetry={load} />
          ) : (
            <div className="space-y-3">
              {weekDays.map((d) => (
                <section key={d.key} aria-label={d.label} className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                  <h3 className="mb-2 text-xs font-bold text-[var(--text-muted)]">{d.label} ({d.items.length})</h3>
                  <div className="space-y-2">
                    {d.items.length === 0 ? (
                      <p className="text-[11px] text-[var(--text-muted)]">لا مهام</p>
                    ) : (
                      d.items.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelected(t)}
                          className="block min-h-[48px] w-full rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-right text-sm text-[var(--text-main)]"
                        >
                          <span className="block truncate font-medium">{t.title}</span>
                          <DueBadge task={t} timeZone={tz} />
                        </button>
                      ))
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* تفاصيل المهمة — ورقة سفلية */}
      <MobileSheet open={!!selected} onClose={() => setSelected(null)} title={selected?.title || 'تفاصيل المهمة'} variant="tall" ariaLabel="تفاصيل المهمة">
        {selected && (
          <div className="space-y-4 px-4 pb-6" dir="rtl">
            {selected.description && (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-main)]">{selected.description}</p>
            )}
            <dl className="space-y-2 text-sm text-[var(--text-muted)]">
              <div className="flex justify-between"><dt>الحالة</dt><dd className="font-semibold text-[var(--text-main)]">{TASK_STATUS_LABELS[selected.status]}</dd></div>
              <div className="flex justify-between"><dt>الأولوية</dt><dd className="font-semibold text-[var(--text-main)]">{TASK_PRIORITY_LABELS[selected.priority]}</dd></div>
              <div className="flex justify-between"><dt>المسند إليه</dt><dd className="font-semibold text-[var(--text-main)]">{selected.assignee_name || '—'}</dd></div>
              <div className="flex justify-between"><dt>أنشأها</dt><dd className="font-semibold text-[var(--text-main)]">{selected.creator_name || '—'}</dd></div>
              <div className="flex items-center justify-between"><dt>الموعد</dt><dd><DueBadge task={selected} timeZone={tz} /></dd></div>
            </dl>
            <div>
              <p className="mb-1.5 text-xs font-bold text-[var(--text-muted)]">الوسوم</p>
              <EntityTagEditor endpoint={`/api/tasks/${selected.id}/tags`} title={`وسوم مهمة «${selected.title}»`} scope="all" />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-bold text-[var(--text-muted)]">تغيير الحالة</p>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[])
                  .filter((s) => s !== 'cancelled')
                  .map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void changeStatus(selected, s)}
                      disabled={selected.status === s}
                      className={`min-h-[44px] rounded-full border px-4 text-xs font-semibold disabled:opacity-50 ${
                        selected.status === s
                          ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-main)]'
                          : 'border-[var(--border-subtle)] text-[var(--text-main)]'
                      }`}
                      aria-pressed={selected.status === s}
                    >
                      {TASK_STATUS_LABELS[s]}
                    </button>
                  ))}
              </div>
            </div>
            {selected.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => void cancelTask(selected)}
                className="min-h-[48px] w-full rounded-xl border border-[var(--bad)] px-4 text-sm font-bold text-[var(--bad)]"
              >
                إلغاء المهمة
              </button>
            )}
          </div>
        )}
      </MobileSheet>

      {/* إنشاء مهمة — ورقة سفلية بالنموذج نفسه */}
      <MobileSheet open={formOpen} onClose={() => setFormOpen(false)} title="مهمة جديدة" variant="tall" ariaLabel="مهمة جديدة">
        <div className="px-4 pb-6" dir="rtl">
          <TaskForm staffOptions={staffOptions} submitting={submitting} error={formError} onSubmit={createTask} onCancel={() => setFormOpen(false)} />
        </div>
      </MobileSheet>

      {/* شريط التراجع — فوق شريط التبويبات */}
      {undoTask && (
        <div
          className="fixed left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-4 py-2 shadow-lg"
          style={{ bottom: 'calc(64px + env(safe-area-inset-bottom))', color: 'var(--text-main)' }}
          role="status"
        >
          <span className="text-sm">{undoTask.prevStatus === 'done' ? 'أُعيد فتح المهمة' : 'أُنجزت المهمة'}</span>
          <button
            type="button"
            onClick={() => void undo()}
            className="flex min-h-[44px] items-center gap-1 rounded-full px-3 text-sm font-bold text-[var(--accent)]"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            تراجع
          </button>
        </div>
      )}
    </MobileScreen>
  );
}
