/**
 * عميل واجهة سلة المحذوفات والتدقيق والتحفيز (HUB-103) للواجهة — عبر apiFetch.
 * الأخطاء تُرمى Error برسالة عربية قادمة من الخادم.
 */
import { apiFetch } from '../apiFetch';
import type { RetentionPolicy, TrashListFilters, TrashListResult } from './types';
import type { AuditListFilters, AuditListResult } from '../audit/types';
import type { GamificationSettings } from '../settings/gamification';

async function jsonOrThrow(res: Response): Promise<any> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حدث خطأ غير متوقع');
  return data;
}

export const trashApi = {
  async list(filters: TrashListFilters = {}): Promise<TrashListResult> {
    const sp = new URLSearchParams();
    if (filters.entity_type) sp.set('entity_type', filters.entity_type);
    if (filters.state) sp.set('state', filters.state);
    if (filters.search) sp.set('search', filters.search);
    if (filters.page) sp.set('page', String(filters.page));
    if (filters.page_size) sp.set('page_size', String(filters.page_size));
    const qs = sp.toString();
    return jsonOrThrow(await apiFetch(`/api/trash${qs ? `?${qs}` : ''}`));
  },
  async restore(id: string): Promise<any> {
    return jsonOrThrow(await apiFetch(`/api/trash/${id}/restore`, { method: 'POST' }));
  },
  /** الخطوة 1 من الحذف النهائي: إصدار رمز تأكيد قصير الصلاحية */
  async requestPurge(id: string): Promise<{ token: string; expires_at: string }> {
    return jsonOrThrow(await apiFetch(`/api/trash/${id}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: 'request' }),
    }));
  },
  /** الخطوة 2: تنفيذ الحذف النهائي بالرمز + كتابة كلمة «حذف» */
  async executePurge(id: string, token: string, typed: string): Promise<any> {
    return jsonOrThrow(await apiFetch(`/api/trash/${id}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: 'execute', token, typed }),
    }));
  },
  async getRetention(): Promise<{ data: RetentionPolicy }> {
    return jsonOrThrow(await apiFetch('/api/trash/retention'));
  },
  async saveRetention(policy: RetentionPolicy): Promise<{ data: RetentionPolicy }> {
    return jsonOrThrow(await apiFetch('/api/trash/retention', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(policy),
    }));
  },
};

export const auditApi = {
  async list(filters: AuditListFilters = {}): Promise<AuditListResult> {
    const sp = new URLSearchParams();
    if (filters.actor_id) sp.set('actor_id', filters.actor_id);
    if (filters.action) sp.set('action', filters.action);
    if (filters.target_type) sp.set('target_type', filters.target_type);
    if (filters.page) sp.set('page', String(filters.page));
    if (filters.page_size) sp.set('page_size', String(filters.page_size));
    const qs = sp.toString();
    return jsonOrThrow(await apiFetch(`/api/audit${qs ? `?${qs}` : ''}`));
  },
};

export const gamificationApi = {
  async get(): Promise<{ data: GamificationSettings }> {
    return jsonOrThrow(await apiFetch('/api/settings/gamification'));
  },
  async save(value: GamificationSettings): Promise<{ data: GamificationSettings }> {
    return jsonOrThrow(await apiFetch('/api/settings/gamification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    }));
  },
};
