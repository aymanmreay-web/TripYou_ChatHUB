/** تنسيق وتقنيع سجل التدقيق (HUB-103) — دوال نقية تُختبر في tests/trash/. */

/**
 * تقنيع عنوان IP قبل عرضه/إخراجه من API (القسم 16 في الخطة: IP مقنّع):
 * - IPv4: تُبقى أول مجموعتين وتُخفى الباقي: 192.168.x.x
 * - IPv6: تُبقى أول مجموعتين وتُخفى الباقي.
 * - أي قيمة غير مفهومة تُخفى بالكامل.
 */
export function maskIp(ip: unknown): string | null {
  if (typeof ip !== 'string' || !ip.trim()) return null;
  const v = ip.trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v)) {
    const parts = v.split('.');
    return `${parts[0]}.${parts[1]}.••.••`;
  }
  if (v.includes(':')) {
    const parts = v.split(':').filter((p) => p.length > 0);
    if (parts.length >= 2) return `${parts[0]}:${parts[1]}:••••:••••`;
    return '••••';
  }
  return '••••';
}

/** تسميات عربية لأفعال التدقيق المعروفة؛ غير المعروف يبقى كما هو */
const ACTION_LABELS: Record<string, string> = {
  'trash.restore': 'استعادة من السلة',
  'trash.purge_request': 'طلب تأكيد حذف نهائي',
  'trash.purge': 'حذف نهائي من السلة',
  'settings.gamification.update': 'تعديل إعدادات التحفيز',
  'settings.retention.update': 'تعديل سياسة الاحتفاظ',
  'task.create': 'إنشاء مهمة',
};

export function auditActionLabel(action: string): string {
  return ACTION_LABELS[action] || action;
}

/** تحويل صف قاعدة خام إلى شكل العرض الآمن (تقنيع IP + تفاصيل ككائن) */
export function toAuditEntry(row: any): import('./types').AuditEntry {
  let detail = row?.detail ?? null;
  if (typeof detail === 'string') {
    try { detail = JSON.parse(detail); } catch { detail = null; }
  }
  return {
    id: Number(row?.id),
    actor_id: row?.actor_id ?? null,
    actor_name: row?.actor_name ?? null,
    action: String(row?.action ?? ''),
    target_type: row?.target_type ?? null,
    target_id: row?.target_id ?? null,
    detail: detail && typeof detail === 'object' ? detail : null,
    ip_masked: maskIp(row?.ip),
    at: row?.at instanceof Date ? row.at.toISOString() : String(row?.at ?? ''),
  };
}
