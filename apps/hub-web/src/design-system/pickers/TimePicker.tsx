/**
 * @task منتقي وقت عربي: ساعة/دقيقة بأرقام غربية معزولة بـ bdi مع
 * صباحاً/مساءً، يعمل بلوحة المفاتيح (أسهم للزيادة والتنقل).
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { Clock, X } from 'lucide-react';
import { cx, dsFocus, dsFont, dsTransition, pad } from '../shared/ds';
import { DsIcon } from '../shared/DsIcon';

export interface TimePickerProps {
  /** قيمة بصيغة ‎HH:MM‎ (24 ساعة) أو null. */
  value: string | null;
  onChange: (value: string | null) => void;
  label: string;
  /** خطوة الدقائق عند الأسهم (افتراضياً 1). */
  minuteStep?: number;
  disabled?: boolean;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function parse(value: string | null): { hour: string; minute: string; pm: boolean } {
  if (!value) return { hour: '', minute: '', pm: false };
  const [h, m] = value.split(':').map(Number);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return { hour: String(hour12), minute: pad2(m || 0), pm: h >= 12 };
}

export function TimePicker({ value, onChange, label, minuteStep = 1, disabled }: TimePickerProps) {
  const [state, setState] = useState(() => parse(value));
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => { setState(parse(value)); }, [value]);

  const emit = (next: typeof state) => {
    setState(next);
    const h = Number(next.hour);
    const m = Number(next.minute);
    if (next.hour && next.minute !== '' && h >= 1 && h <= 12 && m >= 0 && m <= 59) {
      const h24 = (h % 12) + (next.pm ? 12 : 0);
      onChange(`${pad2(h24)}:${pad2(m)}`);
    } else if (!next.hour && !next.minute) {
      onChange(null);
    }
  };

  const segKey = (field: 'hour' | 'minute', index: number) =>
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const dir = e.key === 'ArrowUp' ? 1 : -1;
        if (field === 'hour') {
          const cur = Number(state.hour) || (dir > 0 ? 0 : 13);
          emit({ ...state, hour: String(((cur - 1 + dir + 12) % 12) + 1) });
        } else {
          const cur = Number(state.minute) || 0;
          emit({ ...state, minute: pad2(((cur + dir * minuteStep) % 60 + 60) % 60) });
        }
      } else if (e.key === 'ArrowLeft' && index === 0) { e.preventDefault(); refs.current[1]?.focus(); }
      else if (e.key === 'ArrowRight' && index === 1) { e.preventDefault(); refs.current[0]?.focus(); }
    };

  const segment = (field: 'hour' | 'minute', index: number, segLabel: string, ph: string) => (
    <bdi>
      <input
        ref={(el) => { refs.current[index] = el; }}
        value={state[field]}
        disabled={disabled}
        inputMode="numeric"
        dir="ltr"
        maxLength={2}
        placeholder={ph}
        aria-label={`${label} — ${segLabel}`}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, '');
          emit({ ...state, [field]: digits });
          if (digits.length === 2 && index === 0) refs.current[1]?.focus();
        }}
        onKeyDown={segKey(field, index)}
        onFocus={(e) => e.target.select()}
        className={cx('w-10 bg-transparent text-center text-base tabular-nums outline-none', dsFocus)}
        style={{ color: 'var(--ds-text)', borderRadius: 'var(--ds-radius-sm)' }}
      />
    </bdi>
  );

  return (
    <div dir="rtl" className="inline-block" style={dsFont}>
      <span className="mb-1 block text-sm font-medium" style={{ color: 'var(--ds-text)' }}>{label}</span>
      <div
        className="flex items-center gap-1 border"
        style={{
          ...dsTransition, background: 'var(--ds-surface)',
          borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-md)',
          paddingBlock: pad(1), paddingInline: pad(2),
        }}
      >
        <span style={{ color: 'var(--ds-text-muted)' }}><DsIcon icon={Clock} /></span>
        {segment('hour', 0, 'الساعة', 'HH')}
        <span aria-hidden="true" style={{ color: 'var(--ds-text-muted)' }}>:</span>
        {segment('minute', 1, 'الدقيقة', 'MM')}
        <span className="ms-1 flex overflow-hidden border" style={{ borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-sm)' }}>
          {([['صباحاً', false], ['مساءً', true]] as const).map(([text, pm]) => (
            <button
              key={text}
              type="button"
              disabled={disabled}
              aria-pressed={state.pm === pm}
              onClick={() => emit({ ...state, pm })}
              className={cx('px-2 py-1 text-sm disabled:opacity-50', dsFocus)}
              style={{
                ...dsTransition,
                background: state.pm === pm ? 'var(--ds-accent)' : 'transparent',
                color: state.pm === pm ? 'var(--ds-on-accent)' : 'var(--ds-text-muted)',
              }}
            >
              {text}
            </button>
          ))}
        </span>
        {value && !disabled ? (
          <button
            type="button" aria-label="مسح الوقت"
            onClick={() => { onChange(null); setState({ hour: '', minute: '', pm: false }); }}
            className={cx('inline-flex items-center justify-center', dsFocus)}
            style={{ color: 'var(--ds-text-muted)', borderRadius: 'var(--ds-radius-sm)' }}
          >
            <DsIcon icon={X} />
          </button>
        ) : null}
      </div>
    </div>
  );
}
