/**
 * @task أشرطة المحادثة كما في المحاكاة المعتمدة (الجولة 15) عنصراً
 * عنصراً: شريط مثبتة تحت الترويسة (مقاطع، دبوس 17، «رسالة مثبتة»
 * ومعاينتها، عدّاد 1 / n، طي بشيفرون) وزر «المثبتة» العائم عند
 * الطي، فاصل يوم أبيض بزوايا 8px وحشوة 3px 12px، وشريط تحديد
 * عائم فوق المؤلف بترتيبه: العدد، تحويل، حذف عندي، حذف لدى
 * الجميع، فراغ، إلغاء. زر إلغاء التثبيت وحده إضافة وظيفية محفوظة
 * من الواجهة القائمة إذ لا مقابل له في قائمة الرسالة الحالية.
 */
'use client';

import React from 'react';
import { ChevronUp, Eraser, Forward, Pin, Trash2, X } from 'lucide-react';

export function V2DayDivider({ label }: { label: string }) {
  return (
    <div className="flex justify-center" role="separator" aria-label={label}
      style={{ margin: '4px 0 8px' }}>
      <span className="font-semibold tabular-nums"
        style={{
          padding: '6px 16px', borderRadius: 999, fontSize: 12.5, lineHeight: 1.5,
          background: 'var(--ds-surface)', color: 'var(--ds-text-muted)',
          boxShadow: '0 1px 2px color-mix(in srgb, var(--ds-text) 12%, transparent)',
        }}>
        {label}
      </span>
    </div>
  );
}

export function V2PinnedBar({ pinned, open, index, compact, onCycle, onToggle, onUnpin }: {
  pinned: any[]; open: boolean; index: number; compact: boolean;
  onCycle: () => void; onToggle: () => void; onUnpin: (row: any) => void;
}) {
  if (pinned.length === 0) return null;
  if (!open) {
    return (
      <button type="button" onClick={onToggle} title="إظهار شريط الرسائل المثبتة"
        className="absolute z-20 inline-flex items-center gap-1.5 border font-bold"
        style={{
          top: compact ? 70 : 78, insetInlineEnd: 14, minHeight: 34, padding: '5px 12px',
          borderRadius: 999, fontSize: 12, background: 'var(--ds-surface)',
          borderColor: 'var(--ds-border)', color: 'var(--ds-accent)',
          boxShadow: '0 8px 22px color-mix(in srgb, var(--ds-text) 18%, transparent)',
        }}>
        <Pin className="h-3.5 w-3.5" strokeWidth={1.75} fill="currentColor" />
        المثبتة
      </button>
    );
  }
  const row = pinned[Math.min(index, pinned.length - 1)];
  return (
    <div role="region" aria-label="الرسائل المثبتة"
      className="relative z-[6] flex shrink-0 items-stretch border-b"
      style={{
        gap: 4, padding: compact ? '6px 8px' : '7px 10px 7px 6px',
        background: 'var(--ds-surface)', borderColor: 'var(--ds-border)',
      }}>
      <button type="button" onClick={onCycle}
        title="الانتقال إلى الرسالة المثبتة — اضغط مجدداً للتنقل بين المثبتات"
        className="flex min-w-0 flex-1 items-center text-right"
        style={{ gap: 10, padding: '2px 6px', borderRadius: 10, minHeight: compact ? 46 : 44 }}>
        <span aria-hidden className="flex shrink-0 flex-col gap-[3px]">
          {pinned.slice(0, 4).map((p, i) => (
            <span key={p.id} className="block rounded-full"
              style={{
                width: 3, height: 10,
                background: i === index ? 'var(--ds-accent)' : 'var(--ds-border)',
              }} />
          ))}
        </span>
        <span aria-hidden className="grid h-[40px] w-[40px] shrink-0 place-items-center rounded-full"
          style={{ background: 'var(--ds-accent-soft)' }}>
          <Pin className="h-[19px] w-[19px]" strokeWidth={1.75}
            fill="currentColor" style={{ color: 'var(--ds-accent)' }} />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[13.5px] leading-tight" style={{ color: 'var(--ds-accent)' }}>
            رسالة مثبتة{row.sender_name ? ` · ${row.sender_name}` : ''}
          </b>
          <span className="block truncate text-[12.5px] leading-tight"
            style={{ color: 'var(--ds-text-muted)', unicodeBidi: 'plaintext' }}>{row.body || 'رسالة مثبّتة'}</span>
        </span>
        <span className="shrink-0 rounded-full border px-2.5 py-1 text-[12px] font-bold tabular-nums"
          style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)', background: 'var(--ds-surface-muted)' }}>
          <bdi dir="ltr">{index + 1} / {pinned.length}</bdi>
        </span>
      </button>
      <button type="button" onClick={() => onUnpin(row)} aria-label="إلغاء تثبيت الرسالة"
        title="إلغاء تثبيت الرسالة"
        className="grid shrink-0 place-items-center self-center rounded-full"
        style={{ width: 34, height: 34, color: 'var(--ds-danger)' }}>
        <X className="h-4 w-4" strokeWidth={1.75} />
      </button>
      <button type="button" onClick={onToggle} aria-label="طيّ شريط الرسائل المثبتة للأعلى"
        title="طيّ شريط الرسائل المثبتة للأعلى"
        className="grid shrink-0 place-items-center self-center rounded-full"
        style={{ width: 34, height: 34, color: 'var(--ds-text-muted)' }}>
        <ChevronUp className="h-[18px] w-[18px]" strokeWidth={1.75} />
      </button>
    </div>
  );
}

export function V2BulkBar({ count, compact, onForward, onDelete, onCancel }: {
  count: number; compact: boolean;
  onForward: (x: number, y: number) => void;
  onDelete: (everyone: boolean) => void; onCancel: () => void;
}) {
  if (count === 0) return null;
  const btn = 'inline-flex shrink-0 items-center gap-1.5 font-bold';
  const btnStyle = (danger = false): React.CSSProperties => ({
    minHeight: compact ? 44 : 38, padding: '0 14px', borderRadius: 999, fontSize: 13,
    background: danger ? 'color-mix(in srgb, var(--ds-danger) 10%, var(--ds-surface))' : 'var(--ds-surface-muted)',
    color: danger ? 'var(--ds-danger)' : 'var(--ds-text)',
  });
  return (
    <div role="toolbar" aria-label="إجراءات الرسائل المحددة"
      className="absolute z-[35] flex flex-wrap items-center border"
      style={{
        insetInline: compact ? 8 : 14, bottom: compact ? 124 : 118, gap: 8,
        padding: compact ? '9px 11px' : '7px 10px', borderRadius: compact ? 20 : 999,
        background: 'var(--ds-surface)', borderColor: 'var(--ds-border)',
        boxShadow: '0 14px 34px color-mix(in srgb, var(--ds-text) 25%, transparent)',
      }}>
      <span className="whitespace-nowrap px-1.5 text-[13px] font-bold">
        <bdi dir="ltr" className="tabular-nums">{count}</bdi> محددة
      </span>
      <button type="button" className={btn} style={btnStyle()}
        onClick={(e) => onForward(e.clientX - 260, e.clientY)}>
        <Forward className="h-4 w-4 -scale-x-100" strokeWidth={1.75} /> تحويل
      </button>
      <button type="button" className={btn} style={btnStyle(true)} onClick={() => onDelete(false)}>
        <Eraser className="h-4 w-4" strokeWidth={1.75} /> حذف عندي
      </button>
      <button type="button" className={btn} style={btnStyle(true)} onClick={() => onDelete(true)}>
        <Trash2 className="h-4 w-4" strokeWidth={1.75} /> حذف لدى الجميع
      </button>
      <span className="flex-1" />
      <button type="button" className={btn} style={btnStyle()} onClick={onCancel}>
        <X className="h-4 w-4" strokeWidth={1.75} /> إلغاء
      </button>
    </div>
  );
}
