'use client';

/**
 * عناصر التصميم المشتركة لنوافذ الإدارة على الجوال — من نظام التصميم
 * المعتمد حرفياً (معاينة التصميم): بطاقات لوحة المعلومات dash-card،
 * صفوف crow، حقل البحث search-in، ملاحظة note-line، شارات cs-chip،
 * صفوف kv، أشرطة bar-row، ومفتاح switch. كل نوافذ الإدارة تُبنى
 * منها بدل تركيب لوحات سطح المكتب داخل الهيكل.
 */
import React from 'react';
import { ChevronLeft, Search } from 'lucide-react';

/** بطاقة مؤشر (.dash-card) */
export function DashCard({
  icon: Icon, title, children, onClick,
}: {
  icon: React.ElementType;
  title: string;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--text-secondary)]">
        <Icon className="h-[17px] w-[17px] text-[var(--accent)]" aria-hidden="true" />
        {title}
      </div>
      {children}
    </>
  );
  const cls = 'mb-2.5 block w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 py-[13px] text-right';
  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>{inner}</button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** قيمة البطاقة الكبيرة (.dash-v) */
export function DashValue({ children }: { children: React.ReactNode }) {
  return <div className="mt-1.5 text-[22px] font-extrabold leading-tight text-[var(--text-main)]">{children}</div>;
}

/** سطر البطاقة الفرعي (.dash-s) */
export function DashSub({ children }: { children: React.ReactNode }) {
  return <div className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">{children}</div>;
}

/** صف قائمة (.crow): أيقونة/صورة + نص + سهم */
export function CrowRow({
  leading, title, sub, extra, onClick, ariaLabel,
}: {
  leading: React.ReactNode;
  title: string;
  sub?: React.ReactNode;
  extra?: React.ReactNode;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel || title}
      className="flex w-full items-center gap-3 border-b border-[var(--border-subtle)] px-1 py-[11px] text-right"
    >
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-semibold leading-snug text-[var(--text-main)]">{title}</span>
        {sub && <span className="mt-0.5 block truncate text-[12px] leading-snug text-[var(--text-secondary)]">{sub}</span>}
        {extra}
      </span>
      <ChevronLeft className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
    </button>
  );
}

/** بلاطة أيقونة 44px (.ic) */
export function IconTile({ icon: Icon }: { icon: React.ElementType }) {
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] bg-[var(--card-surface)] text-[var(--accent)]">
      <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
    </span>
  );
}

/** حقل بحث التصميم (.search-in — 42px) */
export function SearchBar({
  value, onChange, placeholder, ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  ariaLabel: string;
}) {
  return (
    <div className="shrink-0 px-3.5 pb-2 pt-0.5">
      <label className="flex h-[42px] items-center gap-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3">
        <Search className="h-[17px] w-[17px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel}
          type="search"
          className="min-w-0 flex-1 bg-transparent text-[14.5px] text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)]"
        />
      </label>
    </div>
  );
}

/** سطر ملاحظة تحت الترويسة (.note-line) */
export function NoteLine({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-4 pb-1.5 pt-0.5 text-[12px] leading-[1.8] text-[var(--text-muted)]">{children}</p>
  );
}

/** شارة حالة (.cs-chip) */
export function CsChip({
  tone, children,
}: {
  tone: 'done' | 'draft' | 'run' | 'hold' | 'bad';
  children: React.ReactNode;
}) {
  const tones: Record<string, string> = {
    done: 'bg-[var(--card-surface)] text-[var(--text-secondary)]',
    draft: 'bg-[var(--warn)]/15 text-[var(--warn)]',
    run: 'bg-[var(--ok)]/15 text-[var(--ok)]',
    hold: 'bg-[var(--accent)]/15 text-[var(--accent)]',
    bad: 'bg-[var(--bad)]/15 text-[var(--bad)]',
  };
  return (
    <span className={`shrink-0 rounded-full px-[9px] py-[3px] text-[10.5px] font-bold ${tones[tone]}`}>
      {children}
    </span>
  );
}

/** صف مفتاح/قيمة (.kv) */
export function KvRow({ k, children, strong }: { k: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[9px] text-[13px]">
      <span className={strong ? 'shrink-0 font-semibold text-[var(--text-main)]' : 'shrink-0 text-[var(--text-secondary)]'}>
        {k}
      </span>
      <span className="min-w-0 text-left text-[var(--text-secondary)]">{children}</span>
    </div>
  );
}

/** عنوان قسم (.sec-t) */
export function SecT({ children, first }: { children: React.ReactNode; first?: boolean }) {
  return (
    <h3 className={`mb-2 text-[12px] font-bold text-[var(--text-muted)] ${first ? 'mt-1' : 'mt-[18px]'}`}>
      {children}
    </h3>
  );
}

/** مفتاح التصميم (.switch — 46×27) */
export function DesignSwitch({
  on, onToggle, label, disabled,
}: {
  on: boolean;
  onToggle: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onToggle(!on)}
      className={`relative h-[27px] w-[46px] shrink-0 rounded-full transition-colors disabled:opacity-45 ${
        on ? 'bg-[var(--ok)]' : 'bg-[var(--border-subtle)]'
      }`}
    >
      <span
        className={`absolute top-[3px] h-[21px] w-[21px] rounded-full bg-white shadow transition-all ${
          on ? 'start-[22px]' : 'start-[3px]'
        }`}
      />
    </button>
  );
}

/** شريط تقدّم بصفّ (.bar-row) */
export function BarRow({
  leading, name, value, pct,
}: {
  leading: React.ReactNode;
  name: string;
  value: string;
  pct: number;
}) {
  return (
    <div className="border-b border-[var(--border-subtle)] px-1 py-2.5">
      <div className="flex items-center gap-2.5">
        {leading}
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[var(--text-main)]">{name}</span>
        <span className="shrink-0 text-[12px] text-[var(--text-secondary)]">{value}</span>
      </div>
      <div className="mt-2 h-[7px] overflow-hidden rounded-full bg-[var(--border-subtle)]">
        <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
    </div>
  );
}

/** حالة تحميل/خطأ/فراغ موحّدة */
export function LoadNote({ error, empty }: { error?: string | null; empty?: string }) {
  return (
    <p className="px-2 py-8 text-center text-[13px] leading-relaxed text-[var(--text-muted)]">
      {error || empty || 'جارٍ التحميل…'}
    </p>
  );
}

/** زر أساسي بعرض كامل (.btn.primary.block) */
export function PrimaryBlock({
  onClick, disabled, children,
}: {
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[13px] bg-[var(--accent)] text-[14px] font-bold text-white disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/** زر شبحي (.btn.ghost) */
export function GhostBtn({
  onClick, disabled, danger, children,
}: {
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-[13px] border border-[var(--border-subtle)] bg-[var(--card-surface)] text-[13.5px] font-bold disabled:opacity-50 ${
        danger ? 'text-[var(--bad)]' : 'text-[var(--text-main)]'
      }`}
    >
      {children}
    </button>
  );
}
