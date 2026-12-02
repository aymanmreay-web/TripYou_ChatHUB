'use client';

/**
 * بدائيات واجهة مشتركة لتبويبَي «إعدادات عامة» و«إعدادات مخصصة للصناديق»
 * (إعادة هيكلة إدارة الصناديق، المرحلة 3): مفتاح تبديل على طراز اللوحة
 * المعتمدة، حقول رقمية مضغوطة بسطر واحد مع وحدة، مدوِّر (stepper)، ملاحظة
 * قفل الصلاحية، وتسمية المنطقة الزمنية للنظام من إعداد زمن العمل.
 * بلا أي حبوب/شارات ملوّنة — الحالات نصوص ونقاط حالة فقط.
 */
import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { tzDisplayName, FALLBACK_TIMEZONE } from '../../../lib/attendance/settings';
import { apiJson } from './inboxAdminShared';

export const inputCls =
  'min-h-[40px] rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)] disabled:opacity-60';
export const labelCls = 'mb-[5px] block text-[12.5px] font-extrabold text-[var(--text-muted)]';
export const saveBtnCls =
  'inline-flex min-h-[42px] items-center gap-2 rounded-[10px] bg-[var(--accent)] px-5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50';
export const ghostBtnCls =
  'inline-flex min-h-9 items-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[13px] font-bold text-[var(--text-main)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50';
export const cardCls = 'rounded-[14px] border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-sm';
export const cardHeadCls = 'border-b border-[var(--border-subtle)] px-5 py-3.5';
export const cardTitleCls = 'text-[15px] font-extrabold text-[var(--text-main)]';

/** مفتاح تبديل (switch) — ملوّن عند التشغيل، بلا نص حالة ملوّن مرافق */
export function Switch({
  checked,
  onChange,
  disabled,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-[44px] flex-none rounded-full transition-colors ${checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-subtle)]'} ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
    >
      <span
        aria-hidden
        className="absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow transition-all"
        style={{ insetInlineStart: checked ? '23px' : '3px' }}
      />
    </button>
  );
}

/** صف مفتاح: عنوان + وصف اختياري صغير + المفتاح في الطرف */
export function ToggleRow({
  title,
  hint,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] py-3 last:border-b-0">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-[var(--text-main)]">{title}</span>
        {hint && <span className="mt-0.5 block text-[12.5px] leading-relaxed text-[var(--text-muted)]">{hint}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} disabled={disabled} ariaLabel={title} />
    </div>
  );
}

/** حقل رقمي مضغوط: التسمية والمدخل والوحدة في سطر واحد، عرض محتوى */
export function InlineNumberField({
  label,
  value,
  onChange,
  unit,
  min,
  max,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  min?: number;
  max?: number;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center gap-2.5">
      <span className="text-[13px] font-bold text-[var(--text-main)]">{label}</span>
      <span className="inline-flex items-center overflow-hidden rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] focus-within:border-[var(--accent)]">
        <input
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={min}
          max={max}
          value={Number.isFinite(value) ? value : 0}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-10 w-[72px] bg-transparent px-2 text-center text-sm font-bold text-[var(--text-main)] outline-none disabled:opacity-60"
        />
        {unit && (
          <span className="border-s border-[var(--border-subtle)] bg-[var(--card-surface)] px-2.5 py-2 text-[12px] font-bold text-[var(--text-muted)]">
            {unit}
          </span>
        )}
      </span>
    </label>
  );
}

/** مدوِّر رقمي: زرّا +/− حول مدخل مركزي (تسمية فوقه، الوحدة بجانب المدخل) */
export function StepperField({
  label,
  value,
  onChange,
  min,
  max,
  unit,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  unit?: string;
  disabled?: boolean;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));
  return (
    <div>
      <span className={labelCls}>{label}</span>
      <span className="inline-flex items-center overflow-hidden rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)]">
        <button
          type="button"
          aria-label={`زيادة ${label}`}
          disabled={disabled || value >= max}
          onClick={() => onChange(clamp(value + 1))}
          className="grid h-10 w-9 place-items-center text-base font-extrabold text-[var(--text-main)] transition-colors hover:text-[var(--accent)] disabled:opacity-40"
        >
          +
        </button>
        <input
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={min}
          max={max}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(clamp(Number(e.target.value)))}
          className="h-10 w-[52px] border-x border-[var(--border-subtle)] bg-transparent text-center text-sm font-bold text-[var(--text-main)] outline-none disabled:opacity-60"
        />
        {unit && <span className="px-2 text-[12px] font-bold text-[var(--text-muted)]">{unit}</span>}
        <button
          type="button"
          aria-label={`إنقاص ${label}`}
          disabled={disabled || value <= min}
          onClick={() => onChange(clamp(value - 1))}
          className="grid h-10 w-9 place-items-center text-base font-extrabold text-[var(--text-main)] transition-colors hover:text-[var(--accent)] disabled:opacity-40"
        >
          −
        </button>
      </span>
    </div>
  );
}

/** ملاحظة قفل الصلاحية لقسم لا يملك المتصل مفتاح عائلته (نمط اللوحة القديمة) */
export function LockNote({ text }: { text?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-2.5 text-[13px] text-[var(--text-muted)]">
      <Lock className="h-4 w-4 flex-none" aria-hidden />
      <span>{text || 'صلاحية غير ممنوحة — هذا القسم مقفل لدورك أو لست مشرف هذا الصندوق.'}</span>
    </div>
  );
}

/**
 * اسم منطقة النظام الزمنية للعرض («بتوقيت …») — من إعداد زمن العمل العام
 * (GET /api/attendance/settings) عبر tzDisplayName؛ لا يُثبَّت اسم مدينة
 * في الواجهة أبداً، والملاذ الأخير من lib/attendance/settings.
 */
export function useSystemTimezoneLabel(): string {
  const [label, setLabel] = useState(() => tzDisplayName(FALLBACK_TIMEZONE));
  useEffect(() => {
    (async () => {
      try {
        const j = await apiJson('/api/attendance/settings');
        const tz = j?.data?.timezone;
        if (typeof tz === 'string' && tz) setLabel(tzDisplayName(tz));
      } catch {
        /* صامت — يبقى الملاذ الأخير */
      }
    })();
  }, []);
  return label;
}

/* ── سجل الأحداث: تسميات الأفعال وتنسيق الوقت (أرقام غربية دائماً) ── */

export const POLICY_ACTION_LABELS: Record<string, string> = {
  auto_assign: 'إسناد تلقائي',
  auto_reassign: 'إعادة إسناد تلقائي',
  auto_open_grant: 'منح استجابة تلقائي',
  grant_expire: 'انتهاء منح',
  first_responder_claim: 'اقتناص مستجيب أول',
  first_responder_release: 'تحرير اقتناص',
  policy_change: 'تغيير سياسة',
  supervisor_change: 'تغيير مشرف',
  member_add: 'إضافة موظف إلى الصندوق',
  member_update: 'تعديل صلاحيات موظف',
  member_remove: 'إزالة موظف من الصندوق',
  inbox_create: 'إنشاء الصندوق',
  inbox_update: 'تعديل بيانات الصندوق',
  inbox_delete: 'حذف الصندوق',
  rule_create: 'إنشاء قاعدة استجابة',
  rule_update: 'تعديل قاعدة استجابة',
  rule_delete: 'حذف قاعدة استجابة',
};

export const POLICY_SECTION_LABELS: Record<string, string> = {
  auto_assign: 'الإسناد التلقائي',
  auto_open: 'قواعد الاستجابة',
  first_responder: 'المستجيب الأول',
  visibility: 'الرؤية والتعلم',
  auto_assign_global: 'الإسناد التلقائي العام',
};

/** وقت مطلق بأرقام غربية (nu-latn) مهما كانت لغة المتصفح */
export function formatEventTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
}

/** وقت نسبي بأرقام غربية: «قبل 3 ساعات» */
export function formatRelativeTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (diffMin < 1) return 'الآن';
  if (diffMin < 60) return `قبل ${diffMin} ${diffMin === 1 ? 'دقيقة' : 'دقائق'}`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `قبل ${hours} ${hours === 1 ? 'ساعة' : 'ساعات'}`;
  const days = Math.floor(hours / 24);
  return `قبل ${days} ${days === 1 ? 'يوم' : 'أيام'}`;
}

/** ملخص تفاصيل حدث سياسة: القسم المعني أو الموظف المعني حيث توفّرا */
export function eventDetailsSummary(e: any, staffName: (id: string) => string): string {
  const d = e?.details;
  if (!d || typeof d !== 'object') return '';
  const parts: string[] = [];
  if (typeof d.section === 'string' && POLICY_SECTION_LABELS[d.section]) parts.push(`القسم: ${POLICY_SECTION_LABELS[d.section]}`);
  if (typeof d.staff_id === 'string') parts.push(`الموظف: ${staffName(d.staff_id)}`);
  if (e?.chat_jid) parts.push(String(e.chat_jid));
  return parts.join(' · ');
}
