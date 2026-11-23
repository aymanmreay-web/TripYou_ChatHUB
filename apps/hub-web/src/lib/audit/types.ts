/** أنواع سجل التدقيق (HUB-103) — الجدول hub.audit_log موجود أصلاً (0006 + 0012). */
export interface AuditEntry {
  id: number;
  actor_id: string | null;
  actor_name?: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  detail: Record<string, unknown> | null;
  /** يصل مقنّعاً من الخادم دائماً (انظر maskIp) — لا يخرج IP كاملاً من API */
  ip_masked: string | null;
  at: string;
}

export interface AuditListFilters {
  actor_id?: string;
  action?: string;
  target_type?: string;
  page?: number;
  page_size?: number;
}

export interface AuditListResult {
  data: AuditEntry[];
  total: number;
  page: number;
  page_size: number;
}
