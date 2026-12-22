/**
 * @task قائمة ذكية كاملة الظهور عند الحواف: تفتح صعوداً أو نزولاً بتمرير داخلي
 * الموضع من lib/inbox/menuPlacement، والسقف calc(100dvh-24px) مع overflow-y-auto
 * فلا يُقص آخر خيار أبداً مهما ضاقت الشاشة أو اقتربت نقطة الفتح من حافتها.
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

export function V2SmartMenu({ x, y, width = 256, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(() => placeMenu(x, y, width, 560, window.innerWidth, window.innerHeight));

  useEffect(() => {
    const height = ref.current?.scrollHeight || 560;
    setPos(placeMenu(x, y, width, height, window.innerWidth, window.innerHeight));
  }, [x, y, width]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50" onClick={onClose} role="presentation">
      <div
        ref={ref}
        dir="rtl"
        role="menu"
        onClick={(e) => e.stopPropagation()}
        className="absolute space-y-1 overflow-y-auto rounded-2xl border p-2 shadow-2xl"
        style={{
          left: pos.left, top: pos.top, width,
          maxHeight: 'calc(100dvh - 24px)',
          background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)',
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
      className="flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs font-semibold transition-opacity duration-200 hover:opacity-80"
      style={{ color: danger ? 'var(--ds-danger)' : 'var(--ds-text)' }}
    >
      {children}<span>{label}</span>
    </button>
  );
}
