/**
 * @task منتقي تاريخ عربي: يوم/شهر/سنة بأرقام غربية معزولة بـ bdi،
 * تقويم منبثق بأسماء عربية، وكلاهما يعمل بلوحة المفاتيح كاملة.
 */
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cx, dsFocus, dsFont, dsTransition, pad } from '../shared/ds';
import { DsIcon } from '../shared/DsIcon';

export interface DatePickerProps {
  /** قيمة ISO بصيغة ‎YYYY-MM-DD‎ أو null. */
  value: string | null;
  onChange: (value: string | null) => void;
  label: string;
  min?: string;
  max?: string;
  disabled?: boolean;
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const WEEKDAYS = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const toIso = (y: number, m: number, d: number) => `${y}-${pad2(m)}-${pad2(d)}`;
const daysInMonth = (y: number, m: number) => new Date(y, m, 0).getDate();
const isReal = (y: number, m: number, d: number) =>
  y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);

function parse(value: string | null): [string, string, string] {
  if (!value) return ['', '', ''];
  const [y, m, d] = value.split('-');
  return [String(Number(d) || ''), String(Number(m) || ''), y ?? ''];
}

export function DatePicker({ value, onChange, label, min, max, disabled }: DatePickerProps) {
  const [parts, setParts] = useState<[string, string, string]>(() => parse(value));
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const today = useMemo(() => new Date(), []);
  const [view, setView] = useState(() => {
    const [d, m, y] = parse(value);
    return { y: Number(y) || today.getFullYear(), m: Number(m) || today.getMonth() + 1, focusDay: Number(d) || today.getDate() };
  });
  const segRefs = useRef<Array<HTMLInputElement | null>>([]);
  const dayRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setParts(parse(value)); }, [value]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open ]);

  useEffect(() => {
    if (open) dayRefs.current.get(view.focusDay)?.focus();
  }, [open, view]);

  const inRange = (iso: string) => (!min || iso >= min) && (!max || iso <= max);

  const emitParts = (next: [string, string, string]) => {
    setParts(next);
    const [d, m, y] = next.map(Number);
    if (next.every(Boolean) && isReal(y, m, d)) {
      const iso = toIso(y, m, d);
      if (inRange(iso)) onChange(iso);
    } else if (next.every((p) => !p)) {
      onChange(null);
    }
  };

  const limits = [31, 12, 2100];
  const segKey = (i: number) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const cur = Number(parts[i]) || (e.key === 'ArrowUp' ? 0 : limits[i] + 1);
      const nextVal = Math.min(limits[i], Math.max(i === 2 ? 1900 : 1, cur + (e.key === 'ArrowUp' ? 1 : -1)));
      const next = [...parts] as [string, string, string];
      next[i] = String(nextVal);
      emitParts(next);
    } else if (e.key === 'ArrowLeft' && i < 2) { e.preventDefault(); segRefs.current[i + 1]?.focus(); }
    else if (e.key === 'ArrowRight' && i > 0) { e.preventDefault(); segRefs.current[i - 1]?.focus(); }
  };

  const pickDay = (d: number) => {
    const iso = toIso(view.y, view.m, d);
    if (!inRange(iso)) return;
    onChange(iso);
    setOpen(false);
    segRefs.current[0]?.focus();
  };

  const shiftMonth = (dir: 1 | -1) => {
    setView((v) => {
      const m = v.m + dir;
      const y = v.y + (m < 1 ? -1 : m > 12 ? 1 : 0);
      const month = m < 1 ? 12 : m > 12 ? 1 : m;
      return { y, m: month, focusDay: Math.min(v.focusDay, daysInMonth(y, month)) };
    });
  };

  const moveFocusDay = (delta: number) => {
    setView((v) => {
      const date = new Date(v.y, v.m - 1, v.focusDay + delta);
      return { y: date.getFullYear(), m: date.getMonth() + 1, focusDay: date.getDate() };
    });
  };

  const firstWeekday = new Date(view.y, view.m - 1, 1).getDay();
  const cells: Array<number | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth(view.y, view.m) }, (_, i) => i + 1),
  ];
  const segLabels = ['اليوم', 'الشهر', 'السنة'];
  const segWidths = ['w-10', 'w-10', 'w-16'];

  return (
    <div ref={rootRef} dir="rtl" className="relative inline-block" style={dsFont}>
      <span className="mb-1 block text-sm font-medium" style={{ color: 'var(--ds-text)' }}>{label}</span>
      <div
        className="flex items-center gap-1 border"
        style={{
          ...dsTransition, background: 'var(--ds-surface)',
          borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-md)',
          paddingBlock: pad(1), paddingInline: pad(2),
        }}
      >
        {parts.map((part, i) => (
          <span key={segLabels[i]} className="flex items-center gap-1">
            {i > 0 ? <span aria-hidden="true" style={{ color: 'var(--ds-text-muted)' }}>/</span> : null}
            <bdi>
              <input
                ref={(el) => { segRefs.current[i] = el; }}
                value={part}
                disabled={disabled}
                inputMode="numeric"
                dir="ltr"
                aria-label={`${label} — ${segLabels[i]}`}
                placeholder={i === 2 ? 'YYYY' : i === 1 ? 'MM' : 'DD'}
                maxLength={i === 2 ? 4 : 2}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^0-9]/g, '');
                  const next = [...parts] as [string, string, string];
                  next[i] = digits;
                  emitParts(next);
                  if (digits.length === (i === 2 ? 4 : 2) && i < 2) segRefs.current[i + 1]?.focus();
                }}
                onKeyDown={segKey(i)}
                onFocus={(e) => e.target.select()}
                className={cx('bg-transparent text-center text-base tabular-nums outline-none', segWidths[i], dsFocus)}
                style={{ color: 'var(--ds-text)', borderRadius: 'var(--ds-radius-sm)' }}
              />
            </bdi>
          </span>
        ))}
        {value && !disabled ? (
          <button
            type="button" aria-label="مسح التاريخ"
            onClick={() => { onChange(null); setParts(['', '', '']); }}
            className={cx('inline-flex items-center justify-center', dsFocus)}
            style={{ color: 'var(--ds-text-muted)', borderRadius: 'var(--ds-radius-sm)' }}
          >
            <DsIcon icon={X} />
          </button>
        ) : null}
        <button
          type="button" disabled={disabled}
          aria-label={`فتح تقويم ${label}`} aria-expanded={open}
          onClick={() => { const r = rootRef.current?.getBoundingClientRect(); setOpenUp(!!r && window.innerHeight - r.bottom < 360 && r.top > 360); setOpen((o) => !o); }}
          className={cx('inline-flex items-center justify-center disabled:opacity-50', dsFocus)}
          style={{ color: 'var(--ds-text-muted)', borderRadius: 'var(--ds-radius-sm)', padding: pad(1) }}
        >
          <DsIcon icon={CalendarDays} />
        </button>
      </div>
      {open ? (
        <div
          role="dialog" aria-label={`تقويم ${label}`}
          className={cx('absolute z-50 border', openUp ? 'bottom-full mb-2' : 'mt-2')}
          style={{
            ...dsTransition, insetInlineStart: 0, width: 'min(92vw, 20rem)',
            background: 'var(--ds-surface)', color: 'var(--ds-text)',
            borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-lg)',
            boxShadow: 'var(--ds-shadow-md)', padding: pad(3),
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.preventDefault(); setOpen(false); segRefs.current[0]?.focus(); }
            else if (e.key === 'ArrowLeft') { e.preventDefault(); moveFocusDay(1); }
            else if (e.key === 'ArrowRight') { e.preventDefault(); moveFocusDay(-1); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); moveFocusDay(7); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); moveFocusDay(-7); }
            else if (e.key === 'PageDown') { e.preventDefault(); shiftMonth(1); }
            else if (e.key === 'PageUp') { e.preventDefault(); shiftMonth(-1); }
          }}
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="الشهر السابق" onClick={() => shiftMonth(-1)}
              className={cx('inline-flex items-center justify-center', dsFocus)}
              style={{ color: 'var(--ds-text-muted)', borderRadius: 'var(--ds-radius-sm)', padding: pad(1) }}>
              <DsIcon icon={ChevronRight} />
            </button>
            <p className="text-base font-semibold">
              {MONTHS[view.m - 1]} <bdi className="tabular-nums">{view.y}</bdi>
            </p>
            <button type="button" aria-label="الشهر التالي" onClick={() => shiftMonth(1)}
              className={cx('inline-flex items-center justify-center', dsFocus)}
              style={{ color: 'var(--ds-text-muted)', borderRadius: 'var(--ds-radius-sm)', padding: pad(1) }}>
              <DsIcon icon={ChevronLeft} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs" style={{ color: 'var(--ds-text-muted)' }}>
            {WEEKDAYS.map((d) => <span key={d} className="py-1">{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, i) => d === null ? <span key={`e-${i}`} /> : (
              <button
                key={d}
                ref={(el) => { if (el) dayRefs.current.set(d, el); }}
                type="button"
                disabled={!inRange(toIso(view.y, view.m, d))}
                tabIndex={d === view.focusDay ? 0 : -1}
                aria-label={`${d} ${MONTHS[view.m - 1]} ${view.y}`}
                aria-pressed={value === toIso(view.y, view.m, d)}
                onClick={() => pickDay(d)}
                className={cx('py-1.5 text-sm tabular-nums disabled:opacity-40', dsFocus)}
                style={{
                  ...dsTransition,
                  borderRadius: 'var(--ds-radius-sm)',
                  background: value === toIso(view.y, view.m, d)
                    ? 'var(--ds-accent)'
                    : d === view.focusDay ? 'var(--ds-accent-soft)' : 'transparent',
                  color: value === toIso(view.y, view.m, d) ? 'var(--ds-on-accent)' : 'var(--ds-text)',
                }}
              >
                <bdi>{d}</bdi>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
