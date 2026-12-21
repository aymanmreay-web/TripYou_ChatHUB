/**
 * سجل نشاط المحادثة (محاكاة المالك 2026-12-01 — البند الأول عنده):
 * تشكيل أحداث اللوحة وحبوب النظام داخل الخيط من مصدرين حقيقيين:
 * hub.conversation_events (إسناد/حالة — كاتب R-0، فعّله تطبيق 0024)
 * وhub.audit_log (قفل/حذف/مسح/إرسال عابر للخطوط...) + حدث «بدأت
 * المحادثة» الاصطناعي من created_at. لا أسماء خطوط هنا إطلاقاً —
 * القراءة للصناديق لا للخطوط (قاعدة المالك)، والأحداث وقائع بأسماء
 * أشخاص وحالات فقط.
 */

export interface ActivityEvent {
  id: string;
  /** assigned|reassigned|unassigned|status_changed|resolved|reopened|started|audit */
  kind: string;
  at: string; // ISO
  actor_name?: string | null;
  from_name?: string | null;
  to_name?: string | null;
  from_status?: string | null;
  to_status?: string | null;
  /** لأحداث التدقيق: نص جاهز من الخادم */
  audit_label?: string | null;
}

export const CONVERSATION_STATUS_LABELS: Record<string, string> = {
  open: 'مفتوحة',
  in_progress: 'قيد المعالجة',
  pending: 'قيد الانتظار',
  pending_resolution: 'بانتظار اعتماد الحل',
  resolved: 'محلولة',
  closed: 'مغلقة',
};

export function statusLabel(s?: string | null): string {
  if (!s) return '—';
  return CONVERSATION_STATUS_LABELS[s] || s;
}

/** نص حدث النشاط كما يظهر في اللوحة وفي حبوب الخيط */
export function activityEventLabel(ev: ActivityEvent): string {
  switch (ev.kind) {
    case 'started':
      return 'بدأت المحادثة';
    case 'assigned':
      return ev.to_name ? `أُسندت المحادثة إلى ${ev.to_name}` : 'أُسندت المحادثة';
    case 'reassigned':
      return ev.to_name
        ? `نُقلت المحادثة من ${ev.from_name || '—'} إلى ${ev.to_name}`
        : 'نُقلت المحادثة إلى موظف آخر';
    case 'unassigned':
      return 'أُلغي إسناد المحادثة';
    case 'resolved':
      return 'حُلّت المحادثة';
    case 'reopened':
      return 'أُعيد فتح المحادثة';
    case 'status_changed':
      return `تغيّرت حالة المحادثة إلى ${statusLabel(ev.to_status)}`;
    case 'audit':
      return ev.audit_label || 'حدث مسجّل';
    default:
      return ev.audit_label || 'حدث';
  }
}

/** الأحداث التي تظهر حبوبَ نظام داخل الخيط (إسناد/حالة فقط — كبقية واتساب) */
export const PILL_EVENT_KINDS = new Set([
  'assigned',
  'reassigned',
  'unassigned',
  'resolved',
  'reopened',
  'status_changed',
]);

export function isPillEvent(ev: ActivityEvent): boolean {
  return PILL_EVENT_KINDS.has(ev.kind);
}

export interface TimelineItem<TMsg> {
  type: 'message' | 'pill';
  at: string;
  message?: TMsg;
  event?: ActivityEvent;
}

/**
 * دمج حبوب النشاط في خط الرسائل الزمني: الحبة تُدرج بحسب وقتها بين
 * الرسائل (قبل أول رسالة أحدث منها). الرسائل بلا وقت صالح تبقى أخيرة.
 */
export function mergeActivityPills<TMsg extends { created_at?: string | null }>(
  messages: TMsg[],
  events: ActivityEvent[]
): TimelineItem<TMsg>[] {
  const pills = events.filter(isPillEvent);
  if (pills.length === 0) return messages.map((m) => ({ type: 'message', at: m.created_at || '', message: m }));
  const sortedPills = [...pills].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const out: TimelineItem<TMsg>[] = [];
  let pi = 0;
  for (const m of messages) {
    const mt = m.created_at || '';
    while (pi < sortedPills.length && mt && sortedPills[pi].at <= mt) {
      out.push({ type: 'pill', at: sortedPills[pi].at, event: sortedPills[pi] });
      pi++;
    }
    out.push({ type: 'message', at: mt, message: m });
  }
  while (pi < sortedPills.length) {
    out.push({ type: 'pill', at: sortedPills[pi].at, event: sortedPills[pi] });
    pi++;
  }
  return out;
}

/** تسميات أحداث التدقيق المعروفة لسجل النشاط (غيرها يُتجاهل) */
export const AUDIT_ACTIVITY_LABELS: Record<string, string> = {
  'conversation.lock': 'قُفلت المحادثة',
  'conversation.lock_remove': 'أُزيل قفل المحادثة نهائياً',
  'conversation.unlock': 'فُكّ قفل المحادثة',
  'conversation.relock': 'أُعيد قفل المحادثة',
  'conversation.delete': 'نُقلت المحادثة إلى سلة المحذوفات',
  'conversation.clear': 'مُسحت رسائل المحادثة',
  'conversation.read_all': 'عُلّمت كل المحادثات كمقروءة',
  'conversation.sla_breach': 'تجاوزت المحادثة مهلة الرد (SLA)',
  'conversation.cross_line_send': 'أُرسلت رسالة عبر خط مختلف عن خط المحادثة',
  'messages.edit': 'عُدّلت رسالة في المحادثة',
  'resolution.request': 'طُلب حلّ المحادثة',
  'resolution.approve': 'اعتُمد حلّ المحادثة',
  'resolution.reject': 'رُفض طلب حلّ المحادثة',
};

export function auditActivityLabel(action: string): string | null {
  return AUDIT_ACTIVITY_LABELS[action] || null;
}
