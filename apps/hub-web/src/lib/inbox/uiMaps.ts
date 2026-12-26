/**
 * خرائط الواجهة الموحدة للصندوق — المصدر الوحيد لألوان الحالات ومستويات SLA.
 * تحل محل الخرائط الثلاث المتضاربة (صف القائمة، ترويسة المحادثة، القائمة المنسدلة).
 * الألوان من نظام v1 المعتمد: مفتوحة أزرق · معالجة كهرماني · محلولة أخضر · مؤجلة سماوي · مصعدة أحمر نابض.
 */
import type { CSSProperties } from 'react';
import { ConversationStatus, SystemConversationStatus } from '../../types';

export interface StatusMeta {
  label: string;
  badge: string;
}

export const STATUS_META: Record<SystemConversationStatus, StatusMeta> = {
  open: {
    label: 'مفتوحة',
    badge: 'bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] text-[var(--accent)] border border-[color-mix(in_srgb,var(--accent)_30%,transparent)]',
  },
  in_progress: {
    label: 'قيد المعالجة',
    badge: 'bg-[color-mix(in_srgb,var(--warn)_20%,transparent)] text-[var(--warn)] border border-[color-mix(in_srgb,var(--warn)_30%,transparent)]',
  },
  pending: {
    label: 'بانتظار الموافقة',
    badge: 'bg-n-500/20 text-n-300 border border-n-500/30',
  },
  resolved: {
    label: 'تم الحل',
    badge: 'bg-[color-mix(in_srgb,var(--ok)_20%,transparent)] text-[var(--ok)] border border-[color-mix(in_srgb,var(--ok)_30%,transparent)]',
  },
  snoozed: {
    label: 'مؤجلة',
    badge: 'bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] text-[var(--accent)] border border-[color-mix(in_srgb,var(--accent)_30%,transparent)]',
  },
  escalated: {
    label: 'مصعدة',
    badge: 'bg-[color-mix(in_srgb,var(--bad)_20%,transparent)] text-[var(--bad)] border border-[color-mix(in_srgb,var(--bad)_30%,transparent)]', // WP2: بلا نبض — سقف الحركة §5-WP2 (اللون والنص يكفيان للتنبيه)
  },
};

/* ───────────────────────── FIX-TAGS: سجل الحالات الديناميكي ─────────────────────────
 * تعريفات hub.status_definitions (بما فيها الحالات المخصّصة التي ينشئها المدير
 * في صفحة «الوسوم والحالات») تصل عبر GET /api/statuses وتُسجَّل هنا عند إقلاع
 * صندوق الوارد (setDynamicStatuses في NativeChatInbox). بعدها تعرض كل الأسطح
 * (صف القائمة، الترويسة، قائمة اختيار الحالة) العنوان واللون الحقيقيين لأي
 * حالة مخصّصة بدل الرجوع الصامت إلى «مفتوحة».
 * حالات النظام تحتفظ بعناوين التعريفات إن وُجدت (المدير قد يعيد تسميتها)
 * وبألوان لوحة v1 الثابتة؛ الحالة المخصّصة تأخذ لون تعريفها عبر نمط inline.
 */

export interface DynamicStatusDef {
  /** مفتاح الحالة كما يُحفظ في hub.conversations.status (code بأحرف صغيرة) */
  key: string;
  title_ar: string;
  color: string;
  sla_minutes?: number | null;
  sort_order: number;
  is_system: boolean;
}

const dynamicByKey = new Map<string, DynamicStatusDef>();
let dynamicList: DynamicStatusDef[] = [];

export function setDynamicStatuses(defs: DynamicStatusDef[]): void {
  dynamicByKey.clear();
  dynamicList = [...defs]
    .filter((d) => d && d.key)
    .map((d) => ({ ...d, key: String(d.key).toLowerCase() }))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  for (const d of dynamicList) dynamicByKey.set(d.key, d);
}

export function getDynamicStatuses(): DynamicStatusDef[] {
  return dynamicList;
}

export function dynamicStatusDef(status: string | undefined): DynamicStatusDef | undefined {
  if (!status) return undefined;
  return dynamicByKey.get(String(status).toLowerCase());
}

const isSystemStatus = (status: string): status is SystemConversationStatus =>
  status in STATUS_META;

/** نمط شارة من لون hex — للحالات المخصّصة فقط (خلفية/حدّ بشفافية من نفس اللون) */
export function badgeStyleFromHex(hex: string | undefined): CSSProperties | undefined {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex.trim())) return undefined;
  const c = hex.trim();
  return {
    backgroundColor: `${c}33`,
    color: c,
    borderColor: `${c}66`,
  };
}

export function statusLabel(status: ConversationStatus | undefined): string {
  if (!status) return ''; // Q-016: بلا حالة — لا تسمية (لا «مفتوحة» زوراً)
  const def = dynamicStatusDef(status as string | undefined);
  if (def) return def.title_ar;
  return (status && STATUS_META[status as SystemConversationStatus]?.label) || 'مفتوحة';
}

export function statusBadge(status: ConversationStatus | undefined): string {
  if (!status) return ''; // Q-016: بلا حالة — لا شارة
  if (status && !isSystemStatus(String(status)) && dynamicStatusDef(String(status))) {
    return 'border'; // اللون الفعلي يأتي من statusBadgeStyle
  }
  return (status && STATUS_META[status as SystemConversationStatus]?.badge) || STATUS_META.open.badge;
}

/** نمط inline لشارة الحالة — يُمرَّر بجانب statusBadge في صف القائمة والترويسة */
export function statusBadgeStyle(status: ConversationStatus | undefined): CSSProperties | undefined {
  if (!status || isSystemStatus(String(status))) return undefined;
  const def = dynamicStatusDef(String(status));
  return def ? badgeStyleFromHex(def.color) : undefined;
}

/* ── مستويات مهلة الاستجابة (نظام v1): أخضر < 5 د · كهرماني < 10 د · أحمر نابض بعدها ── */

export type SlaLevel = 'normal' | 'warning' | 'critical' | 'resolved';

export const SLA_WARN_MIN = 5;
export const SLA_CRITICAL_MIN = 10;

export function slaLevelFor(minutes: number, status?: ConversationStatus): SlaLevel {
  if (status === 'resolved') return 'resolved';
  if (minutes >= SLA_CRITICAL_MIN) return 'critical';
  if (minutes >= SLA_WARN_MIN) return 'warning';
  return 'normal';
}

/** أصناف حبة العدّاد حسب المستوى — موحدة بين الترويسة وصفوف القائمة */
export const SLA_PILL_CLASS: Record<SlaLevel, string> = {
  normal: 'text-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] border-[color-mix(in_srgb,var(--accent)_30%,transparent)]',
  warning: 'text-[var(--warn)] bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] border-[color-mix(in_srgb,var(--warn)_30%,transparent)]',
  critical: 'text-[var(--bad)] bg-[color-mix(in_srgb,var(--bad)_10%,transparent)] border-[color-mix(in_srgb,var(--bad)_30%,transparent)]', // WP2: بلا نبض — سقف الحركة §5-WP2
  resolved: 'text-[var(--ok)] bg-[color-mix(in_srgb,var(--ok)_10%,transparent)] border-[color-mix(in_srgb,var(--ok)_30%,transparent)]',
};

/** الحالات التي يُعرض لها العدّاد (نظام v1) — المؤجلة والمحلولة بلا عدّاد */
export function slaAppliesTo(status: ConversationStatus): boolean {
  return status === 'open' || status === 'in_progress' || status === 'escalated';
}

/* ── لون شارة الخط على ركن صورة المحادثة في صف القائمة (WP4) ── */

/**
 * لون نقطة الخط بحسب نوعه (hub.lines.kind): الألوان من درجات Google
 * ‏--g1..g4 في متغيرات الثيم نفسه، والنوع المجهول/الغائب محايد n-400.
 * تُرسم كنقطة لون على ركن صورة الصف لتمييز خط المحادثة بنظرة سريعة.
 */
export function lineKindBadgeColor(kind?: string | null): string {
  switch (kind) {
    case 'main':
    case 'primary':
      return 'var(--g1)';
    case 'sales':
      return 'var(--g2)';
    case 'support':
      return 'var(--g3)';
    case 'promo':
      return 'var(--g4)';
    default:
      return 'rgb(var(--n-400-rgb))';
  }
}
