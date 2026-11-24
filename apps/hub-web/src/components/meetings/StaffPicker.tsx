'use client';

/**
 * منتقي المدعوين (VO-2) — قائمة موظفين ببحث ونقطة حضور حية (من
 * /api/voice/online — طبقة حضور ATT-1 الفعلية). أهداف ≥44px بمعيار
 * النوافذ. يتقاسمه حوارا الجدولة واللحظي.
 */
import React, { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { AR } from '../../lib/i18n/ar';

export interface StaffOption {
  id: string;
  fullName: string;
  online: boolean;
  isSelf?: boolean;
}

export function StaffPicker({
  staff,
  selected,
  onToggle,
}: {
  staff: StaffOption[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = staff.filter((s) => !s.isSelf);
    return q ? list.filter((s) => s.fullName.toLowerCase().includes(q)) : list;
  }, [staff, query]);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={AR.meetings.staffSearch}
          className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] py-2 pl-3 pr-10 text-sm text-[var(--text-main)] outline-none"
        />
      </div>
      <p className="text-[11px] text-[var(--text-muted)]">{AR.meetings.staffSelected(selected.size)}</p>
      <div className="flex max-h-56 flex-col overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
        {filtered.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">{AR.meetings.staffNone}</p>
        ) : (
          filtered.map((s) => {
            const on = selected.has(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onToggle(s.id)}
                aria-pressed={on}
                className={`flex min-h-[44px] items-center gap-3 border-b border-[var(--border-subtle)] px-3 py-2 text-right last:border-b-0 ${
                  on ? 'bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]' : ''
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                    on ? 'border-[var(--accent)] bg-[var(--accent)] text-white' : 'border-[var(--border-subtle)] text-transparent'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-[var(--text-main)]">{s.fullName}</span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${s.online ? 'bg-[var(--ok)]' : 'bg-[var(--text-muted)]'}`} aria-hidden />
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
