/**
 * أنواع وحدة المهام (HUB-101) — تطابق جدول hub.tasks كما هو في db/migrations/0005_work.sql.
 * لا توجد أعمدة completed_at/completed_by في القاعدة بعد؛ انظر coordination/proposals/HUB-101.md.
 */

export const TASK_STATUSES = ['open', 'in_progress', 'blocked', 'done', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'مفتوحة',
  in_progress: 'قيد التنفيذ',
  blocked: 'متعثّرة',
  done: 'منجزة',
  cancelled: 'ملغاة',
};

export const TASK_PRIORITY_LABELS: Record<number, string> = {
  1: 'عاجلة',
  2: 'عالية',
  3: 'عادية',
  4: 'منخفضة',
};

/** صف مهمة كما يعود من API (أعمدة hub.tasks + أسماء للعرض) */
export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  /** 1 (الأعلى) .. 4 (الأدنى) */
  priority: number;
  assignee_id: string | null;
  creator_id: string | null;
  due_at: string | null;
  conversation_id: string | null;
  contact_id: string | null;
  created_at: string;
  updated_at: string;
  assignee_name?: string | null;
  creator_name?: string | null;
}

export type TaskScope = 'mine' | 'assigned_by_me' | 'all';

export interface TaskListFilters {
  scope?: TaskScope;
  status?: TaskStatus;
  due_from?: string;
  due_to?: string;
  conversation_id?: string;
  page?: number;
  page_size?: number;
}

export interface TaskListResult {
  data: Task[];
  total: number;
  page: number;
  page_size: number;
}

export interface CreateTaskInput {
  title: string;
  description?: string | null;
  priority?: number;
  assignee_id?: string | null;
  due_at?: string | null;
  conversation_id?: string | null;
  contact_id?: string | null;
}

export interface PatchTaskInput {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: number;
  assignee_id?: string | null;
  due_at?: string | null;
}
