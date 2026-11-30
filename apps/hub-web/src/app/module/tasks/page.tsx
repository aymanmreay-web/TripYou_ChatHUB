'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Undo2, X } from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileTasks } from '../../../components/mobile/MobileTasks';
import { useApp } from '../../../context/AppContext';
import { Segmented } from '../../../components/ui/Segmented';
import { toast } from '../../../components/common/Toaster';
import { apiFetch } from '../../../lib/apiFetch';
import { tasksApi } from '../../../lib/tasks/tasksApi';
import {
  TASK_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
  type CreateTaskInput,
  type Task,
  type TaskScope,
  type TaskStatus,
} from '../../../lib/tasks/types';
import { addLocalDays, localDayKey, startOfDayInTz } from '../../../lib/tasks/dates';
import { TaskList } from '../../../components/tasks/TaskList';
import { TaskForm, type StaffOption } from '../../../components/tasks/TaskForm';
import { TaskQuickCreate } from '../../../components/tasks/TaskQuickCreate';
import { DueBadge } from '../../../components/tasks/DueBadge';
import { EntityTagEditor } from '../../../components/tags/EntityTagEditor';

type ViewMode = 'list' | 'week';

function TasksPageContent() {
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
  const [showForm, setShowForm] = useState(false);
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

  useEffect(() => {
    load();
  }, [load]);

  // خيارات الإسناد — تُجلب فقط عند توفر صلاحية عرض الموظفين، وإلا يبقى «أنا»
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
      } catch {
        /* صامت — الإسناد للآخرين اختياري */
      }
    })();
  }, [user?.id]);

  const createTask = async (input: CreateTaskInput) => {
    setSubmitting(true);
    setFormError(null);
    try {
      await tasksApi.create(input);
      setShowForm(false);
      toast({ title: 'أُنشئت المهمة', kind: 'success' });
      load();
    } catch (e: any) {
      setFormError(e?.message || 'تعذر إنشاء المهمة');
    } finally {
      setSubmitting(false);
    }
  };

  /** إتمام/إعادة فتح مع شريط تراجع (undo) — بلا نوافذ أصلية */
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

  // لوحة الأسبوع: 7 أعمدة من اليوم بمنطقة المستخدم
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
    <AppShell>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" dir="rtl">
        <div className="mx-auto max-w-7xl w-full px-3 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold" style={{ color: 'var(--text-main)' }}>المهام</h1>
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg px-4 text-sm font-bold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--bubble-user-text)' }}
              aria-expanded={showForm}
            >
              <Plus className="h-4 w-4" aria-hidden />
              مهمة جديدة
            </button>
          )}
        </header>

        {canCreate && (
          <div className="mb-4">
            <TaskQuickCreate timeZone={tz} onCreated={load} />
          </div>
        )}

        {showForm && (
          <div
            className="mb-5 rounded-2xl border p-4"
            style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
          >
            <TaskForm
              staffOptions={staffOptions}
              submitting={submitting}
              error={formError}
              onSubmit={createTask}
              onCancel={() => setShowForm(false)}
            />
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Segmented
            ariaLabel="نطاق المهام"
            options={scopeOptions}
            value={scope}
            onChange={(v) => setScope(v as TaskScope)}
          />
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

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
          <div
            className="rounded-2xl border p-4"
            style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
          >
            {view === 'list' ? (
              <TaskList
                tasks={tasks}
                timeZone={tz}
                loading={loading}
                error={error}
                onRetry={load}
                onToggle={toggleTask}
                onSelect={setSelected}
              />
            ) : loading ? (
              <TaskList tasks={[]} timeZone={tz} loading onRetry={load} />
            ) : error ? (
              <TaskList tasks={[]} timeZone={tz} error={error} onRetry={load} />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {weekDays.map((d) => (
                  <section
                    key={d.key}
                    aria-label={d.label}
                    className="rounded-xl border p-2"
                    style={{ borderColor: 'var(--card-border)' }}
                  >
                    <h3 className="mb-2 text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                      {d.label} ({d.items.length})
                    </h3>
                    <div className="space-y-2">
                      {d.items.length === 0 ? (
                        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>لا مهام</p>
                      ) : (
                        d.items.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setSelected(t)}
                            className="block min-h-[44px] w-full rounded-lg border px-2 py-1.5 text-right text-sm"
                            style={{ borderColor: 'var(--card-border)', color: 'var(--text-main)' }}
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

          {/* تفاصيل المهمة — لوحة جانبية مضمّنة (لا نافذة فوق نافذة) */}
          <aside
            aria-label="تفاصيل المهمة"
            className="h-fit rounded-2xl border p-4"
            style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--card-border)' }}
          >
            {!selected ? (
              <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                اختر مهمة لعرض تفاصيلها
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-bold" style={{ color: 'var(--text-main)' }}>{selected.title}</h2>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    aria-label="إغلاق التفاصيل"
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                {selected.description && (
                  <p className="whitespace-pre-wrap text-sm" style={{ color: 'var(--text-main)' }}>{selected.description}</p>
                )}
                <dl className="space-y-1.5 text-sm" style={{ color: 'var(--text-muted)' }}>
                  <div className="flex justify-between"><dt>الحالة</dt><dd>{TASK_STATUS_LABELS[selected.status]}</dd></div>
                  <div className="flex justify-between"><dt>الأولوية</dt><dd>{TASK_PRIORITY_LABELS[selected.priority]}</dd></div>
                  <div className="flex justify-between"><dt>المسند إليه</dt><dd>{selected.assignee_name || '—'}</dd></div>
                  <div className="flex justify-between"><dt>أنشأها</dt><dd>{selected.creator_name || '—'}</dd></div>
                  <div className="flex items-center justify-between"><dt>الموعد</dt><dd><DueBadge task={selected} timeZone={tz} /></dd></div>
                </dl>
                {/* TAGS-V3: وسوم المهمة — مرتبطة فعلياً عبر hub.task_tags */}
                <div>
                  <p className="mb-1.5 text-xs font-bold" style={{ color: 'var(--text-muted)' }}>الوسوم</p>
                  <EntityTagEditor endpoint={`/api/tasks/${selected.id}/tags`} title={`وسوم مهمة «${selected.title}»`} scope="all" />
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-bold" style={{ color: 'var(--text-muted)' }}>تغيير الحالة</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[])
                      .filter((s) => s !== 'cancelled')
                      .map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => changeStatus(selected, s)}
                          disabled={selected.status === s}
                          className="min-h-[44px] rounded-full border px-3 text-xs disabled:opacity-50"
                          style={{
                            borderColor: selected.status === s ? 'var(--accent)' : 'var(--card-border)',
                            color: 'var(--text-main)',
                          }}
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
                    onClick={() => cancelTask(selected)}
                    className="min-h-[44px] rounded-lg border px-4 text-sm"
                    style={{ borderColor: 'var(--bad)', color: 'var(--bad)' }}
                  >
                    إلغاء المهمة
                  </button>
                )}
              </div>
            )}
          </aside>
        </div>

        {/* شريط التراجع عن الإتمام */}
        {undoTask && (
          <div
            className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border px-4 py-2 shadow-lg"
            style={{ backgroundColor: 'var(--card-elevated)', borderColor: 'var(--card-border)', color: 'var(--text-main)' }}
            role="status"
          >
            <span className="text-sm">{undoTask.prevStatus === 'done' ? 'أُعيد فتح المهمة' : 'أُنجزت المهمة'}</span>
            <button
              type="button"
              onClick={undo}
              className="flex min-h-[44px] items-center gap-1 rounded-full px-3 text-sm font-bold"
              style={{ color: 'var(--accent)' }}
            >
              <Undo2 className="h-4 w-4" aria-hidden />
              تراجع
            </button>
          </div>
        )}
      </div>
      </div>
    </AppShell>
  );
}

export default function TasksPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileTasks />
        </AppShell>
      }
      desktop={<TasksPageContent />}
    />
  );
}
