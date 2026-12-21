/**
 * @task قائمة ذكية موحدة: تفتح أعلى أو أسفل حسب المساحة وتبقى كاملة
 * داخل الشاشة، مع تنقل بالأسهم وEnter وEsc وإغلاق بالنقر خارجها.
 */
'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { cx, dsFocus, dsFont, dsTransition, pad } from '../shared/ds';
import { DsIcon } from '../shared/DsIcon';

export interface SmartMenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
}

export interface SmartMenuProps {
  triggerLabel: string;
  triggerIcon?: LucideIcon;
  items: SmartMenuItem[];
  onSelect: (id: string) => void;
  align?: 'start' | 'end';
  disabled?: boolean;
}

interface Pos { top: number; left: number; minWidth: number }

export function SmartMenu({
  triggerLabel, triggerIcon, items, onSelect, align = 'start', disabled,
}: SmartMenuProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<Pos | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    setPos(null);
    if (refocus) triggerRef.current?.focus();
  }, []);

  const openMenu = (startAtEnd = false) => {
    setActive(startAtEnd ? enabled[enabled.length - 1] ?? 0 : enabled[0] ?? 0);
    setOpen(true);
  };

  // قياس بعد الرسم: اختيار الأعلى/الأسفل وحبس القائمة داخل الشاشة.
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current?.getBoundingClientRect();
    const menu = menuRef.current;
    if (!trigger || !menu) return;
    const gap = 6;
    const margin = 8;
    const menuH = menu.offsetHeight;
    const menuW = Math.max(menu.offsetWidth, trigger.width);
    const spaceBelow = window.innerHeight - trigger.bottom - gap - margin;
    const spaceAbove = trigger.top - gap - margin;
    const openUp = menuH > spaceBelow && spaceAbove > spaceBelow;
    const top = openUp
      ? Math.max(margin, trigger.top - gap - menuH)
      : Math.min(trigger.bottom + gap, window.innerHeight - margin - menuH);
    // في RTL بداية السطر يمين: align=start يحاذي الحافة اليمنى، وend اليسرى.
    const rawLeft = align === 'end' ? trigger.left : trigger.right - menuW;
    const left = Math.min(
      Math.max(margin, rawLeft),
      Math.max(margin, window.innerWidth - margin - menuW),
    );
    setPos({ top, left, minWidth: trigger.width });
  }, [open, align, items.length]);

  useEffect(() => {
    if (open && pos) itemRefs.current[active]?.focus();
  }, [open, pos, active]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !triggerRef.current?.contains(t)) close(false);
    };
    const onResize = (e?: Event) => { if (e && menuRef.current?.contains(e.target as Node)) return; close(false); };
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, close]);

  const move = (dir: 1 | -1) => {
    if (enabled.length === 0) return;
    const at = enabled.indexOf(active);
    const next = enabled[(at + dir + enabled.length) % enabled.length];
    setActive(next);
  };

  const choose = (item: SmartMenuItem) => {
    if (item.disabled) return;
    close();
    onSelect(item.id);
  };

  return (
    <span dir="rtl" className="inline-block" style={dsFont}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault(); if (!open) openMenu();
          } else if (e.key === 'ArrowUp') { e.preventDefault(); if (!open) openMenu(true); }
        }}
        className={cx(
          'inline-flex items-center gap-2 border text-base font-medium',
          'disabled:opacity-50 disabled:pointer-events-none',
          dsFocus,
        )}
        style={{
          ...dsTransition,
          background: 'var(--ds-surface)', color: 'var(--ds-text)',
          borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-md)',
          paddingBlock: pad(2), paddingInline: pad(3),
        }}
      >
        {triggerIcon ? <DsIcon icon={triggerIcon} /> : null}
        <span>{triggerLabel}</span>
        <DsIcon icon={ChevronDown} />
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={triggerLabel}
          className="fixed z-50 flex flex-col overflow-y-auto border"
          style={{
            ...dsTransition,
            top: pos?.top ?? 0, left: pos?.left ?? 0, maxHeight: 'min(70dvh, calc(100dvh - 16px))',
            minWidth: pos?.minWidth, visibility: pos ? 'visible' : 'hidden',
            background: 'var(--ds-surface)', color: 'var(--ds-text)',
            borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-md)',
            boxShadow: 'var(--ds-shadow-md)', padding: pad(1),
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.preventDefault(); close(); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
            else if (e.key === 'Home') { e.preventDefault(); setActive(enabled[0] ?? 0); }
            else if (e.key === 'End') { e.preventDefault(); setActive(enabled[enabled.length - 1] ?? 0); }
            else if (e.key === 'Tab') close(false);
          }}
        >
          {items.map((item, i) => (
            <button
              key={item.id}
              ref={(el) => { itemRefs.current[i] = el; }}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              tabIndex={i === active ? 0 : -1}
              onMouseEnter={() => { if (!item.disabled) setActive(i); }}
              onClick={() => choose(item)}
              className={cx(
                'flex items-center gap-2 text-start text-base',
                'disabled:opacity-50 disabled:pointer-events-none',
                dsFocus,
              )}
              style={{
                ...dsTransition,
                background: i === active ? 'var(--ds-accent-soft)' : 'transparent',
                color: item.danger ? 'var(--ds-danger)' : 'var(--ds-text)',
                borderRadius: 'var(--ds-radius-sm)',
                paddingBlock: pad(2), paddingInline: pad(3),
              }}
            >
              {item.icon ? <DsIcon icon={item.icon} /> : null}
              <span className="flex-1">{item.label}</span>
              {item.hint ? (
                <bdi className="text-xs" style={{ color: 'var(--ds-text-muted)' }}>{item.hint}</bdi>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}
