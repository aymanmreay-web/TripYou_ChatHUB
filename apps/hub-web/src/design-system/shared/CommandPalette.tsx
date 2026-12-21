/**
 * @task لوحة أوامر ‎Ctrl+K‎ موحدة: بحث فوري واختيار بلوحة المفاتيح
 * (أسهم/Enter/Esc) وحبس تركيز، ألوانها من متغيرات `--ds-*` فقط.
 */
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, type LucideIcon } from 'lucide-react';
import { cx, dsFocus, dsFont, dsTransition, pad } from './ds';
import { DsIcon } from './DsIcon';
import { EmptyState } from './EmptyState';

export interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  keywords?: string;
  icon?: LucideIcon;
  disabled?: boolean;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: CommandItem[];
  onSelect: (id: string) => void;
  placeholder?: string;
  /** تفعيل اختصار ‎Ctrl+K‎ / ‎Cmd+K‎ عالمياً (افتراضياً مفعّل). */
  enableHotkey?: boolean;
}

export function CommandPalette({
  open, onOpenChange, items, onSelect,
  placeholder = 'ابحث عن أمر…', enableHotkey = true,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enableHotkey) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [enableHotkey, open, onOpenChange]);

  useEffect(() => {
    if (open) { setQuery(''); setActive(0); requestAnimationFrame(() => inputRef.current?.focus()); }
  }, [open ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) =>
      `${it.label} ${it.hint ?? ''} ${it.keywords ?? ''}`.toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => { setActive(0); }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const choose = (item: CommandItem | undefined) => {
    if (!item || item.disabled) return;
    onOpenChange(false);
    onSelect(item.id);
  };

  const move = (dir: 1 | -1) => {
    const enabled = filtered.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);
    if (enabled.length === 0) return;
    const at = enabled.indexOf(active);
    setActive(enabled[(at + dir + enabled.length) % enabled.length]);
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-start justify-center"
      style={{
        ...dsFont,
        background: 'color-mix(in srgb, var(--ds-text) 45%, transparent)',
        paddingTop: '12dvh', paddingInline: pad(4),
      }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onOpenChange(false); }}
    >
      <div
        role="dialog" aria-modal="true" aria-label="لوحة الأوامر"
        className="flex max-h-[70dvh] w-full flex-col overflow-hidden border"
        style={{
          ...dsTransition, maxWidth: 'min(92vw, 36rem)',
          background: 'var(--ds-surface)', color: 'var(--ds-text)',
          borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-lg)',
          boxShadow: 'var(--ds-shadow-md)',
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); onOpenChange(false); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
          else if (e.key === 'Enter') { e.preventDefault(); choose(filtered[active]); }
          else if (e.key === 'Tab') { e.preventDefault(); inputRef.current?.focus(); }
        }}
      >
        <div
          className="flex items-center gap-2 border-b"
          style={{ borderColor: 'var(--ds-border)', paddingBlock: pad(3), paddingInline: pad(4), color: 'var(--ds-text-muted)' }}
        >
          <DsIcon icon={Search} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label="بحث الأوامر"
            role="combobox"
            aria-expanded="true"
            aria-controls="ds-command-list"
            aria-activedescendant={filtered[active] ? `ds-command-${filtered[active].id}` : undefined}
            className={cx('min-w-0 flex-1 bg-transparent text-base outline-none', dsFocus)}
            style={{ color: 'var(--ds-text)' }}
          />
          <bdi className="text-xs tabular-nums" style={{ color: 'var(--ds-text-muted)' }}>Ctrl+K</bdi>
        </div>
        <div ref={listRef} id="ds-command-list" role="listbox" aria-label="الأوامر" className="min-h-0 overflow-y-auto" style={{ padding: pad(2) }}>
          {filtered.length === 0 ? (
            <EmptyState title="لا نتائج" />
          ) : filtered.map((item, i) => (
            <button
              key={item.id}
              id={`ds-command-${item.id}`}
              data-index={i}
              type="button"
              role="option"
              aria-selected={i === active}
              disabled={item.disabled}
              tabIndex={-1}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(item)}
              className={cx('flex w-full items-center gap-2 text-start text-base disabled:opacity-50', dsFocus)}
              style={{
                ...dsTransition,
                background: i === active ? 'var(--ds-accent-soft)' : 'transparent',
                color: 'var(--ds-text)',
                borderRadius: 'var(--ds-radius-sm)',
                paddingBlock: pad(2), paddingInline: pad(3),
              }}
            >
              {item.icon ? <DsIcon icon={item.icon} /> : null}
              <span className="flex-1">{item.label}</span>
              {item.hint ? (
                <span className="text-xs" style={{ color: 'var(--ds-text-muted)' }}>
                  <bdi>{item.hint}</bdi>
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
