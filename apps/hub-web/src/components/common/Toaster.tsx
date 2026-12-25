'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, CheckCircle2, AlertCircle, Info, Bell } from 'lucide-react';

/**
 * إشعارات منبثقة بسلوك المحاكاة المعتمدة حرفياً: كبسولة داكنة واحدة
 * أسفل الشاشة فوق المؤلف والتنقل (84px جوالاً و22px سطحاً)، لا تتراكم
 * ولا تغطي ترويسة المحادثة ولا تحجب القراءة، وتختفي وحدها أو بالنقر.
 * الاستخدام من أي مكان: toast({ title, body, kind })
 */

export interface ToastPayload {
  title: string;
  body?: string;
  kind?: 'success' | 'error' | 'info' | 'notification';
  durationMs?: number;
}

const TOAST_EVENT = 'hub-toast';

export function toast(payload: ToastPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ToastPayload>(TOAST_EVENT, { detail: payload }));
}

interface ToastItem extends ToastPayload {
  id: number;
}

const KIND_ICONS: Record<string, React.ReactNode> = {
  success: <CheckCircle2 className="h-[18px] w-[18px] shrink-0" style={{ color: 'var(--ds-toast-success)' }} strokeWidth={1.75} />,
  error: <AlertCircle className="h-[18px] w-[18px] shrink-0" style={{ color: 'var(--ds-toast-error)' }} strokeWidth={1.75} />,
  info: <Info className="h-[18px] w-[18px] shrink-0" style={{ color: 'var(--ds-toast-info)' }} strokeWidth={1.75} />,
  notification: <Bell className="h-[18px] w-[18px] shrink-0" style={{ color: 'var(--ds-toast-warning)' }} strokeWidth={1.75} />,
};

export function Toaster() {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let counter = 0;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<ToastPayload>).detail;
      const id = ++counter;
      // كبسولة واحدة فقط كما المحاكاة: الجديد يحل محل السابق فوراً
      // فلا تتراكم الإشعارات فوق المحادثة أبداً.
      setItem({ ...detail, id });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(
        () => setItem((cur) => (cur && cur.id === id ? null : cur)),
        detail.durationMs ?? 4200,
      );
    };
    window.addEventListener(TOAST_EVENT, handler);
    return () => {
      window.removeEventListener(TOAST_EVENT, handler);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  if (!item) return null;

  return (
    <div
      dir="rtl"
      role="status"
      onClick={() => setItem(null)}
      className="fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] mx-auto flex max-w-[520px] cursor-pointer items-center gap-3 rounded-[12px] px-[18px] py-[11px] text-center lg:inset-x-auto lg:bottom-[22px] lg:left-1/2 lg:-translate-x-1/2"
      style={{
        zIndex: 'var(--z-toast, 90)',
        background: 'var(--ds-toast-bg)',
        color: 'var(--ds-toast-text)',
        boxShadow: '0 10px 30px color-mix(in srgb, var(--ds-toast-bg) 45%, transparent)',
      }}
    >
      {KIND_ICONS[item.kind || 'info'] || KIND_ICONS.info}
      <span className="min-w-0 flex-1 text-right">
        <span className="block truncate text-[14px] font-bold leading-snug">{item.title}</span>
        {item.body && (
          <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug opacity-80">{item.body}</span>
        )}
      </span>
      <X className="h-4 w-4 shrink-0 opacity-70" strokeWidth={1.75} />
    </div>
  );
}
