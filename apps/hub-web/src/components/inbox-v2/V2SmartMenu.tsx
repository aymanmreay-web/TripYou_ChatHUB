/**
 * @task قائمة ذكية بقياسات المحاكاة: سطحاً زوايا 12px وظل عميق وبنود 38px
 * تفتح صعوداً أو نزولاً كاملة الظهور عند الحواف (lib/inbox/menuPlacement)
 * بسقف calc(100dvh-24px) وتمرير داخلي فلا يُقص آخر خيار أبداً، وجوالاً
 * ورقة سفلية بزوايا علوية 26px ومقبض علوي وبنود 54px بخط 15.5px.
 * تغلق خارجياً وبمفتاح هروب، وتنقل بالأسهم وHome/End بين بنودها.
 * تمييز البنود باستعلام حاوية: عرض قائمة السطح ≤272px فيقع تحت 350px،
 * والورقة بعرض الشاشة؛ الألوان والظل عبر var(--ds-*) فقط.
 */
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { placeMenu } from '../../lib/inbox/menuPlacement';

interface Props {
  x: number;
  y: number;
  width?: number;
  onClose: () => void;
  children: React.ReactNode;
}

const MOBILE = '(max-width: 1023.98px)';

export function V2SmartMenu({ x, y, width = 256, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE).matches);
  const [pos, setPos] = useState(() => placeMenu(x, y, width, 560, window.innerWidth, window.innerHeight));

  useEffect(() => {
    const mq = window.matchMedia(MOBILE);
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (isMobile) return;
    const height = ref.current?.scrollHeight || 560;
    setPos(placeMenu(x, y, width, height, window.innerWidth, window.innerHeight));
  }, [x, y, width, isMobile]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    if (!ref.current?.contains(document.activeElement)) {
      ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    }
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onNavKey = (e: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = Array.from(
      ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') || [],
    );
    if (items.length === 0) return;
    e.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? items.length - 1
      : e.key === 'ArrowDown' ? (at + 1) % items.length
      : (at - 1 + items.length) % items.length;
    items[next].focus();
  };

  const surface = {
    background: 'var(--ds-surface)', borderColor: 'var(--ds-border)',
    color: 'var(--ds-text)', boxShadow: 'var(--ds-shadow-md)',
  };

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 flex items-end" role="presentation" onClick={onClose}
        style={{ background: 'var(--ds-backdrop)' }}>
        <div ref={ref} dir="rtl" role="menu" onClick={(e) => e.stopPropagation()} onKeyDown={onNavKey}
          className="max-h-[calc(100dvh-24px)] w-full space-y-1 overflow-y-auto rounded-t-[26px] border p-3 [container-type:inline-size]"
          style={{ ...surface, paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}>
          <div aria-hidden className="mx-auto mb-2 h-[5px] w-[44px] rounded-full"
            style={{ background: 'var(--ds-border)' }} />
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50" onClick={onClose} role="presentation">
      <div
        ref={ref}
        dir="rtl"
        role="menu"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onNavKey}
        className="absolute space-y-1 overflow-y-auto rounded-[12px] border p-2 [container-type:inline-size]"
        style={{
          left: pos.left, top: pos.top,
          width: `min(${width}px, calc(100vw - 24px))`,
          maxHeight: 'calc(100dvh - 24px)',
          ...surface,
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function V2MenuItem({ label, danger, onClick, children }: {
  label: string; danger?: boolean; onClick: () => void; children?: React.ReactNode;
}) {
  return (
    <button
      type="button" role="menuitem" onClick={onClick}
      className="flex h-[54px] w-full items-center gap-2 rounded-[10px] px-3 text-right text-[15.5px] font-semibold transition-opacity duration-200 hover:opacity-80 [@container(max-width:350px)]:h-[38px] [@container(max-width:350px)]:text-[13px]"
      style={{ color: danger ? 'var(--ds-danger)' : 'var(--ds-text)' }}
    >
      {children}<span className="truncate">{label}</span>
    </button>
  );
}

/** بند ورقة سفلية كما التخيلية: أيقونة بيضاء في مربع ملون 44px،
 * عنوان عريض ووصف تحته، وارتفاع كبير للمس. */
export function V2SheetItem({ label, desc, color, danger, onClick, children }: {
  label: string; desc?: string; color?: string; danger?: boolean;
  onClick: () => void; children?: React.ReactNode;
}) {
  return (
    <button
      type="button" role="menuitem" onClick={onClick}
      className="flex min-h-[64px] w-full items-center gap-3 rounded-[12px] px-2 py-2 text-right transition-opacity duration-200 hover:opacity-80 [@container(max-width:350px)]:min-h-[48px]"
      style={{ color: danger ? 'var(--ds-danger)' : 'var(--ds-text)' }}
    >
      {children && (
        <span aria-hidden className="grid h-[44px] w-[44px] shrink-0 place-items-center rounded-[12px] [@container(max-width:350px)]:h-[36px] [@container(max-width:350px)]:w-[36px]"
          style={{ background: color || 'var(--ds-accent)', color: 'var(--ds-on-color)' }}>
          {children}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-bold leading-snug [@container(max-width:350px)]:text-[13.5px]">{label}</span>
        {desc && (
          <span className="mt-0.5 block truncate text-[13px] leading-snug [@container(max-width:350px)]:text-[11.5px]"
            style={{ color: 'var(--ds-text-muted)' }}>{desc}</span>
        )}
      </span>
    </button>
  );
}
