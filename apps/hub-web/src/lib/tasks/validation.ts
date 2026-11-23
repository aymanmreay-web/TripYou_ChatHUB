/**
 * تحقق صارم من مدخلات مهام HUB-101 — يُستخدم في مسارات API ويُختبر في tests/tasks/.
 */
import { TASK_STATUSES, type CreateTaskInput, type PatchTaskInput, type TaskStatus } from './types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

function optUuid(body: any, field: string): Validation<string | null> {
  const v = body[field];
  if (v === undefined || v === null || v === '') return { ok: true, value: null };
  if (!isUuid(v)) return { ok: false, error: `قيمة ${field} غير صالحة` };
  return { ok: true, value: v };
}

function optDate(body: any, field: string): Validation<string | null> {
  const v = body[field];
  if (v === undefined || v === null || v === '') return { ok: true, value: null };
  if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) return { ok: false, error: 'تاريخ الموعد غير صالح' };
  return { ok: true, value: new Date(v).toISOString() };
}

function optPriority(body: any): Validation<number | undefined> {
  const v = body.priority;
  if (v === undefined || v === null) return { ok: true, value: undefined };
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 4) return { ok: false, error: 'الأولوية يجب أن تكون بين 1 و4' };
  return { ok: true, value: n };
}

export function validateCreateTask(body: any): Validation<CreateTaskInput> {
  if (!body || typeof body !== 'object') return { ok: false, error: 'جسم الطلب غير صالح' };
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) return { ok: false, error: 'عنوان المهمة مطلوب' };
  if (title.length > 300) return { ok: false, error: 'عنوان المهمة أطول من اللازم (300 حرف كحد أقصى)' };
  const description = body.description === undefined || body.description === null ? null : String(body.description).slice(0, 5000);

  const priority = optPriority(body);
  if (!priority.ok) return priority;
  const assignee = optUuid(body, 'assignee_id');
  if (!assignee.ok) return assignee;
  const conversation = optUuid(body, 'conversation_id');
  if (!conversation.ok) return conversation;
  const contact = optUuid(body, 'contact_id');
  if (!contact.ok) return contact;
  const due = optDate(body, 'due_at');
  if (!due.ok) return due;

  return {
    ok: true,
    value: {
      title,
      description,
      priority: priority.value ?? 2,
      assignee_id: assignee.value,
      conversation_id: conversation.value,
      contact_id: contact.value,
      due_at: due.value,
    },
  };
}

export function validatePatchTask(body: any): Validation<PatchTaskInput> {
  if (!body || typeof body !== 'object') return { ok: false, error: 'جسم الطلب غير صالح' };
  const value: PatchTaskInput = {};

  if (body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) return { ok: false, error: 'عنوان المهمة لا يمكن أن يكون فارغاً' };
    if (title.length > 300) return { ok: false, error: 'عنوان المهمة أطول من اللازم (300 حرف كحد أقصى)' };
    value.title = title;
  }
  if (body.description !== undefined) {
    value.description = body.description === null ? null : String(body.description).slice(0, 5000);
  }
  if (body.status !== undefined) {
    if (!(TASK_STATUSES as readonly string[]).includes(body.status)) {
      return { ok: false, error: 'حالة المهمة غير صالحة' };
    }
    value.status = body.status as TaskStatus;
  }
  const priority = optPriority(body);
  if (!priority.ok) return priority;
  if (priority.value !== undefined) value.priority = priority.value;

  if (body.assignee_id !== undefined) {
    const a = optUuid(body, 'assignee_id');
    if (!a.ok) return a;
    value.assignee_id = a.value;
  }
  if (body.due_at !== undefined) {
    const d = optDate(body, 'due_at');
    if (!d.ok) return d;
    value.due_at = d.value;
  }
  if (Object.keys(value).length === 0) return { ok: false, error: 'لا توجد حقول قابلة للتعديل في الطلب' };
  return { ok: true, value };
}

/** تحقق من معاملات قائمة المهام (التصفية والترقيم) */
export function validateListQuery(sp: URLSearchParams): Validation<{
  status?: TaskStatus;
  due_from?: string;
  due_to?: string;
  conversation_id?: string;
  page: number;
  page_size: number;
}> {
  const status = sp.get('status');
  if (status && !(TASK_STATUSES as readonly string[]).includes(status)) {
    return { ok: false, error: 'حالة المهمة غير صالحة' };
  }
  const due_from = sp.get('due_from');
  const due_to = sp.get('due_to');
  if (due_from && Number.isNaN(Date.parse(due_from))) return { ok: false, error: 'تاريخ البداية غير صالح' };
  if (due_to && Number.isNaN(Date.parse(due_to))) return { ok: false, error: 'تاريخ النهاية غير صالح' };
  const conversation_id = sp.get('conversation_id');
  if (conversation_id && !isUuid(conversation_id)) return { ok: false, error: 'معرّف المحادثة غير صالح' };

  const page = Math.max(1, Number.parseInt(sp.get('page') || '1', 10) || 1);
  const page_size = Math.min(100, Math.max(1, Number.parseInt(sp.get('page_size') || '50', 10) || 50));
  return {
    ok: true,
    value: {
      status: (status as TaskStatus) || undefined,
      due_from: due_from ? new Date(due_from).toISOString() : undefined,
      due_to: due_to ? new Date(due_to).toISOString() : undefined,
      conversation_id: conversation_id || undefined,
      page,
      page_size,
    },
  };
}
