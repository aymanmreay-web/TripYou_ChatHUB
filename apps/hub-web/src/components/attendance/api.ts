/**
 * عميل واجهات الحضور والورديات (ATT-1) — أنواع تعكس حمولات الخادم.
 */
import { apiFetch } from '../../lib/apiFetch';
import type { ShiftAssignment, ShiftTemplate, WorkTimeSettings } from '../../lib/attendance/types';

export type { ShiftAssignment, ShiftTemplate, WorkTimeSettings };

export interface StaffDay {
  staff_id: string;
  full_name: string;
  role_name: string | null;
  presence: 'active' | 'idle' | 'offline';
  last_activity_at: string | null;
  target_minutes: number;
  active_minutes: number;
  idle_minutes: number;
  connected_minutes: number;
  shifts: Array<{
    assignment_id: string;
    name: string;
    mode: string;
    start: string;
    end: string;
    net_minutes: number;
    spills_from_yesterday: boolean;
    verdict: string;
    late_minutes: number;
    peak_missed: boolean;
  }>;
}

export interface TodayData {
  timezone: string;
  idle_pause_minutes: number;
  day_key: string;
  shifts_available: boolean;
  staff: StaffDay[];
}

async function jsonOrThrow(res: Response): Promise<any> {
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err: any = new Error(json?.error || 'تعذر تنفيذ الطلب');
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

export const attendanceApi = {
  async today(): Promise<TodayData> {
    const json = await jsonOrThrow(await apiFetch('/api/attendance/today'));
    return json.data as TodayData;
  },
  async templates(): Promise<{ data: ShiftTemplate[]; feature_off?: string }> {
    const json = await jsonOrThrow(await apiFetch('/api/attendance/templates'));
    return json;
  },
  async createTemplate(body: unknown): Promise<ShiftTemplate> {
    const json = await jsonOrThrow(
      await apiFetch('/api/attendance/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
    return json.data;
  },
  async updateTemplate(id: string, body: unknown): Promise<ShiftTemplate> {
    const json = await jsonOrThrow(
      await apiFetch(`/api/attendance/templates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
    return json.data;
  },
  async deleteTemplate(id: string): Promise<void> {
    await jsonOrThrow(await apiFetch(`/api/attendance/templates/${id}`, { method: 'DELETE' }));
  },
  async assignments(staffId?: string): Promise<{ data: ShiftAssignment[]; feature_off?: string }> {
    const qs = staffId ? `?staff_id=${encodeURIComponent(staffId)}` : '';
    const json = await jsonOrThrow(await apiFetch(`/api/attendance/assignments${qs}`));
    return json;
  },
  async createAssignment(body: unknown): Promise<ShiftAssignment> {
    const json = await jsonOrThrow(
      await apiFetch('/api/attendance/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
    return json.data;
  },
  async updateAssignment(body: unknown): Promise<ShiftAssignment> {
    const json = await jsonOrThrow(
      await apiFetch('/api/attendance/assignments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
    return json.data;
  },
  async deleteAssignment(id: string): Promise<void> {
    await jsonOrThrow(
      await apiFetch(`/api/attendance/assignments?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    );
  },
  async workTime(): Promise<WorkTimeSettings> {
    const json = await jsonOrThrow(await apiFetch('/api/attendance/settings'));
    return json.data;
  },
  async saveWorkTime(body: Partial<WorkTimeSettings>): Promise<WorkTimeSettings> {
    const json = await jsonOrThrow(
      await apiFetch('/api/attendance/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
    return json.data;
  },
  async me(): Promise<any> {
    const json = await jsonOrThrow(await apiFetch('/api/attendance/me'));
    return json.data;
  },
  async saveMyTimezone(timezone: string | null): Promise<any> {
    const json = await jsonOrThrow(
      await apiFetch('/api/attendance/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timezone }),
      })
    );
    return json.data;
  },
};

/** تنسيق دقائق إلى «س:دد» للعدّادات */
export function fmtMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return `${h}:${String(rest).padStart(2, '0')}`;
}

export const WEEKDAY_LABELS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
