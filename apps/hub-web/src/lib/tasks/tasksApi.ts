/**
 * عميل واجهة مهام HUB-101 للواجهة — كل الطلبات عبر apiFetch (يرسل رمز الجلسة تلقائياً).
 *
 * الاستخدام:
 *   import { tasksApi } from '@/lib/tasks/tasksApi'  (أو مسار نسبي)
 *   const { data, total } = await tasksApi.list({ scope: 'mine', page: 1 })
 *   const task = await tasksApi.create({ title: 'متابعة الحجز', due_at: iso })
 *   await tasksApi.patch(task.id, { status: 'done' })      // إتمام / إعادة فتح / موعد / إسناد
 *   await tasksApi.cancel(task.id)                          // إلغاء منطقي (status=cancelled)
 *
 * الأخطاء: تُرمى Error برسالة عربية قادمة من الخادم عند فشل الطلب.
 */
import { apiFetch } from '../apiFetch';
import type { CreateTaskInput, PatchTaskInput, Task, TaskListFilters, TaskListResult } from './types';

async function jsonOrThrow(res: Response): Promise<any> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حدث خطأ غير متوقع');
  return data;
}

function toQuery(filters: TaskListFilters): string {
  const sp = new URLSearchParams();
  if (filters.scope) sp.set('scope', filters.scope);
  if (filters.status) sp.set('status', filters.status);
  if (filters.due_from) sp.set('due_from', filters.due_from);
  if (filters.due_to) sp.set('due_to', filters.due_to);
  if (filters.conversation_id) sp.set('conversation_id', filters.conversation_id);
  if (filters.page) sp.set('page', String(filters.page));
  if (filters.page_size) sp.set('page_size', String(filters.page_size));
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export const tasksApi = {
  /** قائمة مهام مصفّاة ومرقّمة */
  async list(filters: TaskListFilters = {}): Promise<TaskListResult> {
    const res = await apiFetch(`/api/tasks${toQuery(filters)}`);
    return jsonOrThrow(res);
  },

  /** إنشاء مهمة جديدة */
  async create(input: CreateTaskInput): Promise<Task> {
    const res = await apiFetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await jsonOrThrow(res);
    return data.data as Task;
  },

  /** تعديل مهمة: إتمام/إعادة فتح/تغيير موعد/إسناد/عنوان */
  async patch(id: string, patch: PatchTaskInput): Promise<Task> {
    const res = await apiFetch(`/api/tasks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await jsonOrThrow(res);
    return data.data as Task;
  },

  /** إلغاء منطقي — لا حذف فعلي من القاعدة */
  async cancel(id: string): Promise<void> {
    const res = await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' });
    await jsonOrThrow(res);
  },
};
